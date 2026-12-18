/* Favorito "Enviar ao Fiscaliza": roda dentro do portal da Prefeitura (Atende.Net, da IPM), com a pessoa já logada.
   Procura os recibos de pagamento dela, baixa os PDFs com a própria sessão do portal e, no botão Enviar, abre o
   Fiscaliza (Folha de Pagamento) e entrega os arquivos por postMessage. Não lê nem guarda senha; nada vai para outro
   lugar além da aba do Fiscaliza. O favorito carrega este arquivo a cada clique, então mudanças aqui valem na hora. */
(function () {
  'use strict';
  const BASE = new URL(document.currentScript ? document.currentScript.src : 'https://fiscaliza-app.pages.dev/').origin;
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
  </style><div class="q"><h1>Enviar ao Fiscaliza <button class="x" title="Fechar">×</button></h1>
    <div class="m" id="msg">Procurando os seus recibos…</div><progress id="prog" hidden></progress><ul id="lista" hidden></ul>
    <button class="b" id="env" hidden>Enviar ao Fiscaliza</button><button class="b" id="rel" hidden style="background:#e2e8f0;color:#0f172a">Não deu certo? Copiar relatório para o suporte</button></div>`;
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
    msg('Abrindo o Fiscaliza… Se pedir, entre com o seu usuário do Fiscaliza.');
    const ouvir = (e) => {
      if (e.origin !== BASE || e.source !== w || !e.data) return;
      if (e.data.fiscaliza === 'pronto' && !enviado) {
        enviado = true; msg('Entregando ' + arquivos.length + ' arquivos…');
        w.postMessage({ fiscaliza: 'holerites', arquivos }, BASE);
      } else if (e.data.fiscaliza === 'recebido') {
        window.removeEventListener('message', ouvir);
        const d = e.data;
        msg(`Pronto: ${d.novos} ${d.novos === 1 ? 'folha nova' : 'folhas novas'} no Fiscaliza${d.repetidos ? `, ${d.repetidos} já estava${d.repetidos > 1 ? 'm' : ''} lá` : ''}${d.ruins ? `, ${d.ruins} não reconhecida${d.ruins > 1 ? 's' : ''}` : ''}.`);
      }
    };
    window.addEventListener('message', ouvir);
  };

  // ---------- Busca dos recibos no portal ----------
  // O portal não tem uma lista pública dos recibos, então o favorito aprende com a própria pessoa: ela emite UM
  // recibo normalmente e o favorito guarda como a página pediu o PDF (endereço e campos). Depois repete o mesmo
  // pedido trocando só o mês e o ano, do mês emitido para trás, até passar 18 meses seguidos sem recibo.
  // O modo de pedir aprendido fica guardado neste navegador (localStorage do portal), para as próximas vezes.
  const GUARDA = 'fiscaliza_ipm_pedido';
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  const ehPDF = (u8) => u8.length > 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
  const absoluto = (u) => new URL(u, location.href).href;

  // Onde estão o mês e o ano no pedido (texto cru, com a codificação que o portal usou).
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
    const mes = pares.find((p) => /m[eê]s|mes/i.test(decodeURIComponent(p.nome)) && /^\d{1,2}$/.test(p.valor) && +p.valor >= 1 && +p.valor <= 12);
    const ano = pares.find((p) => /ano|exerc/i.test(decodeURIComponent(p.nome)) && /^\d{4}$/.test(p.valor));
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
    const r = await fetch(url, op);
    return pdfDaResposta(r, 0);
  }
  // A resposta pode ser o PDF ou um texto (JSON/HTML) com o endereço do PDF.
  async function pdfDaResposta(r, nivel) {
    if (!r.ok) return null;
    const u8 = new Uint8Array(await r.arrayBuffer());
    if (ehPDF(u8)) return u8;
    if (nivel > 1 || u8.length > 3e6) return null;
    const txt = new TextDecoder('latin1').decode(u8);
    const links = [...txt.matchAll(/["'(=]\s*((?:https?:)?[^"'()<>\s]*?(?:\.pdf|download|arquivo|relatorio|imprimir)[^"'()<>\s]*)/gi)].map((m) => m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&'));
    for (const l of links) {
      try { const u = absoluto(l); if (new URL(u).hostname !== location.hostname) continue; const b = await pdfDaResposta(await fetch(u, { credentials: 'include' }), nivel + 1); if (b) return b; } catch (e) { /* tenta o próximo */ }
    }
    return null;
  }

  // ---------- Aprender: grava os pedidos que a página faz enquanto a pessoa emite um recibo ----------
  const vistos = [];
  function anotar(metodo, url, corpo, tipoCorpo, xrw) {
    const p = { metodo: (metodo || 'GET').toUpperCase(), url: absoluto(url), corpo: typeof corpo === 'string' ? corpo : corpo instanceof URLSearchParams ? corpo.toString() : corpo instanceof FormData ? new URLSearchParams([...corpo].filter(([, v]) => typeof v === 'string')).toString() : null, tipoCorpo, xrw };
    if (p.corpo && !tipoCorpo && /=/.test(p.corpo)) p.tipoCorpo = 'application/x-www-form-urlencoded; charset=UTF-8';
    const cu = acharCompetencia(new URL(p.url).search.slice(1)), cc = p.corpo ? acharCompetencia(p.corpo) : null;
    p.comp = cc ? { onde: 'corpo', ...cc } : cu ? { onde: 'url', ...cu } : null;
    vistos.push(p); if (vistos.length > 200) vistos.shift();
    return p;
  }
  let aprendendo = null;
  function ligarEscuta() {
    const fetch0 = window.fetch;
    window.fetch = function (ent, op = {}) {
      const p = anotar(op.method || (ent && ent.method), typeof ent === 'string' ? ent : ent.url, op.body, op.headers && (op.headers['Content-Type'] || op.headers['content-type']));
      const r = fetch0.apply(this, arguments);
      r.then((res) => res.clone().arrayBuffer().then((b) => verSeDeuPDF(p, new Uint8Array(b), res))).catch(() => {});
      return r;
    };
    const open0 = XMLHttpRequest.prototype.open, send0 = XMLHttpRequest.prototype.send, hdr0 = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.open = function (m, u) { this.__fz = { m, u, h: {} }; return open0.apply(this, arguments); };
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__fz) this.__fz.h[k.toLowerCase()] = v; return hdr0.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      if (this.__fz) {
        const p = anotar(this.__fz.m, this.__fz.u, b, this.__fz.h['content-type'], !!this.__fz.h['x-requested-with']);
        this.addEventListener('load', () => { try { const t = this.responseType; const v = t === 'arraybuffer' ? new Uint8Array(this.response) : t === 'blob' ? null : t === '' || t === 'text' ? new TextEncoder().encode(this.responseText.slice(0, 4)) : null; if (v) verSeDeuPDF(p, v, null, this); if (t === 'blob' && this.response) this.response.slice(0, 4).arrayBuffer().then((x) => verSeDeuPDF(p, new Uint8Array(x))); } catch (e) { /* ignora */ } });
      }
      return send0.apply(this, arguments);
    };
    const wopen0 = window.open;
    window.open = function (u) { if (u && !/^(about|javascript):/i.test(u)) { const p = anotar('GET', u); testarAprendido(p); } return wopen0.apply(this, arguments); };
    document.addEventListener('submit', (e) => { const f = e.target; try { const p = anotar(f.method, f.action || location.href, new FormData(f)); if (p.metodo === 'GET') { p.url = absoluto((f.action || location.href).split('?')[0] + '?' + p.corpo); p.corpo = null; p.comp = acharCompetencia(p.url.split('?')[1]); if (p.comp) p.comp = { onde: 'url', ...p.comp }; } testarAprendido(p); } catch (x) { /* ignora */ } }, true);
    const sub0 = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () { try { const p = anotar(this.method, this.action || location.href, new FormData(this)); testarAprendido(p); } catch (x) { /* ignora */ } return sub0.apply(this, arguments); };
  }
  function verSeDeuPDF(p, u8, res, xhr) {
    if (!aprendendo) return;
    const ct = (res && res.headers.get('content-type')) || (xhr && xhr.getResponseHeader('content-type')) || '';
    if (ehPDF(u8) || /pdf/i.test(ct)) { if (p.comp) aprendendo(p); else semMes(p); }
    else if (p.comp) testarAprendido(p);
  }
  // Pedido com mês e ano que não devolveu PDF direto: pode ser o que gera o link do PDF.
  async function testarAprendido(p) {
    if (!aprendendo || !p.comp) return;
    try { const b = await pedir(p, p.comp.a, p.comp.mm); if (b && aprendendo) aprendendo(p); } catch (e) { /* ignora */ }
  }
  let semMesVisto = null;
  function semMes(p) { semMesVisto = p; }

  function relatorio() {
    // Sem valores pessoais: números longos (CPF, matrícula, códigos) viram 9.
    const tira = (t) => String(t || '').replace(/\d{5,}/g, (x) => '9'.repeat(x.length));
    const campos = [...document.querySelectorAll('select,input,[role=combobox]')].slice(0, 60).map((e) => `${e.tagName.toLowerCase()} name=${e.name || ''} id=${e.id || ''} type=${e.type || ''}${e.tagName === 'SELECT' ? ' opções=' + [...e.options].slice(0, 20).map((o) => o.text.trim()).join(' | ') : ''}`);
    return ['Relatório do favorito (sem senha nem dados pessoais)', 'Página: ' + tira(location.pathname + location.hash),
      'Pedido sem mês reconhecido que deu PDF: ' + (semMesVisto ? `${semMesVisto.metodo} ${tira(semMesVisto.url)} | ${tira(semMesVisto.corpo)}` : 'nenhum'),
      'Últimos pedidos:', ...vistos.slice(-25).map((p) => `${p.metodo} ${tira(p.url)} | ${tira(p.corpo).slice(0, 400)}`), 'Campos:', ...campos].join('\n');
  }

  function aprender() {
    return new Promise((ok) => {
      ligarEscuta();
      msg('Primeira vez neste navegador: emita UM recibo de pagamento no portal, do jeito de sempre (escolha o mês e clique para gerar). Eu observo como o portal pede o PDF e depois busco os outros meses sozinho.');
      $('rel').hidden = false;
      aprendendo = (p) => { aprendendo = null; $('rel').hidden = true; try { localStorage.setItem(GUARDA, JSON.stringify(p)); } catch (e) { /* ignora */ } ok(p); };
    });
  }
  $('rel').onclick = async () => {
    const t = relatorio();
    try { await navigator.clipboard.writeText(t); msg('Relatório copiado. Cole na conversa com o suporte do Fiscaliza.'); } catch (e) { prompt('Copie o relatório:', t); }
  };

  async function buscar() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(GUARDA) || 'null'); } catch (e) { p = null; }
    if (p && p.comp) {
      // Confere se o pedido guardado ainda funciona (a sessão ou o portal podem ter mudado).
      try { if (!(await pedir(p, p.comp.a, p.comp.mm))) p = null; } catch (e) { p = null; }
      if (!p) localStorage.removeItem(GUARDA);
    } else p = null;
    if (!p) p = await aprender();
    const hoje = new Date(); let a = hoje.getFullYear(), mm = hoje.getMonth() + 1;
    const lista = [], hashes = new Set(); let falhas = 0, n = 0;
    while (falhas < 18 && n < 360) {
      n++; msg(`Buscando ${p2(mm)}/${a}… (${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'} até agora)`); prog(n % 18, 18);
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
    if (!lista.length) { msg('Não achei recibos nesta conta. Confira se você entrou no portal com o seu login de servidor.', true); return; }
    msg(`Achei ${lista.length} ${lista.length === 1 ? 'recibo' : 'recibos'}.`);
    $('env').hidden = false; $('env').textContent = `Enviar ${lista.length} ao Fiscaliza`;
  }).catch((e) => { prog(); msg(e.message || 'Não deu para buscar os recibos.', true); });
})();
