/* Favorito "Enviar ao Fiscaliza" no Portal da Transparência (Atende.Net, da IPM): favorito.js carrega este arquivo quando a página é do portal da transparência.
   Abre as consultas uma por uma num quadro, escolhe entidade, categoria e ano, clica em Consultar, pede o arquivo na impressora e guarda. A verificação contra robôs é
   SEMPRE da pessoa: aqui só se espera ela marcar a caixa. Nada neste arquivo clica nela, lê ou mexe no controle dela. No fim, os arquivos vão para a aba do Fiscaliza por postMessage. */
(function () {
  'use strict';
  const BASE = new URL(document.currentScript ? document.currentScript.src : 'https://fiscaliza-app.pages.dev/').origin;
  if (window.__fiscalizaTransp) { window.__fiscalizaTransp.mostrar(); return; }

  const ANO = new Date().getFullYear(), MES = new Date().getMonth() + 1, TODAS = 'TODAS AS ENTIDADES';
  const CIDADE = 'MUNICIPIO DE INDAIAL', SAUDE = 'FUNDO MUNICIPAL DE SAUDE', ORDEM = 'ordem-cronologica-para-pagamento';
  // campos: [nome da caixa no portal, texto ou valor da op\u00e7\u00e3o]. O que n\u00e3o est\u00e1 aqui fica como o portal j\u00e1 traz (ano atual, todas as entidades).
  const pagamentos = (cats, extra) => [[CIDADE, 'Munic\u00edpio'], [SAUDE, 'Fundo de Sa\u00fade']].flatMap(([entidade, curto]) => cats.map(([n, nome]) => ({ id: `${ORDEM}|${curto}|${n}`, slug: ORDEM, nome: `Pagamentos de ${nome}, ${curto}`, grupo: extra ? 'Pagamentos: loca\u00e7\u00f5es e obras' : 'Pagamentos do m\u00eas', formato: 'pdf', entidade, campos: [['clicodigo', entidade], ['categoria', n], ['liquidacao_ano', String(ANO)]] })));
  const outras = (grupo, l) => l.map(([slug, nome, campos, entidade]) => ({ id: slug, slug, nome, grupo, formato: 'csv', entidade: entidade || TODAS, campos: campos || [] }));
  const LISTA = [
    ...pagamentos([['1', 'bens'], ['3', 'servi\u00e7os']]), ...pagamentos([['2', 'loca\u00e7\u00f5es'], ['4', 'obras']], true),
    ...outras('Contratos, compras e obras', [['contratos-e-seus-aditivos', 'Contratos e aditivos'], ['compras', 'Compras'], ['obras', 'Obras'], ['obras-paralisadas', 'Obras paralisadas']]),
    ...outras('Receitas', [['receitas-orcamentarias', 'Receitas or\u00e7ament\u00e1rias'], ['tributos-arrecadados', 'Tributos arrecadados'], ['emenda-parlamentar', 'Emendas parlamentares'], ['convenios-de-receita-estadouniao-e-emendas', 'Conv\u00eanios de receita']]),
    ...outras('Despesas e metas', [['empenho-emitido', 'Empenhos emitidos'], ['restos-a-pagar', 'Restos a pagar'], ['transf-terceiros-convenios-com-repasse', 'Repasses a entidades'], ['programas-e-acoes', 'Programas e a\u00e7\u00f5es', [['mes', String(MES).padStart(2, '0')]]]]),
    ...outras('Servidores', [['despesas-com-pessoal', 'Despesas com pessoal'], ['despesas-com-diarias', 'Di\u00e1rias'], ['resumo-funcionario-por-regime', 'Servidores por regime', [['clicodigo', CIDADE]], CIDADE], ['relacao-de-funcionarios', 'Rela\u00e7\u00e3o de servidores', [['clicodigo', CIDADE]], CIDADE]]),
  ];

  // Os servidores passaram a vir com os nomes: o nome novo faz a entrega antiga, s\u00f3 com somas, n\u00e3o contar como feita.
  for (const x of LISTA) if (x.grupo === 'Servidores') x.id += '|nomes';

  // ---------- o que j\u00e1 foi entregue neste navegador, para continuar de onde parou ----------
  const GUARDA = 'fiscaliza_transparencia';
  let entregues = {}; try { entregues = JSON.parse(localStorage.getItem(GUARDA) || '{}') || {}; } catch (e) { entregues = {}; }
  const dias = (id) => (entregues[id] ? Math.floor((Date.now() - entregues[id]) / 864e5) : null), recente = (id) => dias(id) != null && dias(id) < 25;

  // ---------- quadro na tela do portal ----------
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;z-index:2147483646;inset:0';
  const raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = `<style>
    *{box-sizing:border-box}.f{position:absolute;inset:0;background:rgba(15,23,42,.55);display:flex;gap:12px;padding:14px;font:14px/1.45 "Segoe UI",system-ui,sans-serif;color:#0f172a}
    .q,.p{background:#fff;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.3);overflow:hidden}
    .q{width:350px;flex:none;display:flex;flex-direction:column;padding:14px 16px}.p{flex:1;display:flex;flex-direction:column;min-width:0}
    .p[hidden]{display:none}.sozinho{justify-content:center}.sozinho .q{width:460px}
    h1{font-size:17px;margin:0 0 4px;display:flex;justify-content:space-between;align-items:center}
    .x{border:0;background:none;font-size:22px;cursor:pointer;color:#64748b}
    #msg{margin:4px 0 8px;color:#334155}#msg.e{color:#b91c1c}
    #lista{overflow:auto;flex:1;min-height:80px;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;padding:4px 0}
    .g{font-weight:600;margin-top:8px}.l{display:flex;gap:8px;align-items:baseline;padding:2px 0 2px 6px}.l small,.g small{color:#64748b}.l .n{flex:1}
    .ok{color:#15803d}.ruim{color:#b91c1c}.vez{background:#dbeafe;border-radius:8px}
    .b{margin-top:8px;border:0;border-radius:10px;padding:10px 14px;font:inherit;font-weight:600;cursor:pointer;background:#2563eb;color:#fff;width:100%}
    .b[disabled]{opacity:.5;cursor:default}.b[hidden]{display:none}.c{background:#e2e8f0;color:#0f172a}.dois{display:flex;gap:8px}
    #aviso{padding:12px 16px;font-size:16px;font-weight:600;background:#dbeafe}#aviso.sua{background:#fde047}
    iframe{flex:1;border:0;width:100%}
  </style><div class="f sozinho"><div class="q"><h1>Buscar no portal <button class="x" title="Fechar" aria-label="Fechar">\u00d7</button></h1>
    <div id="msg" role="status"></div><div id="lista"></div>
    <button class="b" id="ir">Come\u00e7ar</button><div class="dois"><button class="b c" id="pular" hidden>Pular este</button><button class="b c" id="parar" hidden>Parar</button></div>
    <button class="b" id="env" hidden></button><button class="b c" id="rel" hidden>Copiar relat\u00f3rio para o suporte</button></div>
    <div class="p" hidden><div id="aviso" role="status"></div></div></div>`;
  const $ = (id) => raiz.getElementById(id), quadro = raiz.querySelector('.p');
  const msg = (t, erro) => { $('msg').textContent = t; $('msg').className = erro ? 'e' : ''; };
  const aviso = (t, sua) => { $('aviso').textContent = t; $('aviso').className = sua ? 'sua' : ''; };
  document.body.appendChild(host);
  window.__fiscalizaTransp = { mostrar: () => { if (!host.isConnected) document.body.appendChild(host); }, LISTA };
  let correndo = false, parar = false, soltar = null, arquivos = [];
  const estado = {}; // id \u2192 [classe, texto]
  const marcados = new Set(LISTA.filter((x) => !recente(x.id)).map((x) => x.id));
  raiz.querySelector('.x').onclick = () => {
    const falta = arquivos.filter((a) => !a.entregue).length;
    if (correndo || falta) { msg(falta ? `H\u00e1 ${falta} arquivo(s) que ainda n\u00e3o foram para o Fiscaliza. Clique em "Enviar ao Fiscaliza" ou recarregue a p\u00e1gina para desistir.` : 'Clique em Parar antes de fechar.', true); return; }
    host.remove(); delete window.__fiscalizaTransp;
  };

  function desenhar(vez) {
    const l = $('lista'); l.textContent = ''; let grupo = '';
    for (const x of LISTA) {
      if (x.grupo !== grupo) {
        grupo = x.grupo; const ids = LISTA.filter((y) => y.grupo === grupo).map((y) => y.id), g = document.createElement('label'); g.className = 'g l';
        const c = document.createElement('input'); c.type = 'checkbox'; c.checked = ids.every((i) => marcados.has(i)); c.indeterminate = !c.checked && ids.some((i) => marcados.has(i)); c.disabled = correndo;
        c.onchange = () => { ids.forEach((i) => (c.checked ? marcados.add(i) : marcados.delete(i))); desenhar(); }; g.append(c, grupo); l.append(g);
      }
      const d = document.createElement('label'); d.className = 'l' + (x.id === vez ? ' vez' : '');
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = marcados.has(x.id); c.disabled = correndo; c.onchange = () => { c.checked ? marcados.add(x.id) : marcados.delete(x.id); desenhar(); };
      const n = document.createElement('span'); n.className = 'n'; n.textContent = x.nome;
      const s = document.createElement('small'), e = estado[x.id]; s.textContent = e ? e[1] : recente(x.id) ? (dias(x.id) ? `enviado h\u00e1 ${dias(x.id)} dia(s)` : 'enviado hoje') : ''; if (e) s.className = e[0];
      d.append(c, n, s); l.append(d); if (x.id === vez) d.scrollIntoView({ block: 'nearest' });
    }
    const n = LISTA.filter((x) => marcados.has(x.id)).length, falta = arquivos.filter((a) => !a.entregue).length;
    $('ir').hidden = correndo; $('ir').disabled = !n; $('ir').textContent = n ? `Buscar ${n} ${n === 1 ? 'arquivo' : 'arquivos'}` : 'Escolha o que buscar'; $('ir').className = falta ? 'b c' : 'b';
    $('pular').hidden = $('parar').hidden = !correndo; $('env').hidden = correndo || !falta; $('env').textContent = `Enviar ${falta} ao Fiscaliza`;
  }

  // ---------- a consulta dentro do quadro ----------
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms)), norma = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const diario = []; const anotar = (t) => { diario.push(new Date().toTimeString().slice(0, 8) + ' ' + t); if (diario.length > 300) diario.shift(); };
  class Pulou extends Error {}
  /* Espera f() dar algo. Sem prazo quando ms \u00e9 nulo: \u00e9 a pessoa quem est\u00e1 com a vez. "Pular" e "Parar" soltam a espera. */
  async function esperar(f, ms, erro) {
    const fim = ms == null ? Infinity : Date.now() + ms; let solto = false; soltar = () => { solto = true; };
    for (;;) { if (solto) throw new Pulou(); let v = null; try { v = f(); } catch (e) { /* a p\u00e1gina ainda est\u00e1 abrindo */ } if (v) return v; if (Date.now() > fim) throw new Error(erro); await pausa(250); }
  }
  const visivel = (e) => !!e && e.getClientRects().length > 0;
  const verificando = (W) => [...W.document.querySelectorAll('[id^="turnstile-widget"],.g-recaptcha,.cf-turnstile')].some(visivel);
  let tela = null; // { slug, W, frame }
  async function abrir(slug) {
    if (tela && tela.slug === slug && tela.frame.isConnected) return tela.W; // mesma consulta: n\u00e3o recarrega
    if (tela) tela.frame.remove(); tela = null;
    // A p\u00e1gina da consulta traz o endere\u00e7o do quadro dela; aqui abre s\u00f3 o quadro, sem o cabe\u00e7alho do portal.
    const aux = document.createElement('iframe'); aux.style.cssText = 'position:absolute;width:1000px;height:600px;left:-2000px;top:0'; aux.src = '/transparencia/item/' + slug; document.body.appendChild(aux);
    let endereco; try { endereco = await esperar(() => [...aux.contentDocument.querySelectorAll('iframe')].map((x) => x.src).find((u) => u.includes('/item/embed/') && new URL(u).origin === location.origin), 40000, 'a p\u00e1gina n\u00e3o abriu ou n\u00e3o tem mais esta consulta'); } finally { aux.remove(); }
    const frame = document.createElement('iframe'); frame.title = 'Consulta do portal'; frame.src = endereco; quadro.appendChild(frame);
    tela = { slug, frame, W: frame.contentWindow };
    await esperar(() => frame.contentDocument.readyState === 'complete' && frame.contentDocument.querySelector('input[name=consultar]'), 60000, 'a consulta n\u00e3o abriu');
    tela.W = frame.contentWindow; ouvir(tela.W); await pausa(1500);
    return tela.W;
  }
  let consultas = 0, captura = null; // consultas: respostas do portal ao Consultar; captura: quem espera o arquivo
  function ouvir(W) {
    const X = W.XMLHttpRequest.prototype, open0 = X.open;
    X.open = function (m, u) {
      if (/processo=processaDados(&|$)/.test(u) && /aca=101(&|$)/.test(u)) this.addEventListener('loadend', () => { anotar(`consulta respondeu ${this.status} ${(this.getResponseHeader('exception-info') || '').slice(0, 120)}`); consultas++; });
      return open0.apply(this, arguments);
    };
    const entrega = (r) => { if (!captura) return false; const c = captura; captura = null; c(r); return true; };
    // PDF: o portal recebe o arquivo e monta o leitor dele. Os outros formatos: um formul\u00e1rio que abriria outra aba.
    const cou = W.URL.createObjectURL; W.URL.createObjectURL = function (b) { if (b && typeof b.arrayBuffer === 'function') entrega({ blob: b }); return cou.apply(this, arguments); };
    const sub0 = W.HTMLFormElement.prototype.submit; W.HTMLFormElement.prototype.submit = function () { if (captura && this.elements.namedItem('parametro') && entrega({ pedido: { url: new URL(this.getAttribute('action'), this.ownerDocument.baseURI).href, corpo: new URLSearchParams([...new W.FormData(this).entries()].filter(([, v]) => typeof v === 'string')).toString() } })) return; return sub0.apply(this, arguments); };
  }
  async function bytesDe(r) {
    if (r.blob) return new Uint8Array(await r.blob.arrayBuffer());
    const x = await fetch(r.pedido.url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: r.pedido.corpo });
    anotar(`arquivo respondeu ${x.status} ${x.headers.get('content-type') || ''} ${(x.headers.get('exception-info') || '').slice(0, 120)}`);
    if (!x.ok || x.headers.get('exception-info')) throw new Error('o portal n\u00e3o entregou o arquivo'); return new Uint8Array(await x.arrayBuffer());
  }
  async function escolher(W, nome, alvo) {
    const s = [...W.document.querySelectorAll('select')].find((x) => x.name === nome); if (!s) throw new Error(`o portal n\u00e3o tem mais a caixa "${nome}"`);
    const o = [...s.options].find((x) => x.value === alvo) || [...s.options].find((x) => norma(x.text) === norma(alvo)); if (!o) throw new Error(`o portal n\u00e3o tem a op\u00e7\u00e3o "${alvo}"`);
    if (s.value !== o.value) { s.value = o.value; for (const t of ['input', 'change']) s.dispatchEvent(new W.Event(t, { bubbles: true })); await pausa(600); }
    if (s.value !== o.value) throw new Error(`o portal n\u00e3o aceitou "${alvo}"`);
  }
  const totalDaTela = (W) => { const m = [...W.document.querySelectorAll('label')].map((x) => x.textContent.trim().match(/^Total:?\s+([\d.]+)$/)).filter(Boolean).pop(); return m ? Number(m[1].replace(/\./g, '')) : null; };
  const suaVez = (W, texto) => (verificando(W) ? aviso('Sua vez: marque a caixa "Confirme que \u00e9 humano" aqui embaixo.', true) : aviso(texto));
  const fecharJanelas = (W) => { const f = W.document.querySelector('.btn-fechar-relatorio'); if (f) f.click(); for (const b of W.document.querySelectorAll('[id^="janela_"][id*="_107_"] button[name=fechar]')) if (visivel(b)) b.click(); };

  /* Um arquivo. \u2192 { bytes, total } ou null, quando a consulta n\u00e3o tem nenhuma linha. */
  async function buscar(x) {
    aviso(`Abrindo ${x.nome}\u2026`); const W = await abrir(x.slug);
    for (const [nome, alvo] of x.campos) await escolher(W, nome, alvo);
    const antes = consultas; anotar('Consultar'); W.document.querySelector('input[name=consultar]').click();
    const limite = { t: Date.now() }; // o prazo s\u00f3 corre enquanto n\u00e3o \u00e9 a vez da pessoa
    const andando = (texto, ms) => { suaVez(W, texto); if (verificando(W)) limite.t = Date.now(); if (Date.now() - limite.t > ms) throw new Error('o portal demorou demais'); };
    const passo = async (f, texto, ms) => { limite.t = Date.now(); let falha = null; await esperar(() => { try { andando(texto, ms); } catch (e) { falha = e; return true; } return f(); }); if (falha) throw falha; };
    await passo(() => consultas > antes, `Consultando ${x.nome}\u2026`, 120000);
    await pausa(1500); const total = totalDaTela(W); anotar('total ' + total); if (total === 0) return null;
    aviso(`Pedindo o arquivo de ${x.nome}\u2026`); W.document.querySelector('input[name=imprimir]').click();
    let formato = null; await passo(() => (formato = [...W.document.querySelectorAll('select[name=formato]')].filter(visivel).pop()), 'Abrindo a janela da impressora\u2026', 60000);
    await pausa(500); const janela = formato.closest('[id^="janela_"]') || W.document;
    if (![...formato.options].some((o) => o.value === x.formato)) throw new Error('o portal n\u00e3o oferece mais este formato');
    if (formato.value !== x.formato) { formato.value = x.formato; for (const t of ['input', 'change']) formato.dispatchEvent(new W.Event(t, { bubbles: true })); await pausa(400); }
    let r = null; captura = (v) => { r = v; }; anotar('Confirmar ' + x.formato); janela.querySelector('button[name=confirmar]').click();
    try { await passo(() => r, `Esperando o arquivo de ${x.nome}\u2026`, 300000); } finally { captura = null; }
    const b = await bytesDe(r), ini = new TextDecoder('latin1').decode(b.slice(0, 300)).trim(); anotar(`${b.length} bytes`);
    if (x.formato === 'pdf' ? !ini.startsWith('%PDF') : !b.length || /^(<|\{"?(exce|erro|error))/i.test(ini)) throw new Error('o que veio do portal n\u00e3o \u00e9 o arquivo');
    return { bytes: b, total };
  }

  async function correr() {
    const fila = LISTA.filter((x) => marcados.has(x.id)); correndo = true; parar = false; quadro.hidden = false; raiz.querySelector('.f').classList.remove('sozinho'); $('rel').hidden = true;
    let feitos = 0, ruins = 0;
    for (const [i, x] of fila.entries()) {
      if (parar) break;
      estado[x.id] = ['', 'buscando\u2026']; desenhar(x.id); msg(`Arquivo ${i + 1} de ${fila.length}. Quando a faixa ficar amarela, marque a caixa da verifica\u00e7\u00e3o.`); anotar('== ' + x.id);
      try {
        const r = await buscar(x); if (tela) { fecharJanelas(tela.W); await pausa(800); }
        marcados.delete(x.id);
        if (!r) estado[x.id] = ['', 'sem dados'];
        else { arquivos = arquivos.filter((a) => a.id !== x.id); arquivos.push({ id: x.id, slug: x.slug, nome: `${x.id.replace(/\|/g, ' ')} ${ANO}.${x.formato}`, entidade: x.entidade, ano: ANO, total: r.total, bytes: r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength) }); estado[x.id] = ['ok', '\u2713 pronto']; feitos++; }
      } catch (e) {
        if (tela) { tela.frame.remove(); tela = null; } // come\u00e7a a pr\u00f3xima com a tela limpa
        anotar('parou: ' + (e instanceof Pulou ? 'pulou' : e.message)); if (e instanceof Pulou) estado[x.id] = ['', 'pulado']; else { estado[x.id] = ['ruim', 'n\u00e3o deu']; ruins++; estado[x.id][1] = 'n\u00e3o deu: ' + e.message; }
      }
      desenhar();
    }
    if (tela) { tela.frame.remove(); tela = null; } correndo = false; quadro.hidden = true; raiz.querySelector('.f').classList.add('sozinho'); $('rel').hidden = !ruins; desenhar();
    msg(feitos ? `${feitos === 1 ? '1 arquivo pronto' : feitos + ' arquivos prontos'}. Clique em Enviar.${ruins ? ` ${ruins} n\u00e3o ${ruins === 1 ? 'deu' : 'deram'} certo.` : ''}` : ruins ? 'Nenhum arquivo veio. Copie o relat\u00f3rio e mande ao suporte.' : 'Nenhum arquivo novo.', !feitos && ruins > 0);
  }
  $('ir').onclick = () => { if (!correndo) correr(); };
  $('pular').onclick = () => { if (soltar) soltar(); };
  $('parar').onclick = () => { parar = true; if (soltar) soltar(); };
  $('rel').onclick = async () => {
    // S\u00f3 o que o favorito fez: nenhum conte\u00fado dos arquivos e nada digitado pela pessoa.
    const t = ['Relat\u00f3rio do favorito da Transpar\u00eancia', ...LISTA.filter((x) => estado[x.id]).map((x) => `${x.id}: ${estado[x.id][1]}`), ...diario].join('\n');
    try { await navigator.clipboard.writeText(t); msg('Relat\u00f3rio copiado. Cole na conversa com o suporte do Fiscaliza.'); } catch (e) { prompt('Copie o relat\u00f3rio:', t); }
  };

  // ---------- entrega ao Fiscaliza ----------
  let ouvinte = null;
  $('env').onclick = () => {
    const w = window.open(BASE + '/#/transparencia', 'fiscaliza_transparencia'); if (!w) { msg('O navegador bloqueou a janela do Fiscaliza. Libere as janelas deste site e clique de novo.', true); return; }
    const lote = arquivos.filter((a) => !a.entregue); let enviado = false; msg('Abrindo o Fiscaliza\u2026 Se pedir, entre com o seu usu\u00e1rio de Administrador.');
    if (ouvinte) window.removeEventListener('message', ouvinte);
    ouvinte = (e) => {
      if (e.origin !== BASE || e.source !== w || !e.data) return;
      if (e.data.fiscaliza === 'pronto-transparencia' && !enviado) { enviado = true; msg('Entregando\u2026'); w.postMessage({ fiscaliza: 'transparencia', arquivos: lote.map(({ slug, nome, entidade, ano, total, bytes }) => ({ slug, nome, entidade, ano, total, bytes })) }, BASE); }
      else if (e.data.fiscaliza === 'salvos-transparencia' && Array.isArray(e.data.nomes)) {
        for (const a of lote) if (e.data.nomes.includes(a.nome)) { a.entregue = true; a.bytes = null; entregues[a.id] = Date.now(); estado[a.id] = ['ok', '\u2713 no Fiscaliza']; }
        try { localStorage.setItem(GUARDA, JSON.stringify(entregues)); } catch (x) { /* ignora */ }
        const sobra = lote.filter((a) => !a.entregue).length; msg(sobra ? `${lote.length - sobra} salvo(s). ${sobra} n\u00e3o foram salvos no Fiscaliza.` : 'Tudo salvo no Fiscaliza.'); desenhar();
      }
    };
    window.addEventListener('message', ouvinte);
  };

  msg('Escolha o que buscar. O favorito faz o caminho e para na verifica\u00e7\u00e3o contra rob\u00f4s: s\u00f3 voc\u00ea marca a caixa. D\u00e1 para parar e continuar depois.'); desenhar();
})();
