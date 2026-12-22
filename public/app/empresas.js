/* Aba Empresas: as empresas de Indaial na base aberta do CNPJ (Receita Federal). Todos procuram e abrem a ficha; só o Administrador busca e salva.
   A busca roda no computador dele (empresas-busca.js, em segundo plano) e continua se ele trocar de aba do app. No fim o app mostra o tamanho e pergunta
   se salva no banco (compactado, supabase/empresas.sql) ou em .txt no computador. Durante a busca, o andamento vai para um .txt que a pessoa escolhe:
   se algo parar, a busca continua por ele. O campo "Inserir por arquivo" lê os dois tipos de .txt. Cada aparelho guarda uma cópia e só baixa de novo quando a base muda. */
import { html, useState, useEffect, useMemo, useRef, S, q, toast, confirmar, msgErro, quandoBR, nomePessoa, Janela, LinkMapa, comProgresso } from './base.js?v=9';
import { preparar, procurar, ficha, emTexto, soAtivas, contaAtivas, tamanho, mesBR, TODOS_ARQUIVOS, textoDoAndamento, lerAndamento, baseDoAndamento, conferirBase, MARCA_DADOS } from './empresas-regras.js?v=3';

const LIMITE_BANCO = 500 * 1048576, PARTE = 524288;
const administrador = () => S.perfil?.nivel === 'administrador';
const n = (x) => Number(x).toLocaleString('pt-BR');

/* ---------- compactar e guardar ---------- */
const comprimir = async (base) => new Uint8Array(await new Response(new Blob([JSON.stringify(base)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const abrir = async (bytes) => JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
function base64(b) { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
const deBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

async function gravar(base, bytes, soAs) {
  const versao = crypto.randomUUID(), partes = Math.ceil(bytes.length / PARTE);
  await comProgresso(async ({ signal, texto }) => {
    for (let i = 0; i < partes; i++) {
      if (signal.aborted) throw new Error('Cancelado.');
      texto(`Salvando as empresas… ${i + 1} de ${partes}`);
      await q(S.sb.rpc('empresas_gravar', { p_versao: versao, p_n: i, p_dados: base64(bytes.subarray(i * PARTE, (i + 1) * PARTE)) }));
    }
    await q(S.sb.rpc('empresas_publicar', { p_versao: versao, p_mes: base.mes, p_total: base.itens.length, p_ativas: contaAtivas(base), p_so_ativas: soAs, p_bytes: bytes.length, p_partes: partes }));
  }, 'Salvando as empresas…');
  await copia('readwrite', (s) => s.put({ versao, bytes }, 'atual')).catch(() => {});
}

/* Cópia no aparelho (só dados públicos da Receita), para não gastar o tráfego do Supabase a cada visita. */
function copia(modo, f) {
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

/* ---------- a busca na Receita: fica fora da tela, para continuar em outra aba do app ---------- */
const B = { fase: '', info: null, erro: '', pronto: null, w: null, andamento: null, arquivo: null, semArquivo: '', ouvintes: new Set() };
const mudar = (o) => { Object.assign(B, o); for (const f of B.ouvintes) f(); };
function useBusca() { const [, set] = useState(0); useEffect(() => { const f = () => set((x) => x + 1); B.ouvintes.add(f); return () => B.ouvintes.delete(f); }, []); return B; }
const segurar = (e) => { e.preventDefault(); e.returnValue = ''; };
let relogio = 0, tela = null;
const acordado = async () => { try { if (document.visibilityState === 'visible') tela = await navigator.wakeLock?.request('screen'); } catch (e) { /* o navegador não deixa */ } };
const emUso = () => { try { localStorage.setItem('vs_ultima_atividade', String(Date.now())); } catch (e) { /* sem armazenamento */ } }; // não sai sozinho após 2 horas durante a busca
function parar() {
  B.w?.terminate(); clearInterval(relogio); document.removeEventListener('visibilitychange', acordado);
  tela?.release?.().catch(() => {}); tela = null;
}
const descartar = () => { parar(); removeEventListener('beforeunload', segurar); mudar({ fase: '', info: null, erro: '', pronto: null, w: null, andamento: null, arquivo: null, semArquivo: '' }); };
document.addEventListener('app-leave', descartar);

/* O resultado que ainda espera a resposta fica também neste computador: fechar a página ou sair da conta não joga a busca fora. */
const lembrar = (p) => copia('readwrite', (s) => (p ? s.put({ todas: p.todas.bytes, ativas: p.ativas.bytes }, 'pendente') : s.delete('pendente'))).catch(() => {});
async function retomar() {
  const g = await copia('readonly', (s) => s.get('pendente')).catch(() => null);
  if (!g || B.fase) return;
  const [todas, ativas, uso] = await Promise.all([abrir(g.todas), abrir(g.ativas), usoDoBanco()]);
  if (!B.fase) mudar({ fase: 'pronto', pronto: { todas: { base: todas, bytes: g.todas }, ativas: { base: ativas, bytes: g.ativas }, uso } });
}
const usoDoBanco = () => q(S.sb.rpc('saude_do_app')).then((x) => x.banco).catch(() => null);
const resolver = () => { lembrar(null); descartar(); };

/* ---------- o .txt do andamento ---------- */
const TIPO_TXT = [{ description: 'Texto', accept: { 'text/plain': ['.txt'] } }], podeGravar = !!window.showSaveFilePicker;
const nomeAndamento = 'empresas-indaial-andamento.txt';
let gravacao = Promise.resolve();
/* Regrava o arquivo inteiro a cada parte pronta (são poucos MB): o navegador só troca o arquivo no fim, então ele nunca fica pela metade. */
function gravarAndamento() {
  const arquivo = B.arquivo, andamento = B.andamento; if (!arquivo || !andamento) return;
  gravacao = gravacao.then(async () => {
    if (B.arquivo !== arquivo) return;
    const w = await arquivo.createWritable(); await w.write(textoDoAndamento(andamento)); await w.close();
    if (B.semArquivo && B.arquivo === arquivo) mudar({ semArquivo: '' });
  }).catch((e) => { if (B.arquivo === arquivo) mudar({ semArquivo: 'Não consegui gravar o andamento no arquivo .txt (' + (e.name === 'NotAllowedError' ? 'sem licença' : e.message) + '). A busca continua; tento gravar de novo na próxima parte.' }); });
}
function baixarTexto(partes, nome) {
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(partes, { type: 'text/plain;charset=utf-8' }));
  l.download = nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 60000);
}
const partesProntas = (a) => (a ? Object.keys(a.arquivos).length : 0);

async function mostrarResultado(base) {
  const ativas = soAtivas(base), [bt, ba, uso] = [await comprimir(base), await comprimir(ativas), await usoDoBanco()];
  mudar({ fase: 'pronto', w: null, info: null, pronto: { todas: { base, bytes: bt }, ativas: { base: ativas, bytes: ba }, uso } });
  lembrar(B.pronto);
}

/* Começa do zero (andamento vazio) ou continua: as partes que já estão no andamento não são baixadas de novo. */
function comecar(andamento = null, arquivo = null) {
  descartar();
  const w = new Worker(new URL('./empresas-busca.js?v=3', import.meta.url), { type: 'module' });
  addEventListener('beforeunload', segurar); document.addEventListener('visibilitychange', acordado); acordado(); emUso(); relogio = setInterval(emUso, 60000);
  const falhou = (erro) => { parar(); removeEventListener('beforeunload', segurar); mudar({ fase: 'erro', erro, w: null }); };
  w.onerror = () => falhou('A busca parou por um erro no navegador.');
  w.onmessage = async ({ data: d }) => {
    if (B.w !== w) return;
    if (d.tipo === 'andamento') mudar({ info: d });
    else if (d.tipo === 'mes') { mudar({ andamento: { mes: d.mes, arquivos: {} } }); gravarAndamento(); }
    else if (d.tipo === 'arquivo') { B.andamento.arquivos[d.nome] = { tamanho: d.tamanho, linhas: d.linhas }; mudar({}); gravarAndamento(); }
    else if (d.tipo === 'erro') falhou(d.erro);
    else {
      try {
        const base = baseDoAndamento(B.andamento); await gravacao;
        await mostrarResultado(base); parar(); removeEventListener('beforeunload', segurar);
        toast('Busca terminada: ' + n(base.itens.length) + ' empresas de Indaial. Escolha se quer salvar.');
      } catch (e) { falhou(msgErro(e)); }
    }
  };
  mudar({ fase: 'buscando', w, andamento, arquivo });
  if (andamento) gravarAndamento();
  w.postMessage({ origem: location.origin, andamento });
}

/* Escolher onde gravar. Devolve undefined se a pessoa desistiu e null se o navegador não grava arquivos (Firefox, Safari). */
async function escolherDestino() {
  if (!podeGravar) return null;
  try { return await window.showSaveFilePicker({ suggestedName: nomeAndamento, types: TIPO_TXT }); }
  catch (e) { if (e.name === 'AbortError') return undefined; toast('Não consegui criar o arquivo: ' + e.message); return undefined; }
}
async function continuar() {
  let arquivo = B.arquivo;
  if (arquivo?.requestPermission && (await arquivo.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') arquivo = null;
  if (!arquivo) { arquivo = await escolherDestino(); if (arquivo === undefined) return; }
  comecar(B.andamento, arquivo);
}
/* Lê um .txt daqui: andamento (inteiro ou parado no meio) ou o de leitura, que leva os dados no fim. */
async function abrirArquivo(file, arquivo = null) {
  if (B.fase && B.fase !== 'parada') return;
  try {
    await comProgresso((async () => {
      if (file.size > 300 * 1048576) throw new Error('Este arquivo é grande demais para ser uma lista do Fiscaliza.');
      const t = await file.text(), a = lerAndamento(t);
      if (a && !a.completo) { mudar({ fase: 'parada', andamento: a, arquivo, erro: '' }); return; }
      if (a) { await mostrarResultado(conferirBase(baseDoAndamento(a))); return; }
      const i = t.lastIndexOf(MARCA_DADOS);
      if (i < 0) throw new Error('Este .txt não é uma lista de empresas gerada pelo Fiscaliza.');
      let base; try { base = await abrir(deBase64(t.slice(i + MARCA_DADOS.length).trim())); } catch (e) { throw new Error('Os dados deste arquivo estão incompletos ou foram alterados.'); }
      await mostrarResultado(conferirBase(base));
    })(), 'Lendo o arquivo…');
  } catch (e) { toast(msgErro(e)); }
}
async function escolherArquivo(campo) {
  if (!window.showOpenFilePicker) { campo.click(); return; }
  try { const [h] = await window.showOpenFilePicker({ types: TIPO_TXT }); await abrirArquivo(await h.getFile(), h); }
  catch (e) { if (e.name !== 'AbortError') toast('Não consegui abrir o arquivo: ' + e.message); }
}

function Andamento({ info, andamento, arquivo, semArquivo }) {
  const p = info?.total ? info.baixado / info.total : 0, lido = info ? info.baixado - info.pulado : 0;
  const falta = info?.segundos > 30 && lido > 2e7 ? (info.segundos * (info.total - info.baixado)) / lido / 60 : 0;
  return html`<div class="vs-emp-quadro"><b>Buscando na Receita Federal… ${Math.floor(p * 100)}%</b>
    <progress max="1" value=${p}></progress>
    <p class="muted">${info ? `${tamanho(info.baixado)} de ${tamanho(info.total)} lidos. ${n(info.achadas)} empresas de Indaial achadas.${falta ? ` Faltam cerca de ${falta < 1.5 ? '1 minuto' : Math.round(falta) + ' minutos'}.` : ''}` : 'Vendo qual é o mês mais novo…'}</p>
    ${semArquivo ? html`<p class="red">${semArquivo}</p>` : ''}
    <p class="note">${arquivo ? `O andamento está sendo gravado em "${arquivo.name}": ${partesProntas(andamento)} de ${TODOS_ARQUIVOS.length} partes prontas. Se a busca parar, ela continua por esse arquivo, e só a parte que estava no meio é lida de novo.`
      : 'Este navegador não deixa gravar o andamento sozinho num arquivo. Se a busca parar com erro, aparece o botão para salvar o andamento; se a página fechar, ele se perde. No Chrome ou no Edge ele é gravado sozinho.'} Pode usar as outras abas do Fiscaliza, mas não feche nem recarregue esta página, nem deixe o computador dormir.</p>
    <div class="vs-acoes"><button type="button" onClick=${async () => { if (await confirmar(B.arquivo ? 'Parar a busca? As partes prontas ficam no arquivo .txt, para continuar depois.' : 'Parar a busca? O andamento se perde, a não ser que você o salve na próxima tela.', { ok: 'Parar' })) { parar(); removeEventListener('beforeunload', segurar); mudar({ fase: 'parada', w: null }); } }}>Parar</button></div></div>`;
}

/* Busca parada (erro, botão Parar ou .txt aberto): continuar, guardar o andamento ou desistir. */
function Parada({ b }) {
  const feitas = partesProntas(b.andamento), nova = /busca nova/.test(b.erro);
  return html`<div class="vs-emp-quadro">${b.erro ? html`<p class="red">${b.erro}</p>` : html`<b>Busca parada</b>`}
    ${b.andamento ? html`<p class="muted">Dados da Receita de ${mesBR(b.andamento.mes)}: ${feitas} de ${TODOS_ARQUIVOS.length} partes prontas${b.arquivo ? `, guardadas em "${b.arquivo.name}"` : ''}. Continuar não lê de novo o que já está pronto.</p>` : ''}
    <div class="vs-acoes"><button type="button" onClick=${async () => { if (b.arquivo || !feitas || await confirmar('Fechar sem salvar o andamento? As partes já lidas se perdem.', { ok: 'Fechar' })) descartar(); }}>Fechar</button>
      ${feitas && !b.arquivo ? html`<button type="button" onClick=${() => baixarTexto([textoDoAndamento(b.andamento)], nomeAndamento)}>Salvar o andamento em .txt</button>` : ''}
      ${nova ? '' : html`<button type="button" class="primary" onClick=${continuar}>${feitas ? 'Continuar a busca' : 'Tentar de novo'}</button>`}</div></div>`;
}

function Resultado({ p, meta }) {
  const [quais, setQuais] = useState('todas'), [ocupado, setOcupado] = useState(false);
  const e = p[quais], livre = p.uso == null ? null : LIMITE_BANCO - p.uso + (meta?.bytes || 0), cabe = e.bytes.length <= 30 * 1048576 && (livre == null || e.bytes.length < livre);
  const txt = () => baixarTexto([...emTexto(e.base), '\r\n' + '='.repeat(70) + '\r\n' + MARCA_DADOS, base64(e.bytes), '\r\n'], `empresas-indaial-${e.base.mes}${quais === 'ativas' ? '-ativas' : ''}.txt`);
  const salvar = async () => {
    setOcupado(true);
    try { await gravar(e.base, e.bytes, quais === 'ativas'); resolver(); toast('Empresas salvas no banco.'); dispatchEvent(new Event('vs-mudou')); }
    catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };
  const opcao = (id, nome) => html`<label class="vs-emp-op"><input type="radio" name="quais" checked=${quais === id} onChange=${() => setQuais(id)} /> <span><b>${nome}</b>: ${n(p[id].base.itens.length)} empresas, <b>${tamanho(p[id].bytes.length)}</b> no banco</span></label>`;
  return html`<div class="vs-emp-quadro"><b>Lista pronta. Quer salvar no banco de dados?</b>
    <p class="muted">Dados da Receita de ${mesBR(p.todas.base.mes)}, só de Indaial.</p>
    ${opcao('todas', 'Todas, com as fechadas')}${opcao('ativas', 'Só as ativas')}
    <p class="note">${p.uso == null ? '' : `O banco usa hoje ${tamanho(p.uso)} dos 500 MB do plano grátis. `}${meta ? `Esta base entra no lugar da de ${mesBR(meta.mes)} (${tamanho(meta.bytes)}).` : ''}</p>
    ${cabe ? '' : html`<p class="red">Este tamanho não cabe com folga no banco. Salve só em .txt.</p>`}
    <div class="vs-acoes"><button type="button" disabled=${ocupado} onClick=${async () => { if (await confirmar('Descartar o resultado da busca sem salvar no banco?', { ok: 'Descartar' })) resolver(); }}>Não salvar</button>
      <button type="button" disabled=${ocupado} onClick=${txt}>Salvar em .txt neste computador</button>
      <button type="button" class="primary" disabled=${ocupado || !cabe} onClick=${salvar}>${ocupado ? 'Salvando…' : 'Salvar no banco'}</button></div></div>`;
}

function Ficha({ r, codigos, onFechar }) {
  return html`<${Janela} titulo=${r.nome} larga onFechar=${onFechar}>
    ${ficha(r.item, codigos).map(([g, l]) => html`<section class="vs-emp-ficha"><h4>${g}</h4><dl>${l.map(([k, v]) => html`<div><dt>${k}</dt><dd>${k === 'Endereço' ? html`<${LinkMapa} endereco=${v} />` : v}</dd></div>`)}</dl></section>`)}
  <//>`;
}

export function Empresas() {
  const b = useBusca();
  const [st, setSt] = useState({ carregando: true }), [busca, setBusca] = useState(''), [sit, setSit] = useState('ativas'), [limite, setLimite] = useState(100), [aberta, setAberta] = useState(null), campo = useRef(null);
  useEffect(() => {
    let vivo = true;
    const f = () => carregar().then((d) => vivo && setSt((a) => (a.meta && a.meta.versao === d.meta?.versao ? a : { ...d, lista: d.base ? preparar(d.base) : [] })), (e) => vivo && setSt((a) => ({ ...a, carregando: false, erro: msgErro(e) })));
    f(); if (administrador()) retomar().catch(() => {}); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); };
  }, []);
  const achadas = useMemo(() => procurar(st.lista || [], busca, sit), [st.lista, busca, sit]);
  const m = st.meta;
  const apagar = async () => {
    if (!(await confirmar('Apagar do banco a lista de empresas de Indaial? Para ter de novo, será preciso repetir a busca na Receita.', { ok: 'Apagar', danger: true }))) return;
    try { await q(S.sb.rpc('empresas_apagar')); await copia('readwrite', (s) => s.clear()).catch(() => {}); toast('Lista apagada do banco.'); dispatchEvent(new Event('vs-mudou')); } catch (e) { toast(msgErro(e)); }
  };
  const comecarBusca = async () => {
    if (await confirmar('Buscar as empresas de Indaial na Receita Federal? Este computador vai ler cerca de 8 GB pela internet, o que pode levar de meia hora a algumas horas. ' + (podeGravar ? 'Na próxima janela, escolha onde guardar o .txt do andamento: se algo parar, a busca continua por ele. ' : '') + 'Nada vai para o banco sem você confirmar no fim. Evite fazer isso pela internet do celular.', { ok: 'Buscar' })) {
      const arquivo = await escolherDestino(); if (arquivo !== undefined) comecar(null, arquivo);
    }
  };
  return html`<div class="panel vs-emp">
    <div class="vs-cab"><div><h2>Empresas de Indaial</h2><p class="note">${m ? `${n(m.total)} empresas${m.so_ativas ? ' ativas' : ` (${n(m.ativas)} ativas)`}, dados da Receita Federal de ${mesBR(m.mes)}. Salvo por ${nomePessoa(m.criado_por)}, ${quandoBR(m.criado_em)}, ocupando ${tamanho(m.bytes)} no banco.` : 'Dados abertos do CNPJ, da Receita Federal.'}</p></div>
      ${administrador() && !b.fase ? html`<div class="vs-acoes">${m ? html`<button type="button" class="danger-btn" onClick=${apagar}>Apagar do banco</button>` : ''}
        <button type="button" class="primary vs-emp-buscar" onClick=${comecarBusca}>${m ? 'Buscar de novo na Receita' : 'Buscar na Receita'}</button></div>` : ''}</div>
    ${administrador() && !b.fase ? html`<div class="vs-emp-arquivo"><span><b>Inserir por arquivo</b> <small class="muted">O .txt do andamento de uma busca, para continuar, ou o .txt de uma lista pronta.</small></span>
      <button type="button" onClick=${() => escolherArquivo(campo.current)}>Escolher arquivo .txt</button>
      <input ref=${campo} type="file" accept=".txt,text/plain" hidden onChange=${(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) abrirArquivo(f); }} /></div>` : ''}
    ${b.fase === 'buscando' ? html`<${Andamento} ...${b} />` : b.fase === 'pronto' ? html`<${Resultado} p=${b.pronto} meta=${m} />` : b.fase === 'erro' || b.fase === 'parada' ? html`<${Parada} b=${b} />` : ''}
    ${st.erro ? html`<p class="red">${st.erro}</p>` : st.carregando ? html`<p class="vs-vazio">Carregando…</p>` : !st.base ? html`<p class="vs-vazio">${administrador() ? 'Ainda não há empresas salvas. Clique em "Buscar na Receita".' : 'Ainda não há empresas salvas. O Administrador precisa fazer a busca.'}</p>` : html`
      <div class="vs-ruas-busca"><input type="search" placeholder="Nome, CNPJ, rua, bairro, atividade, sócio…" aria-label="Procurar empresa" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(100); }} />
        ${m?.so_ativas ? '' : html`<select aria-label="Situação" value=${sit} onChange=${(e) => { setSit(e.target.value); setLimite(100); }}><option value="ativas">Só ativas</option><option value="outras">Fechadas e outras</option><option value="">Todas</option></select>`}
        <small class="muted">${n(achadas.length)} encontrada(s)</small></div>
      ${achadas.length ? html`<div class="scroll" style="max-height:none"><table class="vs-tab vs-emp-tab"><thead><tr><th>Empresa</th><th>CNPJ</th><th>Atividade principal</th><th>Endereço</th><th>Situação</th></tr></thead>
        <tbody>${achadas.slice(0, limite).map((r) => html`<tr key=${r.id} tabindex="0" onClick=${() => setAberta(r)} onKeyDown=${(e) => { if (e.key === 'Enter') setAberta(r); }}>
          <td><b>${r.nome}</b>${r.razao && r.razao !== r.nome ? html`<br /><small class="muted">${r.razao}</small>` : ''}</td><td class="nb">${r.cnpj}</td><td>${r.atividade}</td><td>${r.endereco}${r.bairro ? html`<br /><small class="muted">${r.bairro}</small>` : ''}</td>
          <td class=${r.ativa ? 'green' : 'red'}>${r.situacao}</td></tr>`)}</tbody></table></div>` : html`<p class="vs-vazio">Nada com essa busca.</p>`}
      ${achadas.length > limite ? html`<p class="vs-mais"><button type="button" onClick=${() => setLimite(limite + 100)}>Mostrar mais 100</button></p>` : ''}`}
    ${aberta ? html`<${Ficha} r=${aberta} codigos=${st.base.codigos} onFechar=${() => setAberta(null)} />` : ''}
  </div>`;
}
