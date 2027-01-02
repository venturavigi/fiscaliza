/* Folha de pagamento: leitura e conferência dos recibos.
   O usuário envia os recibos de pagamento (holerites/contracheques em PDF). Os arquivos ficam privados (no navegador
   e no armazenamento do próprio usuário: shell.js) e são lidos aqui, com pdf.js.
   Leitura (genérica, pela posição do texto): a linha de cabeçalho com "Vencimentos/Proventos" e "Descontos" dá as
   colunas; cada linha com código e valores vira uma verba { code, desc, ref, v (vencimento), d (desconto) }. Os campos
   com rótulo (período, salário base, bases de IR, previdência e FGTS, líquido) são lidos ao lado ou logo abaixo do
   rótulo. Recibos impressos em duas vias na mesma página contam uma vez. Nome, CPF e conta não são guardados à parte.
   Conferências (avisos):
   - Contas do recibo: soma dos vencimentos, dos descontos e o líquido.
   - IRRF pela tabela mensal (maio/2025 em diante) e a redução da Lei 15.270/2025 (2026), sobre a base do IR.
   - Previdência: INSS pela tabela progressiva do ano; regime próprio pela alíquota da referência × base.
   - FGTS: 8% da base.
   - Verbas em percentual (ex.: 12% do salário base) e por unidade (horas, dias): a regra que vale nos outros meses
     tem de valer em todos.
   - Mês a mês (folhas mensais do mesmo empregador): verba que deixou de vir, desconto novo, valor por unidade que
     mudou sem reajuste, salário base que mudou, meses sem folha e a base do IR com deduções não identificadas. */
(function () {
  'use strict';

  const KIND = 'folha_pagamento';
  const SEEN_KEY = 'ca_folha_seen';
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const numBR = (n, d = 2) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const MONEY_RE = /^-?\d{1,3}(?:\.\d{3})*,\d{2,4}$|^-?\d+,\d{2,4}$/;
  const brNum = (s) => { const n = Number(String(s).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const monthLabel = (ym, long) => { const [y, m] = String(ym).split('-'); return long ? MONTHS_LONG[Number(m) - 1] + ' de ' + y : MONTHS[Number(m) - 1] + '/' + y; };
  const nextMonth = (ym) => { let [y, m] = ym.split('-').map(Number); m++; if (m > 12) { m = 1; y++; } return y + '-' + String(m).padStart(2, '0'); };
  const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s(/-])([a-zà-ú])/g, (a, b, c) => b + c.toUpperCase()).replace(/ (De|Da|Do|Das|Dos|E|Em)(?= )/g, (a) => a.toLowerCase());

  /* ---------------- Leitura do recibo ---------------- */
  const MONTH_NAMES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  function compOf(s) {
    const t = norm(s);
    let m = t.match(/\b(0?[1-9]|1[0-2])\s*\/\s*(20\d{2})\b/);
    if (m) return m[2] + '-' + String(m[1]).padStart(2, '0');
    m = t.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:\/|de|-)?\s*(20\d{2})\b/);
    if (m) return m[2] + '-' + String(MONTH_NAMES[m[1]]).padStart(2, '0');
    return '';
  }
  const center = (it) => it.x + (it.w || 0) / 2;
  const rowText = (row) => row.items.map((i) => i.s).join(' ');
  const isMoney = (s) => MONEY_RE.test(String(s).trim());

  // Valor de um rótulo: o texto depois de ":" no mesmo item, o item à direita no mesmo nível ou o item logo abaixo.
  function labeled(rows, re, ok, from = 0) {
    for (let i = from; i < rows.length; i++) {
      const items = rows[i].items;
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (!re.test(norm(it.s))) continue;
        const after = it.s.split(':').slice(1).join(':').trim();
        if (after && ok(after)) return after;
        // À direita só o que está colado no rótulo (outro texto na mesma altura costuma ser de outra coluna).
        let endX = it.x + (it.w || it.s.length * 4.5);
        for (let j = k + 1; j < items.length; j++) { const n = items[j]; if (n.x - endX > 40) break; if (ok(n.s)) return n.s.trim(); if (/:\s*$/.test(n.s)) break; endX = n.x + (n.w || n.s.length * 4.5); }
        for (let d = 1; d <= 2 && i + d < rows.length; d++) {
          const below = rows[i + d].items.filter((n) => Math.abs(n.x - it.x) < 24 && ok(n.s));
          if (below.length) return below[0].s.trim();
        }
      }
    }
    return '';
  }

  // rows: [{ y, items: [{ s, x, w }] }] de uma página, de cima para baixo. Devolve os recibos dessa página.
  function parsePage(rows) {
    const out = [];
    const isHead = (row) => { const t = norm(rowText(row)); return /(vencimento|provento|credito|rendimento)s?\b/.test(t) && /(desconto|debito)s?\b/.test(t); };
    const heads = rows.map((r, i) => (isHead(r) ? i : -1)).filter((i) => i >= 0);
    if (!heads.length) return out;
    for (let hi = 0; hi < heads.length; hi++) {
      const h = heads[hi], head = rows[h].items;
      const col = (re) => { const it = head.find((i) => re.test(norm(i.s))); return it ? center(it) : null; };
      const xV = col(/vencimento|provento|credito|rendimento/), xD = col(/desconto|debito/), xR = col(/^ref|referencia|qtd|quant|horas|dias/);
      // Topo deste recibo: do fim do anterior (ou do começo da página) até a linha de cabeçalho.
      const top = hi ? heads[hi - 1] + 1 : 0, end = hi + 1 < heads.length ? heads[hi + 1] : rows.length;
      const items = [];
      let totV = null, totD = null, liq = null, stopAt = end;
      for (let i = h + 1; i < end; i++) {
        const row = rows[i], t = norm(rowText(row));
        const nums = row.items.filter((it) => isMoney(it.s));
        if (/liquido/.test(t)) {
          const v = nums.length ? nums[nums.length - 1] : rows[i + 1]?.items.find((it) => isMoney(it.s));
          if (v) liq = brNum(v.s);
          stopAt = i + 1; break;
        }
        if (!nums.length) continue;
        const first = row.items[0];
        const hasCode = /^\d{1,6}[a-z]?$/i.test(first.s.trim()) && (xR == null || first.x < xR - 40);
        const texts = row.items.filter((it) => !isMoney(it.s) && it !== (hasCode ? first : null) && !/^[\d.,%]+$/.test(it.s.trim()));
        const words = texts.map((it) => it.s.trim()).filter(Boolean);
        if (!hasCode && (!words.length || /^tota(l|is)|^soma/.test(t) || words.every((w) => /tota(l|is)|soma/i.test(w)))) {
          // Linha de totais: os valores nas colunas de vencimentos e descontos.
          for (const n of nums) { const c = center(n); if (xV != null && xD != null) { if (Math.abs(c - xV) <= Math.abs(c - xD)) totV = brNum(n.s); else totD = brNum(n.s); } }
          continue;
        }
        if (!words.length) continue;
        let ref = 0, v = 0, d = 0;
        for (const n of nums) {
          const c = center(n), val = brNum(n.s);
          const dist = [['r', xR], ['v', xV], ['d', xD]].filter(([, x]) => x != null).map(([k, x]) => [k, Math.abs(c - x)]).sort((a, b) => a[1] - b[1]);
          const k = dist[0]?.[0];
          if (k === 'r' || (xR == null && nums.length > 1 && n === nums[0])) ref = val; else if (k === 'd') d += val; else v += val;
        }
        // Descrição: o maior pedaço de texto (partes soltas como "105/2010" são continuação de outra linha).
        const desc = words.slice().sort((a, b) => b.length - a.length)[0].replace(/\s+/g, ' ');
        items.push({ code: hasCode ? first.s.trim() : '', desc, ref: r2(ref), v: r2(v), d: r2(d) });
      }
      if (!items.length) continue;
      const scope = rows.slice(top, Math.min(rows.length, stopAt + 4));
      const num = (re) => { const s = labeled(scope, re, isMoney); return s ? brNum(s) : null; };
      let comp = compOf(labeled(scope, /periodo|competencia|mes\/ano|mes de ref|referente|folha de/, (s) => !!compOf(s)));
      if (!comp) for (const r of scope) { comp = compOf(rowText(r)); if (comp) break; }
      const cnpjRow = scope.findIndex((r) => r.items.some((it) => /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/.test(it.s)));
      let employer = '', cnpj = '';
      if (cnpjRow >= 0) {
        const it = scope[cnpjRow].items.find((x) => /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/.test(x.s));
        cnpj = it.s.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)[0];
        const cands = [...scope[cnpjRow].items, ...(scope[cnpjRow - 1]?.items || [])].filter((x) => x !== it && /[a-z]{3}/i.test(x.s) && !/:|recibo|demonstrativo|holerite|contracheque|tipo|chave|cnpj/i.test(x.s));
        cands.sort((a, b) => Math.abs(a.x - it.x) - Math.abs(b.x - it.x));
        employer = (cands[0]?.s || '').trim();
      }
      const tipoTxt = labeled(scope, /tipo (da )?folha|tipo de folha|tipo de calculo/, (s) => /[a-z]{3}/i.test(s) && !/:$/.test(s.trim()));
      const allTxt = norm(scope.map(rowText).join(' '));
      let tipo = tipoTxt || (/13.? ?sal|decimo terceiro|gratificacao natalina/.test(allTxt) ? '13º salário' : /\bferias\b/.test(norm(rows[top]?.items.map((i) => i.s).join(' '))) ? 'Férias' : 'Mensal');
      tipo = titleCase(tipo);
      const slip = {
        comp, tipo, employer: titleCase(employer), cnpj,
        cargo: titleCase(labeled(scope, /^cargo|^funcao/, (s) => /[a-z]{3}/i.test(s) && !/:$/.test(s.trim()))),
        regime: titleCase(labeled(scope, /^regime|vinculo/, (s) => /[a-z]{3}/i.test(s) && !/:$/.test(s.trim()))),
        salBase: num(/^sal(ario|\.)? ?base|salario contratual/),
        baseFGTS: num(/base.{0,12}fgts|sal\.? ?contr\.? ?fgts/),
        valFGTS: num(/(valor|dep|deposito|fgts do mes).{0,8}fgts|^fgts do mes|fgts mes/),
        baseIR: num(/base.{0,12}(irrf|i\.r\.r\.f|imposto de renda|ir\b|calc\.? ?ir)/),
        basePrev: num(/base.{0,12}(previd|inss|rpps)|sal\.? ?contr\.? ?inss|salario de contribuicao/),
        items, totV, totD, liq,
      };
      const sumV = r2(items.reduce((a, i) => a + i.v, 0)), sumD = r2(items.reduce((a, i) => a + i.d, 0));
      slip.sumV = sumV; slip.sumD = sumD;
      if (slip.totV == null) slip.totV = sumV;
      if (slip.totD == null) slip.totD = sumD;
      // Segunda via do mesmo recibo (mesmo mês, mesmas verbas e mesmo líquido): conta uma vez.
      const sig = JSON.stringify([slip.comp, slip.liq, items.map((i) => [i.code, i.v, i.d])]);
      if (!out.some((o) => o._sig === sig)) { slip._sig = sig; out.push(slip); }
    }
    return out;
  }

  /* ---------------- Tabelas ---------------- */
  // As faixas e as deduções ficam em tabelas por mês de início ("from"), da mais nova para a mais antiga. Estas são as de fábrica;
  // o Administrador inclui as novas em Manutenção → Tabelas da Folha, e o app chama usarTabelas() com o que está guardado no banco.
  // ir: [limite, alíquota, dedução] (a última faixa não tem limite) + dep (por dependente) e simplificado (desconto simplificado).
  // inss: [limite, alíquota]. reducao: redução do IRRF da Lei 15.270/2025, sobre os rendimentos tributáveis do mês.
  const TABELAS_PADRAO = {
    ir: [
      { from: '2025-05', dep: 189.59, simplificado: 607.20, rows: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [Infinity, 0.275, 908.73]] },
      { from: '2024-02', dep: 189.59, simplificado: 564.80, rows: [[2259.20, 0, 0], [2826.65, 0.075, 169.44], [3751.05, 0.15, 381.44], [4664.68, 0.225, 662.77], [Infinity, 0.275, 896.00]] },
    ],
    inss: [
      { from: '2026-01', rows: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]] },
      { from: '2025-01', rows: [[1518.00, 0.075], [2793.88, 0.09], [4190.83, 0.12], [8157.41, 0.14]] },
    ],
    reducao: [{ from: '2026-01', ate: 5000, valor: 312.89, fim: 7350, fixo: 978.62, fator: 0.133145 }],
  };
  let TAB = TABELAS_PADRAO;
  // Junta as tabelas guardadas às de fábrica (no mesmo mês de início, vale a guardada); limite nulo (JSON não tem infinito) = sem limite.
  function usarTabelas(t) {
    const parte = (k) => {
      const l = Array.isArray(t?.[k]) ? t[k].filter((x) => /^\d{4}-\d{2}$/.test(x?.from) && (k === 'reducao' || x.rows?.length)) : [];
      const novas = l.map((x) => (x.rows ? { ...x, rows: x.rows.map((r) => (r[0] == null ? [Infinity, ...r.slice(1)] : r)) } : x));
      return novas.concat(TABELAS_PADRAO[k].filter((x) => !novas.some((y) => y.from === x.from))).sort((a, b) => b.from.localeCompare(a.from));
    };
    TAB = { ir: parte('ir'), inss: parte('inss'), reducao: parte('reducao') };
  }
  const mesBR = (m) => m.slice(5, 7) + '/' + m.slice(0, 4);
  const tableFor = (list, comp) => list.find((t) => comp >= t.from) || null;
  function irTax(base, comp) {
    const t = tableFor(TAB.ir, comp); if (!t || !(base > 0)) return null;
    const row = t.rows.find((r) => base <= r[0]) || t.rows.at(-1);
    return Math.max(0, r2(base * row[1] - row[2]));
  }
  function irReduction(income, tax, comp) {
    const t = tableFor(TAB.reducao, comp); if (!t || !(income > 0)) return 0;
    if (income <= t.ate) return Math.min(tax, t.valor);
    if (income <= t.fim) return Math.min(tax, Math.max(0, r2(t.fixo - t.fator * income)));
    return 0;
  }
  function inssTax(base, comp) {
    const t = tableFor(TAB.inss, comp); if (!t || !(base > 0)) return null;
    let prev = 0, tax = 0;
    for (const [lim, rate] of t.rows) { if (base > prev) tax += (Math.min(base, lim) - prev) * rate; prev = lim; }
    return r2(tax);
  }

  /* ---------------- Análise ---------------- */
  const RE_IR = /^i\.?\s?r\.?\s?r\.?\s?f|irrf|imposto de renda|^i\.?r\.?\s|^ir\b/;
  const RE_PREV = /inss|previd|rpps|iprev|ipas|fund\.? ?mun|instituto de prev|contrib.*prev/;
  const RE_PREV_EXTRA = /complementar|privada|funpresp|prevcom/;
  const RE_TIME = /falta|hora|atraso|esquec|batida|ponto|dsr|ausencia|afastamento|suspens/;
  const RE_NONTAX = /vale|alimenta|refeic|transporte|diaria|indeniz|auxilio|salario familia|ajuda de custo|reembolso|abono pecuniario/;
  const RE_DEDUCT = /pensao aliment|complementar|privada|funpresp|prevcom/;
  const isMensal = (s) => /mensal|normal|folha/i.test(s.tipo) || !s.tipo;
  const key = (i) => i.code || norm(i.desc);
  const amt = (i) => (i.v || 0) - (i.d || 0);
  const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;
  const SIGLAS = /^(inss|irrf|i\.r\.r\.f\.?|fgts|dsr|ats|rpps|lc|clt|vt|va|vr|ir|pis|13º)$/i;
  const label = (i) => titleCase(i.desc).split(' ').map((w) => (SIGLAS.test(w) ? w.toUpperCase() : w)).join(' ');

  function analyze(slips) {
    const notes = [];
    const add = (s, level, id, text) => notes.push({ comp: s.comp, tipo: s.tipo, file: s.fileName, level, id: s.comp + '|' + s.tipo + '|' + id, text });
    const sorted = slips.slice().sort((a, b) => (a.comp || '').localeCompare(b.comp || '') || (a.tipo || '').localeCompare(b.tipo || ''));

    for (const s of sorted) {
      if (!s.comp) add(s, 'aviso', 'comp', 'Não foi possível ler o mês desta folha (período ou competência).');
      // Contas do recibo
      if (s.totV != null && !near(s.sumV, s.totV)) add(s, 'erro', 'sumV', `A soma dos vencimentos dá ${money(s.sumV)}, mas o total do recibo é ${money(s.totV)} (diferença de ${money(s.totV - s.sumV)}).`);
      if (s.totD != null && !near(s.sumD, s.totD)) add(s, 'erro', 'sumD', `A soma dos descontos dá ${money(s.sumD)}, mas o total do recibo é ${money(s.totD)} (diferença de ${money(s.totD - s.sumD)}).`);
      if (s.liq != null && !near(r2(s.totV - s.totD), s.liq)) add(s, 'erro', 'liq', `Vencimentos (${money(s.totV)}) menos descontos (${money(s.totD)}) dá ${money(s.totV - s.totD)}, mas o líquido do recibo é ${money(s.liq)}.`);
      if (s.liq == null) add(s, 'info', 'noliq', 'O líquido não foi encontrado no recibo; as contas usam a soma das verbas.');

      const prevItems = s.items.filter((i) => i.d > 0 && RE_PREV.test(norm(i.desc)) && !RE_PREV_EXTRA.test(norm(i.desc)));
      const prevTotal = r2(prevItems.reduce((a, i) => a + i.d, 0));
      // IRRF
      const irItem = s.items.find((i) => i.d > 0 && RE_IR.test(norm(i.desc)));
      if (s.baseIR != null && s.comp) {
        const tax = irTax(s.baseIR, s.comp);
        if (tax != null) {
          const income = r2(s.baseIR + prevTotal);
          const red = irReduction(income, tax, s.comp), exp = r2(tax - red);
          const got = irItem ? irItem.d : 0;
          const faixa = tableFor(TAB.reducao, s.comp), inBand = !!faixa && income > faixa.ate && income <= faixa.fim;
          if (!near(got, exp, 1) && !(inBand && near(got, tax, 1))) {
            add(s, inBand ? 'info' : 'aviso', 'ir', `IRRF: pela tabela que vale desde ${mesBR(tableFor(TAB.ir, s.comp).from)} sobre a base de ${money(s.baseIR)}, o imposto seria ${money(exp)}${red ? ` (já com a redução de ${money(red)} da Lei 15.270/2025)` : ''}; o recibo desconta ${money(got)} (diferença de ${money(got - exp)}).${inBand ? ' A redução depende do total de rendimentos tributáveis do mês, que o recibo não mostra: o valor é uma estimativa.' : ''}`);
          }
        }
      }
      // Base do IR: deduções que o app não identificou (dependentes, desconto simplificado...)
      if (s.baseIR != null && s.totV) {
        const nonTax = s.items.filter((i) => i.v > 0 && RE_NONTAX.test(norm(i.desc))).reduce((a, i) => a + i.v, 0);
        const timeD = s.items.filter((i) => i.d > 0 && RE_TIME.test(norm(i.desc)) && !RE_IR.test(norm(i.desc))).reduce((a, i) => a + i.d, 0);
        const dedD = s.items.filter((i) => i.d > 0 && RE_DEDUCT.test(norm(i.desc))).reduce((a, i) => a + i.d, 0);
        const resid = r2(s.totV - s.baseIR - nonTax - timeD - dedD - prevTotal);
        if (Math.abs(resid) > 1) {
          const { dep = 0, simplificado = 0 } = tableFor(TAB.ir, s.comp || '') || {}, k = dep ? Math.round(resid / dep) : 0;
          const why = k >= 1 && k <= 8 && near(resid, k * dep, 1) ? ` Parece a dedução de ${k} dependente${k > 1 ? 's' : ''} (${money(dep)} cada).`
            : simplificado && near(resid, simplificado, 1) ? ` Parece o desconto simplificado mensal (${money(simplificado)}).` : '';
          if (resid > 0) add(s, 'info', 'baseir', `Base do IR: ${money(resid)} a menos do que o app esperava (vencimentos menos verbas isentas, previdência e descontos de horas).${why || ' Confira se é dedução de dependente, pensão alimentícia ou previdência complementar.'}`);
          else add(s, 'info', 'baseir', `Base do IR: ${money(-resid)} a mais do que o app esperava. Alguma verba que o app achou isenta (vale, auxílio, diária) pode estar sendo tributada; confira com o RH.`);
        }
      }
      // Previdência
      if (s.basePrev != null && prevItems.length) {
        const it = prevItems[0], n = norm(it.desc), rpps = /estatut/i.test(s.regime) || !/inss/.test(n);
        if (rpps) {
          if (it.ref > 0 && it.ref <= 30) { const exp = r2(s.basePrev * it.ref / 100); if (!near(exp, it.d, 0.05)) add(s, 'aviso', 'prev', `${label(it)}: ${numBR(it.ref)}% da base de previdência (${money(s.basePrev)}) dá ${money(exp)}, mas o recibo desconta ${money(it.d)}.`); }
        } else if (s.comp) {
          const exp = inssTax(s.basePrev, s.comp);
          if (exp != null && !near(exp, it.d, 0.1)) add(s, 'aviso', 'prev', `INSS: pela tabela progressiva que vale desde ${mesBR(tableFor(TAB.inss, s.comp).from)} sobre ${money(Math.min(s.basePrev, tableFor(TAB.inss, s.comp).rows.at(-1)[0]))}, o desconto seria ${money(exp)}; o recibo desconta ${money(it.d)}.`);
        }
      }
      // FGTS
      if (s.baseFGTS > 0 && s.valFGTS != null) {
        const exp = r2(s.baseFGTS * 0.08);
        if (!near(exp, s.valFGTS, 0.05) && !near(r2(s.baseFGTS * 0.02), s.valFGTS, 0.05)) add(s, 'aviso', 'fgts', `FGTS: 8% da base de ${money(s.baseFGTS)} dá ${money(exp)}, mas o recibo mostra ${money(s.valFGTS)}.`);
      }
    }

    // Regras por verba que valem nas outras folhas: percentual de uma base ou valor por unidade.
    const BASES = [['salBase', 'do salário base'], ['basePrev', 'da base de previdência'], ['baseIR', 'da base do IR'], ['totV', 'do total de vencimentos']];
    const pctOk = new Set(); // "comp|código" das verbas que seguem a regra de percentual
    const byCode = new Map();
    for (const s of sorted) for (const i of s.items) { if (RE_IR.test(norm(i.desc)) || RE_PREV.test(norm(i.desc))) continue; if (!byCode.has(key(i))) byCode.set(key(i), []); byCode.get(key(i)).push({ s, i }); }
    for (const [, list] of byCode) {
      const withRef = list.filter(({ i }) => i.ref > 0 && i.ref <= 100 && Math.abs(amt(i)) > 0);
      if (withRef.length < 2) continue;
      let best = null;
      for (const [b, txt] of BASES) {
        const ok = withRef.filter(({ s, i }) => s[b] > 0 && near(s[b] * i.ref / 100, Math.abs(amt(i)), 0.02 + Math.abs(amt(i)) * 0.0005));
        if (ok.length && (!best || ok.length > best.ok.length)) best = { b, txt, ok };
      }
      if (best && best.ok.length * 2 > withRef.length) {
        for (const o of best.ok) pctOk.add(o.s.comp + '|' + key(o.i));
        for (const { s, i } of withRef) {
          if (best.ok.some((o) => o.s === s) || !(s[best.b] > 0)) continue;
          const exp = r2(s[best.b] * i.ref / 100);
          add(s, 'aviso', 'pct:' + key(i), `${label(i)}: nos outros meses é ${numBR(i.ref)}% ${best.txt}, o que daria ${money(exp)}; veio ${money(Math.abs(amt(i)))} (diferença de ${money(Math.abs(amt(i)) - exp)}).`);
        }
      }
    }

    // Mês a mês, nas folhas mensais do mesmo empregador.
    const groups = new Map();
    for (const s of sorted) { if (!isMensal(s) || !s.comp) continue; const g = s.cnpj || s.employer || '-'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
    for (const [, list] of groups) {
      for (let k = 1; k < list.length; k++) {
        const s = list[k], p = list[k - 1];
        if (s.comp === p.comp) { add(s, 'aviso', 'dup', `Há duas folhas mensais de ${monthLabel(s.comp, true)}${s.employer ? ' de ' + s.employer : ''}. Se uma é complementar, tudo bem; se é o mesmo recibo, remova uma delas.`); continue; }
        let m = nextMonth(p.comp); const gap = [];
        while (m < s.comp && gap.length < 24) { gap.push(m); m = nextMonth(m); }
        if (gap.length) add(s, 'info', 'gap', `Faltam folhas de ${gap.map((x) => monthLabel(x)).join(', ')} (entre ${monthLabel(p.comp)} e ${monthLabel(s.comp)}): envie para comparar mês a mês.`);
        const pMap = new Map(p.items.map((i) => [key(i), i])), sMap = new Map(s.items.map((i) => [key(i), i]));
        const pm = monthLabel(p.comp);
        // Histórico recente (até 12 folhas): verba que vem em alguns meses e em outros não é intermitente.
        const hist = list.slice(Math.max(0, k - 12), k);
        const seenIn = (kk) => hist.filter((x) => x.items.some((y) => key(y) === kk)).length;
        const steady = (kk) => hist.length > 0 && hist.every((x) => x.items.some((y) => key(y) === kk)); // veio em todas as folhas recentes
        const timeNow = s.items.filter((i) => i.d > 0 && RE_TIME.test(norm(i.desc))), timePrev = p.items.filter((i) => i.d > 0 && RE_TIME.test(norm(i.desc)));
        for (const [kk, i] of pMap) {
          if (sMap.has(kk)) continue;
          if (i.v > 0) {
            if (!steady(kk)) continue; // verba intermitente (ex.: horas extras): não é falta
            const rel = [...timeNow.map((t) => `${label(t)} em ${monthLabel(s.comp)}`), ...timePrev.map((t) => `${label(t)} em ${pm}`)];
            add(s, 'aviso', 'gone:' + kk, `${label(i)} (${money(i.v)} em ${pm}) não veio nesta folha.${rel.length ? ' Pode ter relação com: ' + rel.join('; ') + '.' : ' Confira se era para vir.'}`);
          } else if (i.d > 0 && !RE_TIME.test(norm(i.desc))) add(s, 'info', 'goned:' + kk, `O desconto ${label(i)} (${money(i.d)} em ${pm}) não veio nesta folha.`);
        }
        for (const [kk, i] of sMap) {
          if (pMap.has(kk)) continue;
          const before = seenIn(kk) > 0 || list.slice(0, k).some((x) => x.items.some((y) => key(y) === kk));
          if (i.v > 0 && before) continue; // vencimento que já veio antes (intermitente)
          if (i.d > 0 && before) { add(s, 'info', 'new:' + kk, `${label(i)} voltou a ser descontado${i.ref ? ' (referência ' + numBR(i.ref) + ')' : ''}: ${money(i.d)}.`); continue; }
          if (i.d > 0) add(s, RE_TIME.test(norm(i.desc)) ? 'aviso' : 'info', 'new:' + kk, `Desconto novo: ${label(i)}${i.ref ? ' (referência ' + numBR(i.ref) + ')' : ''}, ${money(i.d)}.${RE_TIME.test(norm(i.desc)) ? ' Confira o ponto do mês.' : ''}`);
          else if (i.v > 0) add(s, 'info', 'newv:' + kk, `Vencimento novo: ${label(i)}${i.ref ? ' (referência ' + numBR(i.ref) + ')' : ''}, ${money(i.v)}.`);
        }
        const sameBase = s.salBase != null && p.salBase != null && near(s.salBase, p.salBase, 0.01);
        if (s.salBase != null && p.salBase != null && !sameBase) add(s, s.salBase < p.salBase ? 'aviso' : 'info', 'sal', `Salário base ${s.salBase < p.salBase ? 'diminuiu' : 'mudou'}: ${money(p.salBase)} em ${pm} → ${money(s.salBase)} (${s.salBase > p.salBase ? '+' : ''}${numBR((s.salBase / p.salBase - 1) * 100, 1)}%).`);
        for (const [kk, i] of sMap) {
          const o = pMap.get(kk); if (!o || RE_IR.test(norm(i.desc)) || RE_PREV.test(norm(i.desc))) continue;
          const a = Math.abs(amt(i)), b = Math.abs(amt(o));
          if (near(a, b, 0.01)) continue;
          if (pctOk.has(s.comp + '|' + kk) || notes.some((n) => n.comp === s.comp && n.id.endsWith('pct:' + kk))) continue;
          if (i.ref > 0 && o.ref > 0) {
            // Valor por unidade (hora, dia): comparado com a taxa que se repete nas folhas com o mesmo salário base.
            const ra = a / i.ref, peers = list.filter((x) => x !== s && x.salBase === s.salBase).map((x) => x.items.find((y) => key(y) === kk)).filter((y) => y && y.ref > 0).map((y) => Math.abs(amt(y)) / y.ref);
            const same = (x, y) => Math.abs(x - y) / y <= 0.005;
            const mode = peers.map((x) => [x, peers.filter((y) => same(y, x)).length]).sort((p1, p2) => p2[1] - p1[1])[0];
            if (sameBase && mode && !same(ra, mode[0]) && (mode[1] >= 2 || peers.length === 1)) add(s, 'aviso', 'unit:' + kk, near(i.ref, o.ref, 0.001)
              ? `${label(i)}: mesma referência (${numBR(i.ref)}) de ${pm}, mas o valor mudou de ${money(b)} para ${money(a)} sem mudança no salário base.`
              : `${label(i)}: veio ${money(ra)} por unidade (referência ${numBR(i.ref)}); ${mode[1] >= 2 ? 'nos outros meses' : 'em ' + pm} foi ${money(mode[0])}, sem mudança no salário base. Pelo valor de costume daria ${money(mode[0] * i.ref)}.`);
          } else if (!(i.ref > 0) && !(o.ref > 0) && sameBase) add(s, 'info', 'val:' + kk, `${label(i)} mudou de ${money(b)} (${pm}) para ${money(a)}.`);
        }
      }
    }
    return notes;
  }

  // O que mudou no líquido entre dois recibos: todas as verbas, das que mais pesaram às que ficaram iguais.
  function liqChange(s, p) {
    if (!s || !p) return null;
    const m = new Map();
    for (const [lado, x] of [['antes', p], ['agora', s]]) for (const i of x.items) {
      const o = m.get(key(i)) || { name: label(i), antes: null, agora: null, refAntes: 0, refAgora: 0 };
      o[lado] = r2((o[lado] || 0) + amt(i)); o[lado === 'antes' ? 'refAntes' : 'refAgora'] += i.ref || 0;
      m.set(key(i), o);
    }
    const parts = [...m.values()].map((o) => ({ ...o, d: r2((o.agora || 0) - (o.antes || 0)) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    return { diff: s.liq == null || p.liq == null ? null : r2(s.liq - p.liq), parts };
  }

  // Uma verba mês a mês, do primeiro ao último recibo: null = mês sem recibo; 0 = a verba não veio.
  function serie(slips, k) {
    const by = new Map();
    for (const s of slips) {
      if (!s.comp) continue;
      const o = by.get(s.comp) || { v: 0, ref: 0, veio: false };
      for (const i of s.items) if (key(i) === k) { o.v += Math.abs(amt(i)); o.ref += i.ref || 0; o.veio = true; }
      by.set(s.comp, o);
    }
    const meses = [...by.keys()].sort(), comps = [];
    for (let c = meses[0]; c && c <= meses.at(-1); c = nextMonth(c)) comps.push(c);
    const vieram = [...by.values()].filter((o) => o.veio);
    return { comps, vals: comps.map((c) => (by.has(c) ? r2(by.get(c).v) : null)), refs: comps.map((c) => by.get(c)?.ref || 0),
      meses: meses.length, vieram: vieram.length, total: r2(vieram.reduce((a, o) => a + o.v, 0)) };
  }

  // Verbas que variam: mudam de valor (ou aparecem e somem) pelo menos 2 vezes e em 1 de cada 4 passagens de mês.
  // IRRF e previdência ficam de fora (só acompanham as outras), a não ser com impostos = true.
  function variaveis(slips, max = 5, impostos = false) {
    const keys = new Map();
    for (const s of slips) for (const i of s.items) if (impostos || (!RE_IR.test(norm(i.desc)) && !RE_PREV.test(norm(i.desc)))) keys.set(key(i), true);
    const list = [];
    for (const k of keys.keys()) {
      const vals = serie(slips, k).vals.filter((v) => v != null);
      let vezes = 0, soma = 0;
      for (let n = 1; n < vals.length; n++) if (!near(vals[n], vals[n - 1], 0.01)) { vezes++; soma += Math.abs(vals[n] - vals[n - 1]); }
      if (vezes >= 2 && vezes / (vals.length - 1) >= 0.25 && !(vals.filter((v) => v > 0).length === 1)) list.push({ k, soma });
    }
    return list.sort((a, b) => b.soma - a.soma).slice(0, max).map((x) => x.k);
  }

  // Meses sem recibo mensal, do primeiro enviado até o mês passado (o do mês atual pode ainda não ter saído).
  function faltando(slips, hoje = new Date()) {
    const tem = new Set(slips.filter((s) => s.comp && isMensal(s)).map((s) => s.comp)), l = [];
    const atual = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
    for (let c = [...tem].sort()[0]; c && c < atual; c = nextMonth(c)) if (!tem.has(c)) l.push(c);
    return l;
  }

  // Quanto do bruto foi embora em descontos, em cada mês (só as folhas mensais): [{ comp, bruto, desc, pct }].
  function pesoDescontos(slips) {
    const by = new Map();
    for (const s of slips) if (s.comp && isMensal(s) && s.totV > 0) { const o = by.get(s.comp) || { comp: s.comp, bruto: 0, desc: 0 }; o.bruto += s.totV; o.desc += s.totD || 0; by.set(s.comp, o); }
    return [...by.values()].sort((a, b) => a.comp.localeCompare(b.comp)).map((o) => ({ comp: o.comp, bruto: r2(o.bruto), desc: r2(o.desc), pct: r2(o.desc / o.bruto * 100) }));
  }

  // Resumo do ano para a declaração do Imposto de Renda. O 13º fica separado (imposto só na fonte). O que foi adiantado e depois
  // descontado (13º, férias) entra uma vez só; faltas e horas descontadas diminuem o que foi recebido.
  const RE_13 = /\b13\W{0,2}(?:o\s)?\s?(?:sal|parc|$)|decimo terceiro|natalin/, RE_ADIANT = /adiant|antecip|liquido.*ferias|ferias.*pag/;
  const RE_SAUDE = /saude|unimed|odont|copartic|medic|hospital/;
  function resumoAno(slips, ano) {
    const l = slips.filter((s) => s.comp?.startsWith(ano)), z = () => ({ bruto: 0, prev: 0, ir: 0 });
    const o = { normal: z(), decimo: z(), isento: 0, saude: 0, complementar: 0, pensao: 0, liquido: 0, meses: new Set(l.filter(isMensal).map((s) => s.comp)).size };
    for (const s of l) {
      const e13 = RE_13.test(norm(s.tipo));
      o.liquido += s.liq != null ? s.liq : (s.totV || 0) - (s.totD || 0);
      for (const i of s.items) {
        const n = norm(i.desc), g = e13 || RE_13.test(n) ? o.decimo : o.normal;
        if (i.v > 0) { if (RE_NONTAX.test(n)) o.isento += i.v; else g.bruto += i.v; }
        if (!(i.d > 0)) continue;
        if (RE_ADIANT.test(n) || (RE_TIME.test(n) && !RE_IR.test(n))) g.bruto -= i.d;
        else if (RE_IR.test(n)) g.ir += i.d;
        else if (RE_PREV_EXTRA.test(n)) o.complementar += i.d;
        else if (RE_PREV.test(n)) g.prev += i.d;
        else if (/pensao/.test(n)) o.pensao += i.d;
        else if (RE_SAUDE.test(n)) o.saude += i.d;
      }
    }
    for (const g of [o.normal, o.decimo]) for (const k of Object.keys(g)) g[k] = r2(g[k]);
    for (const k of ['isento', 'saude', 'complementar', 'pensao', 'liquido']) o[k] = r2(o[k]);
    o.decimo.liquido = r2(o.decimo.bruto - o.decimo.prev - o.decimo.ir);
    return o;
  }

  const API = { parsePage, analyze, liqChange, irTax, irReduction, inssTax, compOf, usarTabelas, tabelas: () => TAB, tabelasPadrao: TABELAS_PADRAO };
  Object.assign(API, { serie, variaveis, faltando, pesoDescontos, resumoAno });
  if (typeof window !== 'undefined') window.CA_FOLHA = API;
  if (typeof module !== 'undefined') module.exports = API;
  if (typeof document === 'undefined') return;

  /* ---------------- Interface ---------------- */
  const $ = (id) => document.getElementById(id);
  const fileDB = (...a) => window.fileDB(...a);
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  let pdfjsPromise = null;
  function pdfjs() {
    pdfjsPromise ??= import(PDFJS + 'pdf.min.mjs').then((lib) => {
      try {
        const src = URL.createObjectURL(new Blob([`import "${PDFJS}pdf.worker.min.mjs";`], { type: 'text/javascript' }));
        lib.GlobalWorkerOptions.workerPort = new Worker(src, { type: 'module' });
      } catch (e) { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; }
      return lib;
    });
    return pdfjsPromise;
  }
  async function pdfPages(blob, desenhos) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p), tc = await page.getTextContent();
      const rows = [];
      if (desenhos) desenhos.push(await window.CA_RECIBO.lerPagina(lib, page, tc));
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const x = it.transform[4], y = it.transform[5];
        let row = rows.find((r) => Math.abs(r.y - y) < 2.5);
        if (!row) { row = { y, items: [] }; rows.push(row); }
        row.items.push({ s: it.str.trim(), x, w: it.width || 0 });
      }
      rows.sort((a, b) => b.y - a.y);
      for (const r of rows) r.items.sort((a, b) => a.x - b.x);
      pages.push(rows);
    }
    await doc.cleanup(); // sem destroy(): ele derruba o leitor, que é um só para todos os recibos
    return pages;
  }

  const st = { files: [], slips: [], errors: [], loading: false, cache: new Map(), showSeen: false, busy: '', charts: [], dups: [], allSlips: [], parte: 'mes', uid: '', tabela: 'mes', marcados: null, ordem: [], trocaQuem: false };
  const PARSER_V = 1; // muda quando a leitura muda: as leituras guardadas no aparelho são refeitas
  const seen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); } };
  function setSeen(id, on) { const s = seen(); if (on) s.add(id); else s.delete(id); try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch (e) { /* ignora */ } window.CA_CLOUD?.scheduleSync?.(); }

  async function readAll() {
    let files = [];
    try { files = (await fileDB('getAll')).filter((f) => f.kind === KIND && f.blob); } catch (e) { files = []; }
    files.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
    const slips = [], errors = [];
    await leiturasDaConta(files.filter((f) => f.parsed?.v !== PARSER_V && !st.cache.has(f.id + ':' + (f.size || 0) + ':' + (f.addedAt || 0))));
    let done = 0; const fresh = new Map();
    for (const f of files) {
      const ck = f.id + ':' + (f.size || 0) + ':' + (f.addedAt || 0);
      if (!st.cache.has(ck) && f.parsed?.v === PARSER_V) st.cache.set(ck, { slips: f.parsed.slips });
      if (!st.cache.has(ck)) {
        done++; if (files.length > 3) { const h = $('folhaHost'); const p = h?.querySelector('.fp-progress'); const t = `Lendo as folhas… ${done} de ${files.length}`; if (p) p.textContent = t; else if (h && !st.slips.length) h.innerHTML = `<div class="fp-card"><p class="muted fp-progress">${t}</p></div>`; }
        try {
          const daConta = st.leituras.get(f.id);
          const sl = daConta ? daConta.slips : (await pdfPages(f.blob)).flatMap((rows) => parsePage(rows));
          st.cache.set(ck, { slips: sl });
          fresh.set(f.id, sl);
        } catch (e) { st.cache.set(ck, { error: e.message || String(e) }); }
      }
      const c = st.cache.get(ck);
      if (c.error) errors.push({ f, msg: 'não foi possível ler o PDF (' + c.error + ')' });
      else if (!c.slips.length) errors.push({ f, msg: 'não parece um recibo de pagamento: não achei as colunas de vencimentos e descontos' });
      else c.slips.forEach((s, k) => slips.push({ ...s, fileId: f.id, fileName: f.name, uid: f.id + ':' + k }));
    }
    // Folhas repetidas (o mesmo recibo em mais de um arquivo): fica só a primeira enviada, para não somar nem repetir colunas.
    const sig = (x) => [x.comp, x.tipo, x.cnpj || x.employer, r2(x.totV), r2(x.totD), r2(x.liq), x.items.map((i) => key(i) + '=' + r2(i.v) + '/' + r2(i.d)).join(',')].join('|');
    const bySig = new Map(), uniq = [], dups = [];
    for (const x of slips) { const g = sig(x); if (bySig.has(g)) dups.push({ s: x, of: bySig.get(g) }); else { bySig.set(g, x); uniq.push(x); } }
    st.files = files; st.allSlips = slips; st.slips = uniq; st.dups = dups; st.errors = errors;
    // Guarda a leitura no próprio aparelho (junto do arquivo), para abrir rápido com muitos anos de folhas.
    // Relê o registro antes de gravar, para não desfazer a marca de "já está na nuvem" posta pela sincronização.
    if (fresh.size) { try { const cur = await fileDB('getAll'); for (const r of cur) if (fresh.has(r.id)) await fileDB('put', { ...r, parsed: { v: PARSER_V, slips: fresh.get(r.id) } }); } catch (e) { /* ignora */ } }
  }

  /* ---------------- O que foi lido, guardado no banco (recibos.leitura) ---------------- */
  // { v, slips, paginas }: as verbas e o desenho de cada página. Assim o recibo abre no app, em qualquer aparelho, sem abrir o PDF.
  const LEITURA_V = PARSER_V + '.1'; // o segundo número muda quando o desenho muda (folha-recibo.js)
  st.leituras = new Map();
  const temRede = () => !!window.APP_SB && navigator.onLine !== false && !(window.VS_OFFLINE?.noApp && !window.VS_OFFLINE.rede());
  async function lerDaConta(ids) {
    const { data, error } = await window.APP_SB.from('recibos').select('id,leitura').in('id', ids).eq('leitura->>v', LEITURA_V);
    if (error) throw error;
    return new Map((data || []).map((r) => [r.id, r.leitura]));
  }
  // Num aparelho novo, usa o que já está no banco em vez de ler cada PDF de novo.
  async function leiturasDaConta(files) {
    const l = files.filter((f) => f.cloudId && !st.leituras.has(f.id)); if (!l.length || !temRede()) return;
    try { for (let k = 0; k < l.length; k += 25) { const lote = l.slice(k, k + 25), m = await lerDaConta(lote.map((f) => f.cloudId)); for (const f of lote) if (m.has(f.cloudId)) st.leituras.set(f.id, m.get(f.cloudId)); } }
    catch (e) { console.warn('Leituras da conta', e?.message); }
  }
  async function leituraDe(f) {
    if (st.leituras.has(f.id)) return st.leituras.get(f.id);
    if (f.cloudId && temRede()) { try { const l = (await lerDaConta([f.cloudId])).get(f.cloudId); if (l) { st.leituras.set(f.id, l); return l; } } catch (e) { /* monta pelo arquivo deste aparelho */ } }
    return lerArquivo(f);
  }
  async function lerArquivo(f) {
    const paginas = [], pages = await pdfPages(f.blob, paginas), l = { v: LEITURA_V, slips: pages.flatMap((rows) => parsePage(rows)), paginas };
    st.leituras.set(f.id, l);
    return l;
  }
  // Aos poucos, sem travar a tela: lê o desenho dos recibos que ainda não estão no banco e guarda. Só na conta da própria pessoa.
  let guardando = false;
  async function guardarLeituras() {
    if (guardando || !temRede() || !window.APP_USER) return; guardando = true;
    const dono = window.APP_USER.id;
    try {
      const { data, error } = await window.APP_SB.from('recibos').select('id').eq('leitura->>v', LEITURA_V); if (error) throw error;
      const tem = new Set(data.map((r) => r.id));
      for (const f of (await fileDB('getAll')).filter((x) => x.kind === KIND && x.blob && x.cloudId && !tem.has(x.cloudId))) {
        if (window.APP_USER?.id !== dono) break;
        let l; try { l = st.leituras.get(f.id) || await lerArquivo(f); } catch (e) { continue; } // PDF que não abre: a tela já avisa
        if (!l.slips.length) continue;
        const { error: e2 } = await window.APP_SB.from('recibos').update({ leitura: l }).eq('id', f.cloudId); if (e2) throw e2;
        await new Promise((ok) => setTimeout(ok, 60));
      }
    } catch (e) { console.warn('Guardar leituras', e?.message); } finally { guardando = false; }
  }
  document.addEventListener('app-leave', () => { st.leituras.clear(); st.slips = []; st.uid = ''; st.marcados = null; $('fpRecibo')?.close(); });
  // Para a aba Sobreaviso: os recibos lidos da própria pessoa (vazio para quem não enviou nada).
  window.CA_FOLHA_RECIBOS = () => st.slips;

  const css = document.createElement('style');
  css.textContent = `
  #folha .fp-card{border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:18px 22px;margin-bottom:14px;min-width:0}
  #folha .fp-topo{display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap;margin-bottom:14px}
  #folha .fp-abas{position:relative;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;max-width:100%}
  #folha .fp-abas button{border:0;background:none;box-shadow:none;border-radius:999px;padding:9px 16px;font-weight:600;color:var(--muted);white-space:nowrap}
  #folha .fp-abas button:hover{background:var(--surface-2)}
  #folha .fp-abas button.on{background:var(--accent-soft);color:var(--accent)}
  #folha .fp-sel{display:flex;gap:8px}
  #folha .fp-sel select{width:auto;max-width:240px;font-weight:600}
  #folha .fp-cab{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin-bottom:12px}
  #folha .fp-cab h3{margin:0;font-size:15.5px;font-weight:650}
  #folha .fp-cab h3 small{font-weight:400;color:var(--muted);font-size:13px;margin-left:4px}
  #folha .fp-cab select{width:auto;max-width:100%}
  #folha .fp-seg{display:inline-flex;border:1px solid var(--line-strong);border-radius:999px;overflow:hidden;max-width:100%}
  #folha .fp-seg button{border:0!important;border-radius:0!important;min-height:0!important;height:36px;padding:0 16px;background:transparent;box-shadow:none!important;color:var(--muted);font-weight:600;white-space:nowrap}
  #folha .fp-seg button+button{border-left:1px solid var(--line)!important}
  #folha .fp-seg button.on{background:var(--accent-soft);color:var(--accent)}
  #folha .fp-seg button:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}
  #folha .fp-filtro{margin-bottom:14px}
  #folha .fp-nums{display:flex;gap:10px 40px;align-items:flex-end;flex-wrap:wrap;font-variant-numeric:tabular-nums}
  #folha .fp-nums small{display:block;color:var(--muted);font-size:12.5px}
  #folha .fp-nums b{font-size:18px;font-weight:650;line-height:1.6}
  #folha .fp-nums .liq b{font-size:31px;line-height:1.15}
  #folha .fp-nums button{margin-left:auto;align-self:center}
  #folha .fp-chg{color:var(--muted);font-size:13px;line-height:1.5;margin:12px 0 0;padding-top:10px;border-top:1px solid var(--line)}
  #folha .fp-note{color:var(--muted);font-size:12.5px;margin:10px 0 0;line-height:1.5}
  #folha .fp-liga{border:0;background:none;box-shadow:none;color:var(--accent);font-weight:600;font-size:13px;padding:4px 6px;min-height:0!important}
  #folha .fp-liga:hover{background:var(--accent-soft)}
  #folha .fp-n{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line);font-size:13.5px;line-height:1.45}
  #folha .fp-n p{margin:0;flex:1;min-width:0}
  #folha .fp-n i{flex:none;min-width:66px;text-align:center;font-style:normal;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px}
  #folha .fp-n.erro i{background:var(--red-bg);color:var(--red)}
  #folha .fp-n.aviso i{background:var(--warn-bg);color:var(--warn)}
  #folha .fp-n.info i{background:var(--accent-soft);color:var(--accent-txt)}
  #folha .fp-n.seen p,#folha .fp-n.seen i{opacity:.55}
  #folha .fp-n button{flex:none;height:28px;min-height:0!important;padding:0 10px;font-size:12px;box-shadow:none}
  #folha .fp-ok{color:var(--green);font-size:13.5px;margin:4px 0}
  #folha .fp-outros{display:flex;gap:2px 4px;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:8px;margin-top:8px}
  #folha .fp-quem{color:var(--muted);font-size:13px;margin:12px 0 0}
  #folha .fp-quem select{width:auto;max-width:100%;padding:5px 8px}
  #folha .fp-falta{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;background:var(--warn-bg);color:var(--warn);border-radius:12px;padding:9px 14px;margin:0 0 14px;font-size:13.5px}
  #folha .fp-falta:empty{display:none}
  #folha .fp-falta-mes{display:inline-flex;align-items:center;gap:2px;font-weight:600}
  #folha .fp-falta button{min-height:0!important;padding:4px 11px;font-size:12.5px;box-shadow:none;margin-left:auto}
  #folha .fp-falta-mes button{border:0;background:none;color:inherit;padding:0 5px;margin:0;font-size:16px;line-height:1.2}
  #folha .fp-gs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px}
  #folha .fp-irs{gap:0 40px;align-items:start}
  #folha .fp-note+.fp-falta{margin:12px 0 0}
  #folha .fp-pizza{display:flex;gap:22px;align-items:center}
  #folha .fp-rosca{position:relative;width:148px;height:148px;flex:none}
  #folha .fp-rosca b{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;font-size:14px;font-variant-numeric:tabular-nums}
  #folha .fp-pizza ul{list-style:none;margin:0;padding:0;flex:1;min-width:0}
  #folha .fp-pizza li{display:grid;grid-template-columns:10px minmax(0,1fr) auto 38px;gap:9px;align-items:center;padding:3px 0;font-size:13px;font-variant-numeric:tabular-nums}
  #folha .fp-pizza li span{overflow-wrap:anywhere}
  #folha .fp-pizza li b{font-weight:600}
  #folha .fp-pizza li small{color:var(--muted);text-align:right}
  #folha .fp-pizza li i,#folha .fp-leg i{width:10px;height:10px;border-radius:3px;display:inline-block}
  #folha .fp-leg{display:flex;gap:16px;margin:10px 0 0;font-size:12.5px;color:var(--muted)}
  #folha .fp-leg span{display:inline-flex;gap:6px;align-items:center}
  #folha .fp-ch{position:relative;height:220px}
  #folha .up{color:var(--green)}#folha .dn{color:var(--red)}#folha .miss{color:var(--muted)}
  #folha .fp-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px;font-size:13px;color:var(--muted)}
  #folha .fp-chip{border-radius:999px;padding:5px 12px;font-size:13px;box-shadow:none;min-height:0!important;color:var(--text)}
  #folha .fp-chip.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:700}
  #folha .fp-rola{overflow-x:auto;margin-top:10px}
  #folha table.fp-lado{width:100%;min-width:0!important;border-collapse:separate;border-spacing:0;font-size:13.5px}
  #folha table.fp-lado th,#folha table.fp-lado td{padding:0;border-bottom:1px solid var(--line);text-align:center!important;white-space:nowrap;font-variant-numeric:tabular-nums;background:var(--surface)!important;position:static;font-size:13.5px;letter-spacing:0;text-transform:none;color:var(--text)}
  #folha table.fp-lado thead th{padding:9px 10px;font-weight:700}
  #folha table.fp-lado thead th small{display:block;font-weight:400;font-size:11px;color:var(--muted);max-width:110px;white-space:normal;margin:auto}
  #folha table.fp-lado th:first-child{position:sticky;left:0;z-index:1;text-align:left!important;white-space:normal;padding:8px 14px 8px 0;font-weight:400;min-width:150px}
  #folha table.fp-lado thead th:first-child{font-weight:700}
  #folha table.fp-lado td button{border:0;background:none;box-shadow:none;width:100%;border-radius:6px;padding:8px 10px;font:inherit;color:inherit}
  #folha table.fp-lado td button:hover,#folha table.fp-lado td button:focus-visible{background:var(--accent-soft)}
  #folha table.fp-lado .fp-tot th,#folha table.fp-lado .fp-tot td{font-weight:700;background:var(--surface-2)!important}
  #folha table.fp-lado .fp-tot th:first-child{padding-left:8px}
  #folha table.fp-lado .fp-liq td{color:var(--accent)}
  #folha table.fp-ir{margin:14px 0 0}
  #folha table.fp-ir td{padding:9px 0;text-align:right!important}
  #folha table.fp-ir thead th:last-child{text-align:right!important;font-weight:400;color:var(--muted);padding-right:0}
  #folha table.fp-ir th small{display:block;color:var(--muted);font-size:12px}
  #folha .fp-dupwarn{border:1px solid var(--warn);border-radius:12px;background:var(--warn-bg);padding:12px 16px;margin-bottom:16px;font-size:13px}
  #folha .fp-dupwarn h3{color:var(--warn);margin:0;font-size:14.5px}
  #folha .fp-dupwarn ul{margin:6px 0 10px;padding-left:20px;line-height:1.6}
  #folha .fp-portal{margin-bottom:16px;border:1px dashed var(--line-strong);border-radius:12px;padding:10px 14px;font-size:14px}
  #folha .fp-portal h3{margin:0 0 6px}
  #folha .fp-favorito{display:inline-block;padding:6px 14px;border-radius:999px;background:var(--accent,#2563eb);color:#fff!important;font-weight:600;text-decoration:none;cursor:grab}
  #folha .fp-envio{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:16px}
  #folha .fp-fy{border-top:1px solid var(--line);padding:10px 0}
  #folha .fp-fy summary{cursor:pointer;font-weight:650}
  #folha .fp-file{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border-top:1px solid var(--line);padding:8px 0;font-size:13px}
  #folha .fp-fy .fp-files{margin-top:8px}
  #folha .fp-file>div{min-width:0;overflow-wrap:anywhere}
  #folha .fp-file small{display:block;color:var(--muted)}
  #folha .fp-file .acts{display:flex;gap:6px}
  #folha .fp-file button{height:30px;min-height:0!important;padding:0 10px;font-size:12px;box-shadow:none}
  #folha .fp-err{color:var(--red);font-size:13px}
  #folha .fp-empty h2{margin:0;font-size:20px}
  #folha .fp-empty ul{margin:8px 0 14px;padding-left:20px;color:var(--muted);font-size:13.5px;line-height:1.6}
  #fpRecibo{width:min(980px,96vw);max-width:none;max-height:94vh;padding:0;border:1px solid var(--line-strong);border-radius:16px;background:var(--surface);color:var(--text);overflow:auto}
  #fpRecibo::backdrop{background:rgba(2,6,23,.6)}
  #fpRecibo .fp-rcab{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:6px;padding:10px 14px;background:var(--surface);border-bottom:1px solid var(--line)}
  #fpRecibo h3{margin:0 auto 0 4px;font-size:16px}
  #folha .fp-seta{width:34px;height:34px;min-height:0!important;padding:0!important;border-color:transparent;background:transparent;box-shadow:none;font-size:22px;line-height:1}
  #folha .fp-seta:disabled{opacity:.3}
  #fpRecibo .fp-papel{padding:14px;overflow-x:auto;background:var(--surface-2)}
  #fpRecibo .fp-papel svg{display:block;width:100%;min-width:640px;height:auto;margin-bottom:12px;box-shadow:0 1px 6px rgba(2,6,23,.2)}
  @media (max-width:900px){#folha .fp-gs{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:560px){#folha .fp-card{padding:14px}#folha .fp-sel{width:100%}#folha .fp-sel select{flex:1;min-width:0;max-width:none}#folha .fp-nums{gap:8px 26px}#folha .fp-nums .liq{order:-1;flex-basis:100%}#folha .fp-nums button{margin:4px 0 0;width:100%}
    #folha .fp-n{flex-wrap:wrap}#folha .fp-n p{flex:1 1 100%;order:3}#folha .fp-n button{margin-left:auto}#folha .fp-pizza{gap:14px}#folha .fp-rosca{width:104px;height:104px}#folha .fp-rosca b{font-size:12px}
    #folha .fp-seg button{padding:0 9px;font-size:12px}#folha table.fp-lado th:first-child{min-width:112px;max-width:130px}#fpRecibo h3{font-size:14px}}
  `;
  document.head.appendChild(css);

  const LV = { erro: 'Erro', aviso: 'Atenção', info: 'Info' };
  const ORDEM = ['erro', 'aviso', 'info'];
  const PARTES = [['mes', 'O mês'], ['tempo', 'Ao longo do tempo'], ['tabelas', 'Tabelas'], ['ir', 'Imposto de Renda'], ['recibos', 'Recibos']];
  const maiuscula = (t) => t.replace(/^./, (c) => c.toUpperCase());
  const nomeFolha = (s) => (s.comp ? maiuscula(monthLabel(s.comp, true)) : 'Mês não identificado') + (isMensal(s) ? '' : ' · ' + s.tipo);
  const cssv = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';
  const doTipo = (s) => [isMensal(s) ? '' : s.tipo, s.cnpj || s.employer].join('|');
  const lbl = (c) => { const [y, m] = c.split('-'); return MONTHS[Number(m) - 1] + '/' + y.slice(2); };
  const colNome = (s) => lbl(s.comp) + (isMensal(s) ? '' : `<small>${esc(s.tipo)}</small>`);
  const guardado = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } window.CA_CLOUD?.scheduleSync?.(); };
  const VERBA_KEY = 'ca_folha_verba', ALCANCE_KEY = 'ca_folha_alcance';
  const opcao = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
  const bloco = (titulo, corpo, op = {}) => `<section class="fp-card ${op.classe || ''}">${titulo ? `<div class="fp-cab"><h3>${titulo}</h3>${op.lado || ''}</div>` : ''}${corpo}</section>`;
  const segmento = (nome, itens, atual) => `<div class="fp-seg" role="group">${itens.map(([k, n]) => `<button type="button" id="fpS-${nome}-${k}" data-fp-${nome}="${k}" class="${k === atual ? 'on' : ''}" aria-pressed="${k === atual}">${n}</button>`).join('')}</div>`;

  // O recibo aberto: o da escolha da pessoa ou o mensal mais recente.
  function atualDe(slips) {
    const com = slips.filter((s) => s.comp);
    return slips.find((s) => s.uid === st.uid) || com.filter(isMensal).at(-1) || com.at(-1) || slips.at(-1);
  }
  const anoDe = (s) => s.comp ? s.comp.slice(0, 4) : '';

  /* ---------- O mês ---------- */
  // Todas as inconsistências: as do recibo e, quando a pessoa disse quem é na escala, o sobreaviso pago x a escala.
  function avisosDe(slips) {
    const notes = analyze(slips).filter((n) => !n.id.endsWith('|gap')); // recibo faltando tem um aviso próprio
    for (const s of slips) if (s.comp && isMensal(s) && slips.find((x) => x.comp === s.comp && isMensal(x)) === s) {
      const text = window.FOLHA_ESCALA?.conferir(s.comp, slips);
      if (text) notes.push({ comp: s.comp, tipo: s.tipo, file: s.fileName, level: 'aviso', id: s.comp + '|' + s.tipo + '|escala:' + text.replace(/\D+/g, '-'), text });
    }
    return notes;
  }
  function pizzaHTML(id, s, lado, cores) {
    const itens = new Map();
    for (const i of s.items) { const v = lado === 'v' ? i.v : i.v > 0 ? 0 : i.d; if (v > 0) itens.set(key(i), { nome: label(i), v: r2((itens.get(key(i))?.v || 0) + v) }); }
    const l = [...itens].map(([k, x]) => ({ ...x, cor: cores.get(k) })).sort((a, b) => b.v - a.v), resto = l.filter((x) => !x.cor), com = l.filter((x) => x.cor);
    if (resto.length) com.push({ nome: resto.length === 1 ? resto[0].nome : `Outras ${resto.length} verbas`, v: r2(resto.reduce((a, x) => a + x.v, 0)), cor: '--s-other' });
    const total = r2(com.reduce((a, x) => a + x.v, 0));
    if (!total) return { html: '<p class="fp-note">Nada neste recibo.</p>' };
    return { id, itens: com, total, html: `<div class="fp-pizza"><div class="fp-rosca"><canvas id="${id}" role="img" aria-label="${lado === 'v' ? 'O que entrou' : 'O que foi descontado'}"></canvas><b>${numBR(total)}</b></div>
      <ul>${com.map((x) => `<li><i style="background:var(${x.cor})"></i><span>${esc(x.nome)}</span><b>${numBR(x.v)}</b><small>${numBR(x.v / total * 100, x.v / total < 0.01 ? 1 : 0)}%</small></li>`).join('')}</ul></div>` };
  }
  // A cor é da verba, não da posição dela: a mesma em todos os meses, pela soma de todos os recibos. Da oitava em diante, "Outras".
  function coresDe(slips, lado) {
    const m = new Map(); for (const s of slips) for (const i of s.items) { const v = lado === 'v' ? i.v : i.v > 0 ? 0 : i.d; if (v > 0) m.set(key(i), (m.get(key(i)) || 0) + v); }
    return new Map([...m].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k], n) => [k, `--s${n + 1}`]));
  }
  function mesHTML(slips, s) {
    const p = slips.filter((x) => x.comp && x.comp < s.comp && doTipo(x) === doTipo(s)).at(-1) || null, ch = liqChange(s, p), notes = avisosDe(slips), sn = seen();
    const lista = notes.filter((x) => x.comp === s.comp && x.tipo === s.tipo).sort((a, b) => ORDEM.indexOf(a.level) - ORDEM.indexOf(b.level));
    const abertos = lista.filter((x) => !sn.has(x.id)), vistos = lista.length - abertos.length;
    const aviso = (x) => `<div class="fp-n ${x.level}${sn.has(x.id) ? ' seen' : ''}"><i>${LV[x.level]}</i><p>${esc(x.text)}</p><button type="button" data-fp-seen="${esc(x.id)}">${sn.has(x.id) ? 'Desfazer' : 'Conferido'}</button></div>`;
    let html = faltaHTML(slips);
    html += bloco('', `<div class="fp-nums"><div><small>Entrou</small><b>${money(s.totV)}</b></div><div><small>Descontos</small><b>${money(s.totD)}</b></div><div class="liq"><small>Caiu na conta</small><b>${s.liq != null ? money(s.liq) : 'não encontrado'}</b></div>
      <button type="button" class="primary" data-fp-ver="${esc(s.uid)}">Ver o recibo</button></div>
      ${ch?.diff ? `<p class="fp-chg"><b class="${ch.diff > 0 ? 'up' : 'dn'}">${ch.diff > 0 ? '▲' : '▼'} ${money(Math.abs(ch.diff))}</b> em relação a ${monthLabel(p.comp, true)}: ${ch.parts.filter((x) => x.d).slice(0, 4).map((x) => `${esc(x.name)} ${x.d > 0 ? '+' : '−'}${numBR(Math.abs(x.d))}`).join(' · ')}</p>` : ''}`);
    // Inconsistências
    const fora = new Map();
    for (const x of notes) if (x.level !== 'info' && !sn.has(x.id) && !(x.comp === s.comp && x.tipo === s.tipo)) { const alvo = slips.find((y) => y.comp === x.comp && y.tipo === x.tipo); fora.set(alvo, (fora.get(alvo) || 0) + 1); }
    const l = [...fora].reverse();
    html += bloco(`Inconsistências <small>${abertos.length ? abertos.length + ' para conferir' : ''}</small>`,
      (abertos.map(aviso).join('') || `<p class="fp-ok">✓ ${lista.length ? 'Tudo conferido neste recibo.' : 'Nada para conferir neste recibo.'}</p>`)
      + (st.showSeen ? lista.filter((x) => sn.has(x.id)).map(aviso).join('') : '')
      + (l.length ? `<div class="fp-outros">Em outros meses: ${l.slice(0, 6).map(([x, q]) => `<button type="button" class="fp-liga" data-fp-ir="${esc(x.uid)}">${x.comp ? lbl(x.comp) : 'mês ?'}${isMensal(x) ? '' : ' ' + esc(x.tipo)} (${q})</button>`).join('')}${l.length > 6 ? `<span>e mais ${l.length - 6}</span>` : ''}</div>` : '')
      + quemSouHTML(), { lado: vistos ? `<button type="button" class="fp-liga" data-fp-vistos>${st.showSeen ? 'Esconder os conferidos' : `Ver ${vistos === 1 ? 'o já conferido' : 'os ' + vistos + ' já conferidos'}`}</button>` : '' });
    const e = pizzaHTML('fpPizzaV', s, 'v', coresDe(slips, 'v')), d = pizzaHTML('fpPizzaD', s, 'd', coresDe(slips, 'd'));
    html += `<div class="fp-gs">${bloco('O que entrou', e.html)}${bloco('O que foi descontado', d.html)}</div>`;
    return { html, desenha: () => { for (const x of [e, d]) if (x.itens) rosca(x); } };
  }
  function faltaHTML(slips) {
    const sn = seen(), l = faltando(slips).filter((c) => !sn.has('falta|' + c)); if (!l.length) return '';
    const q = l.length, nomes = l.slice(-4).reverse().map((c) => `<span class="fp-falta-mes">${monthLabel(c)}<button type="button" data-fp-naotem="${c}" title="Não tenho este recibo: parar de avisar" aria-label="Não tenho o recibo de ${monthLabel(c, true)}">×</button></span>`).join('');
    return `<div class="fp-falta" role="status"><b>${q === 1 ? 'Falta um recibo:' : `Faltam ${q} recibos:`}</b> ${nomes}${q > 4 ? `<span>e mais ${q - 4}</span>` : ''}<button type="button" data-fp-buscar>Buscar no portal</button></div>`;
  }
  // Só aparece para quem não está na escala com a própria conta: escolhe quem é, para conferir o sobreaviso.
  function quemSouHTML() {
    const e = window.FOLHA_ESCALA?.quem(); if (!e || !e.pessoas.length || (e.automatico && !e.escolhido)) return '';
    if (e.escolhido && !st.trocaQuem) return `<p class="fp-note">Sobreaviso conferido com a escala de <b>${esc(e.pessoas.find((x) => x.id === e.escolhido)?.nome || 'outra pessoa')}</b>. <button type="button" class="fp-liga" data-fp-troca>Trocar</button></p>`;
    return `<p class="fp-quem">Para conferir o sobreaviso com a escala, diga quem é você nela: <select id="fpQuem" aria-label="Quem é você na escala">${opcao('', 'escolha', !e.escolhido)}${e.pessoas.map((x) => opcao(x.id, x.nome, x.id === e.escolhido)).join('')}</select></p>`;
  }

  /* ---------- Ao longo do tempo ---------- */
  function tempoHTML(slips, s) {
    const com = slips.filter((x) => x.comp), ano = anoDe(s), alcance = guardado(ALCANCE_KEY) === 'todos' ? 'todos' : 'ano', l = alcance === 'todos' ? com : com.filter((x) => x.comp.startsWith(ano));
    const nome = alcance === 'todos' ? 'todos os anos' : ano;
    // Só entra na lista o que varia de um mês para o outro.
    const keys = variaveis(l, Infinity, true), nomes = new Map();
    for (const x of l) for (const i of x.items) if (keys.includes(key(i))) nomes.set(key(i), { nome: label(i), d: i.d > 0 && !(i.v > 0) });
    const de = (d) => keys.filter((k) => nomes.get(k).d === d).sort((a, b) => nomes.get(a).nome.localeCompare(nomes.get(b).nome, 'pt-BR'));
    const esc1 = guardado(VERBA_KEY), k = keys.includes(esc1) ? esc1 : keys.find((x) => nomes.get(x).d && !RE_IR.test(norm(nomes.get(x).nome)) && !RE_PREV.test(norm(nomes.get(x).nome))) || keys[0], x = k && serie(l, k);
    const base = serie(l, null).comps, soma = (re, nao) => base.map((c) => { const r = l.filter((y) => y.comp === c); return r.length ? r2(r.flatMap((y) => y.items).filter((i) => i.d > 0 && re.test(norm(i.desc)) && !nao?.test(norm(i.desc))).reduce((a, i) => a + i.d, 0)) : null; });
    const prev = soma(RE_PREV, RE_PREV_EXTRA), ir = soma(RE_IR);
    const peso = pesoDescontos(com), pesoL = peso.filter((o) => l.some((y) => y.comp === o.comp)), anos = [...new Set(peso.map((o) => o.comp.slice(0, 4)))];
    const media = (y) => { const z = peso.filter((o) => o.comp.startsWith(y)), b = z.reduce((a, o) => a + o.bruto, 0); return b ? z.reduce((a, o) => a + o.desc, 0) / b * 100 : null; };
    const ant = anos.filter((y) => y < ano).at(-1), m1 = media(ano), m0 = ant && media(ant);
    const canvas = (id, t) => `<div class="fp-ch"><canvas id="${id}" role="img" aria-label="${esc(t)}"></canvas></div>`;
    const html = `<div class="fp-filtro">${segmento('alcance', [['ano', 'Só ' + ano], ['todos', 'Todos os anos']], alcance)}</div>`
      + bloco('Mês a mês', x ? canvas('fpVerbaG', nomes.get(k).nome + ' mês a mês') + `<p class="fp-note">${esc(nomes.get(k).nome)}: total de ${money(x.total)} em ${nome}. Veio em ${x.vieram} de ${x.meses} ${x.meses === 1 ? 'mês' : 'meses'}.</p>` : '<p class="fp-note">Nenhum valor variou neste período.</p>',
        { lado: x ? `<select id="fpVerba" aria-label="Dado do gráfico">${[['Descontos', true], ['Entradas', false]].map(([t, d]) => (de(d).length ? `<optgroup label="${t}">${de(d).map((y) => opcao(y, nomes.get(y).nome, y === k)).join('')}</optgroup>` : '')).join('')}</select>` : '' })
      + `<div class="fp-gs">${bloco('Impostos', canvas('fpImpostos', 'Previdência e IRRF mês a mês') + '<p class="fp-leg"><span><i style="background:var(--s1)"></i>Previdência</span><span><i style="background:var(--s2)"></i>IRRF</span></p>')}
      ${bloco('Quanto do salário vai embora', canvas('fpPeso', 'Percentual do bruto que foi descontado em cada mês') + `<p class="fp-note">Em ${ano}, de cada R$ 100, ${m1 == null ? '—' : money(m1)} foram descontados${m0 == null || m1 == null ? '' : `; em ${ant}, ${money(m0)}`}. Sem 13º e férias.</p>`)}</div>`;
    return { html, desenha: () => {
      if (x) barras('fpVerbaG', x.comps, x.vals, s.comp, (n) => (x.vals[n] ? money(x.vals[n]) + (x.refs[n] ? ' · referência ' + numBR(x.refs[n]) : '') : 'não veio'));
      linhas('fpImpostos', base, [['Previdência', prev, '--s1'], ['IRRF', ir, '--s2']]);
      const comps = base, v = comps.map((c) => pesoL.find((o) => o.comp === c)?.pct ?? null);
      barras('fpPeso', comps, v, s.comp, (n) => { const o = pesoL.find((y) => y.comp === comps[n]); return o ? `${numBR(o.pct, 1)}%: ${money(o.desc)} de ${money(o.bruto)}` : 'sem recibo'; }, true);
    } };
  }

  /* ---------- Tabelas ---------- */
  function tabelaHTML(cols) {
    const V = new Map(), D = new Map();
    for (const s of cols) for (const i of s.items) { const m = i.d > 0 && !(i.v > 0) ? D : V; if (!m.has(key(i))) m.set(key(i), label(i)); }
    const df = cols.length === 2, val = (s, k, lado) => { const l = s.items.filter((i) => key(i) === k && (lado === 'v' ? i.v > 0 : i.d > 0 && !(i.v > 0))); return l.length ? { v: r2(l.reduce((a, i) => a + i[lado], 0)), ref: l.reduce((a, i) => a + (i.ref || 0), 0) } : null; };
    const dif = (a, b) => { const x = r2((b || 0) - (a || 0)); return `<td>${x ? (x > 0 ? '+' : '−') + numBR(Math.abs(x)) : '<span class="miss">igual</span>'}</td>`; };
    const linha = (n, vs, c = '') => `<tr class="${c}"><th scope="row">${n}</th>${vs.map((x, k) => `<td><button type="button" data-fp-ver="${esc(cols[k].uid)}" title="${x?.ref ? `Referência ${numBR(x.ref)}. ` : ''}Ver o recibo de ${lbl(cols[k].comp)}">${x ? numBR(x.v) : '<span class="miss">–</span>'}</button></td>`).join('')}${df ? dif(vs[0]?.v, vs[1]?.v) : ''}</tr>`;
    const grupo = (m, lado) => [...m].map(([k, n]) => linha(esc(n), cols.map((s) => val(s, k, lado)))).join('');
    return `<div class="fp-rola"><table class="fp-lado no-arrange no-mcard"><thead><tr><th>Verba</th>${cols.map((s) => `<th>${colNome(s)}</th>`).join('')}${df ? '<th>Diferença</th>' : ''}</tr></thead>
      <tbody>${grupo(V, 'v')}</tbody><tbody class="fixo">${linha('Total que entrou', cols.map((s) => ({ v: s.totV || 0 })), 'fp-tot')}</tbody>
      <tbody>${grupo(D, 'd')}</tbody><tbody class="fixo">${linha('Total descontado', cols.map((s) => ({ v: s.totD || 0 })), 'fp-tot')}${linha('Caiu na conta', cols.map((s) => (s.liq != null ? { v: s.liq } : null)), 'fp-tot fp-liq')}</tbody></table></div>`;
  }
  function tabelasHTML(slips, s) {
    const doAno = slips.filter((x) => x.comp?.startsWith(anoDe(s))), modo = st.tabela;
    let cols = [s], extra = '';
    if (modo === 'todos') cols = doAno;
    if (modo === 'comparar') {
      const p = slips.filter((x) => x.comp && x.comp < s.comp && doTipo(x) === doTipo(s)).at(-1);
      if (!st.marcados) st.marcados = new Set([p?.uid, s.uid].filter(Boolean));
      cols = slips.filter((x) => st.marcados.has(x.uid));
      const chip = (x) => `<button type="button" id="fpC-${esc(x.uid.replace(/\W/g, '-'))}" data-fp-marca="${esc(x.uid)}" class="fp-chip${st.marcados.has(x.uid) ? ' on' : ''}" aria-pressed="${st.marcados.has(x.uid)}">${lbl(x.comp)}${isMensal(x) ? '' : ' · ' + esc(x.tipo)}</button>`;
      const outros = cols.filter((x) => !doAno.includes(x));
      extra = `<div class="fp-chips">${doAno.map(chip).join('')}</div>${outros.length ? `<div class="fp-chips"><span>De outros anos:</span>${outros.map(chip).join('')}</div>` : ''}<p class="fp-note">Marque dois ou mais. Para juntar meses de outro ano, troque o ano no alto.</p>`;
    }
    return { html: bloco('', `<div class="fp-filtro">${segmento('tabela', [['mes', 'Folha do mês'], ['todos', 'Todos os meses'], ['comparar', 'Comparar meses']], modo)}</div>${extra}${cols.length ? tabelaHTML(cols) : '<p class="fp-note">Marque os meses que quer comparar.</p>'}<p class="fp-note">Clique num valor para ver o recibo daquele mês.</p>`) };
  }

  /* ---------- Imposto de Renda: resumo do ano ---------- */
  function irHTML(slips, s) {
    const ano = anoDe(s), r = resumoAno(slips, ano), fonte = slips.filter((x) => x.comp?.startsWith(ano) && x.employer).at(-1), hoje = new Date(), fim = ano < String(hoje.getFullYear()) ? 12 : hoje.getMonth() + 1;
    const lin = (n, v, dica) => `<tr><th scope="row">${n}${dica ? `<small>${dica}</small>` : ''}</th><td>${money(v)}</td></tr>`;
    const quadro = (t, l) => `<table class="fp-lado fp-ir no-arrange no-mcard"><thead><tr><th>${t}</th><th>Total no ano</th></tr></thead><tbody>${l.join('')}</tbody></table>`;
    const outros = [r.saude && lin('Plano de saúde e coparticipação', r.saude, 'Pode ser dedutível'), r.complementar && lin('Previdência complementar', r.complementar), r.pensao && lin('Pensão alimentícia', r.pensao), r.isento && lin('Vales, auxílios e diárias', r.isento, 'O app considera sem imposto')].filter(Boolean);
    return { html: bloco(`Resumo de ${ano} para o Imposto de Renda`, `${fonte ? `<p class="fp-note">Fonte pagadora: <b>${esc(fonte.employer)}</b>${fonte.cnpj ? ' · CNPJ ' + esc(fonte.cnpj) : ''}</p>` : ''}
      ${r.meses < fim ? `<p class="fp-falta">${fim < 12 || r.meses < 12 ? `Este resumo tem ${r.meses} de 12 meses.` : ''}</p>` : ''}
      <div class="fp-gs fp-irs">${quadro('Salário e férias', [lin('Rendimentos tributáveis', r.normal.bruto), lin('Previdência oficial', r.normal.prev), lin('Imposto de renda retido', r.normal.ir)])}
      ${quadro('13º salário', [lin('Valor do 13º', r.decimo.bruto), lin('Previdência do 13º', r.decimo.prev), lin('Imposto de renda do 13º', r.decimo.ir), lin('13º líquido', r.decimo.liquido, 'Tributação exclusiva na fonte')])}
      ${outros.length ? quadro('Outros valores', outros) : ''}${quadro('Na conta', [lin('Total que caiu na conta', r.liquido)])}</div>
      <p class="fp-note">Serve para conferir o Informe de Rendimentos que a Prefeitura entrega. Na declaração, use os valores do informe oficial.</p>`) };
  }

  /* ---------- Gráficos ---------- */
  function destroyCharts() { for (const c of st.charts) { try { c.destroy(); } catch (e) { /* ignora */ } } st.charts = []; }
  const mk = (id, cfg) => {
    const el = $(id); if (!el) return;
    try { st.charts.push(new Chart(el, cfg)); } // sem a Chart.js (o arquivo não carregou), uma frase no lugar do gráfico
    catch (e) { console.warn('Gráfico', e?.message); el.outerHTML = '<p class="fp-note fp-sem-graf" role="status">O gráfico não carregou. Recarregue a página para tentar de novo. Os números das outras partes continuam certos.</p>'; }
  };
  const shortMoney = (n) => { const a = Math.abs(n); return a >= 1000 ? numBR(a / 1000, a % 1000 ? 1 : 0) + ' mil' : numBR(a, 0); };
  function baseOpts(pct) {
    const text = cssv('--muted');
    return {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, layout: { padding: { top: 8 } },
      plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: {} } },
      scales: { x: { ticks: { color: text, maxRotation: 0, autoSkip: false, callback(v, k, tt) { return (tt.length - 1 - k) % Math.ceil(tt.length / (this.chart.width < 620 ? 6 : 12)) ? null : this.getLabelForValue(v); } }, grid: { display: false } },
        y: { ticks: { color: text, maxTicksLimit: 4, callback: (v) => (pct ? v + '%' : shortMoney(v)) }, grid: { color: cssv('--grid') }, border: { display: false }, beginAtZero: true } },
    };
  }
  function barras(id, comps, vals, comp, dica, pct) {
    const o = baseOpts(pct), cor = cssv('--accent'), temMes = comps.includes(comp);
    o.plugins.tooltip.callbacks.label = (c) => dica(c.dataIndex);
    mk(id, { type: 'bar', data: { labels: comps.map(lbl), datasets: [{ data: vals, backgroundColor: comps.map((c) => (!temMes || c === comp ? cor : cor + '80')), borderRadius: 4, maxBarThickness: 28 }] }, options: o });
  }
  function linhas(id, comps, series) {
    const o = baseOpts(); o.plugins.tooltip.displayColors = true;
    o.plugins.tooltip.callbacks.label = (c) => ` ${c.dataset.label}: ${c.raw == null ? 'sem recibo' : money(c.raw)}`;
    mk(id, { type: 'line', data: { labels: comps.map(lbl), datasets: series.map(([n, v, c]) => ({ label: n, data: v, borderColor: cssv(c), backgroundColor: cssv(c), borderWidth: 2, pointRadius: comps.length > 24 ? 0 : 3, pointHoverRadius: 5, tension: 0.2 })) }, options: o });
  }
  function rosca({ id, itens, total }) {
    mk(id, { type: 'doughnut', data: { labels: itens.map((x) => x.nome), datasets: [{ data: itens.map((x) => x.v), backgroundColor: itens.map((x) => cssv(x.cor)), borderColor: cssv('--surface'), borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false, cutout: '64%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${money(c.raw)} (${numBR(c.raw / total * 100, 1)}%)` } } } } });
  }

  /* ---------- Recibos ---------- */
  function dupHTML() {
    if (!st.dups.length) return '';
    const dupFiles = dupOnlyFiles();
    return `<div class="fp-dupwarn"><h3>${st.dups.length === 1 ? 'Uma folha foi enviada repetida' : st.dups.length + ' folhas foram enviadas repetidas'}</h3>
      <p class="fp-note">O app considerou só uma de cada: os valores não foram somados.</p>
      <ul>${st.dups.map((d) => `<li>${d.s.comp ? monthLabel(d.s.comp) : 'mês ?'}${!isMensal(d.s) ? ' · ' + esc(d.s.tipo) : ''}: <b>${esc(d.s.fileName)}</b> é igual a <b>${esc(d.of.fileName)}</b></li>`).join('')}</ul>
      ${dupFiles.length ? `<button type="button" class="danger" data-fp-deldups>Remover ${dupFiles.length === 1 ? 'o arquivo repetido' : 'os ' + dupFiles.length + ' arquivos repetidos'}</button>` : ''}</div>`;
  }
  function dupOnlyFiles() {
    const dupU = new Set(st.dups.map((d) => d.s.uid));
    return st.files.filter((f) => { const all = st.allSlips.filter((s) => s.fileId === f.id); return all.length && all.every((s) => dupU.has(s.uid)); });
  }
  function envioHTML() {
    return `<div class="fp-envio"><label class="primary link-btn" for="fpUpload" style="cursor:pointer">＋ Enviar recibos (PDF)</label><input id="fpUpload" type="file" accept=".pdf,application/pdf" multiple hidden>
      <button type="button" data-fp-portal aria-expanded="${!!st.portal}">Buscar no portal da Prefeitura</button></div>${st.portal ? portalHTML() : ''}`;
  }
  function recibosHTML(slips) {
    const bySlip = new Map(); for (const s of st.allSlips) { if (!bySlip.has(s.fileId)) bySlip.set(s.fileId, []); bySlip.get(s.fileId).push(s); }
    const dupOf = new Map(st.dups.map((d) => [d.s.uid, d.of]));
    const fileRow = (f) => {
      const ss = bySlip.get(f.id) || [], err = st.errors.find((e) => e.f.id === f.id), dd = ss.filter((s) => dupOf.has(s.uid));
      return `<div class="fp-file"><div><b>${ss.length ? ss.map((s) => esc(nomeFolha(s))).join(' | ') : esc(f.name)}</b><small>${err ? `<span class="fp-err">${esc(err.msg)}</span>` : (ss.map((s) => (s.liq != null ? 'líquido ' + money(s.liq) : '')).filter(Boolean).join(' | ') + ' · ' + esc(f.name))}${dd.length ? `<br><span class="fp-err">Repetida: igual a ${esc(dupOf.get(dd[0].uid).fileName)}, não entra nas contas</span>` : ''}</small></div><div class="acts">${err ? `<button type="button" data-fp-pdf="${f.id}">Baixar o PDF</button>` : `<button type="button" data-fp-verarq="${f.id}">Ver</button>`}<button type="button" class="danger" data-fp-del="${f.id}">Remover</button></div></div>`;
    };
    const comp = (f) => bySlip.get(f.id)?.map((s) => s.comp).filter(Boolean).sort().at(-1) || '';
    const anos = new Map(); for (const f of st.files) { const y = comp(f).slice(0, 4) || 'Sem mês'; if (!anos.has(y)) anos.set(y, []); anos.get(y).push(f); }
    const ultimo = [...anos.keys()].filter((y) => y !== 'Sem mês').sort().at(-1);
    return { html: faltaHTML(slips) + bloco(`Recibos enviados <small>${st.files.length} ${st.files.length === 1 ? 'arquivo' : 'arquivos'}</small>`, envioHTML() + dupHTML() + [...anos.keys()].sort().reverse().map((y) => `<details class="fp-fy"${y === 'Sem mês' || y === ultimo ? ' open' : ''}><summary>${y} <small class="muted">· ${anos.get(y).length}</small></summary><div class="fp-files">${anos.get(y).sort((a, b) => comp(b).localeCompare(comp(a))).map(fileRow).join('')}</div></details>`).join('')
      + '<p class="fp-note">Só você vê os seus recibos. As conferências são automáticas e ajudam a achar erros; na dúvida, fale com o RH.</p>') };
  }

  /* ---------- O recibo dentro do app ---------- */
  async function abrirRecibo(fileId, uid) {
    const lista = st.slips.filter((s) => s.comp).sort((a, b) => a.comp.localeCompare(b.comp)), n = lista.findIndex((s) => (uid ? s.uid === uid : s.fileId === fileId)), s = lista[n];
    const f = st.files.find((x) => x.id === (s ? s.fileId : fileId)); if (!f) return;
    let j = $('fpRecibo');
    if (!j) { j = document.createElement('dialog'); j.id = 'fpRecibo'; $('folha').append(j); j.addEventListener('click', (e) => { if (e.target === j) j.close(); }); j.addEventListener('close', () => { j.innerHTML = ''; }); }
    const seta = (x, t, txt) => `<button type="button" class="fp-seta" ${x ? `data-fp-ver="${esc(x.uid)}"` : 'disabled'} aria-label="${txt}" title="${txt}">${t}</button>`;
    j.innerHTML = `<div class="fp-rcab">${n >= 0 ? seta(lista[n - 1], '‹', 'Recibo anterior') + seta(lista[n + 1], '›', 'Próximo recibo') : ''}<h3>${esc(s ? nomeFolha(s) : f.name)}</h3><button type="button" class="fp-liga" data-fp-pdf="${f.id}">Baixar o PDF</button><button type="button" data-fp-fechar>Fechar</button></div><div class="fp-papel"><p class="fp-note">Abrindo o recibo…</p></div>`;
    j.setAttribute('aria-label', s ? nomeFolha(s) : f.name); if (!j.open) j.showModal();
    const papel = j.querySelector('.fp-papel');
    try { const l = await leituraDe(f); if (papel.isConnected) papel.innerHTML = l.paginas.map(window.CA_RECIBO.paginaSVG).join(''); }
    catch (e) { console.warn('Recibo', e?.message); if (papel.isConnected) papel.innerHTML = '<p class="fp-note">Não foi possível montar este recibo agora. Use "Baixar o PDF" para ver o arquivo original.</p>'; }
  }
  function baixarPDF(f) { const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

  /* Cada parte tem endereço próprio (#/folha/tabelas): recarregar e o Voltar do navegador ficam no lugar certo. */
  const parteDaRota = () => { const p = location.hash.split(/[/?]/); return p[1] !== 'folha' ? '' : PARTES.some(([k]) => k === p[2]) ? p[2] : 'mes'; };
  function irParte(k) { st.parte = k; const h = '#/folha' + (k === 'mes' ? '' : '/' + k); if (parteDaRota() && location.hash !== h) location.hash = h; }
  st.parte = parteDaRota() || 'mes';
  addEventListener('hashchange', () => { const k = parteDaRota(); if (k && k !== st.parte) { st.parte = k; if (!st.loading) render(false); } });

  async function render(reload = true) {
    const host = $('folhaHost'); if (!host) return;
    if (reload) { if (st.loading) { st.denovo = true; return; } st.loading = true; // chegaram recibos durante a leitura: lê de novo no fim
      if (!host.innerHTML) host.innerHTML = '<div class="fp-card"><p class="muted">Lendo as folhas…</p></div>'; try { await readAll(); } finally { st.loading = false; } if (st.denovo) { st.denovo = false; return render(); } dispatchEvent(new Event('folha-lida')); setTimeout(guardarLeituras, 1500); }
    const foco = host.contains(document.activeElement) ? document.activeElement.id : '';
    destroyCharts();
    const busy = st.busy ? `<p class="fp-note" role="status">${esc(st.busy)}</p>` : '';
    if (!st.files.length) {
      host.innerHTML = `<div class="fp-card fp-empty"><h2>Folha de pagamento</h2><p>Envie os recibos de pagamento (PDF) de cada mês. O app mostra:</p><ul>
        <li>se as contas, o imposto de renda, a previdência e o FGTS estão certos;</li><li>o que entrou, o que foi descontado e o que mudou de um mês para o outro;</li><li>gráficos, tabelas e o resumo do ano para o Imposto de Renda.</li></ul>
        ${envioHTML()}${busy}<p class="fp-note">Só você vê os seus recibos.</p></div>`;
      return;
    }
    const slips = st.slips.slice().sort((a, b) => (a.comp || '').localeCompare(b.comp || '') || Number(isMensal(b)) - Number(isMensal(a)) || (a.tipo || '').localeCompare(b.tipo || ''));
    st.ordem = slips;
    const s = slips.length ? atualDe(slips) : null, parte = s?.comp ? (PARTES.some(([k]) => k === st.parte) ? st.parte : 'mes') : 'recibos';
    const t = parte === 'recibos' ? recibosHTML(slips) : parte === 'tempo' ? tempoHTML(slips, s) : parte === 'tabelas' ? tabelasHTML(slips, s) : parte === 'ir' ? irHTML(slips, s) : mesHTML(slips, s);
    let filtro = '';
    if (parte !== 'recibos') {
      const anos = [...new Set(slips.filter((x) => x.comp).map(anoDe))].reverse(), doAno = slips.filter((x) => x.comp && anoDe(x) === anoDe(s));
      filtro = `<select id="fpAno" aria-label="Ano">${anos.map((y) => opcao(y, y, y === anoDe(s))).join('')}</select>`
        + (parte === 'ir' || parte === 'tempo' || (parte === 'tabelas' && st.tabela !== 'mes') ? '' : `<select id="fpMes" aria-label="Mês">${doAno.map((x) => opcao(x.uid, maiuscula(MONTHS_LONG[Number(x.comp.slice(5)) - 1]) + (isMensal(x) ? '' : ' · ' + x.tipo), x === s)).join('')}</select>`);
    }
    const rolagem = host.querySelector('.fp-abas')?.scrollLeft || 0;
    host.innerHTML = `<div class="fp-topo"><nav class="fp-abas" aria-label="Partes da folha">${s?.comp ? PARTES.map(([k, n]) => `<button type="button" id="fpP-${k}" data-fp-parte="${k}" class="${k === parte ? 'on' : ''}"${k === parte ? ' aria-current="page"' : ''}>${n}</button>`).join('') : ''}</nav><div class="fp-sel">${filtro}</div></div>${busy}${t.html}`;
    const abas = host.querySelector('.fp-abas'); abas.scrollLeft = rolagem; const on = abas.querySelector('.on'); if (on && (on.offsetLeft + on.offsetWidth > abas.scrollLeft + abas.clientWidth || on.offsetLeft < abas.scrollLeft)) abas.scrollLeft = on.offsetLeft - 20;
    if (foco) $(foco)?.focus({ preventScroll: true });
    try { t.desenha?.(); } catch (e) { console.warn('Folha: gráficos', e); }
  }

  // Favorito "Enviar ao Fiscaliza": roda no portal da Prefeitura (Atende.Net/IPM, já logado), baixa os recibos
  // (public/ipm/favorito.js) e abre esta página, que recebe os PDFs por postMessage. A senha do portal nunca passa por aqui.
  const favoritoJS = () => `javascript:(function(){if(!/(^|\\.)atende\\.net$/.test(location.hostname)){alert('Abra o portal da Prefeitura (atende.net), entre com o seu login e clique de novo neste favorito.');return}var s=document.createElement('script');s.charset='utf-8';s.src='${location.origin}/ipm/favorito.js?t='+Date.now();document.body.appendChild(s)})()`;
  window.APP_FAVORITO = favoritoJS; // a aba Transparência mostra o mesmo botão
  function portalHTML() {
    return `<div class="fp-portal"><h3>Buscar os recibos no portal da Prefeitura</h3>
      <p><b>1. Instale o botão uma vez:</b> arraste o botão abaixo para a barra de favoritos do navegador (se a barra não aparece, aperte Ctrl+Shift+B).</p>
      <p><a class="fp-favorito" href="${esc(favoritoJS())}" draggable="true" data-fp-favorito>Enviar ao Fiscaliza</a> <button type="button" data-fp-copiar>Copiar o endereço do botão</button></p>
      <p class="fp-note">No celular ou se não der para arrastar: copie o endereço, crie um favorito qualquer e troque o endereço dele pelo que foi copiado.</p>
      <p><b>2. Sempre que quiser buscar:</b> abra o portal (indaial.atende.net), entre com o seu login, e clique no favorito <b>Enviar ao Fiscaliza</b>. Ele procura todos os seus recibos, mostra quantos achou e, no botão <b>Enviar</b>, abre o Fiscaliza com eles. Os meses que já estão aqui não entram de novo.</p>
      <p class="fp-note">O Fiscaliza não vê nem guarda a sua senha do portal: o botão só usa a página que você já abriu.</p></div>`;
  }
  const IPM_ORIGEM = /^https:\/\/([a-z0-9-]+\.)*atende\.net$/;
  let ipmRecebendo = false;
  function ipmAvisar() { if (window.opener && window.APP_USER && !ipmRecebendo) try { window.opener.postMessage({ fiscaliza: 'pronto' }, '*'); } catch (e) { /* ignora */ } }
  if (window.opener) { const t = setInterval(() => { if (!window.opener || window.opener.closed) return clearInterval(t); ipmAvisar(); }, 1000); }
  window.addEventListener('message', async (e) => {
    if (!IPM_ORIGEM.test(e.origin) || e.source !== window.opener) return;
    const d = e.data; if (!d || d.fiscaliza !== 'holerites' || !Array.isArray(d.arquivos) || !window.APP_USER || ipmRecebendo) return;
    ipmRecebendo = true;
    const files = d.arquivos.slice(0, 1000).filter((a) => a && typeof a.nome === 'string' && a.bytes instanceof ArrayBuffer && a.bytes.byteLength > 0 && a.bytes.byteLength < 20e6)
      .map((a) => new File([a.bytes], a.nome.replace(/[^\w.\- ]+/g, '_').slice(0, 80).replace(/(\.pdf)?$/i, '.pdf'), { type: 'application/pdf' }));
    if (!/^#\/folha\b/.test(location.hash)) location.hash = '#/folha';
    let r = { novos: 0, repetidos: 0, ruins: 0 };
    try { r = await upload(files, { portal: true }); } finally { ipmRecebendo = false; }
    try { e.source.postMessage({ fiscaliza: 'recebido', ...r }, e.origin); } catch (x) { /* ignora */ }
  });

  async function upload(list, op = {}) {
    const files = [...list].filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!files.length) { if (!op.portal) window.CA_TOAST?.('Envie arquivos PDF.') ?? alert('Envie arquivos PDF.'); return { novos: 0, repetidos: 0, ruins: 0 }; }
    st.busy = 'Lendo ' + files.length + (files.length > 1 ? ' arquivos…' : ' arquivo…'); render(false);
    const existing = (await fileDB('getAll')).filter((f) => f.kind === KIND);
    let added = 0, rep = 0; const bad = [];
    const nomes = new Set(existing.map((x) => x.name)), tamanhos = new Set(existing.map((x) => x.size));
    for (const file of files) {
      // Do portal: o mesmo nome (ou o mesmo tamanho e o mesmo conteúdo) já guardado não entra de novo.
      if (op.portal && (nomes.has(file.name) || (tamanhos.has(file.size) && await igualAoGuardado(file, existing)))) { rep++; continue; }
      try {
        const pages = await pdfPages(file);
        if (!pages.some((rows) => parsePage(rows).length)) { bad.push(file.name); continue; }
      } catch (e) { bad.push(file.name); continue; }
      for (const old of existing.filter((x) => x.name === file.name)) { await fileDB('delete', old.id); window.CA_CLOUD?.markRemovedFile?.(KIND, old.name); }
      await fileDB('add', { kind: KIND, name: file.name, type: 'application/pdf', size: file.size, addedAt: Date.now(), blob: file });
      added++;
    }
    st.busy = '';
    if (added) { irParte('mes'); st.uid = ''; st.marcados = null; window.CA_CLOUD?.scheduleSync?.(); document.dispatchEvent(new CustomEvent('ca-file-uploaded', { detail: { kind: KIND } })); }
    if (op.portal) window.CA_TOAST?.(`Portal da Prefeitura: ${added} ${added === 1 ? 'folha nova' : 'folhas novas'}${rep ? `, ${rep} já estava${rep > 1 ? 'm' : ''} aqui` : ''}${bad.length ? `, ${bad.length} não ${bad.length > 1 ? 'são recibos' : 'é recibo'}` : ''}.`);
    else if (bad.length) alert(`Não reconheci como recibo de pagamento: ${bad.join(', ')}.\nO app procura as colunas de vencimentos (ou proventos) e descontos. Se a sua folha é de outro formato, fale com o suporte.`);
    else if (added) window.CA_TOAST?.(added === 1 ? 'Folha enviada.' : added + ' folhas enviadas.');
    await render();
    return { novos: added, repetidos: rep, ruins: bad.length };
  }
  async function igualAoGuardado(file, existing) {
    const a = new Uint8Array(await file.arrayBuffer());
    for (const x of existing) {
      if (x.size !== file.size || !x.blob) continue;
      const b = new Uint8Array(await x.blob.arrayBuffer());
      if (a.length === b.length && a.every((v, i) => v === b[i])) return true;
    }
    return false;
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'fpUpload' && t.files?.length) { const fl = [...t.files]; t.value = ''; upload(fl); }
    if (t.id === 'fpMes') { st.uid = t.value; render(false); }
    if (t.id === 'fpAno') { // no outro ano, fica no mesmo mês se houver recibo dele
      const s = atualDe(st.ordem), l = st.ordem.filter((x) => x.comp?.startsWith(t.value)), n = l.filter(isMensal);
      st.uid = (n.find((x) => x.comp.slice(5) === s.comp.slice(5)) || n.at(-1) || l.at(-1)).uid; render(false);
    }
    if (t.id === 'fpVerba') { guardar(VERBA_KEY, t.value); render(false); }
    if (t.id === 'fpQuem') { st.trocaQuem = false; window.FOLHA_ESCALA?.sou(t.value); render(false); }
  });
  // Clicar no título de uma coluna ordena a tabela; de novo, inverte. Número começa pelo maior e texto, de A a Z; sem valor fica no fim. A mesma regra das outras abas (app/ordenar.js).
  document.addEventListener('click', (e) => {
    const th = e.target.closest?.('#folha .fp-lado:not(.fp-ir) thead th'); if (!th) return;
    const de = th.dataset.ordem, corpos = [...th.closest('table').tBodies].filter((c) => !c.classList.contains('fixo') && c.rows.length), k = th.cellIndex;
    const ordens = corpos.map((c) => ordenar([...c.rows], k)), inverte = de ? de === 'normal' : ordens.every((o, i) => o.normal.every((tr, j) => tr === corpos[i].rows[j]));
    th.parentNode.querySelectorAll('th').forEach((x) => delete x.dataset.ordem); th.dataset.ordem = inverte ? 'inversa' : 'normal';
    corpos.forEach((c, i) => c.append(...(inverte ? ordens[i].inversa : ordens[i].normal)));
  });
  function ordenar(antes, k) { // entradas e descontos ordenam separados; os totais ficam no lugar
    const l = antes.map((tr) => { const t = tr.cells[k].textContent.trim(), num = t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'); return { tr, t, v: t === 'igual' ? 0 : /\d/.test(num) ? Number(num) : null, vazio: !t || t === '–' }; });
    const cheios = l.filter((x) => !x.vazio), numeros = k > 0 || cheios.every((x) => /^\d+$/.test(x.t));
    const por = (inv) => [...cheios.slice().sort((a, b) => (numeros ? b.v - a.v : a.t.localeCompare(b.t, 'pt-BR', { numeric: true })) * (inv ? -1 : 1)), ...l.filter((x) => x.vazio)].map((x) => x.tr);
    return { normal: por(false), inversa: por(true) };
  }
  document.addEventListener('click', async (e) => {
    const alvo = (n) => e.target.closest?.(`#folha [data-fp-${n}]`), nav = alvo('parte') || alvo('ir') || alvo('vistos') || alvo('alcance') || alvo('tabela') || alvo('marca') || alvo('naotem') || alvo('buscar') || alvo('troca');
    if (nav) {
      const d = nav.dataset;
      if (d.fpParte) irParte(d.fpParte);
      else if (d.fpIr) st.uid = d.fpIr;
      else if (d.fpAlcance) guardar(ALCANCE_KEY, d.fpAlcance);
      else if (d.fpTabela) st.tabela = d.fpTabela;
      else if (d.fpMarca) { if (!st.marcados.delete(d.fpMarca)) st.marcados.add(d.fpMarca); }
      else if (d.fpNaotem) setSeen('falta|' + d.fpNaotem, true);
      else if (nav.matches('[data-fp-buscar]')) { irParte('recibos'); st.portal = true; }
      else if (nav.matches('[data-fp-troca]')) st.trocaQuem = true;
      else st.showSeen = !st.showSeen;
      return render(false);
    }
    if (alvo('fechar')) return $('fpRecibo').close();
    if (alvo('ver')) return abrirRecibo(null, alvo('ver').dataset.fpVer);
    if (alvo('verarq')) return abrirRecibo(Number(alvo('verarq').dataset.fpVerarq));
    if (alvo('pdf')) { const f = st.files.find((x) => String(x.id) === alvo('pdf').dataset.fpPdf); if (f) baixarPDF(f); return; }
    if (e.target.closest?.('#folha [data-fp-deldups]')) {
      const list = dupOnlyFiles(); if (!list.length) return;
      const ok = window.caConfirm ? await window.caConfirm(`Remover ${list.length === 1 ? 'o arquivo repetido' : 'os ' + list.length + ' arquivos repetidos'} (${list.map((f) => f.name).join(', ')})? Fica a primeira cópia de cada folha.`, { ok: 'Remover', danger: true }) : confirm('Remover os arquivos repetidos?');
      if (!ok) return;
      for (const f of list) { await fileDB('delete', f.id); window.CA_CLOUD?.markRemovedFile?.(KIND, f.name); }
      window.CA_CLOUD?.scheduleSync?.(); render(); return;
    }
    if (e.target.closest?.('#folha [data-fp-portal]')) { st.portal = !st.portal; return render(false); }
    if (e.target.closest?.('#folha [data-fp-copiar]')) { try { await navigator.clipboard.writeText(favoritoJS()); window.CA_TOAST?.('Endereço do botão copiado.'); } catch (x) { prompt('Copie o endereço do botão:', favoritoJS()); } return; }
    if (e.target.closest?.('#folha [data-fp-favorito]')) { e.preventDefault(); window.CA_TOAST?.('Arraste este botão para a barra de favoritos. Ele funciona no portal da Prefeitura.'); return; }
    const t = e.target.closest?.('#folha [data-fp-seen],#folha [data-fp-del]'); if (!t) return;
    if (t.dataset.fpSeen) { setSeen(t.dataset.fpSeen, !seen().has(t.dataset.fpSeen)); return render(false); }
    const f = st.files.find((x) => String(x.id) === t.dataset.fpDel); if (!f) return;
    const ok = window.caConfirm ? await window.caConfirm(`Remover a folha "${f.name}"? O arquivo é apagado deste aparelho e da sua conta.`, { ok: 'Remover', danger: true }) : confirm(`Remover a folha "${f.name}"?`);
    if (!ok) return;
    await fileDB('delete', f.id); window.CA_CLOUD?.markRemovedFile?.(KIND, f.name);
    if (!(await fileDB('getAll')).some((x) => x.kind === KIND)) window.CA_CLOUD?.markRemoved?.(KIND);
    window.CA_CLOUD?.scheduleSync?.();
    render();
  });
  // Arquivos que chegam da nuvem depois de abrir a aba.
  document.addEventListener('ca-cloud-files-restored', () => { if (!$('folha')?.classList.contains('hidden')) render(); });

  addEventListener('folha-escala', () => { if (!$('folha')?.classList.contains('hidden') && st.files.length && !st.loading) render(false); });

  window.CA_RENDER_FOLHA = () => render();
})();
