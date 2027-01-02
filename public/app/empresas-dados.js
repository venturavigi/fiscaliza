/* Dados da aba Empresas para todo o app: a lista guardada (uma cópia por aparelho), o grau de risco das atividades (a tabela da aba Arquivos),
   a ficha da empresa e o campo que sugere empresas na Agenda e nos Retornos. A busca na Receita fica em empresas.js. */
import { html, useState, useEffect, useRef, S, q, tentar, msgErro, Janela, LinkMapa } from './base.js?v=1b00bd99';
import { DaPrefeitura } from './transparencia-dados.js?v=17aa2082';
import { preparar, procurar, ficha, enderecoDe, atividadesDe, bonito, lerRisco, sugerir, candidatas, mesBR, NOME_RISCO, realce, porque } from './empresas-regras.js?v=f8c70863';

/* ---------- compactar e guardar ---------- */
export const comprimir = async (base) => new Uint8Array(await new Response(new Blob([JSON.stringify(base)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
export const abrir = async (bytes) => JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
export function base64(b) { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
export const deBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

/* Cópia no aparelho (só dados públicos da Receita), para não gastar o tráfego do Supabase a cada visita. */
export function copia(modo, f) {
  return new Promise((ok, erro) => {
    const a = indexedDB.open('fiscaliza-empresas', 1);
    a.onupgradeneeded = () => a.result.createObjectStore('base');
    a.onerror = () => erro(a.error);
    a.onsuccess = () => { const db = a.result, t = db.transaction('base', modo), r = f(t.objectStore('base')); t.oncomplete = () => { db.close(); ok(r.result); }; t.onerror = t.onabort = () => { db.close(); erro(t.error); }; };
  });
}
async function carregar() {
  const guardada = await copia('readonly', (s) => s.get('atual')).catch(() => null);
  let meta;
  try { meta = await q(S.sb.from('empresas_base').select('*').maybeSingle()); }
  catch (e) { if (!guardada || /permiss/i.test(e.message)) throw e; return { meta: guardada.meta || null, base: await abrir(guardada.bytes), copia: true }; } // sem internet
  if (!meta) return { meta: null, base: null };
  if (guardada?.versao === meta.versao) { if (!guardada.meta) copia('readwrite', (s) => s.put({ ...guardada, meta }, 'atual')).catch(() => {}); return { meta, base: await abrir(guardada.bytes) }; }
  const bytes = new Uint8Array(meta.bytes); let p = 0;
  for (let i = 0; i < meta.partes; i++) {
    const t = await q(S.sb.rpc('empresas_ler', { p_versao: meta.versao, p_n: i }));
    if (!t) throw new Error('A base de empresas acabou de ser trocada. Abra a aba de novo.');
    const b = deBase64(t); bytes.set(b, p); p += b.length;
  }
  const base = await abrir(bytes);
  copia('readwrite', (s) => s.put({ versao: meta.versao, meta, bytes }, 'atual')).catch(() => {});
  return { meta, base };
}

/* A tabela de grau de risco: o arquivo mais novo da aba Arquivos com "risco" no nome e códigos CNAE dentro. Trocar o arquivo lá muda o risco aqui. */
async function carregarRisco() {
  const guardada = await copia('readonly', (s) => s.get('risco')).catch(() => null);
  let l;
  try { l = await q(S.sb.from('arquivos').select('id,nome,criado_em,atualizado_em').eq('aba', 'arquivos').ilike('nome', '%risco%').order('criado_em', { ascending: false }).limit(5)); }
  catch (e) { return guardada?.risco || {}; } // sem internet
  for (const a of l || []) {
    const versao = a.id + (a.atualizado_em || a.criado_em);
    if (guardada?.versao === versao) return guardada.risco;
    const { texto } = (await q(S.sb.from('arquivos').select('texto').eq('id', a.id).maybeSingle())) || {}, risco = lerRisco(texto);
    if (Object.keys(risco).length >= 20) { copia('readwrite', (s) => s.put({ versao, risco }, 'risco')).catch(() => {}); return risco; }
  }
  return {};
}

/* A lista pronta fica na memória e serve à aba, à Agenda e aos Retornos. Só confere de novo depois de 10 minutos ou quando a base muda. */
let atual = null, quando = 0, pedido = null, dono = null;
const esquecer = () => { quando = 0; };
addEventListener('vs-empresas-mudou', esquecer); addEventListener('vs-mudou', esquecer);
document.addEventListener('app-leave', () => { atual = pedido = null; quando = 0; });
export function empresas() {
  if (dono !== S.user?.id) { dono = S.user?.id; atual = pedido = null; quando = 0; }
  if (atual && Date.now() - quando < 600000) return Promise.resolve(atual);
  pedido ||= (async () => {
    const [d, risco] = await Promise.all([carregar(), carregarRisco().catch(() => ({}))]);
    const mesma = atual && atual.meta?.versao === d.meta?.versao && Object.keys(risco).length === Object.keys(atual.risco).length && JSON.stringify(risco) === JSON.stringify(atual.risco);
    if (!mesma) atual = { ...d, risco, lista: d.base ? preparar(d.base, risco) : [] };
    quando = Date.now(); return atual;
  })().finally(() => { pedido = null; });
  return pedido;
}

/* Uma empresa sugerida: o que combina com a busca em negrito e, se não foi no nome, em que dado foi achado. */
export const EmpresaAchada = ({ r, busca, codigos }) => {
  const forte = (t) => realce(t, busca).map(([x, sim]) => (sim ? html`<mark>${x}</mark>` : x)), p = porque(r, busca, codigos);
  return html`<b>${forte(r.nome)}</b>${p ? html`<small class="vs-sug-porque">${p[0]}: ${forte(p[1])}</small>` : ''}<small>${forte(r.cnpj)}${r.endereco ? html` · ${forte(bonito(r.endereco))}` : ''}${r.ativa ? '' : ' · ' + r.situacao}</small>`;
};

/* ---------- a ficha ---------- */
/* Primeiro o que o fiscal precisa na rua: risco, situação, onde fica e como falar. O resto vem depois. */
const ligar = (v) => { const n = v.replace(/\D/g, ''); return n.length >= 10 ? html`<a href=${'tel:+55' + n}>${v}</a>` : v; };
const primeiro = (l) => [...l.filter(([g]) => g === 'Endereço e contato'), ...l.filter(([g]) => g !== 'Endereço e contato')];
export function Ficha({ r, codigos, risco = {}, onFechar, children }) {
  const at = atividadesDe(r.item, codigos, risco), temTabela = Object.keys(risco).length > 0;
  const linha = (a) => html`<li class=${'risco-' + (a.nivel || 'nada')}><span>${a.codigo} ${a.nome}</span>${temTabela ? html` <span class=${'vs-risco ' + (a.nivel || 'nada')}>${!a.nivel ? 'Não consta na tabela' : a.nivel === 'depende' ? 'Depende' : 'Risco ' + NOME_RISCO[a.nivel].toLowerCase()}</span>` : ''}
    ${a.nivel === 'depende' ? html`<ul>${a.opcoes.map((o) => html`<li><b>${NOME_RISCO[o.nivel]}:</b> ${o.texto}</li>`)}</ul>` : ''}</li>`;
  const grupo = (g, l) => (g !== 'Atividades' ? l.map(([k, v]) => html`<div><dt>${k}</dt><dd>${k === 'Endereço' ? html`${v} <${LinkMapa} endereco=${enderecoDe(r.item)}>Abrir no mapa<//>` : /^Telefone/.test(k) ? ligar(v) : k === 'E-mail' ? html`<a href=${'mailto:' + v}>${v}</a>` : v}</dd></div>`)
    : [['Principal', at.filter((a) => a.principal)], ['Secundárias', at.filter((a) => !a.principal)]].filter(([, x]) => x.length).map(([k, x]) => html`<div><dt>${k}</dt><dd><ul class="vs-emp-atividades">${x.map(linha)}</ul></dd></div>`));
  return html`<${Janela} titulo=${r.nome} larga onFechar=${onFechar}>${children}
    <p class="vs-emp-risco"><span class=${'vs-emp-sit ' + (r.ativa ? 'ativa' : 'outra')}>${r.ativa ? 'Ativa na Receita' : r.situacao + ' na Receita'}</span>
      ${temTabela ? html`<span>Grau de risco: <span class=${'vs-risco ' + (r.risco || 'nada')}>${NOME_RISCO[r.risco]}</span></span> <small class="muted">${r.risco ? 'O mais importante entre as atividades da empresa.' : 'Nenhuma atividade está na tabela de grau de risco.'}</small>` : ''}</p>
    ${primeiro(ficha(r.item, codigos)).map(([g, l]) => html`<section class="vs-emp-ficha"><h4>${g}</h4><dl>${grupo(g, l)}</dl></section>`)}
    <${DaPrefeitura} r=${r} />
  <//>`;
}

/* A ficha de um retorno: pelo CNPJ guardado nele. Os antigos, sem CNPJ, são procurados pelo nome; a pessoa confirma qual é e ele fica ligado. */
export function EmpresaDoRetorno({ retorno, onLigar, onFechar }) {
  const [st, setSt] = useState(null), [erro, setErro] = useState(''), [busca, setBusca] = useState(''), [r, setR] = useState(null), [cnpj, setCnpj] = useState(retorno.cnpj || '');
  useEffect(() => { let vivo = true; empresas().then((d) => { if (!vivo) return; setSt(d); const x = d.lista.find((y) => y.id === retorno.cnpj); if (x) return setR(x);
    const l = candidatas(d.lista, retorno.estabelecimento, retorno.endereco); if (l.length === 1) setR(l[0]); }, (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, []);
  const ligar = async (id) => { await tentar(() => onLigar(id), id ? 'Empresa ligada a este retorno.' : 'Empresa desligada deste retorno.'); setCnpj(id || ''); if (!id) setR(null); };
  if (r) return html`<${Ficha} r=${r} codigos=${st.base.codigos} risco=${st.risco} onFechar=${onFechar}><div class="vs-emp-ligar">${cnpj === r.id ? html`<small class="muted">Ligada ao retorno de "${retorno.estabelecimento}".</small><button type="button" class="link-btn" onClick=${() => ligar(null).catch(() => {})}>Não é esta empresa</button>`
    : html`<span>Achada pelo nome. É esta a empresa do retorno de "${retorno.estabelecimento}"?</span><button type="button" class="primary" onClick=${() => ligar(r.id).catch(() => {})}>É esta</button><button type="button" onClick=${() => setR(null)}>Procurar outra</button>`}</div><//>`;
  const l = !st ? [] : busca.trim().length > 2 ? procurar(st.lista, busca).slice(0, 30) : candidatas(st.lista, retorno.estabelecimento, retorno.endereco);
  return html`<${Janela} titulo=${retorno.estabelecimento} larga onFechar=${onFechar}>
    ${erro ? html`<p class="red">${erro}</p>` : !st ? html`<p class="vs-vazio">Carregando as empresas…</p>` : !st.lista.length ? html`<p class="vs-vazio">Ainda não há empresas salvas na aba Empresas.</p>` : html`
      <p class="note">${l.length && busca.trim().length < 3 ? 'Este retorno ainda não está ligado a uma empresa. Estas têm o nome parecido: clique na certa.' : 'Procure a empresa pelo nome, CNPJ ou rua e clique nela.'}</p>
      <input type="search" class="vs-emp-procurar" placeholder="Nome, CNPJ, rua…" aria-label="Procurar empresa" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
      ${l.length ? html`<ul class="vs-emp-achadas">${l.map((x) => html`<li><button type="button" onClick=${() => setR(x)}><b>${x.nome}</b><small>${x.cnpj} · ${enderecoDe(x.item) || 'sem endereço'}${x.ativa ? '' : ' · ' + x.situacao}</small></button></li>`)}</ul>` : html`<p class="vs-vazio">Nenhuma empresa com esse nome.</p>`}`}
  <//>`;
}

/* ---------- campo que sugere empresas ---------- */
/* onTroca(texto, cnpj) a cada mudança; onEscolher(empresa, texto) ao clicar numa sugestão. Escrever outro nome desfaz a ligação com a empresa. */
export function CampoEmpresa({ rotulo, dica, valor, cnpj, max, comPrefixo, onTroca, onEscolher }) {
  const [st, setSt] = useState(null), [aberto, setAberto] = useState(false), [sel, setSel] = useState(-1), [ver, setVer] = useState(false), pediu = useRef(false), vivo = useRef(true);
  const pedir = () => { if (!pediu.current) { pediu.current = true; empresas().then((d) => vivo.current && setSt(d), () => { pediu.current = false; }); } };
  useEffect(() => { if (cnpj) pedir(); return () => { vivo.current = false; }; }, []);
  const v = String(valor || ''), r = cnpj && st ? st.lista.find((x) => x.id === cnpj) : null;
  const sug = aberto && st && v.trim().length > 2 ? sugerir(st.lista, v, comPrefixo) : { prefixo: '', itens: [] };
  const escolher = (x) => { setAberto(false); setSel(-1); onEscolher(x, (sug.prefixo + bonito(x.nome)).slice(0, max)); };
  const palavras = (t) => bonito(t).toLowerCase().split(/[^\p{L}\d]+/u).filter((p) => p.length > 2);
  const digitar = (t) => {
    pedir(); setAberto(true); setSel(-1);
    const dela = r && new Set(palavras(r.nome + ' ' + r.razao));
    onTroca(t, cnpj && (!t.trim() || (dela && !palavras(t).some((p) => dela.has(p)))) ? null : cnpj || null);
  };
  const tecla = (e) => {
    const l = sug.itens; if (!l.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % l.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + l.length) % l.length); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); escolher(l[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setAberto(false); }
  };
  return html`<div class="vs-campo"><span>${rotulo}</span>
    <div class="vs-sug-caixa"><input value=${v} maxlength=${max} required autofocus autocomplete="off" role="combobox" aria-label=${rotulo} aria-expanded=${sug.itens.length > 0} placeholder="Digite o nome ou o CNPJ da empresa"
      onFocus=${pedir} onInput=${(e) => digitar(e.target.value)} onBlur=${() => setTimeout(() => setAberto(false), 150)} onKeyDown=${tecla} />
      ${sug.itens.length ? html`<ul class="vs-sug vs-sug-emp" role="listbox">${sug.itens.map((x, i) => html`<li role="option" aria-selected=${i === sel} class=${i === sel ? 'sel' : ''} onMouseDown=${(e) => { e.preventDefault(); escolher(x); }}>
        <${EmpresaAchada} r=${x} busca=${v.slice(sug.prefixo.length)} codigos=${st.base.codigos} /></li>`)}</ul>` : ''}</div>
    ${r ? html`<small class="vs-emp-ligada">Empresa: ${r.cnpj}${r.risco ? html` · <span class=${'vs-risco ' + r.risco}>${r.risco === 'depende' ? 'risco: depende' : 'risco ' + NOME_RISCO[r.risco].toLowerCase()}</span>` : ''} <button type="button" class="link-btn" onClick=${() => setVer(true)}>Ver dados</button><button type="button" class="link-btn" onClick=${() => onTroca(v, null)}>Desligar</button></small>`
      : dica ? html`<small class="muted">${dica}</small>` : ''}
    ${ver && r ? html`<${Ficha} r=${r} codigos=${st.base.codigos} risco=${st.risco} onFechar=${() => setVer(false)} />` : ''}</div>`;
}

/* ---------- dados novos na Receita (só para o Administrador) ---------- */
/* Pergunta só qual é o mês mais novo, uma vez por dia. Nada é baixado aqui. */
export async function mesDaReceita() {
  const hoje = new Date().toDateString(), chave = 'vs_receita_mes';
  try { const g = JSON.parse(localStorage.getItem(chave)); if (g?.dia === hoje) return g.mes; } catch (e) { /* sem cópia */ }
  const r = await (window.VS_FETCH_DIRETO || fetch)('/receita/arquivos'); if (!r.ok) throw new Error('A Receita não respondeu.');
  const { mes } = await r.json(); if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error('Resposta da Receita sem o mês.');
  try { localStorage.setItem(chave, JSON.stringify({ dia: hoje, mes })); } catch (e) { /* sem espaço */ }
  return mes;
}
export function AvisoEmpresas() {
  const [mes, setMes] = useState('');
  useEffect(() => {
    let vivo = true;
    const f = async () => { try { const m = await q(S.sb.from('empresas_base').select('mes').maybeSingle()), novo = m && await mesDaReceita(); if (vivo) setMes(novo && novo > m.mes ? novo : ''); } catch (e) { /* tenta de novo depois */ } };
    f(); const t = setInterval(f, 6 * 3600000); addEventListener('vs-empresas-mudou', f);
    return () => { vivo = false; clearInterval(t); removeEventListener('vs-empresas-mudou', f); };
  }, []);
  return mes ? html`<a class="vs-emp-aviso" href="#/empresas" title="A Receita publicou dados novos das empresas. Clique para abrir a aba Empresas e atualizar.">Empresas: dados novos de ${mesBR(mes)}</a>` : null;
}
