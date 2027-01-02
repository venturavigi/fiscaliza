/* Favorito "Enviar ao Fiscaliza" no Portal da Transparência (Atende.Net, da IPM): favorito.js carrega este arquivo quando a página é do portal da transparência.
   Abre as consultas uma por uma num quadro, escolhe entidade, categoria e ano, clica em Consultar, pede o arquivo na impressora e guarda. A verificação contra robôs é
   SEMPRE da pessoa: aqui só se espera ela marcar a caixa. Nada neste arquivo clica nela, lê ou mexe no controle dela. No fim, os arquivos vão para a aba do Fiscaliza por postMessage. */
(function () {
  'use strict';
  const BASE = new URL(document.currentScript ? document.currentScript.src : 'https://fiscaliza-app.pages.dev/').origin;
  if (window.__fiscalizaTransp) { window.__fiscalizaTransp.mostrar(); return; }

  const ANO = new Date().getFullYear(), MES = new Date().getMonth() + 1, TODAS = 'TODAS AS ENTIDADES';
  const CIDADE = 'MUNICIPIO DE INDAIAL', SAUDE = 'FUNDO MUNICIPAL DE SAUDE', ORDEM = 'ordem-cronologica-para-pagamento';
  // campos(ano): [nome da caixa no portal, texto ou valor da op\u00e7\u00e3o, tipo]. Tipo: nada = lista de op\u00e7\u00f5es; 'multi' = lista com caixas de marcar; 'texto' = data. O que n\u00e3o est\u00e1 aqui fica como o portal traz.
  // unica: n\u00e3o tem ano, vem tudo de uma vez. modo: 'arquivos' l\u00ea a lista de arquivos que j\u00e1 vem na p\u00e1gina; 'documentos' l\u00ea a tabela na tela. Sem modo, \u00e9 uma consulta com impressora.
  const doAno = (caixa, tipo) => (a) => [[caixa, String(a), tipo]], datas = (a) => [['dataInicial', `01/01/${a}`, 'texto'], ['dataFinal', `31/12/${a}`, 'texto']];
  const folha = (a) => [['clicodigo', CIDADE], ...(a < ANO ? [['PeriodoFolha.odoMesAno', `12/${a}`]] : [])]; // no ano atual, o \u00faltimo m\u00eas que o portal j\u00e1 traz
  const pagamentos = (cats, extra) => [[CIDADE, 'Munic\u00edpio'], [SAUDE, 'Fundo de Sa\u00fade']].flatMap(([entidade, curto]) => cats.map(([n, nome]) => ({ id: `${ORDEM}|${curto}|${n}`, slug: ORDEM, nome: `Pagamentos de ${nome}, ${curto}`, grupo: extra ? 'Pagamentos: loca\u00e7\u00f5es e obras' : 'Pagamentos: bens e servi\u00e7os', formato: 'pdf', entidade, campos: (a) => [['clicodigo', entidade], ['categoria', n], ['liquidacao_ano', String(a)]] })));
  const outras = (grupo, l) => l.map(([slug, nome, campos, extra]) => ({ id: slug, slug, nome, grupo, formato: 'csv', entidade: TODAS, unica: !campos, campos: campos || (() => []), ...extra }));
  const LISTA = [
    ...pagamentos([['1', 'bens'], ['3', 'servi\u00e7os']]), ...pagamentos([['2', 'loca\u00e7\u00f5es'], ['4', 'obras']], true),
    ...outras('Pagamentos j\u00e1 feitos', [['pagamentos', 'Pagamentos feitos, com a data', datas]]),
    ...outras('Contratos, compras e obras', [['contratos-e-seus-aditivos', 'Contratos e aditivos', doAno('ano_contrato_superior', 'multi')], ['compras', 'Compras', doAno('ano', 'multi')], ['obras', 'Obras', doAno('ano')], ['obras-paralisadas', 'Obras paralisadas', doAno('loaano')]]),
    ...outras('Parcerias e conv\u00eanios', [['termos-de-fomento-colaboracao', 'Parcerias com associa\u00e7\u00f5es', null, { modo: 'arquivos' }], ['convenios', 'Conv\u00eanios', null, { modo: 'arquivos' }], ['transf-terceiros-convenios-com-repasse', 'Repasses a entidades', doAno('sbvano')]]),
    ...outras('Receitas', [['receitas-orcamentarias', 'Receitas or\u00e7ament\u00e1rias', datas], ['tributos-arrecadados', 'Tributos arrecadados', datas], ['emenda-parlamentar', 'Emendas parlamentares'], ['convenios-de-receita-estadouniao-e-emendas', 'Conv\u00eanios de receita', doAno('Loa.ano')]]),
    ...outras('Despesas e metas', [['empenho-emitido', 'Empenhos emitidos', doAno('loaano')], ['restos-a-pagar', 'Restos a pagar'], ['programas-e-acoes', 'Programas e a\u00e7\u00f5es', (a) => [['loaano', String(a)], ['mes', a < ANO ? '12' : String(MES).padStart(2, '0')]]]]),
    ...outras('Servidores', [['despesas-com-pessoal', 'Despesas com pessoal', doAno('tbempenho.loaano')], ['despesas-com-diarias', 'Di\u00e1rias', doAno('loaano')], ['resumo-funcionario-por-regime', 'Servidores por regime', folha, { entidade: CIDADE }], ['relacao-de-funcionarios', 'Rela\u00e7\u00e3o de servidores', folha, { entidade: CIDADE }]]),
    ...outras('Documentos do or\u00e7amento', [['lei-orcamentaria-anual-loa', 'Or\u00e7amento do ano (LOA)'], ['lei-diretrizes-orcamentarias-ldo', 'Diretrizes do or\u00e7amento (LDO)'], ['plano-plurianual-ppa', 'Plano Plurianual (PPA)'], ['gestao-fiscal', 'Gest\u00e3o fiscal'], ['prestacao-de-contas-anual', 'Presta\u00e7\u00e3o de contas']].map((x) => [...x, null, { modo: 'documentos' }])),
    ...outras('Documentos do or\u00e7amento', [['inspecoes-e-auditorias-internas', 'Auditorias internas', null, { modo: 'arquivos' }]]),
  ];
  const ANOS = Array.from({ length: ANO - 2017 }, (_, i) => ANO - i); // at\u00e9 2018

  // Os servidores passaram a vir com os nomes: o nome novo faz a entrega antiga, s\u00f3 com somas, n\u00e3o contar como feita.
  for (const x of LISTA) if (x.grupo === 'Servidores') x.id += '|nomes'; else if (x.slug === 'empenho-emitido') x.id += '|2'; // e os empenhos, porque algumas linhas chegavam partidas

  // ---------- o que j\u00e1 foi entregue neste navegador, para continuar de onde parou ----------
  const GUARDA = 'fiscaliza_transparencia';
  let entregues = {}; try { entregues = JSON.parse(localStorage.getItem(GUARDA) || '{}') || {}; } catch (e) { entregues = {}; }
  for (const k of Object.keys(entregues)) if (!/\|20\d\d$/.test(k)) { entregues[`${k}|${new Date(entregues[k]).getFullYear()}`] = entregues[k]; delete entregues[k]; } // as buscas de antes n\u00e3o tinham o ano no nome
  const dias = (id) => (entregues[id] ? Math.floor((Date.now() - entregues[id]) / 864e5) : null);
  // Ano fechado que j\u00e1 veio inteiro n\u00e3o muda mais; o atual vale por 25 dias.
  const recente = (t) => dias(t.id) != null && (dias(t.id) < 25 || (!t.x.unica && t.ano < ANO && new Date(entregues[t.id]).getFullYear() > t.ano));

  // ---------- quadro na tela do portal ----------
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;z-index:2147483646;inset:0';
  const raiz = host.attachShadow({ mode: 'open' });
  raiz.innerHTML = `<style>
    *{box-sizing:border-box}.f{position:absolute;inset:0;background:rgba(15,23,42,.55);display:flex;gap:12px;padding:14px;font:14px/1.45 "Segoe UI",system-ui,sans-serif;color:#0f172a}
    .q,.p{background:#fff;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.3);overflow:hidden}
    .q{width:370px;flex:none;display:flex;flex-direction:column;padding:14px 16px}.p{flex:1;display:flex;flex-direction:column;min-width:0}
    .p[hidden]{display:none}.sozinho{justify-content:center}.sozinho .q{width:560px}
    .anos{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}.anos label{border:1px solid #cbd5e1;border-radius:999px;padding:3px 11px;cursor:pointer;user-select:none}.anos label.sim{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}
    .anos input{position:absolute;opacity:0;width:0;height:0}.anos label:focus-within{outline:2px solid #0f172a;outline-offset:1px}.so{display:flex;gap:8px;margin-bottom:8px;color:#334155}[hidden]{display:none!important}
    .l .s{display:flex;flex-wrap:wrap;gap:1px 7px;justify-content:flex-end;max-width:62%;text-align:right}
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
    <div id="msg" role="status"></div><div id="opcoes"><b>Quais anos</b><div class="anos" id="anos"></div><label class="so"><input type="checkbox" id="novos" checked> Deixar de fora o que j\u00e1 foi enviado</label></div><div id="lista"></div>
    <button class="b" id="ir">Come\u00e7ar</button><div class="dois"><button class="b c" id="pular" hidden>Pular este</button><button class="b c" id="parar" hidden>Parar</button></div>
    <button class="b" id="env" hidden></button><button class="b c" id="rel" hidden>Copiar relat\u00f3rio para o suporte</button></div>
    <div class="p" hidden><div id="aviso" role="status"></div></div></div>`;
  const $ = (id) => raiz.getElementById(id), quadro = raiz.querySelector('.p');
  const msg = (t, erro) => { $('msg').textContent = t; $('msg').className = erro ? 'e' : ''; };
  const aviso = (t, sua) => { $('aviso').textContent = t; $('aviso').className = sua ? 'sua' : ''; };
  document.body.appendChild(host);
  window.__fiscalizaTransp = { mostrar: () => { if (!host.isConnected) document.body.appendChild(host); }, LISTA };
  let correndo = false, parar = false, vez = null, arquivos = []; // vez: { pular, ac }, o arquivo que est\u00e1 sendo buscado
  const estado = {}; // id \u2192 [classe, texto]
  const marcados = new Set(LISTA.map((x) => x.id)), anos = new Set([ANO]);
  const tarefasDe = (x) => (x.unica ? [ANO] : ANOS.filter((a) => anos.has(a))).map((ano) => ({ id: `${x.id}|${ano}`, x, ano, nome: x.unica ? x.nome : `${x.nome}, ${ano}` }));
  const fazer = () => LISTA.filter((x) => marcados.has(x.id)).flatMap(tarefasDe).filter((t) => !$('novos').checked || !(recente(t) || arquivos.some((a) => a.id === t.id)));
  raiz.querySelector('.x').onclick = () => {
    const falta = arquivos.filter((a) => !a.entregue).length;
    if (correndo || falta) { msg(falta ? `${falta === 1 ? 'H\u00e1 1 arquivo que ainda n\u00e3o foi' : `H\u00e1 ${falta} arquivos que ainda n\u00e3o foram`} para o Fiscaliza. Clique em "Enviar ao Fiscaliza" ou recarregue a p\u00e1gina para desistir.` : 'Clique em Parar antes de fechar.', true); return; }
    host.remove(); delete window.__fiscalizaTransp;
  };

  function desenhar(atual) {
    const l = $('lista'), rolagem = l.scrollTop; l.textContent = ''; let grupo = '';
    $('opcoes').hidden = correndo; $('anos').textContent = '';
    for (const a of ANOS) { const d = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.checked = anos.has(a); d.className = c.checked ? 'sim' : ''; c.onchange = () => { c.checked ? anos.add(a) : anos.delete(a); desenhar(); raiz.querySelector(`#anos input[aria-label="${a}"]`).focus(); }; c.setAttribute('aria-label', a); d.append(c, String(a)); $('anos').append(d); }
    for (const x of LISTA) {
      if (x.grupo !== grupo) {
        grupo = x.grupo; const ids = LISTA.filter((y) => y.grupo === grupo).map((y) => y.id), g = document.createElement('label'); g.className = 'g l';
        const c = document.createElement('input'); c.type = 'checkbox'; c.checked = ids.every((i) => marcados.has(i)); c.indeterminate = !c.checked && ids.some((i) => marcados.has(i)); c.disabled = correndo;
        c.onchange = () => { ids.forEach((i) => (c.checked ? marcados.add(i) : marcados.delete(i))); desenhar(); }; g.append(c, grupo); l.append(g);
      }
      const ts = tarefasDe(x), d = document.createElement('label'); d.className = 'l' + (atual && atual.x === x ? ' vez' : '');
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = marcados.has(x.id); c.disabled = correndo; c.onchange = () => { c.checked ? marcados.add(x.id) : marcados.delete(x.id); desenhar(); };
      const n = document.createElement('span'); n.className = 'n'; n.textContent = x.nome; const s = document.createElement('span'); s.className = 's';
      for (const t of ts) { const e = estado[t.id] || (recente(t) ? ['', dias(t.id) ? `enviado h\u00e1 ${dias(t.id) === 1 ? '1 dia' : dias(t.id) + ' dias'}` : 'enviado hoje'] : null); if (!e) continue; const m = document.createElement('small'); m.className = e[0]; m.textContent = (ts.length > 1 ? `${t.ano}: ` : '') + e[1]; s.append(m); }
      d.append(c, n, s); l.append(d); if (atual && atual.x === x) d.scrollIntoView({ block: 'nearest' });
    }
    if (!atual) l.scrollTop = rolagem;
    const n = fazer().length, falta = arquivos.filter((a) => !a.entregue).length;
    $('ir').hidden = correndo; $('ir').disabled = !n; $('ir').textContent = n ? `Buscar ${n} ${n === 1 ? 'arquivo' : 'arquivos'}` : !marcados.size ? 'Escolha o que buscar' : !anos.size && LISTA.some((x) => marcados.has(x.id) && !x.unica) ? 'Escolha pelo menos um ano' : 'Tudo isto j\u00e1 foi buscado'; $('ir').className = falta ? 'b c' : 'b';
    $('pular').hidden = $('parar').hidden = !correndo; $('env').hidden = correndo || !falta; $('env').textContent = `Enviar ${falta} ao Fiscaliza`;
  }

  // ---------- a consulta dentro do quadro ----------
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms)), norma = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const diario = []; const anotar = (t) => { diario.push(new Date().toTimeString().slice(0, 8) + ' ' + t); if (diario.length > 300) diario.shift(); };
  class Pulou extends Error {}
  class SemAno extends Error {}
  class Restrito extends Error {}
  /* "Pular" e "Parar" valem em qualquer momento do arquivo: o clique fica guardado em `vez` at\u00e9 o arquivo terminar, e toda espera olha para ele. */
  const conferirVez = () => { if (vez && vez.pular) throw new Pulou(); };
  async function pausa(ms) { const fim = Date.now() + ms; for (;;) { conferirVez(); const falta = fim - Date.now(); if (falta <= 0) return; await dorme(Math.min(150, falta)); } }
  /* Espera f() dar algo. Sem prazo quando ms \u00e9 nulo: \u00e9 a pessoa quem est\u00e1 com a vez. */
  async function esperar(f, ms, erro) {
    const fim = ms == null ? Infinity : Date.now() + ms;
    for (;;) { conferirVez(); let v = null; try { v = f(); } catch (e) { /* a p\u00e1gina ainda est\u00e1 abrindo */ } if (v) return v; if (Date.now() > fim) throw new Error(erro); await pausa(250); }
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
    const x = await fetch(r.pedido.url, { method: 'POST', credentials: 'include', signal: vez.ac.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: r.pedido.corpo });
    anotar(`arquivo respondeu ${x.status} ${x.headers.get('content-type') || ''} ${(x.headers.get('exception-info') || '').slice(0, 120)}`);
    if (!x.ok || x.headers.get('exception-info')) throw new Error('o portal n\u00e3o entregou o arquivo'); return new Uint8Array(await x.arrayBuffer());
  }
  const avisar = (W, e, l) => { for (const t of l) e.dispatchEvent(new W[t.startsWith('key') ? 'KeyboardEvent' : /^(mouse|click)/.test(t) ? 'MouseEvent' : 'Event'](t, { bubbles: true, cancelable: true })); };
  async function escolher(W, nome, alvo, tipo) {
    if (tipo === 'multi') return marcarSo(W, nome, alvo);
    if (tipo === 'texto') {
      const c = [...W.document.querySelectorAll('input')].find((x) => x.name === nome); if (!c) throw new Error(`o portal n\u00e3o tem mais o campo "${nome}"`);
      if (c.value !== alvo) { c.focus(); Object.getOwnPropertyDescriptor(W.HTMLInputElement.prototype, 'value').set.call(c, alvo); avisar(W, c, ['input', 'change']); c.blur(); await pausa(700); }
      if (c.value !== alvo) throw new Error(`o portal n\u00e3o aceitou "${alvo}"`); return;
    }
    const s = [...W.document.querySelectorAll('select')].find((x) => x.name === nome); if (!s) throw new Error(`o portal n\u00e3o tem mais a caixa "${nome}"`);
    const o = [...s.options].find((x) => x.value === alvo) || [...s.options].find((x) => norma(x.text) === norma(alvo)); if (!o) throw /^(\d\d\/)?20\d\d$/.test(alvo) ? new SemAno() : new Error(`o portal n\u00e3o tem a op\u00e7\u00e3o "${alvo}"`);
    if (s.value !== o.value) { s.value = o.value; avisar(W, s, ['input', 'change']); await pausa(900); }
    if (s.value !== o.value) throw new Error(`o portal n\u00e3o aceitou "${alvo}"`);
  }
  /* A lista do portal em que se marcam v\u00e1rios itens: abre, deixa marcado s\u00f3 o ano pedido e fecha. */
  async function marcarSo(W, nome, alvo) {
    const caixa = () => [...W.document.querySelectorAll('.container_select_multiple')].find((x) => x.getAttribute('name') === nome), campo = () => caixa().querySelector('input[type=text]');
    if (!caixa()) throw new Error(`o portal n\u00e3o tem mais a caixa "${nome}"`); if (campo().value.trim() === alvo) return;
    const itens = () => [...W.document.querySelectorAll('.option_lista_multipla li')].filter(visivel), titulo = (li) => (li.getAttribute('aria-label') || li.textContent).trim(), marcado = (li) => { const c = li.querySelector('input[type=checkbox]'); return li.getAttribute('aria-description') === 'selecionado' || (!li.getAttribute('aria-description') && !!c && c.checked); };
    const abrirLista = async () => { avisar(W, campo(), ['mousedown', 'mouseup', 'click']); await esperar(() => itens().length, 8000, `a lista "${nome}" n\u00e3o abriu`); };
    await abrirLista(); if (!itens().some((li) => titulo(li) === alvo)) { avisar(W, W.document.body, ['mousedown', 'mouseup', 'click']); throw new SemAno(); }
    const acertar = async (t, quero) => { for (const alvoDoClique of [(li) => li, (li) => li.querySelector('.estrutura_check_mark') || li, (li) => li.querySelector('label') || li]) { if (!itens().length) await abrirLista(); const li = itens().find((x) => titulo(x) === t); if (!li || marcado(li) === quero) return; avisar(W, alvoDoClique(li), ['mousedown', 'mouseup', 'click']); await pausa(250); } };
    await acertar(alvo, true); for (const t of itens().filter(marcado).map(titulo)) if (t !== alvo) await acertar(t, false);
    avisar(W, W.document.body, ['mousedown', 'mouseup', 'click']); campo().blur(); await pausa(700);
    if (campo().value.trim() !== alvo) throw new Error(`o portal n\u00e3o aceitou "${alvo}" na lista de anos (ficou "${campo().value.slice(0, 40)}")`);
  }
  const totalDaTela = (W) => { const m = [...W.document.querySelectorAll('label')].map((x) => x.textContent.trim().match(/^Total:?\s+([\d.]+)$/)).filter(Boolean).pop(); return m ? Number(m[1].replace(/\./g, '')) : null; };
  const suaVez = (W, texto) => (verificando(W) ? aviso('Sua vez: marque a caixa "Confirme que \u00e9 humano" aqui embaixo.', true) : aviso(texto));
  const fecharJanelas = (W) => { const f = W.document.querySelector('.btn-fechar-relatorio'); if (f) f.click(); for (const b of W.document.querySelectorAll('[id^="janela_"][id*="_107_"] button[name=fechar]')) if (visivel(b)) b.click(); };

  /* O portal \u00e0s vezes fecha o acesso por um tempo quando acha que h\u00e1 pedidos demais. A\u00ed \u00e9 parar e esperar: insistir s\u00f3 piora. */
  let olhou = 0, desde = 0; const restrito = (W) => {
    if (Date.now() - olhou < 1500) return; olhou = Date.now();
    // Com a caixa da verificacao na tela, ainda e a vez da pessoa; so conta quando o aviso fica sozinho por 8 segundos.
    if (verificando(W) || !/seu acesso foi restrito|identificou uma atividade incomum/i.test(W.document.body.textContent)) { desde = 0; return; }
    if (!desde) desde = Date.now(); else if (Date.now() - desde > 8000) { desde = 0; throw new Restrito('o portal restringiu o acesso por um tempo'); }
  };
  const comoCsv = (linhas) => new TextEncoder().encode('\ufeff' + linhas.map((l) => l.map((v) => `"${String(v ?? '').replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  /* Conv\u00eanios, parcerias e auditorias: a p\u00e1gina j\u00e1 traz a lista dos arquivos, sem consulta e sem verifica\u00e7\u00e3o. Guarda o nome, a data e o endere\u00e7o de cada um. */
  async function lerArquivos(x) {
    aviso(`Lendo a lista de ${x.nome}\u2026`); const p = await fetch('/transparencia/item/' + x.slug, { credentials: 'include', signal: vez.ac.signal }); if (!p.ok) throw new Error('a p\u00e1gina n\u00e3o abriu');
    const d = new DOMParser().parseFromString(await p.text(), 'text/html').querySelector('item-transparencia[dados]'); if (!d) throw new Error('a p\u00e1gina n\u00e3o traz mais a lista de arquivos');
    const b = Uint8Array.from(atob(d.getAttribute('dados')), (c) => c.charCodeAt(0)); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('latin1').decode(b); }
    const l = JSON.parse(t).anexo || []; if (!l.length) return null;
    return { total: l.length, bytes: comoCsv([['Grupo', 'Documento', 'Data', 'Link'], ...l.map((a) => [a.agrupador_titulo || x.nome, a.nome, String(a.data_publicacao || '').slice(0, 10), `${location.origin}/atende.php?rot=1&aca=119&ajax=t&processo=viewFile&file=${encodeURIComponent(a.id)}&sistema=wtr&classe=UploadTransparencia`])]) };
  }
  /* LOA, LDO, PPA, gest\u00e3o fiscal e presta\u00e7\u00e3o de contas: uma tabela com os documentos agrupados. Abre cada grupo e l\u00ea as linhas. */
  async function lerDocumentos(x) {
    aviso(`Abrindo ${x.nome}\u2026`); const W = await abrir(x.slug), linhasDe = () => [...W.document.querySelectorAll('table.dados_consulta tr')];
    const vigiar = async (f, ms, erro) => { let fim = Date.now() + ms, falha = null; await esperar(() => { try { restrito(W); } catch (e) { falha = e; return true; } if (verificando(W)) { fim = Date.now() + ms; suaVez(W, ''); return false; } if (Date.now() > fim) { falha = new Error(erro); return true; } return f(); }); if (falha) throw falha; };
    const abriu = Date.now(); await vigiar(() => linhasDe().length || (totalDaTela(W) === 0 && Date.now() - abriu > 5000), 40000, 'a lista de documentos n\u00e3o apareceu'); const total = totalDaTela(W); if (!linhasDe().length) return null;
    for (let i = 0; i < 80; i++) { const no = W.document.querySelector('table.dados_consulta tr.linha_agrupamento [name="no_fechado"]'); if (!no) break; aviso(`Lendo ${x.nome}\u2026`); const antes = linhasDe().length; (no.querySelector('input') || no).click(); await vigiar(() => linhasDe().length > antes || !no.isConnected || no.getAttribute('name') !== 'no_fechado', 20000, 'um grupo de documentos n\u00e3o abriu'); await pausa(400); }
    const linhas = []; let grupo = '';
    for (const tr of linhasDe()) {
      if (tr.classList.contains('linha_agrupamento')) { const g = tr.querySelector('.coluna_agrupador_valor'); grupo = (g || tr).textContent.trim(); continue; }
      const v = [...tr.querySelectorAll('[nomecoluna]')].filter((c) => !c.querySelector('[nomecoluna]')).map((c) => c.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean); if (v.length < 2) continue;
      const ano = v.find((t) => /^(19|20)\d\d$/.test(t)) || (grupo.match(/20\d\d/) || [''])[0], resto = v.slice(1).filter((t) => t !== ano && t !== grupo);
      linhas.push([grupo || x.nome, `${x.nome}, ${[grupo, ...resto.slice(0, 1)].filter(Boolean).join(', ')}`, ano, `${location.origin}/transparencia/item/${x.slug}`, [v[0], ...resto].join('. ').slice(0, 300)]);
    }
    anotar(`documentos ${linhas.length} de ${total}`); if (!linhas.length) throw new Error('n\u00e3o deu para ler a lista de documentos');
    return { total, bytes: comoCsv([['Grupo', 'Documento', 'Ano', 'Link', 'Resumo'], ...linhas]) };
  }

  /* Um arquivo. \u2192 { bytes, total } ou null, quando a consulta n\u00e3o tem nenhuma linha. */
  async function buscar({ x, ano, nome: titulo }) {
    if (x.modo) return x.modo === 'arquivos' ? lerArquivos(x) : lerDocumentos(x);
    aviso(`Abrindo ${titulo}\u2026`); const W = await abrir(x.slug); restrito(W);
    for (const [nome, alvo, tipo] of x.campos(ano)) await escolher(W, nome, alvo, tipo);
    const antes = consultas; anotar('Consultar'); W.document.querySelector('input[name=consultar]').click();
    const limite = { t: Date.now() }; // o prazo s\u00f3 corre enquanto n\u00e3o \u00e9 a vez da pessoa
    const andando = (texto, ms) => { suaVez(W, texto); restrito(W); if (verificando(W)) limite.t = Date.now(); if (Date.now() - limite.t > ms) throw new Error('o portal demorou demais'); };
    const passo = async (f, texto, ms) => { limite.t = Date.now(); let falha = null; await esperar(() => { try { andando(texto, ms); } catch (e) { falha = e; return true; } return f(); }); if (falha) throw falha; };
    await passo(() => consultas > antes, `Consultando ${titulo}\u2026`, 120000);
    await pausa(1500); const total = totalDaTela(W); anotar('total ' + total); if (total === 0) return null;
    aviso(`Pedindo o arquivo de ${titulo}\u2026`); W.document.querySelector('input[name=imprimir]').click();
    let formato = null; await passo(() => (formato = [...W.document.querySelectorAll('select[name=formato]')].filter(visivel).pop()), 'Abrindo a janela da impressora\u2026', 60000);
    await pausa(500); const janela = formato.closest('[id^="janela_"]') || W.document;
    if (![...formato.options].some((o) => o.value === x.formato)) throw new Error('o portal n\u00e3o oferece mais este formato');
    if (formato.value !== x.formato) { formato.value = x.formato; for (const t of ['input', 'change']) formato.dispatchEvent(new W.Event(t, { bubbles: true })); await pausa(400); }
    let r = null; captura = (v) => { r = v; }; anotar('Confirmar ' + x.formato); janela.querySelector('button[name=confirmar]').click();
    try { await passo(() => r, `Esperando o arquivo de ${titulo}\u2026`, 300000); } finally { captura = null; }
    const b = await bytesDe(r), ini = new TextDecoder('latin1').decode(b.slice(0, 300)).trim(); anotar(`${b.length} bytes`);
    if (x.formato === 'pdf' ? !ini.startsWith('%PDF') : !b.length || /^(<|\{"?(exce|erro|error))/i.test(ini)) throw new Error('o que veio do portal n\u00e3o \u00e9 o arquivo');
    return { bytes: b, total };
  }

  async function correr() {
    const fila = fazer(); correndo = true; parar = false; quadro.hidden = false; raiz.querySelector('.f').classList.remove('sozinho'); $('rel').hidden = true;
    let feitos = 0, ruins = 0, pulado = '', fechou = false;
    for (const [i, t] of fila.entries()) {
      if (parar) break;
      vez = { pular: false, ac: new AbortController() }; $('pular').disabled = false; $('pular').textContent = 'Pular este';
      estado[t.id] = ['', 'buscando\u2026']; desenhar(t); msg(`${pulado ? `Pulado: ${pulado}. Agora: ` : `Arquivo ${i + 1} de ${fila.length}: `}${t.nome}. Quando a faixa ficar amarela, marque a caixa da verifica\u00e7\u00e3o.`); anotar('== ' + t.id); pulado = '';
      try {
        const r = await buscar(t); if (tela) fecharJanelas(tela.W);
        if (!r) estado[t.id] = ['', 'sem dados'];
        else { arquivos = arquivos.filter((a) => a.id !== t.id); arquivos.push({ id: t.id, slug: t.x.slug, nome: `${t.id.replace(/\|/g, ' ')}.${t.x.formato}`, entidade: t.x.entidade, ano: t.ano, total: r.total, bytes: r.bytes.buffer.slice(r.bytes.byteOffset, r.bytes.byteOffset + r.bytes.byteLength) }); estado[t.id] = ['ok', '\u2713 pronto']; feitos++; }
      } catch (e) {
        captura = null; if (tela) { tela.frame.remove(); tela = null; } // come\u00e7a a pr\u00f3xima com a tela limpa
        const pulou = e instanceof Pulou || vez.pular; anotar('parou: ' + (pulou ? 'pulou' : e instanceof SemAno ? 'sem este ano' : e.message));
        if (pulou) { estado[t.id] = ['', 'pulado']; pulado = t.nome; } else if (e instanceof SemAno) estado[t.id] = ['', 'o portal n\u00e3o tem']; else { estado[t.id] = ['ruim', 'n\u00e3o deu: ' + e.message]; ruins++; }
        if (e instanceof Restrito) { fechou = true; break; }
      }
      vez = null; desenhar(); if (i < fila.length - 1 && !parar) await dorme(pulado ? 300 : 1500); // sem pressa, para n\u00e3o pesar no portal
    }
    vez = null; if (tela) { tela.frame.remove(); tela = null; } correndo = false; quadro.hidden = true; raiz.querySelector('.f').classList.add('sozinho'); $('rel').hidden = !ruins; desenhar();
    const prontos = arquivos.filter((a) => !a.entregue).length, envie = prontos ? `${prontos === 1 ? '1 arquivo pronto' : prontos + ' arquivos prontos'}. Clique em Enviar.` : '';
    if (fechou) msg(`O portal restringiu o acesso por um tempo. ${envie} Espere cerca de uma hora e clique no favorito de novo: ele continua de onde parou.`, true);
    else msg(feitos || prontos ? `${envie}${ruins ? ` ${ruins} n\u00e3o ${ruins === 1 ? 'deu' : 'deram'} certo.` : ''}` : ruins ? 'Nenhum arquivo veio. Copie o relat\u00f3rio e mande ao suporte.' : 'Nenhum arquivo novo.', !feitos && ruins > 0);
  }
  $('ir').onclick = () => { if (!correndo) correr(); };
  const largar = () => { if (vez) { vez.pular = true; vez.ac.abort(); } $('pular').disabled = true; };
  $('pular').onclick = () => { $('pular').textContent = 'Pulando\u2026'; aviso('Pulando para o pr\u00f3ximo\u2026'); largar(); };
  $('parar').onclick = () => { parar = true; msg('Parando\u2026'); largar(); };
  $('novos').onchange = () => desenhar();
  $('rel').onclick = async () => {
    // S\u00f3 o que o favorito fez: nenhum conte\u00fado dos arquivos e nada digitado pela pessoa.
    const t = ['Relat\u00f3rio do favorito da Transpar\u00eancia', ...Object.entries(estado).map(([id, e]) => `${id}: ${e[1]}`), ...diario].join('\n');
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
        const sobra = lote.filter((a) => !a.entregue).length; msg(sobra ? `Salvos no Fiscaliza: ${lote.length - sobra}. Ficaram de fora: ${sobra}.` : 'Tudo salvo no Fiscaliza.'); desenhar();
      }
    };
    window.addEventListener('message', ouvinte);
  };

  msg('Escolha os anos e o que buscar. O favorito faz o caminho e para na verifica\u00e7\u00e3o contra rob\u00f4s: s\u00f3 voc\u00ea marca a caixa. D\u00e1 para parar e continuar depois.'); desenhar();
})();
