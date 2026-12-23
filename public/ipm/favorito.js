/* Favorito "Enviar ao Fiscaliza": roda dentro do portal da Prefeitura (Atende.Net, da IPM), com a pessoa ja logada.
   Procura os recibos de pagamento dela, baixa os PDFs com a pr\u00f3pria sess\u00e3o do portal e, no bot\u00e3o Enviar, abre o
   Fiscaliza (Folha de Pagamento) e entrega os arquivos por postMessage. N\u00e3o l\u00ea nem guarda senha; nada vai para outro
   lugar al\u00e9m da aba do Fiscaliza. O favorito carrega este arquivo a cada clique, ent\u00e3o mudan\u00e7as aqui valem na hora. */
(function () {
  'use strict';
  const BASE = new URL(document.currentScript ? document.currentScript.src : 'https://fiscaliza-app.pages.dev/').origin;
  // No Portal da Transparencia o mesmo favorito busca os arquivos da aba Transparencia (transparencia.js).
  if (/^\/transparencia(\/|$)/.test(location.pathname)) { const s = document.createElement('script'); s.charset = 'utf-8'; s.src = BASE + '/ipm/transparencia.js?t=' + Date.now(); document.body.appendChild(s); return; }
  if (window.__fiscalizaFavorito) { window.__fiscalizaFavorito.mostrar(); return; }

  // ---------- Quadro na tela do portal ----------
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;z-index:2147483647;top:16px;right:16px';
  const raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = `<style>
    .q{font:14px/1.4 "Segoe UI",system-ui,sans-serif;width:340px;background:#fff;color:#0f172a;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.25);padding:14px 16px;border:1px solid #e2e8f0}
    h1{font-size:16px;margin:0 0 6px;display:flex;justify-content:space-between;align-items:center}
    .x{border:0;background:none;font-size:20px;cursor:pointer;color:#64748b}
    .m{margin:6px 0;color:#334155}.e{color:#b91c1c}
    .b{margin-top:8px;border:0;border-radius:10px;padding:9px 14px;font-weight:600;cursor:pointer;background:#2563eb;color:#fff;width:100%}
    .b[disabled]{opacity:.5;cursor:default}
    progress{width:100%;height:10px}
    ul{margin:6px 0;padding-left:18px;max-height:140px;overflow:auto;font-size:12px;color:#475569}
  </style><div class="q"><h1>Enviar ao Fiscaliza <button class="x" title="Fechar">\u00d7</button></h1>
    <div class="m" id="msg">Procurando os seus recibos\u2026</div><progress id="prog" hidden></progress><ul id="lista" hidden></ul>
    <button class="b" id="env" hidden>Enviar ao Fiscaliza</button><button class="b" id="rel" hidden style="background:#e2e8f0;color:#0f172a">N\u00e3o deu certo? Copiar relat\u00f3rio para o suporte</button></div>`;
  const $ = (id) => raiz.getElementById(id);
  raiz.querySelector('.x').onclick = () => { host.remove(); };
  document.body.appendChild(host);
  const msg = (t, erro) => { $('msg').textContent = t; $('msg').className = 'm' + (erro ? ' e' : ''); };
  const prog = (v, max) => { const p = $('prog'); p.hidden = max == null; if (max != null) { p.max = max; p.value = v; } };
  window.__fiscalizaFavorito = { mostrar: () => { if (!host.isConnected) document.body.appendChild(host); } };

  // ---------- Entrega ao Fiscaliza ----------
  let arquivos = [];
  $('env').onclick = () => {
    const w = window.open(BASE + '/#/folha', 'fiscaliza_folha');
    if (!w) { msg('O navegador bloqueou a janela do Fiscaliza. Libere as janelas deste site e clique de novo.', true); return; }
    let enviado = false;
    msg('Abrindo o Fiscaliza\u2026 Se pedir, entre com o seu usu\u00e1rio do Fiscaliza.');
    const ouvir = (e) => {
      if (e.origin !== BASE || e.source !== w || !e.data) return;
      if (e.data.fiscaliza === 'pronto' && !enviado) {
        enviado = true; msg('Entregando ' + arquivos.length + ' arquivos\u2026');
        w.postMessage({ fiscaliza: 'holerites', arquivos }, BASE);
      } else if (e.data.fiscaliza === 'recebido') {
        window.removeEventListener('message', ouvir);
        const d = e.data;
        msg(`Pronto: ${d.novos} ${d.novos === 1 ? 'folha nova' : 'folhas novas'} no Fiscaliza${d.repetidos ? `, ${d.repetidos} j\u00e1 estava${d.repetidos > 1 ? 'm' : ''} l\u00e1` : ''}${d.ruins ? `, ${d.ruins} n\u00e3o reconhecida${d.ruins > 1 ? 's' : ''}` : ''}.`);
      }
    };
    window.addEventListener('message', ouvir);
  };

  // ---------- Busca dos recibos no portal ----------
  // O portal nao tem uma lista publica dos recibos, entao o favorito aprende com a propria pessoa: ela emite UM
  // recibo normalmente e o favorito guarda como a pagina pediu o PDF (endereco e campos). Depois repete o mesmo
  // pedido trocando so o mes e o ano, do mes emitido para tras, ate passar 18 meses seguidos sem recibo.
  // O modo de pedir aprendido fica guardado neste navegador (localStorage do portal), para as proximas vezes.
  const GUARDA = 'fiscaliza_ipm_pedido';
  const meuFetch = window.fetch.bind(window); // os pedidos do favorito nao entram na escuta
  const testados = new Set();
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  const ehPDF = (u8) => u8.length > 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
  const absoluto = (u) => new URL(u, location.href).href;

  // Onde estao o mes e o ano no pedido (texto cru, com a codificacao que o portal usou).
  const FORMAS = [
    { re: /^(\d{2})(%2F|\/)(\d{4})$/i, ler: (m) => [+m[3], +m[1]], fazer: (a, mm, m) => p2(mm) + m[2] + a },
    { re: /^(\d{4})(\d{2})$/, ler: (m) => [+m[1], +m[2]], fazer: (a, mm) => a + p2(mm) },
    { re: /^(\d{4})-(\d{2})$/, ler: (m) => [+m[1], +m[2]], fazer: (a, mm) => a + '-' + p2(mm) },
    { re: /^(\d{2})(%2F|\/)(\d{2})(%2F|\/)(\d{4})$/i, ler: (m) => [+m[5], +m[3]], fazer: (a, mm, m) => m[1] + m[2] + p2(mm) + m[4] + a }
  ];
  const p2 = (n) => String(n).padStart(2, '0');
  function acharCompetencia(txt) {
    const pares = [...String(txt || '').matchAll(/(^|[?&])([^=&?]+)=([^&]*)/g)].map((m) => ({ nome: m[2], valor: m[3], i: m.index + m[1].length }));
    for (const p of pares) for (const f of FORMAS) { const m = p.valor.match(f.re); if (m) { const [a, mm] = f.ler(m); if (mm >= 1 && mm <= 12 && a > 1990) return { tipo: 'junto', nome: p.nome, forma: FORMAS.indexOf(f), a, mm }; } }
    const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return unescape(x); } };
    const mes = pares.find((p) => /m[e\u00ea]s|mes/i.test(dec(p.nome)) && /^\d{1,2}$/.test(p.valor) && +p.valor >= 1 && +p.valor <= 12);
    const ano = pares.find((p) => /ano|exerc/i.test(dec(p.nome)) && /^\d{4}$/.test(p.valor));
    if (mes && ano) return { tipo: 'separado', mes: mes.nome, ano: ano.nome, larg: mes.valor.length, a: +ano.valor, mm: +mes.valor };
    return null;
  }
  function trocar(txt, c, a, mm) {
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sub = (t, nome, novo) => t.replace(new RegExp('(^|[?&])' + esc(nome) + '=[^&]*'), (x, ini) => ini + nome + '=' + novo);
    if (c.tipo === 'junto') {
      const f = FORMAS[c.forma];
      return String(txt).replace(new RegExp('(^|[?&])' + esc(c.nome) + '=([^&]*)'), (x, ini, v) => { const m = v.match(f.re); return m ? ini + c.nome + '=' + f.fazer(a, mm, m) : x; });
    }
    return sub(sub(String(txt), c.ano, String(a)), c.mes, c.larg === 2 ? p2(mm) : String(mm));
  }

  // Um pedido: { metodo, url, corpo, tipoCorpo, comp: {onde: 'url'|'corpo', ...} }
  async function pedir(p, a, mm) {
    const url = absoluto(p.comp.onde === 'url' ? trocar(p.url, p.comp, a, mm) : p.url);
    const corpo = p.comp.onde === 'corpo' ? trocar(p.corpo, p.comp, a, mm) : p.corpo;
    const op = { method: p.metodo, credentials: 'include', headers: {} };
    if (p.metodo !== 'GET' && corpo != null) { op.body = corpo; if (p.tipoCorpo) op.headers['Content-Type'] = p.tipoCorpo; }
    if (p.xrw) op.headers['X-Requested-With'] = 'XMLHttpRequest';
    const r = await meuFetch(url, op);
    return pdfDaResposta(r, 0);
  }
  // A resposta pode ser o PDF ou um texto (JSON/HTML) com o endereco do PDF.
  async function pdfDaResposta(r, nivel) {
    if (!r.ok) return null;
    const u8 = new Uint8Array(await r.arrayBuffer());
    if (ehPDF(u8)) return u8;
    if (nivel > 1 || u8.length > 3e6) return null;
    const txt = new TextDecoder('latin1').decode(u8);
    const links = [...txt.matchAll(/["'(=]\s*((?:https?:)?[^"'()<>\s]*?(?:\.pdf|download|arquivo|relatorio|imprimir)[^"'()<>\s]*)/gi)].map((m) => m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&'));
    for (const l of links) {
      try { const u = absoluto(l); if (new URL(u).hostname !== location.hostname) continue; const b = await pdfDaResposta(await meuFetch(u, { credentials: 'include' }), nivel + 1); if (b) return b; } catch (e) { /* tenta o pr\u00f3ximo */ }
    }
    return null;
  }

  // ---------- Aprender: grava os pedidos que a pagina faz enquanto a pessoa emite um recibo ----------
  const vistos = [];
  function anotar(metodo, url, corpo, tipoCorpo, w, xrw) {
    const base = (w && w.location && w.location.href) || location.href;
    let u = String(url); try { u = new URL(url, base).href; } catch (e) { /* fica como veio */ }
    const p = { metodo: String(metodo || 'GET').toUpperCase(), url: u, corpo: corpo == null ? null : String(corpo), tipoCorpo, xrw, comp: null };
    vistos.push(p); if (vistos.length > 200) vistos.shift();
    if (p.corpo && !tipoCorpo && /=/.test(p.corpo)) p.tipoCorpo = 'application/x-www-form-urlencoded; charset=UTF-8';
    try {
      const cu = acharCompetencia(u.split('?')[1] || ''), cc = p.corpo ? acharCompetencia(p.corpo) : null;
      p.comp = cc ? { onde: 'corpo', ...cc } : cu ? { onde: 'url', ...cu } : null;
    } catch (e) { erros.push('comp: ' + e.message); }
    return p;
  }
  let aprendendo = null;
  const erros = [], inicio = new WeakMap(); let cliques = 0;
  // Escuta a pagina e todos os quadros (iframes) do mesmo site, inclusive os que abrem depois: no portal o servico
  // costuma rodar num quadro dentro da pagina.
  const escutadas = new WeakSet(), quadros = [];
  function ligarEscuta() { ligarSeguro(window); setInterval(() => percorrer(window), 700); }
  function ligarSeguro(w) { try { ligarEm(w); } catch (e) { erros.push('escuta: ' + e.message); } }
  function percorrer(w) {
    for (let i = 0; i < w.frames.length; i++) {
      let f = null; try { f = w.frames[i]; void f.document; } catch (e) { anotarQuadro(f, false); continue; }
      ligarSeguro(f); percorrer(f);
    }
  }
  function anotarQuadro(f, mesmo) { let u = '?'; try { u = f.location.href; } catch (e) { /* outro site */ } if (!quadros.some((q) => q.u === u)) quadros.push({ u, mesmo }); }
  const ehForm = (b) => b && typeof b === 'object' && typeof b.entries === 'function' && typeof b.append === 'function';
  const corpoTexto = (b) => typeof b === 'string' ? b : ehForm(b) ? new URLSearchParams([...b.entries()].filter(([, v]) => typeof v === 'string')).toString() : null;
  function ligarEm(w) {
    if (escutadas.has(w)) return; escutadas.add(w);
    try { inicio.set(w, w.performance.now()); } catch (e) { /* ignora */ }
    try { w.document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button,input[type=submit],input[type=button],a'); if (b && /confirm|emitir|gerar|imprim/i.test((b.name || '') + ' ' + (b.textContent || b.value || ''))) cliques++; }, true); } catch (e) { erros.push('clique: ' + e.message); }
    if (w !== window) anotarQuadro(w, true);
    const fetch0 = w.fetch;
    if (fetch0) w.fetch = function (ent, op = {}) {
      let p = null;
      try { const h = op.headers || {}; p = anotar(op.method || (ent && ent.method), typeof ent === 'string' ? ent : String(ent && ent.url || ent), corpoTexto(op.body), typeof h.get === 'function' ? h.get('content-type') : (h['Content-Type'] || h['content-type']), w); } catch (e) { /* ignora */ }
      const r = fetch0.apply(this, arguments);
      if (p) r.then((res) => res.clone().arrayBuffer().then((x) => verSeDeuPDF(p, new Uint8Array(x), res))).catch(() => {});
      return r;
    };
    const X = w.XMLHttpRequest && w.XMLHttpRequest.prototype;
    if (X) {
      const open0 = X.open, send0 = X.send, hdr0 = X.setRequestHeader;
      X.open = function (m, u) { this.__fz = { m, u: String(u), h: {} }; return open0.apply(this, arguments); };
      X.setRequestHeader = function (k, v) { if (this.__fz) this.__fz.h[String(k).toLowerCase()] = v; return hdr0.apply(this, arguments); };
      X.send = function (b) {
        if (this.__fz) {
          let p = null; try { p = anotar(this.__fz.m, this.__fz.u, corpoTexto(b), this.__fz.h['content-type'], w, !!this.__fz.h['x-requested-with']); } catch (e) { /* ignora */ }
          if (p) this.addEventListener('load', () => { try { const t = this.responseType; const v = t === 'arraybuffer' ? new Uint8Array(this.response) : t === '' || t === 'text' ? new TextEncoder().encode(this.responseText.slice(0, 4)) : null; if (v) verSeDeuPDF(p, v, null, this); if (t === 'blob' && this.response) this.response.slice(0, 4).arrayBuffer().then((x) => verSeDeuPDF(p, new Uint8Array(x), null, this)); } catch (e) { /* ignora */ } });
        }
        return send0.apply(this, arguments);
      };
    }
    const wopen0 = w.open;
    w.open = function (u) { try { if (u && !/^(about|javascript):/i.test(u)) testarAprendido(anotar('GET', String(u), null, null, w)); } catch (e) { /* ignora */ } return wopen0.apply(this, arguments); };
    const d = w.document;
    const doForm = (f) => {
      const acao = f.getAttribute('action') ? new URL(f.getAttribute('action'), d.baseURI).href : w.location.href;
      const corpo = corpoTexto(new w.FormData(f));
      if ((f.method || 'get').toLowerCase() === 'get') return anotar('GET', acao.split('?')[0] + '?' + corpo, null, null, w);
      return anotar('POST', acao, corpo, null, w);
    };
    d.addEventListener('submit', (e) => { try { testarAprendido(doForm(e.target)); } catch (x) { /* ignora */ } }, true);
    const F = w.HTMLFormElement && w.HTMLFormElement.prototype;
    if (F) { const sub0 = F.submit; F.submit = function () { try { testarAprendido(doForm(this)); } catch (x) { /* ignora */ } return sub0.apply(this, arguments); }; }
    // Link que abre o PDF (por exemplo, "Imprimir" com o endereco do recibo).
    d.addEventListener('click', (e) => { const l = e.target.closest && e.target.closest('a[href]'); if (l && !/^(javascript:|#)/i.test(l.getAttribute('href'))) { try { testarAprendido(anotar('GET', l.href, null, null, w)); } catch (x) { /* ignora */ } } }, true);
  }
  function verSeDeuPDF(p, u8, res, xhr) {
    if (!aprendendo) return;
    const ct = (res && res.headers.get('content-type')) || (xhr && xhr.getResponseHeader('content-type')) || '';
    if (ehPDF(u8) || /pdf/i.test(ct)) { if (p.comp) aprendendo(p); else semMes(p); }
    else if (p.comp) testarAprendido(p);
  }
  // Pedido com mes e ano que nao devolveu PDF direto: pode ser o que gera o link do PDF.
  async function testarAprendido(p) {
    if (!aprendendo || !p.comp) return;
    const k = p.metodo + ' ' + p.url + ' ' + p.corpo; if (testados.has(k)) return; testados.add(k);
    try { const b = await pedir(p, p.comp.a, p.comp.mm); if (b && aprendendo) aprendendo(p); } catch (e) { /* ignora */ }
  }
  let semMesVisto = null;
  function semMes(p) { semMesVisto = p; }

  function relatorio() {
    // Sem valores pessoais: numeros longos (CPF, matricula, codigos) viram 9.
    const tira = (t) => String(t || '').replace(/\d{5,}/g, (x) => '9'.repeat(x.length));
    const docs = [document]; (function junta(w) { for (let i = 0; i < w.frames.length; i++) { try { docs.push(w.frames[i].document); junta(w.frames[i]); } catch (e) { /* outro site */ } } })(window);
    const campos = docs.flatMap((d) => [...d.querySelectorAll('select,input:not([type=checkbox]):not([type=hidden]),[role=combobox],button,a[href*="pdf" i],a[href*="imprim" i]')].slice(0, 40).map((e) => `${e.tagName.toLowerCase()} name=${e.name || ''} id=${e.id || ''} type=${e.type || ''} texto=${tira((e.textContent || e.value || '').trim().slice(0, 40))}${e.tagName === 'SELECT' ? ' op\u00e7\u00f5es=' + [...e.options].slice(0, 15).map((o) => tira(o.text.trim())).join(' | ') : ''}`));
    const wins = [window]; (function junta(w) { for (let i = 0; i < w.frames.length; i++) { try { void w.frames[i].document; wins.push(w.frames[i]); junta(w.frames[i]); } catch (e) { /* outro site */ } } })(window);
    const recursos = wins.flatMap((w) => { try { const t0 = inicio.get(w) || 0; return w.performance.getEntriesByType('resource').filter((r) => r.startTime >= t0 && !/\.(png|jpe?g|gif|svg|woff2?|css)(\?|$)/i.test(r.name)).map((r) => `${r.initiatorType} ${tira(r.name.replace(/^https?:\/\/[^/]+/, '').slice(0, 300))}`); } catch (e) { return []; } });
    const forms = docs.flatMap((d) => [...d.forms].map((f) => `form action=${tira((f.getAttribute('action') || '').slice(0, 200))} method=${f.method} target=${f.target} campos=${[...f.elements].map((e) => e.name).filter(Boolean).slice(0, 30).join(',')}`));
    const botoes = docs.flatMap((d) => [...d.querySelectorAll('button[name=confirmar],[onclick]')].slice(0, 8).map((b) => tira(b.outerHTML.slice(0, 300))));
    const meses = (() => { try { const W = acharTela(); return W ? [...W.document.querySelector(SEL_MES).options].map((o) => o.text.trim()) : []; } catch (e) { return []; } })();
    const extra = ['Meses na caixa (' + meses.length + '): ' + (meses.length ? meses[0] + ' at\u00e9 ' + meses[meses.length - 1] : '-'), 'Busca m\u00eas a m\u00eas:', ...diario.slice(-80), 'Cliques em Confirmar: ' + cliques, 'Erros: ' + (erros.slice(0, 5).join(' ; ') || 'nenhum'), 'Endere\u00e7os pedidos depois do favorito:', ...recursos.slice(-40), 'Formul\u00e1rios:', ...forms, 'Bot\u00f5es:', ...botoes];
    return ['Relat\u00f3rio do favorito (sem senha nem dados pessoais)', 'P\u00e1gina: ' + tira(location.pathname + location.search + location.hash), 'Quadros: ' + (quadros.map((q) => tira(q.u.replace(/^https?:\/\/[^/]+/, '')) + (q.mesmo ? '' : ' (outro site)')).join(' ; ') || 'nenhum'), 'Pedidos vistos: ' + vistos.length,
      'Pedido sem m\u00eas reconhecido que deu PDF: ' + (semMesVisto ? `${semMesVisto.metodo} ${tira(semMesVisto.url)} | ${tira(semMesVisto.corpo)}` : 'nenhum'),
      '\u00daltimos pedidos:', ...vistos.slice(-25).map((p) => `${p.metodo} ${tira(p.url)} | ${tira(p.corpo).slice(0, 400)}`), ...extra, 'Campos:', ...campos].join('\n');
  }

  function aprender() {
    return new Promise((ok) => {
      if (!escutadas.has(window)) ligarEscuta();
      msg('Primeira vez neste navegador: emita UM recibo de pagamento no portal, do jeito de sempre (escolha o m\u00eas e clique para gerar). Eu observo como o portal pede o PDF e depois busco os outros meses sozinho. Se o recibo abrir em outra aba, clique no favorito de novo nessa aba.');
      $('rel').hidden = false;
      aprendendo = (p) => { aprendendo = null; $('rel').hidden = true; try { localStorage.setItem(GUARDA, JSON.stringify(p)); } catch (e) { /* ignora */ } ok(p); };
    });
  }
  $('rel').onclick = async () => {
    const t = relatorio();
    try { await navigator.clipboard.writeText(t); msg('Relat\u00f3rio copiado. Cole na conversa com o suporte do Fiscaliza.'); } catch (e) { prompt('Copie o relat\u00f3rio:', t); }
  };

  // ---------- Modo da tela do portal (Atende.Net): o favorito escolhe cada mes e cada tipo de folha ----------
  // A tela do recibo fica num quadro com as caixas PeriodoFolha.odoMesAno (mes/ano), TipoFolha.tipCodigo (mensal,
  // 13o, ferias...), varDataCalculo e o botao Confirmar. Para cada combinacao o favorito clica em Confirmar e pega o
  // PDF no caminho: janela aberta (window.open, inclusive a que recebe o endereco depois), formulario enviado para
  // outra janela ou arquivo gerado no navegador (blob). Nada abre na tela da pessoa enquanto ele trabalha.
  const SEL_MES = 'select[name="PeriodoFolha.odoMesAno"]', SEL_TIPO = 'select[name="TipoFolha.tipCodigo"]', SEL_DATA = 'select[name="varDataCalculo"]';
  function acharTela(w = window) {
    try { if (w.document.querySelector(SEL_MES)) return w; } catch (e) { return null; }
    for (let i = 0; i < w.frames.length; i++) { const r = acharTela(w.frames[i]); if (r) return r; }
    return null;
  }
  const diario = []; // o que aconteceu em cada mes (vai no relatorio)
  let captura = null; // function(resultado) enquanto espera o PDF de um Confirmar
  const ligadasCaptura = new WeakSet();
  function ligarCaptura(w) {
    if (ligadasCaptura.has(w)) return; ligadasCaptura.add(w);
    const entrega = (r) => { if (captura) { const c = captura; captura = null; c(r); } };
    const open0 = w.open;
    w.open = function (u) {
      if (!captura) return open0.apply(this, arguments);
      const falsa = { closed: false, opener: w, focus() {}, blur() {}, close() { this.closed = true; }, print() {}, addEventListener() {}, removeEventListener() {}, postMessage() {} };
      let html = '';
      falsa.document = { write: (t) => { html += t; }, writeln: (t) => { html += t + '\n'; }, open() {}, close: () => { if (html) entrega({ html }); }, body: { innerHTML: '' }, title: '' };
      const loc = { assign: (x) => entrega({ url: x }), replace: (x) => entrega({ url: x }) };
      Object.defineProperty(loc, 'href', { set: (x) => entrega({ url: x }), get: () => 'about:blank' });
      Object.defineProperty(falsa, 'location', { get: () => loc, set: (x) => entrega({ url: String(x) }) });
      if (u && !/^(about:|javascript:)/i.test(u)) setTimeout(() => entrega({ url: String(u) }), 0);
      return falsa;
    };
    const cou = w.URL.createObjectURL;
    w.URL.createObjectURL = function (b) { const r = cou.apply(this, arguments); if (captura && b && typeof b.arrayBuffer === 'function') entrega({ blob: b }); return r; };
    const clk = w.HTMLAnchorElement.prototype.click;
    w.HTMLAnchorElement.prototype.click = function () { if (captura && /^blob:|\.pdf/i.test(this.href || '')) { entrega({ url: this.href }); return; } return clk.apply(this, arguments); };
    w.document.addEventListener('submit', (e) => {
      if (!captura) return; const f = e.target; if (!f.target || f.target === '_self') return;
      e.preventDefault(); entrega({ form: f });
    }, true);
    const sub0 = w.HTMLFormElement.prototype.submit;
    w.HTMLFormElement.prototype.submit = function () { if (captura && this.target && this.target !== '_self') { entrega({ form: this }); return; } return sub0.apply(this, arguments); };
  }
  async function pdfDoResultado(r) {
    if (r.blob) { const u8 = new Uint8Array(await r.blob.arrayBuffer()); return ehPDF(u8) ? u8 : null; }
    if (r.url) { if (/^blob:/i.test(r.url)) { const u8 = new Uint8Array(await (await meuFetch(r.url)).arrayBuffer()); return ehPDF(u8) ? u8 : null; } return pdfDaResposta(await meuFetch(absoluto(r.url), { credentials: 'include' }), 0); }
    if (r.form) {
      const f = r.form, W = f.ownerDocument.defaultView;
      const acao = f.getAttribute('action') ? new URL(f.getAttribute('action'), f.ownerDocument.baseURI).href : W.location.href;
      const corpo = corpoTexto(new W.FormData(f));
      if ((f.method || 'get').toLowerCase() === 'get') return pdfDaResposta(await meuFetch(acao.split('?')[0] + '?' + corpo, { credentials: 'include' }), 0);
      return pdfDaResposta(await meuFetch(acao, { method: 'POST', body: corpo, credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), 0);
    }
    if (r.html) { const m = r.html.match(/(?:src|href|data)=["']([^"']+)["']/i); return m ? pdfDoResultado({ url: m[1] }) : null; }
    return null;
  }
  const assinatura = (sel) => sel ? [...sel.options].map((o) => o.value + '=' + o.text).join('|') : '';
  async function escolher(W, sel, valor, depois) {
    const antes = depois.map((q) => assinatura(W.document.querySelector(q)));
    sel.value = valor;
    for (const t of ['input', 'change']) sel.dispatchEvent(new W.Event(t, { bubbles: true }));
    try { if (W.jQuery) W.jQuery(sel).trigger('change'); } catch (e) { /* ignora */ }
    // Espera as caixas seguintes se atualizarem (o portal busca os tipos de folha de cada mes).
    for (let i = 0; i < 40; i++) {
      await pausa(250);
      const agora = depois.map((q) => assinatura(W.document.querySelector(q)));
      if (agora.some((x, k) => x !== antes[k]) && agora.every((x) => x)) break;
      if (i >= 8 && agora.every((x) => x)) break;
    }
    await pausa(250);
  }
  // Espera a data do calculo ser a do mes escolhido (o portal atualiza essa caixa depois do mes).
  async function esperarData(W, mm) {
    if (!mm) return;
    const alvo = new RegExp('/' + p2(+mm[1]) + '/' + mm[2] + '|' + mm[2]);
    for (let i = 0; i < 40; i++) { const sd = W.document.querySelector(SEL_DATA); if (sd && sd.options.length && alvo.test(sd.value || sd.options[0].text)) return; await pausa(250); }
  }
  async function confirmar(W) {
    const b = W.document.querySelector('button[name=confirmar]') || [...W.document.querySelectorAll('button,input[type=submit]')].find((x) => /confirmar/i.test(x.textContent || x.value));
    if (!b) throw new Error('N\u00e3o achei o bot\u00e3o Confirmar do portal.');
    const r = await new Promise((ok) => { captura = ok; b.click(); setTimeout(() => { if (captura === ok) { captura = null; ok(null); } }, 25000); });
    return r ? pdfDoResultado(r).catch(() => null) : null;
  }
  async function buscarPelaTela(W) {
    const religar = () => { W = acharTela() || W; d = W.document; for (let w = W; ; w = w.parent) { ligarCaptura(w); if (w === w.parent) break; } };
    let d = W.document; religar();
    const selMes = d.querySelector(SEL_MES);
    const meses = [...selMes.options].map((o) => o.value).filter(Boolean);
    const original = selMes.value, lista = [], hashes = new Set();
    let feitos = 0, semNada = 0;
    for (const mes of meses) {
      const mm = mes.match(/(\d{1,2})\D+(\d{4})/); const nomeMes = mm ? mm[2] + '-' + p2(+mm[1]) : mes.replace(/\W+/g, '-');
      religar();
      msg(`Buscando ${mes}\u2026 (${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'} at\u00e9 agora)`); prog(feitos++, meses.length);
      await escolher(W, d.querySelector(SEL_MES), mes, [SEL_TIPO, SEL_DATA]);
      await esperarData(W, mm);
      if (!d.querySelector(SEL_TIPO)?.options.length) diario.push(`${mes}: sem tipo de folha`);
      const tipos = [...(d.querySelector(SEL_TIPO)?.options || [])].filter((o) => o.value !== '').map((o) => ({ v: o.value, t: o.text.trim() }));
      for (const tipo of tipos) {
        const sT = d.querySelector(SEL_TIPO); if (sT && sT.value !== tipo.v) await escolher(W, sT, tipo.v, [SEL_DATA]);
        religar(); let b = await confirmar(W);
        if (!b) { await pausa(1500); await esperarData(W, mm); religar(); b = await confirmar(W); } // segunda tentativa, com mais calma
        diario.push(`${mes} ${tipo.t}: ${b ? 'ok' : 'sem PDF'} (data ${W.document.querySelector(SEL_DATA)?.value || '?'})`);
        if (!b) { semNada++; if (!lista.length && semNada >= 2) throw new Error('Cliquei em Confirmar, mas n\u00e3o consegui pegar o PDF do recibo. Clique em "Copiar relat\u00f3rio" e mande ao suporte.'); continue; }
        const h = await crypto.subtle.digest('SHA-1', b).then((x) => [...new Uint8Array(x)].map((v) => v.toString(16).padStart(2, '0')).join(''));
        if (hashes.has(h)) { diario.push(`${mes} ${tipo.t}: igual a um anterior`); continue; } hashes.add(h);
        const tnome = tipo.t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'folha';
        lista.push({ nome: `recibo-${nomeMes}-${tnome}.pdf`, bytes: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) });
        await pausa(300);
      }
    }
    try { await escolher(W, d.querySelector(SEL_MES), original, [SEL_TIPO, SEL_DATA]); } catch (e) { /* ignora */ }
    return lista;
  }

  async function buscar() {
    const tela = acharTela();
    if (tela) { ligarEscuta(); $('rel').hidden = false; const l = await buscarPelaTela(tela); if (!diario.some((x) => /sem PDF|sem tipo/.test(x))) $('rel').hidden = true; return l; }
    let p = null;
    try { p = JSON.parse(localStorage.getItem(GUARDA) || 'null'); } catch (e) { p = null; }
    if (p && p.comp) {
      // Confere se o pedido guardado ainda funciona (a sessao ou o portal podem ter mudado).
      try { if (!(await pedir(p, p.comp.a, p.comp.mm))) p = null; } catch (e) { p = null; }
      if (!p) localStorage.removeItem(GUARDA);
    } else p = null;
    if (!p) p = await aprender();
    const hoje = new Date(); let a = hoje.getFullYear(), mm = hoje.getMonth() + 1;
    const lista = [], hashes = new Set(); let falhas = 0, n = 0;
    while (falhas < 18 && n < 360) {
      n++; msg(`Buscando ${p2(mm)}/${a}\u2026 (${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'} at\u00e9 agora)`); prog(n % 18, 18);
      let b = null; try { b = await pedir(p, a, mm); } catch (e) { b = null; }
      if (b) {
        const h = await crypto.subtle.digest('SHA-1', b).then((x) => [...new Uint8Array(x)].map((v) => v.toString(16).padStart(2, '0')).join(''));
        if (!hashes.has(h)) { hashes.add(h); lista.push({ nome: `recibo-${a}-${p2(mm)}.pdf`, bytes: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }); falhas = 0; } else falhas++;
      } else falhas++;
      if (--mm === 0) { mm = 12; a--; }
      await pausa(250);
    }
    return lista;
  }

  buscar().then((lista) => {
    arquivos = lista; prog();
    if (!lista.length) { msg('N\u00e3o achei recibos nesta conta. Confira se voc\u00ea entrou no portal com o seu login de servidor.', true); return; }
    const falta = diario.filter((x) => /sem PDF/.test(x)).length;
    msg(`Achei ${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'}.` + (falta ? ` Em ${falta} ${falta === 1 ? 'caso' : 'casos'} o portal n\u00e3o entregou o PDF: se faltar algum m\u00eas, clique em "Copiar relat\u00f3rio" e mande ao suporte.` : ''));
    $('env').hidden = false; $('env').textContent = `Enviar ${lista.length} ao Fiscaliza`;
  }).catch((e) => { prog(); msg(e.message || 'N\u00e3o deu para buscar os recibos.', true); });
})();
