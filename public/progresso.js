/* Carregado antes do shell.js, para que o cliente do Supabase já use o fetch observado. */
(function () {
/* Barra de progresso animada no canto inferior da tela: aparece quando um envio, uma gravação, uma busca
   no servidor ou um trabalho do próprio navegador (ler um PDF, gerar um documento) passa de meio segundo. */
const ESPERA = 450; // abaixo disso nada aparece (evita piscar em ações rápidas)
const ativos = new Map(); // id -> texto
let seq = 0, caixa = null, rotulo = null, timer = null;

function montar() {
  if (caixa || !document.body) return !!caixa;
  caixa = document.createElement('div');
  caixa.className = 'vs-progresso';
  caixa.setAttribute('role', 'status');
  caixa.setAttribute('aria-live', 'polite');
  caixa.innerHTML = '<span class="vs-progresso-txt"></span><span class="vs-progresso-barra"><i></i></span>';
  rotulo = caixa.querySelector('.vs-progresso-txt');
  document.body.appendChild(caixa);
}
function atualizar() {
  clearTimeout(timer);
  if (!ativos.size) { if (caixa) caixa.classList.remove('vis'); return; }
  timer = setTimeout(() => {
    if (!ativos.size) return;
    montar(); if (!caixa) return;
    const textos = [...ativos.values()];
    rotulo.textContent = textos[textos.length - 1] + (textos.length > 1 ? ` (${textos.length})` : '');
    caixa.classList.add('vis');
  }, caixa?.classList.contains('vis') ? 0 : ESPERA);
}
function iniciar(texto = 'Carregando…') { const id = ++seq; ativos.set(id, texto); atualizar(); return () => { ativos.delete(id); atualizar(); }; }

/* Para trabalho longo que não passa pela rede: await comProgresso(lerPdf(f), 'Lendo o PDF…'). */
async function comProgresso(p, texto) {
  const fim = iniciar(texto);
  try { return await (typeof p === 'function' ? p() : p); } finally { fim(); }
}

function textoDoPedido(url, metodo) {
  if (/\/storage\/v1\/object/.test(url) && metodo !== 'GET') return /DELETE/.test(metodo) ? 'Apagando…' : 'Enviando arquivo…';
  if (/\/storage\/v1\/object/.test(url)) return 'Baixando arquivo…';
  if (/\/functions\/v1\//.test(url)) return 'Processando…';
  if (metodo === 'DELETE') return 'Apagando…';
  if (metodo !== 'GET' && !/\/rpc\//.test(url)) return 'Salvando…';
  return 'Carregando…';
}

let instalado = false;
function instalarProgresso() {
  if (instalado || typeof window === 'undefined' || !window.fetch) return;
  instalado = true;
  const original = window.fetch.bind(window);
  window.fetch = function (entrada, op) {
    let url = '', metodo = 'GET';
    try { url = typeof entrada === 'string' ? entrada : entrada?.url || String(entrada); metodo = String(op?.method || entrada?.method || 'GET').toUpperCase(); } catch (e) { /* segue sem barra */ }
    // Só os pedidos ao servidor do app e ao Supabase; o token de login e a previsão do tempo ficam de fora.
    if (!url || /\/auth\/v1\/(token|user)/.test(url) || !(/supabase\.co/.test(url) || url.startsWith(location.origin) || url.startsWith('/'))) return original(entrada, op);
    const fim = iniciar(textoDoPedido(url, metodo));
    return original(entrada, op).finally(fim);
  };
}
window.VS_PROGRESSO = { iniciar, comProgresso };
instalarProgresso();
})();
