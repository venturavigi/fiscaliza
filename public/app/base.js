/* Peças comuns das abas: componentes (Preact + htm), acesso ao Supabase, datas e nomes. */
import { html, render, useState, useEffect, useRef, useMemo, useCallback } from '../vendor/preact-htm.mjs?v=1';
import { linkMapa, comCidade } from './regras.js?v=4';
export { html, render, useState, useEffect, useRef, useMemo, useCallback };
/* Barra de progresso do canto inferior (progresso.js): await comProgresso(trabalho, 'Gerando o PDF…'). */
export const comProgresso = (p, texto) => (window.VS_PROGRESSO ? window.VS_PROGRESSO.comProgresso(p, texto) : (typeof p === 'function' ? p() : p));

export const NIVEIS = { pendente: 'Aguardando liberação', fiscal: 'Fiscal', administrativo: 'Administrativo', coordenacao: 'Coordenação', administrador: 'Administrador' };

/* Estado da sessão: quem está logado, o perfil dele, equipes e pessoas. */
export const S = { sb: null, user: null, perfil: null, equipes: [], pessoas: [], diasExtra: 1, ouvintes: new Set() };
export const avisar = () => { for (const f of S.ouvintes) f(); };
export function useSessao() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); S.ouvintes.add(f); return () => S.ouvintes.delete(f); }, []);
  return S;
}
export const veTudo = () => ['administrativo', 'coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const podeModerar = () => ['coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const souAutor = (r) => r?.criado_por && r.criado_por === S.user?.id;
export const equipe = (id) => S.equipes.find((e) => e.id === id);
export const nomeEquipe = (id) => equipe(id)?.nome || 'Sem equipe';
export const pessoa = (id) => S.pessoas.find((p) => p.id === id);
/* Quem criou ou mudou aparece só com o primeiro nome; quem é Administrador aparece só como "Bot" e some das listas de pessoas
   para os outros (só ele mesmo se vê). */
export const pessoasVisiveis = () => (S.perfil?.nivel === 'administrador' ? S.pessoas : S.pessoas.filter((p) => p.nivel !== 'administrador'));
export const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';
export const nomeCompleto = (id) => { if (!id) return 'Coleta automática'; const p = pessoa(id); return !p ? 'Usuário removido' : p.nivel === 'administrador' ? 'Bot' : (p.nome || p.email); };
export const nomePessoa = (id) => { const p = pessoa(id); return p && p.nivel !== 'administrador' && p.nome ? primeiroNome(p.nome) : nomeCompleto(id); };
/* Equipes em que a pessoa pode gravar: a própria (Fiscal) ou todas. */
export const equipesGravaveis = () => (veTudo() ? S.equipes : S.equipes.filter((e) => e.id === S.perfil?.equipe_id));

export async function carregarBase() {
  const sb = S.sb;
  const [p, e, ps, cfg] = await Promise.all([
    sb.from('perfis').select('*').eq('id', S.user.id).maybeSingle(),
    sb.from('equipes').select('*').order('nome'),
    sb.from('perfis').select('*').order('nome'),
    sb.from('configuracoes').select('chave,valor'),
  ]);
  const extra = (cfg.data || []).find((c) => c.chave === 'retorno_dias_extra');
  S.diasExtra = extra ? Number(extra.valor) : 1;
  if (p.error) throw p.error;
  S.perfil = p.data; S.equipes = e.data || []; S.pessoas = ps.data || [];
  avisar();
}

/* Consulta ao banco com mensagem de erro em português. */
export async function q(promessa) {
  const { data, error } = await promessa;
  if (error) throw new Error(msgErro(error));
  return data;
}
export function msgErro(e) {
  const m = String(e?.message || e || '');
  if (e?.name === 'AbortError' || /AbortError|aborted|Cancelado pelo usu/i.test(m)) return 'Cancelado.';
  if (/row-level security|permission denied|violates row-level/i.test(m)) return 'Sem permissão para isso.';
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Sem conexão com o servidor. Tente de novo. (detalhe: ' + m.slice(0, 120) + ')';
  if (/duplicate key|unique/i.test(m)) return 'Já existe um registro igual.';
  if (/check constraint|violates check/i.test(m)) return 'Algum campo está vazio ou grande demais.';
  return m || 'Algo deu errado.';
}
export const toast = (m) => window.CA_TOAST?.(m);
export const confirmar = (m, o) => window.caConfirm(m, o);
export async function tentar(f, ok) {
  try { const r = await f(); if (ok) toast(ok); dispatchEvent(new Event('vs-mudou')); return r; } catch (e) { toast(msgErro(e)); throw e; }
}

/* Datas (dia sem fuso: "2026-12-16"). */
export const hojeISO = () => { const d = new Date(); return iso(d); };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const deISO = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const somaDias = (s, n) => { const d = deISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const difDias = (a, b) => Math.round((deISO(a) - deISO(b)) / 86400000);
export const dataBR = (s) => (s ? deISO(s).toLocaleDateString('pt-BR') : '');
export const quandoBR = (ts) => {
  if (!ts) return ''; const d = new Date(ts), hoje = hojeISO(), dia = iso(d);
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dia === hoje) return 'hoje às ' + h;
  if (dia === somaDias(hoje, -1)) return 'ontem às ' + h;
  return d.toLocaleDateString('pt-BR') + ' às ' + h;
};
/* Campo de data sempre em dd/mm/aaaa (o campo nativo do navegador segue o idioma do computador e pode vir em mm/dd/aaaa).
   valor e onTroca usam "2026-12-16"; o botão do calendário abre o seletor do próprio navegador. */
export const isoParaBR = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '');
export const brParaISO = (t) => {
  const m = String(t || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/); if (!m) return '';
  const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), d = new Date(a, m[2] - 1, m[1]);
  return d.getDate() === Number(m[1]) && d.getMonth() === m[2] - 1 ? iso(d) : '';
};
const mascaraData = (t) => { const n = String(t).replace(/\D/g, '').slice(0, 8); return n.length > 4 ? n.slice(0, 2) + '/' + n.slice(2, 4) + '/' + n.slice(4) : n.length > 2 ? n.slice(0, 2) + '/' + n.slice(2) : n; };
export function CampoData({ valor, onTroca, required, min, max, title, aria, autofocus }) {
  const [txt, setTxt] = useState(isoParaBR(valor));
  const nativo = useRef(null);
  useEffect(() => { if (brParaISO(txt) !== (valor || '')) setTxt(isoParaBR(valor)); }, [valor]);
  const digitar = (e) => {
    const t = mascaraData(e.target.value); setTxt(t);
    const v = brParaISO(t);
    if (v && (!min || v >= min) && (!max || v <= max)) onTroca(v); else if (!t) onTroca('');
    e.target.setCustomValidity(t && !v ? 'Use o formato dd/mm/aaaa.' : '');
  };
  const abrir = () => { const n = nativo.current; if (!n) return; try { n.showPicker(); } catch (err) { n.click(); } };
  return html`<span class="vs-data" title=${title}>
    <input type="text" inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" autocomplete="off" required=${required} autofocus=${autofocus} aria-label=${aria || title}
      value=${txt} onInput=${digitar} onBlur=${() => { if (txt && !brParaISO(txt)) setTxt(isoParaBR(valor)); }} />
    <button type="button" class="vs-data-cal" aria-label="Abrir o calendário" title="Abrir o calendário" onClick=${abrir}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v15H5zM5 9h14M9 3v4M15 3v4" /></svg></button>
    <input ref=${nativo} type="date" tabindex="-1" aria-hidden="true" class="vs-data-nativo" min=${min} max=${max} value=${valor || ''}
      onChange=${(e) => { if (e.target.value) { onTroca(e.target.value); setTxt(isoParaBR(e.target.value)); } }} />
  </span>`;
}
export const DIAS_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];
/* Quem fez: "por Ana, hoje às 10:12" e, se mudou, "mudado por Bruno". */
export function Autor({ r, curto }) {
  if (!r) return null;
  const mudou = r.atualizado_por && r.atualizado_em && Math.abs(new Date(r.atualizado_em) - new Date(r.criado_em)) > 2000;
  return html`<span class="vs-autor">por <b>${nomePessoa(r.criado_por)}</b>${curto ? '' : ', ' + quandoBR(r.criado_em)}${mudou && !curto
    ? html` · mudado por <b>${nomePessoa(r.atualizado_por)}</b>, ${quandoBR(r.atualizado_em)}` : ''}</span>`;
}

/* Janela de formulário (dialog nativo). */
export function Janela({ titulo, onFechar, children, larga }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return html`<dialog ref=${ref} class=${'vs-dlg' + (larga ? ' larga' : '')} onCancel=${(e) => { e.preventDefault(); onFechar(); }}
    onClick=${(e) => { if (e.target === ref.current) onFechar(); }}>
    <div class="vs-dlg-top"><h3>${titulo}</h3><button type="button" class="link-btn" aria-label="Fechar" onClick=${onFechar}>✕</button></div>
    ${children}
  </dialog>`;
}

/* Campo de formulário com rótulo. */
export const Campo = ({ rotulo, children, dica }) => html`<label class="vs-campo"><span>${rotulo}</span>${children}${dica ? html`<small class="muted">${dica}</small>` : ''}</label>`;

export function SeletorEquipe({ valor, onTroca, todas, vazio }) {
  const lista = todas ? S.equipes : equipesGravaveis();
  return html`<select value=${valor || ''} onChange=${(e) => onTroca(e.target.value || null)}>
    ${vazio ? html`<option value="">${vazio}</option>` : ''}
    ${lista.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}
  </select>`;
}

/* Ícones das equipes (desenhos simples, um traço). Quem cria a equipe escolhe; Coordenação e Administrador mudam depois. */
export const ICONES_EQUIPE = {
  grupo: ['Pessoas', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6'],
  talheres: ['Talheres', 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1-3 4-3 7h3v11M16 3v18'],
  cruz: ['Cruz da saúde', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'],
  predio: ['Estabelecimento', 'M4 21V8l8-5 8 5v13M9 21v-6h6v6M8 11h2M14 11h2'],
  coracao: ['Coração', 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  gota: ['Água', 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'],
  lupa: ['Lupa', 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21'],
  escudo: ['Escudo', 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z'],
  prancheta: ['Prancheta', 'M8 4h8v3H8zM6 5H5v16h14V5h-1M9 12l2 2 4-4'],
  frasco: ['Medicamento', 'M9 3h6v4H9zM7 7h10v14H7zM10 14h4M12 12v4'],
  folha: ['Planta', 'M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l7-7'],
  inseto: ['Inseto', 'M12 7a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM10 5l-2-2M14 5l2-2M9 11H5M15 11h4M9 15l-4 2M15 15l4 2'],
  casa: ['Casa', 'M3 11l9-7 9 7M5 9v11h14V9M10 20v-6h4v6'],
  carro: ['Veículo', 'M4 16v-4l2-5h12l2 5v4zM4 16v2M20 16v2M7 13h1M16 13h1'],
  maleta: ['Escritório', 'M3 8h18v12H3zM9 8V5h6v3M3 13h18'],
};
const ICONE_POR_NOME = [[/aliment|cozinha|restaurante/, 'talheres'], [/interesse|comerc|estabelec/, 'predio'], [/saude|hospital|clinica/, 'cruz'],
  [/agua|esgoto|sanea/, 'gota'], [/zoonose|vetor|dengue|inseto/, 'inseto'], [/farmac|medicament/, 'frasco'], [/ambient/, 'folha'],
  [/administr|escritorio|rh/, 'maleta'], [/transporte|veicul/, 'carro'], [/fiscal|vistoria/, 'lupa']];
export const sugerirIcone = (nome) => { const t = semAcento(nome); return (ICONE_POR_NOME.find(([r]) => r.test(t)) || [0, 'grupo'])[1]; };
export const IconeEquipe = ({ icone, cor, tamanho = 16 }) => {
  const d = (ICONES_EQUIPE[icone] || ICONES_EQUIPE.grupo)[1];
  return html`<svg class="vs-ic-eq" viewBox="0 0 24 24" width=${tamanho} height=${tamanho} aria-hidden="true" style=${cor ? 'color:' + cor : ''}><path d=${d} /></svg>`;
};
export const Etiqueta = ({ equipeId }) => { const e = equipe(equipeId); return e ? html`<span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span>` : null; };

/* Carrega dados e recarrega quando algo muda no banco (tempo real do Supabase). */
export function useDados(carregar, tabelas, deps = []) {
  const [st, set] = useState({ dados: null, erro: '' });
  const rodar = useCallback(async () => {
    try { set({ dados: await carregar(), erro: '' }); } catch (e) { set((s) => ({ dados: s.dados, erro: msgErro(e) })); }
  }, deps);
  useEffect(() => {
    rodar();
    let canal = null, t = null;
    if (tabelas?.length && S.sb?.channel) {
      canal = S.sb.channel('vs-' + tabelas.join('-') + '-' + Math.random().toString(36).slice(2));
      for (const tb of tabelas) canal.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => { clearTimeout(t); t = setTimeout(rodar, 300); });
      canal.subscribe();
    }
    const local = () => { clearTimeout(t); t = setTimeout(rodar, 50); }; // gravação feita nesta tela
    addEventListener('vs-mudou', local);
    return () => { clearTimeout(t); removeEventListener('vs-mudou', local); if (canal) S.sb.removeChannel(canal); };
  }, [rodar]);
  return { ...st, recarregar: rodar };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Ruas de Indaial guardadas no banco (lidas uma vez por sessão; lista vazia é lida de novo na próxima vez), para sugerir no campo de endereço. */
let ruas = null;
export async function carregarRuas(forcar) {
  if (ruas?.length && !forcar) return ruas;
  const tudo = [];
  for (let i = 0; i < 30; i++) {
    let r = await S.sb.from('enderecos').select('logradouro,bairro,bairros,tipo').order('logradouro').range(i * 1000, i * 1000 + 999);
    if (r.error && /bairros|tipo/.test(r.error.message || '')) r = await S.sb.from('enderecos').select('logradouro,bairro').order('logradouro').range(i * 1000, i * 1000 + 999);
    if (r.error) throw r.error;
    tudo.push(...(r.data || [])); if (!r.data || r.data.length < 1000) break;
  }
  ruas = tudo; numerosCache.clear(); return ruas;
}
/* Números cadastrados de uma rua (com CEP, complemento e bairro), lidos só quando a pessoa já escolheu a rua. */
const numerosCache = new Map();
export async function numerosDaRua(rua) {
  if (numerosCache.has(rua)) return numerosCache.get(rua);
  const { data, error } = await S.sb.from('endereco_numeros').select('numero,cep,complemento,bairro').eq('rua', rua).limit(3000);
  const lista = error ? [] : (data || []).sort((a, b) => (parseInt(a.numero) || 0) - (parseInt(b.numero) || 0) || a.numero.localeCompare(b.numero));
  numerosCache.set(rua, lista); return lista;
}
export const enderecoCompleto = (rua, n) => `${rua}, ${n.numero}${n.complemento ? ' (' + n.complemento + ')' : ''}${n.bairro ? ' - ' + n.bairro : ''}${n.cep ? ', CEP ' + n.cep : ''}`;
export const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* Campo de endereço com sugestões das ruas de Indaial (a partir da 2ª letra) e o Google Maps (o endereço só vai para o Google quando a pessoa pede).
   Sem cidade escrita, o mapa procura em Indaial. */
export function CampoEndereco({ valor, onTroca, rotulo = 'Endereço (opcional)' }) {
  const [mapa, setMapa] = useState(false), [lista, setLista] = useState([]), [aberto, setAberto] = useState(false), [sel, setSel] = useState(-1), [nums, setNums] = useState({ rua: '', lista: [] });
  const campo = useRef(null);
  useEffect(() => { let vivo = true; carregarRuas().then((r) => vivo && setLista(r)).catch(() => {}); return () => { vivo = false; }; }, []);
  const v = String(valor || '');
  const tem = v.trim().length > 3;
  const t = semAcento(v.trim());
  // 1º passo: a rua (a partir da 2ª letra). 2º passo, depois da vírgula: o número, com CEP e bairro quando o mapa tem.
  const virg = v.indexOf(',');
  const ruaEscrita = virg > 0 ? v.slice(0, virg).trim() : '';
  const rua = ruaEscrita ? lista.find((r) => semAcento(r.logradouro) === semAcento(ruaEscrita)) : null;
  const resto = virg > 0 ? v.slice(virg + 1).trim() : '';
  useEffect(() => {
    if (!rua || nums.rua === rua.logradouro) return;
    let vivo = true; numerosDaRua(rua.logradouro).then((l) => vivo && setNums({ rua: rua.logradouro, lista: l })).catch(() => {});
    return () => { vivo = false; };
  }, [rua?.logradouro]);
  let sugestoes = [];
  if (t.length >= 2 && virg < 0) {
    const comeca = [], contem = [];
    for (const r of lista) { const n = semAcento(r.logradouro); if (n.startsWith(t) || n.split(' ').some((w) => w.startsWith(t))) comeca.push(r); else if (n.includes(t)) contem.push(r); }
    sugestoes = comeca.concat(contem).slice(0, 12).map((r) => ({ texto: r.logradouro + ', ', b: r.logradouro, s: (r.bairros?.length ? r.bairros.slice(0, 3).join(', ') : r.bairro) || r.tipo || 'Indaial', foco: true }));
  } else if (rua && !/ - |CEP/.test(resto)) {
    const n = resto.replace(/\s+/g, '');
    const daRua = nums.rua === rua.logradouro ? nums.lista : [];
    sugestoes = daRua.filter((x) => !n || semAcento(x.numero).startsWith(semAcento(n))).slice(0, 12)
      .map((x) => ({ texto: enderecoCompleto(rua.logradouro, x), b: rua.logradouro + ', ' + x.numero + (x.complemento ? ' (' + x.complemento + ')' : ''), s: [x.bairro, x.cep && 'CEP ' + x.cep].filter(Boolean).join(' · ') || 'Indaial' }));
    if (!sugestoes.length && /^\d+[a-z]?$/i.test(n)) {
      const bs = rua.bairros?.length ? rua.bairros : rua.bairro ? [rua.bairro] : [];
      sugestoes = bs.slice(0, 6).map((b) => ({ texto: `${rua.logradouro}, ${n} - ${b}`, b: `${rua.logradouro}, ${n}`, s: b }));
    }
  }
  const mostrar = aberto && sugestoes.length > 0;
  const escolher = (x) => { onTroca(x.texto); setAberto(!!x.foco); setSel(-1); setTimeout(() => campo.current?.focus(), 0); };
  const tecla = (e) => {
    if (!mostrar) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % sugestoes.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + sugestoes.length) % sugestoes.length); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); escolher(sugestoes[sel]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setAberto(false); }
  };
  return html`<div class="vs-campo"><span>${rotulo}</span>
    <div class="vs-linha"><div class="vs-sug-caixa">
        <input ref=${campo} value=${valor} maxlength="300" placeholder="Comece a digitar a rua; depois, o número" autocomplete="off" role="combobox" aria-expanded=${mostrar}
          onInput=${(e) => { onTroca(e.target.value); setAberto(true); setSel(-1); }} onFocus=${() => setAberto(true)} onBlur=${() => setTimeout(() => setAberto(false), 150)} onKeyDown=${tecla} />
        ${mostrar ? html`<ul class="vs-sug" role="listbox">${sugestoes.map((x, i) => html`<li role="option" aria-selected=${i === sel} class=${i === sel ? 'sel' : ''}
          onMouseDown=${(e) => { e.preventDefault(); escolher(x); }}><b>${x.b}</b><small>${x.s}</small></li>`)}</ul>` : ''}
      </div>
      <button type="button" disabled=${!tem} onClick=${() => setMapa(!mapa)}>${mapa ? 'Esconder mapa' : 'Ver no mapa'}</button>
      ${tem ? html`<a class="vs-btn" href=${linkMapa(v)} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>` : ''}</div>
    ${tem ? html`<small class="muted">No mapa: ${comCidade(v)}</small>` : ''}
    ${mapa && tem ? html`<iframe class="vs-mapa" title="Mapa" loading="lazy" referrerpolicy="no-referrer" src=${'https://www.google.com/maps?q=' + encodeURIComponent(comCidade(v)) + '&output=embed'}></iframe>` : ''}
  </div>`;
}
export const LinkMapa = ({ endereco, children }) => String(endereco || '').trim()
  ? html`<a href=${linkMapa(endereco)} target="_blank" rel="noopener noreferrer" title="Abrir no Google Maps" onClick=${(e) => e.stopPropagation()}>${children || endereco}</a>` : null;

/* Botões para escolher a equipe exibida (para quem vê todas as equipes). */
export function BotoesEquipe({ valor, onTroca }) {
  return html`<div class="vs-botoes-eq" role="group" aria-label="Equipe exibida">
    <button type="button" class=${!valor ? 'ativo' : ''} onClick=${() => onTroca('')}>Todas</button>
    ${S.equipes.map((e) => html`<button type="button" class=${valor === e.id ? 'ativo' : ''} style=${'--tag:' + e.cor} onClick=${() => onTroca(e.id)}>${e.nome}</button>`)}
  </div>`;
}

/* Chamada à função do servidor "legislacao" (contas, coleta, Diário Oficial, ruas). */
export async function funcao(body) {
  const { data, error } = await S.sb.functions.invoke('legislacao', { body });
  if (data?.erro) throw new Error(data.erro);
  if (error) {
    let m = ''; try { m = (await error.context?.json?.())?.erro || ''; } catch (e) { /* sem corpo */ }
    throw new Error(m || 'A função do servidor não respondeu. Ela já foi publicada no Supabase?');
  }
  return data;
}
