/* Carregado antes do shell.js, para que o cliente do Supabase já use o fetch observado. */
(function () {
/* Barra de progresso animada no canto inferior da tela: aparece quando um envio, uma gravação, uma busca
   no servidor ou um trabalho do próprio navegador (ler um PDF, gerar um documento) passa de meio segundo.
   Diz o que está fazendo (baixando ou enviando qual arquivo, carregando qual parte do app) e tem "Cancelar". */
const ESPERA = 450; // abaixo disso nada aparece (evita piscar em ações rápidas)
const ativos = new Map(); // id -> { texto, cancelar }
let seq = 0, caixa = null, rotulo = null, botao = null, timer = null;

function montar() {
  if (caixa || !document.body) return !!caixa;
  caixa = document.createElement('div');
  caixa.className = 'vs-progresso';
  caixa.setAttribute('role', 'status');
  caixa.setAttribute('aria-live', 'polite');
  caixa.innerHTML = '<div class="vs-progresso-linha"><span class="vs-progresso-txt"></span><button type="button" class="vs-progresso-cancelar">Cancelar</button></div><span class="vs-progresso-barra"><i></i></span>';
  rotulo = caixa.querySelector('.vs-progresso-txt');
  botao = caixa.querySelector('.vs-progresso-cancelar');
  botao.addEventListener('click', cancelarTudo);
  document.body.appendChild(caixa);
  return true;
}
function mostrar() {
  if (!ativos.size || !montar()) return;
  const lista = [...ativos.values()];
  const ult = lista[lista.length - 1];
  rotulo.textContent = ult.texto + (lista.length > 1 ? ` (e mais ${lista.length - 1})` : '');
  rotulo.title = lista.map((x) => x.texto).join('\n');
  botao.hidden = !lista.some((x) => x.cancelar);
  caixa.classList.add('vis');
}
function atualizar() {
  clearTimeout(timer);
  if (!ativos.size) { if (caixa) caixa.classList.remove('vis'); return; }
  if (caixa?.classList.contains('vis')) { mostrar(); return; }
  timer = setTimeout(mostrar, ESPERA);
}
function cancelarTudo() {
  const lista = [...ativos.entries()];
  for (const [id, x] of lista) if (x.cancelar) { try { x.cancelar(); } catch (e) { /* segue */ } ativos.delete(id); }
  atualizar();
  try { window.CA_TOAST?.('Cancelado.'); } catch (e) { /* sem aviso */ }
}
/* iniciar(texto, cancelar?) → devolve { fim(), texto(novo) }. Chamar como função também encerra (compatível). */
function iniciar(texto = 'Carregando…', cancelar = null) {
  const id = ++seq; ativos.set(id, { texto, cancelar }); atualizar();
  const fim = () => { ativos.delete(id); atualizar(); };
  fim.fim = fim;
  fim.texto = (t) => { const x = ativos.get(id); if (x) { x.texto = t; if (caixa?.classList.contains('vis')) mostrar(); } };
  return fim;
}

const erroCancelado = () => { try { return new DOMException('Cancelado pelo usuário.', 'AbortError'); } catch (e) { const er = new Error('Cancelado pelo usuário.'); er.name = 'AbortError'; return er; } };

/* Para trabalho longo que não passa pela rede: await comProgresso(lerPdf(f), 'Lendo o PDF…').
   Com uma função, ela recebe { signal, texto(t) }: confere signal.aborted entre os passos e troca o texto da barra.
   "Cancelar" faz comProgresso terminar na hora com AbortError. */
async function comProgresso(p, texto) {
  const ctrl = new AbortController();
  let rejeitar;
  const cancelado = new Promise((_, r) => { rejeitar = r; });
  cancelado.catch(() => {});
  const fim = iniciar(texto, () => { ctrl.abort(); rejeitar(erroCancelado()); });
  try {
    const trabalho = typeof p === 'function' ? p({ signal: ctrl.signal, texto: fim.texto }) : p;
    return await Promise.race([trabalho, cancelado]);
  } finally { fim(); }
}

/* ---------- O que cada pedido está fazendo ---------- */
const TABELAS = {
  agendamentos: 'a agenda', retornos: 'os retornos', informes: 'os informes', informe_reacoes: 'as curtidas', postits: 'os post-its',
  perfis: 'as pessoas', equipes: 'as equipes', configuracoes: 'as configurações', normas: 'as normas', norma_dispositivos: 'os artigos das normas',
  norma_eventos: 'as normas', sinonimos: 'os sinônimos', arquivos: 'os arquivos', arquivo_pastas: 'as pastas', areas: 'as áreas',
  colinhas: 'as colinhas', rh_modelos: 'os modelos do RH', rh_documentos: 'Meus documentos', dados_pessoais: 'os dados pessoais',
  mensagens: 'as mensagens', mensagem_leituras: 'as mensagens', dom_publicacoes: 'o Diário dos Municípios', doe_publicacoes: 'o Diário do Estado',
  doe_alertas: 'os alertas do Diário', doe_edicoes: 'as edições do Diário', enderecos: 'as ruas', endereco_numeros: 'os números das ruas',
  bairros: 'os bairros', atividades: 'o histórico', exclusoes: 'a lixeira', recibos: 'os recibos', preferencias: 'as preferências',
  backup_registros: 'a situação do backup', legis_fontes: 'as fontes', legis_coletas: 'as coletas', empresas_base: 'as empresas', avisos: 'os avisos',
};
const FUNCOES = {
  buscar_normas: 'Buscando nas normas', buscar_arquivos: 'Buscando nos arquivos', listar_dom: 'Buscando no Diário dos Municípios', dom_resumo: 'Carregando o Diário dos Municípios',
  listar_doe: 'Buscando no Diário do Estado', doe_resumo: 'Carregando o Diário do Estado', arquivos_iguais: 'Conferindo se o arquivo já existe', renomear_pasta: 'Renomeando a pasta',
  restaurar_exclusao: 'Restaurando', confirmar_exclusao: 'Confirmando a exclusão', osm_gravar: 'Gravando as ruas', osm_finalizar: 'Terminando as ruas',
  empresas_gravar: 'Salvando as empresas', empresas_publicar: 'Salvando as empresas', empresas_ler: 'Carregando as empresas',
  aniversarios: 'Carregando os aniversários', postar_aniversarios: 'Postando os aniversários', dom_tipos: 'Carregando os tipos do Diário',
  transp_linhas: 'Buscando os lançamentos', transp_lancamentos: 'Buscando os lançamentos', transp_atos_pessoal: 'Buscando as publicações', transp_mensal: 'Somando os meses', transp_agrupar: 'Somando os valores', transp_caminho: 'Seguindo o caminho do dinheiro', transp_painel: 'Carregando os pagamentos', transp_credores: 'Carregando os credores',
};
const ACOES = {
  coletar: 'Buscando no Diário Oficial', dom_coletar: 'Buscando no Diário dos Municípios', dom_texto: 'Lendo a publicação do Diário',
  doe_buscar: 'Buscando no Diário do Estado', doe_texto: 'Lendo a publicação do Diário', doe_edicoes: 'Buscando as edições do Diário',
  inmet_alertas: 'Buscando os alertas da Defesa Civil', conta_criar: 'Criando a conta', conta_senha: 'Resetando a senha',
  importar: 'Importando a norma', testar: 'Testando as fontes', plano: 'Backup: preparando', tabela: 'Backup: copiando os dados',
  urls: 'Backup: preparando os arquivos', fim: 'Backup: terminando', chave: 'Preparando o backup',
};
function nomeDoArquivo(url) {
  try {
    const u = new URL(url, location.href);
    let n = decodeURIComponent(u.pathname.split('/').pop() || '');
    n = n.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-?/i, '');
    return n && !/^[0-9a-f-]{36}\.pdf$/i.test(n) ? n : '';
  } catch (e) { return ''; }
}
function nomeNoCorpo(corpo) {
  try {
    if (corpo instanceof FormData) { for (const [, v] of corpo.entries()) if (v instanceof File && v.name && v.name !== 'blob') return v.name; }
    else if (corpo instanceof File && corpo.name) return corpo.name;
  } catch (e) { /* sem nome */ }
  return '';
}
function textoDoPedido(url, metodo, corpo) {
  if (/\/storage\/v1\/object/.test(url)) {
    if (metodo === 'DELETE') return 'Apagando arquivo…';
    if (/\/object\/sign\//.test(url) && metodo === 'POST') return 'Preparando o arquivo…';
    const n = (metodo === 'GET' ? '' : nomeNoCorpo(corpo)) || nomeDoArquivo(url);
    if (metodo === 'GET') return n ? `Baixando ${n}…` : 'Baixando arquivo…';
    return n ? `Enviando ${n}…` : 'Enviando arquivo…';
  }
  if (/\/functions\/v1\//.test(url)) {
    let acao = ''; try { acao = JSON.parse(typeof corpo === 'string' ? corpo : '{}').acao || ''; } catch (e) { /* sem corpo */ }
    return (ACOES[acao] || 'Processando no servidor') + '…';
  }
  const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)/i.exec(url);
  if (rpc) return (FUNCOES[rpc[1]] || 'Processando') + '…';
  const tab = /\/rest\/v1\/([a-z0-9_]+)/i.exec(url);
  const o = tab ? (TABELAS[tab[1]] || 'os dados') : 'os dados';
  if (metodo === 'DELETE') return `Apagando (${o.replace(/^(os|as|a|o) /, '')})…`;
  if (metodo === 'POST' || metodo === 'PATCH' || metodo === 'PUT') return `Salvando ${o}…`;
  return `Carregando ${o}…`;
}

let instalado = false;
function instalarProgresso() {
  if (instalado || typeof window === 'undefined' || !window.fetch) return;
  instalado = true;
  const original = window.fetch.bind(window);
  window.VS_FETCH_DIRETO = original; // sem a barra: trabalho de fundo do uso sem internet (offline.js)
  window.fetch = function (entrada, op) {
    let url = '', metodo = 'GET';
    try { url = typeof entrada === 'string' ? entrada : entrada?.url || String(entrada); metodo = String(op?.method || entrada?.method || 'GET').toUpperCase(); } catch (e) { /* segue sem barra */ }
    if (/\/functions\/v1\//.test(url) && metodo === 'POST') window.VS_CHAMADAS = (window.VS_CHAMADAS || 0) + 1; // contado na Saúde do app (uso.js)
    // Só os pedidos ao servidor do app e ao Supabase; o token de login e a previsão do tempo ficam de fora.
    if (!url || /\/auth\/v1\/(token|user)/.test(url) || /\/rpc\/registrar_uso/.test(url) || !(/supabase\.co/.test(url) || url.startsWith(location.origin) || url.startsWith('/'))) return original(entrada, op);
    // Cancelar: um sinal próprio, ligado ao sinal de quem pediu (se houver).
    const ctrl = new AbortController();
    const antes = op?.signal || (typeof entrada !== 'string' && entrada?.signal) || null;
    if (antes) { if (antes.aborted) ctrl.abort(); else antes.addEventListener('abort', () => ctrl.abort(), { once: true }); }
    const fim = iniciar(textoDoPedido(url, metodo, op?.body), () => ctrl.abort());
    let p;
    try { p = original(entrada, { ...(op || {}), signal: ctrl.signal }); } catch (e) { fim(); throw e; }
    return p.finally(fim);
  };
}
window.VS_PROGRESSO = { iniciar, comProgresso };
instalarProgresso();
})();
