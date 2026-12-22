/* Guarda no celular as telas do Fiscaliza (HTML, CSS, JS e imagens) para o app abrir sem internet. Os dados ficam com o offline.js.
   Com internet vale sempre a versão publicada: a página é buscada na rede; os arquivos com ?v= não mudam e saem do que já foi guardado. */
const CAIXA = 'fiscaliza-telas-1';
const CDN = 'https://cdn.jsdelivr.net/';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('fiscaliza-telas-') && k !== CAIXA) await caches.delete(k);
  await self.clients.claim();
})()));

const fixo = (u) => u.searchParams.has('v') || (u.origin + '/' === CDN && /@\d/.test(u.pathname)); // endereço com versão: o conteúdo nunca muda
async function buscar(req, ms) {
  const c = new AbortController(), t = ms && setTimeout(() => c.abort(), ms);
  try { return await fetch(req, { signal: c.signal }); } finally { clearTimeout(t); }
}
async function responder(req, u) {
  const caixa = await caches.open(CAIXA), pagina = req.mode === 'navigate';
  const guardado = await caixa.match(pagina && u.pathname === '/' ? '/' : req.url, { ignoreVary: true });
  if (guardado && fixo(u)) return guardado;
  try {
    const r = await buscar(req, guardado ? 5000 : 0);
    if (r.ok && r.type !== 'opaque') await caixa.put(pagina && u.pathname === '/' ? '/' : req.url, r.clone()).catch(() => {});
    return r;
  } catch (e) { if (guardado) return guardado; throw e; }
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.headers.has('range')) return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin && u.origin + '/' !== CDN) return;
  if (/\.apk$|^\/sw\.js|^\/instalar|^\/manual/.test(u.pathname)) return;
  e.respondWith(responder(e.request, u));
});

/* A página manda a lista do que usou: guarda o que falta e joga fora as versões antigas dos mesmos arquivos. */
self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data?.guardar)) return;
  e.waitUntil((async () => {
    const caixa = await caches.open(CAIXA), atuais = new Set(e.data.guardar), nomes = new Map();
    for (const u of atuais) {
      nomes.set(new URL(u).origin + new URL(u).pathname, u);
      if (await caixa.match(u, { ignoreVary: true })) continue;
      try { const r = await fetch(u, { credentials: 'omit' }); if (r.ok) await caixa.put(u, r); } catch (err) { /* tenta na próxima abertura */ }
    }
    for (const r of await caixa.keys()) { const x = new URL(r.url), atual = nomes.get(x.origin + x.pathname); if (atual && x.search && atual !== r.url) await caixa.delete(r); }
  })());
});
