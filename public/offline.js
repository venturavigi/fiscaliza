/* Uso sem internet, só no aplicativo do celular (carregado depois do progresso.js e antes do shell.js).
   - Guarda no aparelho uma cópia do que o app lê: legislação inteira, arquivos, Agenda, Retornos, Colinhas, informes, post-its,
     mensagens, equipes, ruas. Um banco (IndexedDB) por conta, apagado ao sair.
   - Fica entre o app e o Supabase (window.fetch): com internet, tudo passa direto; sem internet, a resposta sai da cópia.
   - Agenda e Retornos também podem ser incluídos, mudados e apagados sem internet: entram numa fila e são enviados quando ela volta.
     Se outra pessoa mudou o mesmo campo nesse meio tempo, nada é sobrescrito: a pessoa escolhe em "Uso sem internet" (offline-tela.js).
   No navegador do computador nada disso liga: num computador de uso comum não fica cópia dos dados.
   As contas ficam em app/offline-regras.js. */
(function () {
'use strict';
const base = (window.APP_CONFIG || {}).supabaseUrl || '';
const instalado = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || document.referrer.startsWith('android-app://');
let noApp = instalado;
try { if (instalado) sessionStorage.setItem('vs_no_app', '1'); else noApp = sessionStorage.getItem('vs_no_app') === '1'; } catch (e) { /* sem armazenamento */ }
if (noApp) document.documentElement.classList.add('no-app');

const REGRAS = import('/app/offline-regras.js?v=2cc84566');
REGRAS.catch(() => {});
const ESPERA_REDE = 9000, CADA = 5 * 60000;
/* Tabelas guardadas inteiras (as grandes, com texto, têm cuidado próprio em copiarTudo). */
const TABELAS = ['perfis', 'equipes', 'configuracoes', 'retornos', 'sinonimos', 'areas', 'arquivo_pastas', 'colinhas', 'feriados_excecoes', 'enderecos', 'endereco_numeros', 'bairros', 'ruas_ceps',
  'informes', 'informe_reacoes', 'postits', 'mensagens', 'mensagem_leituras', 'informes_ocultos', 'sobreaviso'];
const GUARDADAS = new Set([...TABELAS, 'agendamentos', 'normas', 'norma_dispositivos', 'arquivos']);
const GRAVAVEIS = new Set(['agendamentos', 'retornos']);
const direto = window.fetch.bind(window); // já com a barra de progresso
const calado = window.VS_FETCH_DIRETO || direto; // sem a barra, para o trabalho de fundo

/* ---------------- banco do aparelho ---------------- */
let uid = '';
let conexao = null;
const pedir = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function abrir() {
  if (!uid) return Promise.reject(new Error('sem conta'));
  if (!conexao) {
    const r = indexedDB.open('fiscaliza-offline-' + uid, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('tabelas'); r.result.createObjectStore('blobs'); r.result.createObjectStore('fila', { keyPath: 'n', autoIncrement: true }); };
    conexao = pedir(r).then((db) => { db.onversionchange = () => { db.close(); conexao = null; }; return db; }, (e) => { conexao = null; throw e; });
  }
  return conexao;
}
async function bd(loja, acao, ...args) {
  const db = await abrir();
  const tx = db.transaction(loja, /^get|^count/.test(acao) ? 'readonly' : 'readwrite');
  const r = await pedir(tx.objectStore(loja)[acao](...args));
  if (tx.mode === 'readwrite') await new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); if (tx.error) no(tx.error); });
  return r;
}
const tabela = async (t) => (await bd('tabelas', 'get', t)) || null;
const fila = () => bd('fila', 'getAll');

/* ---------------- tem internet? ---------------- */
let rede = navigator.onLine, conferida = 0;
const mudou = () => dispatchEvent(new Event('vs-offline-mudou'));
function marcarRede(tem) {
  conferida = Date.now(); if (rede === tem) return;
  rede = tem; mudou();
  dispatchEvent(new Event('vs-mudou')); // as telas abertas leem de novo (da cópia ou do banco)
  if (tem) sincronizar().catch(() => {});
}
/* Pergunta curta ao servidor: o aparelho pode dizer que tem rede e ela não funcionar (sinal fraco, Wi-Fi sem internet). */
let pergunta = null;
function conferirRede(ms = 4000) {
  if (!navigator.onLine) { marcarRede(false); return Promise.resolve(false); }
  pergunta = pergunta || (async () => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try { await calado(base + '/auth/v1/health', { signal: c.signal, cache: 'no-store', headers: { apikey: (window.APP_CONFIG || {}).supabaseKey } }); marcarRede(true); return true; }
    catch (e) { marcarRede(false); return false; } finally { clearTimeout(t); pergunta = null; }
  })();
  return pergunta;
}

/* ---------------- respostas saídas da cópia ---------------- */
const responder = (corpo, status = 200, cab = {}) => new Response(status === 204 || corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...cab } });
const semRede = (o) => { const m = o || 'Sem internet. Isto só funciona com conexão.'; return responder({ message: m, erro: m, code: 'SEM_REDE' }, 503); };

async function linhasDe(t) {
  const R = await REGRAS;
  const ls = await tabela(t); if (!ls) return null;
  if (!GRAVAVEIS.has(t)) return ls;
  return R.aplicarFila(t, ls, await fila(), { diasExtra: await diasExtra() });
}
async function diasExtra() { const c = ((await tabela('configuracoes')) || []).find((x) => x.chave === 'retorno_dias_extra'); return c ? Number(c.valor) : 1; }

async function lerDaCopia(t, url, op, cab) {
  const R = await REGRAS, ls = await linhasDe(t);
  if (!ls) return semRede('Sem internet, e esta parte ainda não foi guardada no aparelho.');
  const { linhas, total } = R.consultar(ls, url.searchParams);
  const faixa = { 'content-range': (linhas.length ? '0-' + (linhas.length - 1) : '*') + '/' + total };
  if (op.metodo === 'HEAD') return new Response(null, { status: 200, headers: faixa });
  if (/pgrst\.object/.test(cab.get('accept') || '')) return linhas.length === 1 ? responder(linhas[0]) : responder({ code: 'PGRST116', message: 'Registro não encontrado na cópia do aparelho.' }, 406);
  return responder(linhas, 200, faixa);
}
const nomeDoItem = (r) => r?.titulo || r?.estabelecimento || '';
async function gravarNaFila(t, url, op, cab) {
  const R = await REGRAS, quando = new Date().toISOString();
  const todas = await linhasDe(t); if (!todas) return semRede('Sem internet, e esta parte ainda não foi guardada no aparelho.');
  const corpo = op.corpo ? JSON.parse(op.corpo) : null;
  let mexidas = [];
  if (op.metodo === 'POST') {
    for (const d of Array.isArray(corpo) ? corpo : [corpo]) {
      const id = d.id || crypto.randomUUID(), { id: _, ...dados } = d;
      await bd('fila', 'add', { tabela: t, tipo: 'incluir', id, dados, quem: uid, quando, resumo: nomeDoItem(d) }); mexidas.push(id);
    }
  } else {
    const alvo = todas.filter(R.filtroDe(url.searchParams));
    for (const r of alvo) {
      if (op.metodo === 'DELETE') await bd('fila', 'add', { tabela: t, tipo: 'apagar', id: r.id, base: baseDe(t, r), quem: uid, quando, resumo: nomeDoItem(r) });
      else {
        const dados = R.camposMudados(r, corpo); if (!Object.keys(dados).length) continue;
        await bd('fila', 'add', { tabela: t, tipo: 'mudar', id: r.id, dados, base: R.partes(r, Object.keys(dados)), quem: uid, quando, resumo: nomeDoItem({ ...r, ...dados }) });
      }
    }
    mexidas = alvo.map((r) => r.id);
  }
  mudou();
  window.CA_TOAST && setTimeout(() => window.CA_TOAST('Guardado no aparelho. Vai ser enviado quando a internet voltar.'), 50);
  if (!/return=representation/.test(cab.get('prefer') || '')) return responder(undefined, op.metodo === 'POST' ? 201 : 204);
  const agora = (await linhasDe(t)).filter((r) => mexidas.includes(r.id));
  return responder(/pgrst\.object/.test(cab.get('accept') || '') ? agora[0] : agora, op.metodo === 'POST' ? 201 : 200);
}
/* Ao apagar, guarda como o item estava, para perceber se alguém mexeu nele antes do envio. */
const CAMPOS = { agendamentos: ['titulo', 'dia', 'hora', 'duracao_min', 'equipes', 'endereco', 'observacao'],
  retornos: ['estabelecimento', 'endereco', 'data_vistoria', 'dias_retorno', 'concluido_em', 'observacao', 'em_contato'] };
const baseDe = (t, r) => Object.fromEntries(CAMPOS[t].map((k) => [k, r[k] ?? null]));

async function funcaoDaCopia(nome, op) {
  const R = await REGRAS, a = op.corpo ? JSON.parse(op.corpo) : {};
  if (nome === 'termos_da_busca') return responder(R.termosDaBusca(a.q, (await tabela('sinonimos')) || []));
  if (nome === 'buscar_normas') return responder(R.buscarNormas(a, { normas: (await tabela('normas')) || [], dispositivos: (await tabela('norma_dispositivos')) || [], sinonimos: (await tabela('sinonimos')) || [] }));
  if (nome === 'buscar_arquivos') return responder(R.buscarArquivos(a, (await tabela('arquivos')) || []));
  return semRede();
}
async function daCopia(url, op, cab) {
  const cam = url.pathname, rpc = /\/rest\/v1\/rpc\/(\w+)/.exec(cam), tab = /\/rest\/v1\/(\w+)/.exec(cam);
  if (rpc) return funcaoDaCopia(rpc[1], op);
  if (tab) {
    const t = tab[1];
    if (op.metodo === 'GET' || op.metodo === 'HEAD') return GUARDADAS.has(t) ? lerDaCopia(t, url, op, cab) : semRede('Sem internet. Esta parte só funciona com conexão.');
    if (GRAVAVEIS.has(t)) return gravarNaFila(t, url, op, cab);
    return semRede('Sem internet. Fora da rede dá para incluir e mudar só a Agenda e os Retornos.');
  }
  const arq = op.metodo === 'GET' && /\/storage\/v1\/object\/(?:authenticated\/)?arquivos\/(.+)$/.exec(cam);
  if (arq) { const b = await bd('blobs', 'get', decodeURIComponent(arq[1])); if (b) return new Response(b, { status: 200, headers: { 'content-type': b.type || 'application/octet-stream' } }); }
  return semRede();
}

/* ---------------- entre o app e o Supabase ---------------- */
const falhaDeRede = (e) => e instanceof TypeError || e?.name === 'TempoEsgotado';
/* Pedido de leitura com prazo: com sinal fraco, depois de alguns segundos responde pela cópia. */
function comPrazo(entrada, op, ms) {
  if (!ms) return direto(entrada, op);
  const c = new AbortController(); let venceu = false;
  const t = setTimeout(() => { venceu = true; c.abort(); }, ms);
  if (op?.signal) { if (op.signal.aborted) c.abort(); else op.signal.addEventListener('abort', () => c.abort(), { once: true }); }
  return direto(entrada, { ...op, signal: c.signal }).catch((e) => { if (venceu) { const x = new Error('Sem resposta'); x.name = 'TempoEsgotado'; throw x; } throw e; }).finally(() => clearTimeout(t));
}
async function atender(entrada, op, url) {
  const metodo = String(op?.method || 'GET').toUpperCase(), cab = new Headers(op?.headers || {});
  const p = { metodo, corpo: typeof op?.body === 'string' ? op.body : '' };
  const t = (/\/rest\/v1\/(\w+)/.exec(url.pathname) || [])[1], gravavel = GRAVAVEIS.has(t), leitura = metodo === 'GET' || metodo === 'HEAD';
  if (!rede && Date.now() - conferida > 20000) conferirRede(); // tenta de novo por trás, sem segurar a tela
  if (!rede) return daCopia(url, p, cab);
  if (gravavel) await enviarFila().catch(() => {}); // primeiro sai o que estava esperando
  if (!rede) return daCopia(url, p, cab);
  // O número do registro novo nasce no aparelho: se a rede cair no meio do envio, repetir não cria dois.
  if (gravavel && metodo === 'POST' && p.corpo) {
    const d = JSON.parse(p.corpo), por = (x) => ({ ...x, id: x.id || crypto.randomUUID() });
    p.corpo = JSON.stringify(Array.isArray(d) ? d.map(por) : por(d)); op = { ...op, body: p.corpo };
    if (Array.isArray(d)) { url.searchParams.delete('columns'); entrada = url.href; }
  }
  try {
    const r = await comPrazo(entrada, op, leitura && GUARDADAS.has(t) ? ESPERA_REDE : 0);
    if (rede === false) marcarRede(true);
    if (!leitura && GUARDADAS.has(t) && r.ok) copiarEmBreve(t);
    if (/\/rpc\/concluir_retorno$/.test(url.pathname) && r.ok) copiarEmBreve('retornos');
    return r;
  } catch (e) {
    if (!falhaDeRede(e) || op?.signal?.aborted) throw e;
    marcarRede(false);
    return daCopia(url, p, cab);
  }
}
if (noApp && base) {
  window.fetch = function (entrada, op) {
    const s = typeof entrada === 'string' ? entrada : entrada?.url || String(entrada);
    if (!uid || !s.startsWith(base) || !/\/(rest|storage|functions)\/v1\//.test(s) || typeof entrada === 'object' && !(entrada instanceof URL)) return direto(entrada, op);
    return atender(entrada, op, new URL(s));
  };
}

/* ---------------- entrar sem internet ----------------
   A chave de acesso vale 1 hora e é trocada pela internet. Fora da rede, a sessão guardada é lida como ainda válida, só na leitura:
   ela não serve para o servidor, só deixa o app abrir com a cópia do aparelho. Com a rede de volta, a troca acontece normalmente. */
const guardaSessao = {
  async getItem(k) {
    const v = localStorage.getItem(k); if (!v || !/auth-token$/.test(k)) return v;
    let s; try { s = JSON.parse(v); } catch (e) { return v; }
    if (!s?.expires_at || s.expires_at * 1000 - Date.now() > 120000) return v;
    if (rede && Date.now() - conferida < 15000) return v;
    if (await conferirRede()) return v;
    return JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) + 3600 });
  },
  setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k),
};

/* ---------------- enviar o que foi feito sem internet ---------------- */
const sb = () => window.APP_SB;
/* A mesma trava vale para duas janelas do app abertas. */
const trava = (nome, f) => (navigator.locks ? navigator.locks.request('fiscaliza-' + nome + '-' + uid, f) : f());
let enviando = null;
async function pedirAoBanco(metodo, caminho, corpo) {
  const { data } = await sb().auth.getSession(); if (!data?.session) throw Object.assign(new Error('Entre de novo para enviar.'), { semSessao: true });
  const c = new AbortController(), tm = setTimeout(() => c.abort(), 30000);
  let r;
  try {
    r = await calado(base + '/rest/v1/' + caminho, { method: metodo, signal: c.signal, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { apikey: window.APP_CONFIG.supabaseKey, authorization: 'Bearer ' + data.session.access_token, 'content-type': 'application/json', prefer: 'return=representation' } });
  } catch (e) { marcarRede(false); throw Object.assign(new Error('sem rede'), { semRede: true }); } finally { clearTimeout(tm); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(j?.message || 'Erro ' + r.status), { codigo: j?.code, depois: r.status === 401 || r.status === 429 || r.status >= 500 });
  return j || [];
}
async function enviarUm(o, R) {
  const alvo = o.tabela + '?id=eq.' + o.id;
  if (o.tipo === 'incluir') {
    try { return (await pedirAoBanco('POST', o.tabela, { ...o.dados, id: o.id }))[0]; }
    catch (e) { if (e.codigo !== '23505') throw e; } // já tinha chegado antes de a rede cair
    return (await pedirAoBanco('GET', alvo))[0];
  }
  const [atual] = await pedirAoBanco('GET', alvo);
  if (!atual) { if (o.tipo === 'apagar') return null; throw Object.assign(new Error('Outra pessoa apagou este registro.'), { problema: 'apagado' }); }
  if (!o.forcar) {
    const campos = R.conflitos(o, atual);
    if (campos.length) throw Object.assign(new Error('Outra pessoa mudou isto enquanto você estava sem internet.'), { problema: 'conflito', campos, noBanco: R.partes(atual, campos), por: atual.atualizado_por });
  }
  const r = await pedirAoBanco(o.tipo === 'apagar' ? 'DELETE' : 'PATCH', alvo, o.tipo === 'apagar' ? null : o.dados);
  if (!r.length) throw new Error('Sem permissão para isso.');
  return o.tipo === 'apagar' ? null : r[0];
}
/* O que acabou de ser enviado entra na cópia antes de sair da fila: se a rede cair logo depois, continua na tela. */
async function porNaCopia(o, linha) {
  const ls = ((await tabela(o.tabela)) || []).filter((r) => r.id !== o.id);
  await bd('tabelas', 'put', linha ? [...ls, linha] : ls, o.tabela);
}
/* Envia na ordem em que foi feito. Um registro com problema espera a pessoa decidir e segura só o que depende dele. */
function enviarFila() {
  if (!uid || !rede || !sb()) return Promise.resolve();
  if (enviando) return enviando;
  enviando = (async () => {
    if (!(await fila()).some((o) => !o.erro)) return;
    const R = await REGRAS;
    await trava('fila', async () => {
      const parados = new Set(), mexidas = new Set(); let enviados = 0, problemas = 0;
      for (const o of await fila()) {
        const k = o.tabela + o.id;
        if (o.erro || parados.has(k)) { parados.add(k); continue; }
        try { await porNaCopia(o, await enviarUm(o, R)); await bd('fila', 'delete', o.n); enviados++; mexidas.add(o.tabela); }
        catch (e) {
          if (e.semRede || e.semSessao || e.depois) break; // tenta de novo mais tarde
          await bd('fila', 'put', { ...o, erro: e.message, problema: e.problema || 'recusado', campos: e.campos, noBanco: e.noBanco, por: e.por }); parados.add(k); problemas++;
        }
      }
      for (const t of mexidas) copiarEmBreve(t);
      if (enviados) window.CA_TOAST?.(enviados === 1 ? 'O que você fez sem internet foi enviado.' : enviados + ' alterações feitas sem internet foram enviadas.');
      if (problemas) window.CA_TOAST?.('Uma alteração feita sem internet precisa da sua decisão. Toque no aviso do alto.');
      if (enviados || problemas) { mudou(); setTimeout(() => { dispatchEvent(new Event('vs-mudou')); dispatchEvent(new Event('vs-retornos-mudou')); }, 0); }
    });
  })().finally(() => { enviando = null; });
  return enviando;
}
/* Decisão da pessoa: 'minha' (vale o que ela escreveu), 'deles' (descarta), 'tentar' (de novo). */
async function decidir(n, oque) {
  const f = await fila(), o = f.find((x) => x.n === n); if (!o) return;
  if (oque === 'deles') {
    // Desistir de uma inclusão leva junto o que foi feito depois nela.
    for (const x of f) if (x.n === n || (o.tipo === 'incluir' && x.id === o.id)) await bd('fila', 'delete', x.n);
  } else {
    const { erro, problema, campos, noBanco, por, ...x } = o;
    await bd('fila', 'put', { ...x, forcar: oque === 'minha' || x.forcar });
  }
  mudou(); dispatchEvent(new Event('vs-mudou')); await enviarFila();
}

/* ---------------- cópia no aparelho ---------------- */
async function tudoDe(t, cols = '*', monta = (x) => x, ordem = 'id') {
  const out = [], pag = cols.includes('texto') ? 200 : 1000;
  for (let i = 0; ; i += pag) {
    const { data, error } = await monta(sb().from(t).select(cols)).order(ordem).range(i, i + pag - 1);
    if (error) throw error;
    out.push(...data); if (data.length < pag) return out;
  }
}
const CHAVES = { configuracoes: 'chave', arquivo_pastas: 'nome', areas: 'nome', feriados_excecoes: 'dia', informes_ocultos: 'chave', informe_reacoes: 'informe_id', mensagem_leituras: 'mensagem_id', sobreaviso: 'mes' };
const COL_NORMA = 'id,tipo,numero,ano,data,esfera,orgao,ementa,situacao,url,assuntos,fonte,texto_hash,criado_por,criado_em,atualizado_por,atualizado_em,area';
const COL_ARQ = 'id,nome,pasta,caminho,tamanho,tipo,criado_por,criado_em,atualizado_por,atualizado_em,area,tipo_doc,titulo,norma_id,aba,descricao';
/* As tabelas da aba Ruas só mudam quando o Administrador busca de novo as ruas ou os CEPs, e o que muda ganha data nova: a mesma quantidade e a
   data mais nova já no aparelho querem dizer que nada mudou, e a tabela não é baixada. O desenho das ruas e dos bairros (geometria), que nenhuma
   tela usa, fica de fora. */
const RUAS = {
  enderecos: 'id,logradouro,bairro,cidade,bairros,tipo,ref,rodovia,extensao_m,osm_ids,atualizado_em',
  endereco_numeros: '*', ruas_ceps: '*',
  bairros: 'id,osm_id,nome,tipo,limites,area_km2,lat,lon,ruas,atualizado_em',
};
async function ruasIguais(t) {
  const aqui = await tabela(t); if (!aqui?.length) return false;
  const { data, count, error } = await sb().from(t).select('atualizado_em', { count: 'exact' }).order('atualizado_em', { ascending: false }).limit(1);
  if (error) throw error;
  return count === aqui.length && aqui.some((r) => r.atualizado_em === data[0]?.atualizado_em);
}
async function copiar(t) {
  let ls;
  if (RUAS[t] && await ruasIguais(t)) return;
  if (t === 'agendamentos') { const d = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10); ls = await tudoDe(t, '*', (x) => x.gte('dia', d)); }
  else ls = await tudoDe(t, RUAS[t] || '*', (x) => x, CHAVES[t] || 'id');
  await bd('tabelas', 'put', ls, t);
}
/* Normas e arquivos: baixa de novo só o texto do que é novo ou mudou. */
async function copiarNormas() {
  const antes = new Map(((await tabela('normas')) || []).map((n) => [n.id, n])), ds = (await tabela('norma_dispositivos')) || [];
  const normas = await tudoDe('normas', COL_NORMA), com = new Set(ds.map((d) => d.norma_id));
  const novas = new Set(normas.filter((n) => !com.has(n.id) || antes.get(n.id)?.atualizado_em !== n.atualizado_em).map((n) => n.id)), ids = new Set(normas.map((n) => n.id));
  const out = ds.filter((d) => ids.has(d.norma_id) && !novas.has(d.norma_id)), lista = [...novas];
  for (let i = 0; i < lista.length; i += 10) out.push(...await tudoDe('norma_dispositivos', 'id,norma_id,ordem,tipo,rotulo,texto,revogado', (x) => x.in('norma_id', lista.slice(i, i + 10))));
  await bd('tabelas', 'put', out, 'norma_dispositivos'); await bd('tabelas', 'put', normas, 'normas');
}
async function copiarArquivos() {
  const antes = new Map(((await tabela('arquivos')) || []).map((a) => [a.id, a])), lista = await tudoDe('arquivos', COL_ARQ);
  const mudados = lista.filter((a) => antes.get(a.id)?.atualizado_em !== a.atualizado_em), textos = new Map();
  for (let i = 0; i < mudados.length; i += 10) for (const x of await tudoDe('arquivos', 'id,texto', (y) => y.in('id', mudados.slice(i, i + 10).map((a) => a.id)))) textos.set(x.id, x.texto);
  await bd('tabelas', 'put', lista.map((a) => ({ ...a, texto: textos.has(a.id) ? textos.get(a.id) : antes.get(a.id)?.texto || '' })), 'arquivos');
  const tem = new Set(await bd('blobs', 'getAllKeys')), quer = new Set(lista.map((a) => a.caminho));
  for (const k of tem) if (!quer.has(k)) await bd('blobs', 'delete', k);
  let faltou = 0;
  for (const a of lista) if (!tem.has(a.caminho)) {
    try { const { data, error } = await sb().storage.from('arquivos').download(a.caminho); if (error) throw error; await bd('blobs', 'put', data, a.caminho); }
    catch (e) { faltou++; if (!rede) throw e; }
  }
  return faltou;
}
let copiando = null, estado = '';
function copiarTudo() {
  if (!uid || !rede || !sb()) return Promise.resolve(false);
  if (copiando) return copiando;
  const de = uid;
  copiando = trava('copia', async () => {
    estado = 'baixando'; mudou(); let faltou = 0;
    try {
      const { data } = await sb().from('perfis').select('nivel,ativo').eq('id', uid).maybeSingle();
      if (!data || data.nivel === 'pendente' || !data.ativo) return false; // conta não liberada não guarda nada
      const passos = [...TABELAS.map((t) => () => copiar(t)), () => copiar('agendamentos'), copiarNormas, copiarArquivos];
      for (const f of passos) { if (!rede || uid !== de) return false; try { faltou += (await f()) || 0; } catch (e) { faltou++; console.warn('Cópia do aparelho', e); } }
      if (!rede || uid !== de) return false;
      await bd('tabelas', 'put', { quando: Date.now(), faltou }, '_copia');
      navigator.storage?.persist?.().catch(() => {}); // pede ao Android para não apagar a cópia quando faltar espaço
      return true;
    } finally { estado = ''; mudou(); }
  }).finally(() => { copiando = null; });
  return copiando;
}
const emBreve = new Map();
function copiarEmBreve(t) {
  clearTimeout(emBreve.get(t));
  emBreve.set(t, setTimeout(() => (t === 'normas' || t === 'norma_dispositivos' ? copiarNormas() : t === 'arquivos' ? copiarArquivos() : copiar(t)).catch(() => {}), 2500));
}
let ultima = 0;
async function sincronizar(forcar) {
  if (!noApp || !uid) return false;
  await enviarFila();
  if (!forcar && Date.now() - ultima < 60000) return true;
  const ok = await copiarTudo(); if (ok) ultima = Date.now();
  return ok;
}

/* ---------------- para o resto do app ---------------- */
window.VS_OFFLINE = {
  noApp, rede: () => rede, guardaSessao: noApp ? guardaSessao : undefined,
  conferirRede, sincronizar, decidir, fila: () => (noApp && uid ? fila() : Promise.resolve([])),
  /* Arquivo guardado no aparelho (para abrir ou baixar sem internet), ou null. */
  arquivo: (caminho) => (noApp && uid ? bd('blobs', 'get', caminho).catch(() => null) : Promise.resolve(null)),
  async situacao() {
    if (!noApp || !uid) return null;
    const [c, f, n, a, b] = await Promise.all([tabela('_copia'), fila(), tabela('normas'), tabela('arquivos'), bd('blobs', 'count')]);
    return { rede, baixando: estado === 'baixando', quando: c?.quando || 0, faltou: c?.faltou || 0, fila: f, normas: n?.length || 0, arquivos: a?.length || 0, baixados: b };
  },
  entrar(id) {
    if (!noApp) return; uid = id; conexao = null; ultima = 0;
    setTimeout(() => sincronizar().catch(() => {}), 1500); mudou();
  },
  /* Ao sair, a cópia sai do aparelho (quem chama já avisou se havia algo por enviar). */
  async sair() {
    if (!noApp || !uid) return;
    const nome = 'fiscaliza-offline-' + uid; try { (await conexao)?.close(); } catch (e) { /* já fechado */ }
    conexao = null; uid = ''; for (const t of emBreve.values()) clearTimeout(t);
    await new Promise((ok) => { const r = indexedDB.deleteDatabase(nome); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  },
};
if (noApp) {
  addEventListener('online', () => conferirRede());
  addEventListener('offline', () => marcarRede(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferirRede().then((ok) => ok && sincronizar()).catch(() => {}); });
  setInterval(() => { if (document.visibilityState === 'visible') conferirRede().then((ok) => ok && sincronizar(false)).catch(() => {}); }, CADA);
  setInterval(() => { if (!rede && uid && document.visibilityState === 'visible') conferirRede(); }, 30000);
}

/* ---------------- os arquivos do próprio app ----------------
   O sw.js guarda as telas para o app abrir sem internet. Depois de abrir, a página diz a ele o que usou e o que carrega só quando precisa. */
if (noApp && 'serviceWorker' in navigator) {
  const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  addEventListener('load', () => setTimeout(async () => {
    try {
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      await window.VS_TELAS; // main.js: todas as telas
      const usados = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => (u.startsWith(location.origin) || u.startsWith('https://cdn.jsdelivr.net/')) && !/\/sw\.js|\.apk/.test(u));
      const extras = ['/', '/vendor/pdf-lib.min.js?v=0f9a5cad', CDN + 'pdf.min.mjs', CDN + 'pdf.worker.min.mjs', '/marca/logo.png', '/marca/logo-escuro.png', '/marca/padrao.svg'].map((u) => new URL(u, location.origin).href);
      reg.active.postMessage({ guardar: [...new Set([...usados, ...extras])] });
    } catch (e) { console.warn('App sem internet', e); }
  }, 3000));
}
})();
