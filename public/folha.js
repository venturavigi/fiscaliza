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
  const titleCase = (s) => String(s || '').toLowerCase().replace(/(^|[\s(/-])([a-zà-ú])/g, (a, b, c) => b + c.toUpperCase());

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
  // IRRF e previdência ficam de fora, porque só acompanham as outras.
  function variaveis(slips, max = 5) {
    const keys = new Map();
    for (const s of slips) for (const i of s.items) if (!RE_IR.test(norm(i.desc)) && !RE_PREV.test(norm(i.desc))) keys.set(key(i), true);
    const list = [];
    for (const k of keys.keys()) {
      const vals = serie(slips, k).vals.filter((v) => v != null);
      let vezes = 0, soma = 0;
      for (let n = 1; n < vals.length; n++) if (!near(vals[n], vals[n - 1], 0.01)) { vezes++; soma += Math.abs(vals[n] - vals[n - 1]); }
      if (vezes >= 2 && vezes / (vals.length - 1) >= 0.25 && !(vals.filter((v) => v > 0).length === 1)) list.push({ k, soma });
    }
    return list.sort((a, b) => b.soma - a.soma).slice(0, max).map((x) => x.k);
  }

  const API = { parsePage, analyze, liqChange, irTax, irReduction, inssTax, compOf, usarTabelas, tabelas: () => TAB, tabelasPadrao: TABELAS_PADRAO };
  Object.assign(API, { serie, variaveis });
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
  async function pdfPages(blob) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pages = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const rows = [];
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
    return pages;
  }

  const st = { files: [], slips: [], errors: [], loading: false, cache: new Map(), showSeen: false, busy: '', charts: [], dups: [], allSlips: [], parte: 'mes', uid: '', cmp: '', iguais: false, anos: false };
  const PARSER_V = 1; // muda quando a leitura muda: as leituras guardadas no aparelho são refeitas
  const seen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); } catch (e) { return new Set(); } };
  function setSeen(id, on) { const s = seen(); if (on) s.add(id); else s.delete(id); try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch (e) { /* ignora */ } window.CA_CLOUD?.scheduleSync?.(); }

  async function readAll() {
    let files = [];
    try { files = (await fileDB('getAll')).filter((f) => f.kind === KIND && f.blob); } catch (e) { files = []; }
    files.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
    const slips = [], errors = [];
    let done = 0; const fresh = new Map();
    for (const f of files) {
      const ck = f.id + ':' + (f.size || 0) + ':' + (f.addedAt || 0);
      if (!st.cache.has(ck) && f.parsed?.v === PARSER_V) st.cache.set(ck, { slips: f.parsed.slips });
      if (!st.cache.has(ck)) {
        done++; if (files.length > 3) { const h = $('folhaHost'); const p = h?.querySelector('.fp-progress'); const t = `Lendo as folhas… ${done} de ${files.length}`; if (p) p.textContent = t; else if (h && !st.slips.length) h.innerHTML = `<div class="fp-card"><p class="muted fp-progress">${t}</p></div>`; }
        try {
          const pages = await pdfPages(f.blob); const sl = pages.flatMap((rows) => parsePage(rows));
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

  const css = document.createElement('style');
  css.textContent = `
  #folha .fp-card{border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:20px 24px}
  #folha .fp-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:18px}
  #folha .fp-top h2{margin:0;font-size:20px;font-weight:650}
  #folha .fp-top select{width:auto;max-width:100%}
  #folha .fp-top select.fp-tit{border-color:transparent;background-color:transparent;font-size:20px;font-weight:650;padding:4px 6px;cursor:pointer}
  #folha .fp-top select.fp-tit:hover,#folha .fp-top select.fp-tit:focus{border-color:var(--line-strong)}
  #folha .fp-seta{width:34px;height:34px;min-height:0!important;padding:0!important;border-color:transparent;background:transparent;box-shadow:none;font-size:22px;line-height:1}
  #folha .fp-seta:disabled{opacity:.3}
  #folha .fp-seg{display:inline-flex;border:1px solid var(--line-strong);border-radius:999px;overflow:hidden;margin-left:auto}
  #folha .fp-seg button{border:0!important;border-radius:0!important;min-height:0!important;height:36px;padding:0 18px;background:transparent;box-shadow:none!important;color:var(--muted);font-weight:600;white-space:nowrap}
  #folha .fp-seg button+button{border-left:1px solid var(--line)!important}
  #folha .fp-seg button.on{background:var(--accent-soft);color:var(--accent)}
  #folha .fp-seg button:focus-visible{outline:2px solid var(--accent);outline-offset:-3px}
  #folha .fp-nums{display:flex;gap:10px 34px;align-items:flex-end;flex-wrap:wrap;font-variant-numeric:tabular-nums}
  #folha .fp-nums small{display:block;color:var(--muted);font-size:12.5px}
  #folha .fp-nums b{font-size:17px;font-weight:650;line-height:1.7}
  #folha .fp-nums .liq b{font-size:32px;line-height:1.2}
  #folha .fp-sub{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:28px 0 8px;font-size:15px}
  #folha .fp-sub small{font-weight:400;color:var(--muted);font-size:13px}
  #folha .fp-sub select{width:auto;max-width:100%;padding:5px 8px}
  #folha .fp-sub .fp-liga{margin-left:auto}
  #folha .fp-note{color:var(--muted);font-size:12.5px;margin:8px 0 0;line-height:1.5}
  #folha .fp-liga{border:0;background:none;box-shadow:none;color:var(--accent);font-weight:600;font-size:13px;padding:4px 6px;min-height:0!important}
  #folha .fp-liga:hover{background:var(--accent-soft)}
  #folha .fp-n{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line);font-size:13.5px;line-height:1.45}
  #folha .fp-n p{margin:0;flex:1;min-width:0}
  #folha .fp-n i{flex:none;min-width:66px;text-align:center;font-style:normal;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px}
  #folha .fp-n.erro i{background:var(--red-bg);color:var(--red)}
  #folha .fp-n.aviso i{background:var(--warn-bg);color:var(--warn)}
  #folha .fp-n.info i{background:var(--accent-soft);color:var(--accent)}
  #folha .fp-n.seen p,#folha .fp-n.seen i{opacity:.55}
  #folha .fp-n button{flex:none;height:28px;min-height:0!important;padding:0 10px;font-size:12px;box-shadow:none}
  #folha .fp-ok{color:var(--green);font-size:13.5px;margin:4px 0}
  #folha .fp-outros{display:flex;gap:2px 4px;align-items:center;flex-wrap:wrap;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:8px}
  #folha .fp-rola{overflow-x:auto}
  #folha table.fp-tbl{width:100%;min-width:0!important;border-collapse:collapse;font-size:13.5px}
  #folha table.fp-tbl th,#folha table.fp-tbl td{padding:9px 8px;border-bottom:1px solid var(--line);text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums;background:none!important;position:static}
  #folha table.fp-tbl th:first-child,#folha table.fp-tbl td:first-child{text-align:left!important;white-space:normal;padding-left:0}
  #folha table.fp-tbl tr.fp-tot td{font-weight:700;border-bottom:0}
  #folha .up{color:var(--green)}#folha .dn{color:var(--red)}#folha .miss{color:var(--muted)}
  #folha .fp-gs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 36px}
  #folha .fp-gs>div{border-top:1px solid var(--line);padding-top:14px;min-width:0}
  #folha .fp-gs h3{margin:0;font-size:14.5px}
  #folha .fp-gs p{margin:2px 0 6px;color:var(--muted);font-size:12.5px}
  #folha .fp-ch{position:relative;height:170px}
  #folha details.fp-dobra{border-top:1px solid var(--line);margin-top:20px;padding-top:12px}
  #folha details.fp-dobra summary{cursor:pointer;font-weight:650}
  #folha details.fp-dobra .fp-ch{height:260px;margin:12px 0}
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
  #folha .fp-empty ul{margin:8px 0 14px;padding-left:20px;color:var(--muted);font-size:13.5px;line-height:1.6}
  @media (max-width:800px){#folha .fp-gs{grid-template-columns:minmax(0,1fr)}}
  @media (max-width:560px){#folha .fp-card{padding:14px}#folha .fp-seg{order:-1;width:100%;margin:0}#folha .fp-seg button{flex:1;padding:0 6px}
    #folha .fp-top select.fp-tit{font-size:17px;flex:1;min-width:0}#folha .fp-nums{gap:8px 22px}#folha .fp-nums .liq{flex-basis:100%}
    #folha .fp-n{flex-wrap:wrap}#folha .fp-n p{flex:1 1 100%;order:3}#folha .fp-n button{margin-left:auto}
    #folha table.fp-tbl{font-size:12.5px}#folha table.fp-tbl th,#folha table.fp-tbl td{padding:8px 4px}}
  `;
  document.head.appendChild(css);

  const LV = { erro: 'Erro', aviso: 'Atenção', info: 'Info' };
  const ORDEM = ['erro', 'aviso', 'info'];
  const maiuscula = (t) => t.replace(/^./, (c) => c.toUpperCase());
  const nomeFolha = (s) => (s.comp ? maiuscula(monthLabel(s.comp, true)) : 'Mês não identificado') + (isMensal(s) ? '' : ' · ' + s.tipo);
  const sinal = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + numBR(Math.abs(n));
  const cssv = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';
  const doTipo = (s) => [isMensal(s) ? '' : s.tipo, s.cnpj || s.employer].join('|');

  /* ---------- O mês ---------- */
  function mesHTML(slips) {
    const achado = slips.findIndex((x) => x.uid === st.uid), atual = achado < 0 ? slips.length - 1 : achado;
    const s = slips[atual];
    const outras = slips.filter((x) => x !== s && x.comp);
    // Sem escolha da pessoa: compara com o recibo anterior do mesmo tipo e do mesmo empregador.
    const p = outras.find((x) => x.uid === st.cmp) || outras.filter((x) => x.comp < s.comp && doTipo(x) === doTipo(s)).at(-1) || null;
    const ch = liqChange(s, p), notes = analyze(slips), sn = seen();
    const lista = notes.filter((x) => x.comp === s.comp && x.tipo === s.tipo).sort((a, b) => ORDEM.indexOf(a.level) - ORDEM.indexOf(b.level));
    const abertos = lista.filter((x) => !sn.has(x.id)), vistos = lista.length - abertos.length;
    const aviso = (x) => `<div class="fp-n ${x.level}${sn.has(x.id) ? ' seen' : ''}"><i>${LV[x.level]}</i><p>${esc(x.text)}</p><button type="button" data-fp-seen="${esc(x.id)}">${sn.has(x.id) ? 'Desfazer' : 'Conferido'}</button></div>`;
    const top = `<button type="button" class="fp-seta" data-fp-ir="${esc(slips[atual - 1]?.uid || '')}"${atual > 0 ? '' : ' disabled'} aria-label="Recibo anterior">‹</button>
      <button type="button" class="fp-seta" data-fp-ir="${esc(slips[atual + 1]?.uid || '')}"${atual < slips.length - 1 ? '' : ' disabled'} aria-label="Próximo recibo">›</button>
      <select id="fpMes" class="fp-tit" aria-label="Recibo">${slips.slice().reverse().map((x) => `<option value="${esc(x.uid)}"${x === s ? ' selected' : ''}>${esc(nomeFolha(x))}</option>`).join('')}</select>`;
    const dif = ch && ch.diff != null ? `<div><small>Em relação a ${monthLabel(p.comp)}</small><b class="${ch.diff > 0 ? 'up' : ch.diff < 0 ? 'dn' : ''}">${ch.diff === 0 ? 'igual' : (ch.diff > 0 ? '▲ ' : '▼ ') + money(Math.abs(ch.diff))}</b></div>` : '';
    let html = `<div class="fp-nums"><div class="liq"><small>Líquido</small><b>${s.liq != null ? money(s.liq) : 'não encontrado'}</b></div>${dif}<div><small>Bruto</small><b>${money(s.totV)}</b></div><div><small>Descontos</small><b>${money(s.totD)}</b></div></div>`;
    // Avisos
    html += `<h3 class="fp-sub">Avisos deste recibo <small>${abertos.length ? abertos.length + ' para conferir' : ''}</small>${vistos ? `<button type="button" class="fp-liga" data-fp-vistos>${st.showSeen ? 'Esconder os conferidos' : `Ver ${vistos === 1 ? 'o já conferido' : 'os ' + vistos + ' já conferidos'}`}</button>` : ''}</h3>`;
    html += abertos.map(aviso).join('') || `<p class="fp-ok">✓ ${lista.length ? 'Tudo conferido.' : 'Nenhuma inconsistência encontrada.'}</p>`;
    if (st.showSeen) html += lista.filter((x) => sn.has(x.id)).map(aviso).join('');
    const fora = new Map();
    for (const x of notes) if (x.level !== 'info' && !sn.has(x.id) && !(x.comp === s.comp && x.tipo === s.tipo)) { const alvo = slips.find((y) => y.comp === x.comp && y.tipo === x.tipo); fora.set(alvo, (fora.get(alvo) || 0) + 1); }
    if (fora.size) {
      const l = [...fora].reverse();
      html += `<div class="fp-outros">Para conferir em outros meses: ${l.slice(0, 6).map(([x, q]) => `<button type="button" class="fp-liga" data-fp-ir="${esc(x.uid)}">${x.comp ? monthLabel(x.comp) : 'mês ?'}${isMensal(x) ? '' : ' ' + esc(x.tipo)} (${q})</button>`).join('')}${l.length > 6 ? `<span>e mais ${l.length - 6}</span>` : ''}</div>`;
    }
    // Comparação
    if (!p) html += `<h3 class="fp-sub">O que mudou</h3>${outras.length ? `<p class="fp-note">Não há recibo anterior deste tipo. Compare com <select id="fpCmp" aria-label="Comparar com" style="width:auto"><option value="">escolha um recibo</option>${opcoes(outras, null)}</select></p>` : '<p class="fp-note">Envie o recibo de outro mês para comparar.</p>'}`;
    else {
      const mudou = ch.parts.filter((x) => x.d !== 0), igual = ch.parts.filter((x) => x.d === 0), ver = st.iguais ? [...mudou, ...igual] : mudou;
      const v = (n, ref) => (n == null ? '<span class="miss">não veio</span>' : `<span${ref ? ` title="Referência ${numBR(ref)}"` : ''}>${numBR(Math.abs(n))}</span>`);
      html += `<h3 class="fp-sub">O que mudou em relação a <select id="fpCmp" aria-label="Comparar com">${opcoes(outras, p)}</select></h3>`;
      html += ver.length ? `<div class="fp-rola"><table class="fp-tbl no-arrange no-mcard"><thead><tr><th>Verba</th><th>${monthLabel(p.comp)}</th><th>${s.comp ? monthLabel(s.comp) : 'este'}</th><th>No seu bolso</th></tr></thead><tbody>${ver.map((x) => `<tr><td>${esc(x.name)}</td><td>${v(x.antes, x.refAntes)}</td><td>${v(x.agora, x.refAgora)}</td><td>${x.d ? `<b class="${x.d > 0 ? 'up' : 'dn'}">${sinal(x.d)}</b>` : '<span class="miss">igual</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fp-ok">✓ Todas as verbas vieram iguais.</p>';
      if (igual.length) html += `<button type="button" class="fp-liga" data-fp-iguais style="margin:8px 0 0 -6px">${st.iguais ? 'Mostrar só o que mudou' : igual.length === 1 ? 'Mostrar também a verba que não mudou' : `Mostrar também as ${igual.length} verbas que não mudaram`}</button>`;
    }
    return { top, html };
  }
  const opcoes = (slips, sel) => slips.slice().reverse().map((x) => `<option value="${esc(x.uid)}"${x === sel ? ' selected' : ''}>${esc(nomeFolha(x))}</option>`).join('');

  /* ---------- Gráficos ---------- */
  const PERIOD_KEY = 'ca_folha_period', VERBA_KEY = 'ca_folha_verba';
  const guardado = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } };
  const monthsBack = (ym, n) => { let [y, m] = ym.split('-').map(Number); m -= n; while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
  const shortMoney = (n) => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e6 ? numBR(a / 1e6, 1) + ' mi' : a >= 1000 ? numBR(a / 1000, a % 1000 ? 1 : 0) + ' mil' : numBR(a, 0)); };
  const lbl = (c) => { const [y, m] = c.split('-'); return MONTHS[Number(m) - 1] + '/' + y.slice(2); };

  function graficosHTML(slips) {
    const com = slips.filter((s) => s.comp), ult = com.at(-1)?.comp;
    if (!ult) return { top: '<h2>O que varia mês a mês</h2>', html: '<p class="fp-note">Nenhum recibo com o mês identificado.</p>', graficos: [], anos: [] };
    const years = [...new Set(com.map((s) => s.comp.slice(0, 4)))].reverse();
    let per = guardado(PERIOD_KEY); if (per !== 'all' && per !== 'last24' && !(per.startsWith('y:') && years.includes(per.slice(2)))) per = 'last12';
    const de = per === 'all' ? '' : per.startsWith('y:') ? per.slice(2) + '-01' : monthsBack(ult, per === 'last24' ? 23 : 11), ate = per.startsWith('y:') ? per.slice(2) + '-12' : ult;
    const doPeriodo = com.filter((s) => s.comp >= de && s.comp <= ate);
    const op = (v, t) => `<option value="${v}"${v === per ? ' selected' : ''}>${t}</option>`;
    const top = `<h2>O que varia mês a mês</h2><select id="fpPeriod" aria-label="Período dos gráficos">${op('last12', 'Últimos 12 meses')}${op('last24', 'Últimos 24 meses')}${years.map((y) => op('y:' + y, 'Ano de ' + y)).join('')}${op('all', 'Todos os meses')}</select>`;
    // Líquido só das folhas mensais: 13º e férias fariam um pico que esconde a variação dos outros meses.
    const mensais = doPeriodo.filter((s) => isMensal(s) && s.liq != null), porMes = new Map();
    for (const s of mensais) porMes.set(s.comp, r2((porMes.get(s.comp) || 0) + s.liq));
    const base = serie(doPeriodo, null), graficos = [];
    if (porMes.size) graficos.push({ nome: 'Líquido', sub: `Média de ${money([...porMes.values()].reduce((a, b) => a + b, 0) / porMes.size)} por mês, sem 13º e férias`, comps: base.comps, vals: base.comps.map((c) => porMes.get(c) ?? null), refs: [] });
    const nomes = new Map();
    for (const s of doPeriodo) for (const i of s.items) nomes.set(key(i), { nome: label(i), d: i.d > 0 && !(i.v > 0) });
    const auto = variaveis(doPeriodo), esc1 = guardado(VERBA_KEY), extra = nomes.has(esc1) && !auto.includes(esc1) ? esc1 : '';
    for (const k of extra ? [...auto, extra] : auto) { const x = serie(doPeriodo, k); graficos.push({ nome: nomes.get(k).nome, sub: `${nomes.get(k).d ? 'Desconto · v' : 'V'}eio em ${x.vieram} de ${x.meses} ${x.meses === 1 ? 'mês' : 'meses'} · total ${money(x.total)}`, ...x }); }
    const resto = [...nomes].filter(([k]) => !auto.includes(k)).sort((a, b) => a[1].nome.localeCompare(b[1].nome, 'pt-BR'));
    const anos = porAno(com);
    let html = `<div class="fp-gs">${graficos.map((g, n) => `<div><h3>${esc(g.nome)}</h3><p>${g.sub}</p><div class="fp-ch"><canvas id="fpG${n}" role="img" aria-label="${esc(g.nome)} mês a mês"></canvas></div></div>`).join('')}</div>`;
    if (!auto.length) html += '<p class="fp-note">Nenhuma verba variou bastante neste período. Escolha uma abaixo para ver o gráfico dela.</p>';
    if (resto.length) html += `<h3 class="fp-sub">Ver outra verba <select id="fpVerba" aria-label="Ver o gráfico de outra verba"><option value="">escolha</option>${resto.map(([k, o]) => `<option value="${esc(k)}"${k === extra ? ' selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></h3>`;
    html += `<details class="fp-dobra" data-fp-anos${st.anos ? ' open' : ''}><summary>Ano a ano</summary>${anosHTML(anos)}</details>`;
    return { top, html, graficos, anos };
  }
  function porAno(slips) {
    const by = new Map();
    for (const s of slips) {
      const y = s.comp.slice(0, 4), a = by.get(y) || { y, bruto: 0, desc: 0, liq: 0, ir: 0, prev: 0, meses: new Set() };
      a.bruto += s.totV || 0; a.desc += s.totD || 0; a.liq += s.liq != null ? s.liq : (s.totV || 0) - (s.totD || 0); a.meses.add(s.comp);
      for (const i of s.items) if (i.d > 0 && !(i.v > 0)) { const n = norm(i.desc); if (RE_IR.test(n)) a.ir += i.d; else if (RE_PREV.test(n) && !RE_PREV_EXTRA.test(n)) a.prev += i.d; }
      by.set(y, a);
    }
    return [...by.values()].sort((a, b) => a.y.localeCompare(b.y));
  }
  function anosHTML(list) {
    const rows = list.map((a) => `<tr class="abre" data-fp-parte="recibos" data-fp-ano="${a.y}" title="Ver os recibos de ${a.y}"><td><b>${a.y}</b></td><td>${a.meses.size}</td><td>${money(a.bruto)}</td><td>${money(a.ir)}</td><td>${money(a.prev)}</td><td>${money(a.desc)}</td><td><b>${money(a.liq)}</b></td><td>${money(a.liq / a.meses.size)}</td></tr>`).reverse().join('');
    return `<div class="fp-ch"><canvas id="fpAnos" role="img" aria-label="Líquido, imposto de renda, previdência e outros descontos por ano"></canvas></div>
      <div class="fp-rola"><table class="fp-tbl no-arrange no-mcard"><thead><tr><th>Ano</th><th>Meses</th><th>Bruto</th><th>IR</th><th>Previdência</th><th>Todos os descontos</th><th>Líquido</th><th>Líquido por mês</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="fp-note">Com 13º e férias. Ano com meses faltando fica menor na soma: compare pelo líquido por mês.</p>`;
  }
  function destroyCharts() { for (const c of st.charts) { try { c.destroy(); } catch (e) { /* ignora */ } } st.charts = []; }
  function baseOpts() {
    const text = cssv('--muted');
    return {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false }, layout: { padding: { top: 18 } },
      plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: {} } },
      scales: { x: { ticks: { color: text, maxRotation: 0, autoSkip: false, callback(v, k, tt) { return (tt.length - 1 - k) % Math.ceil(tt.length / 6) ? null : this.getLabelForValue(v); } }, grid: { display: false } },
        y: { ticks: { color: text, maxTicksLimit: 4, callback: (v) => shortMoney(v) }, grid: { color: cssv('--grid') }, border: { display: false }, beginAtZero: true } },
    };
  }
  // O valor do último mês escrito em cima da barra dele.
  const rotuloUltimo = { id: 'rotuloUltimo', afterDatasetsDraw(c) {
    const vals = c.data.datasets[0].data, n = vals.length - 1, b = c.getDatasetMeta(0).data[n]; if (!b || !vals[n]) return;
    const t = numBR(vals[n]), g = c.ctx; g.save(); g.font = '700 11px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif'); g.fillStyle = cssv('--text'); g.textAlign = 'center';
    const meio = g.measureText(t).width / 2; g.fillText(t, Math.min(b.x, c.width - meio - 1), b.y - 6); g.restore();
  } };
  function drawCharts(d) {
    if (typeof Chart === 'undefined') return;
    const mk = (id, cfg) => { const el = $(id); if (el) st.charts.push(new Chart(el, cfg)); };
    const cor = cssv('--accent'), clara = cor + '80'; // --accent é sempre #rrggbb
    d.graficos.forEach((g, n) => {
      const o = baseOpts();
      o.plugins.tooltip.callbacks.label = (c) => (c.raw ? money(c.raw) + (g.refs[c.dataIndex] ? ' · referência ' + numBR(g.refs[c.dataIndex]) : '') : 'não veio');
      mk('fpG' + n, { type: 'bar', plugins: [rotuloUltimo], data: { labels: g.comps.map(lbl), datasets: [{ label: g.nome, data: g.vals, backgroundColor: g.vals.map((v, k) => (k === g.vals.length - 1 ? cor : clara)), borderRadius: 4, maxBarThickness: 24 }] }, options: o });
    });
    if (st.anos && d.anos.length) {
      const o = baseOpts(); o.scales.x.stacked = o.scales.y.stacked = true; o.plugins.tooltip.displayColors = true;
      o.plugins.legend = { position: 'bottom', labels: { color: cssv('--muted'), boxWidth: 10, boxHeight: 10, padding: 14 } };
      o.plugins.tooltip.callbacks.label = (c) => ` ${c.dataset.label}: ${money(c.raw)}`;
      const bar = (nome, f, cv) => ({ label: nome, data: d.anos.map((a) => r2(f(a))), backgroundColor: cssv(cv), borderColor: cssv('--surface'), borderWidth: { top: 2 }, borderRadius: 3, maxBarThickness: 46 });
      mk('fpAnos', { type: 'bar', data: { labels: d.anos.map((a) => a.y), datasets: [bar('Líquido', (a) => a.liq, '--accent'), bar('Imposto de renda', (a) => a.ir, '--s2'), bar('Previdência', (a) => a.prev, '--s7'), bar('Outros descontos', (a) => a.desc - a.ir - a.prev, '--s-other')] }, options: o });
    }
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
  function recibosHTML() {
    const bySlip = new Map(); for (const s of st.allSlips) { if (!bySlip.has(s.fileId)) bySlip.set(s.fileId, []); bySlip.get(s.fileId).push(s); }
    const dupOf = new Map(st.dups.map((d) => [d.s.uid, d.of]));
    const fileRow = (f) => {
      const ss = bySlip.get(f.id) || [], err = st.errors.find((e) => e.f.id === f.id), dd = ss.filter((s) => dupOf.has(s.uid));
      return `<div class="fp-file"><div><b>${esc(f.name)}</b><small>${err ? `<span class="fp-err">${esc(err.msg)}</span>` : ss.map((s) => `${s.comp ? monthLabel(s.comp) : 'mês ?'} · ${esc(s.tipo)}${s.liq != null ? ' · líquido ' + money(s.liq) : ''}`).join(' | ')}${dd.length ? `<br><span class="fp-err">Repetida: igual a ${esc(dupOf.get(dd[0].uid).fileName)}, não entra nas contas</span>` : ''}</small></div><div class="acts"><button type="button" data-fp-open="${f.id}">Abrir</button><button type="button" class="danger" data-fp-del="${f.id}">Remover</button></div></div>`;
    };
    const comp = (f) => bySlip.get(f.id)?.map((s) => s.comp).filter(Boolean).sort().at(-1) || '';
    const anos = new Map(); for (const f of st.files) { const y = comp(f).slice(0, 4) || 'Sem mês'; if (!anos.has(y)) anos.set(y, []); anos.get(y).push(f); }
    const ultimo = [...anos.keys()].filter((y) => y !== 'Sem mês').sort().at(-1);
    const top = `<h2>Recibos enviados</h2><small class="muted">${st.files.length} ${st.files.length === 1 ? 'arquivo' : 'arquivos'}</small>`;
    const html = envioHTML() + dupHTML() + [...anos.keys()].sort().reverse().map((y) => `<details class="fp-fy"${y === 'Sem mês' || y === (st.anoAberto || ultimo) ? ' open' : ''}><summary>${y} <small class="muted">· ${anos.get(y).length}</small></summary><div class="fp-files">${anos.get(y).sort((a, b) => comp(b).localeCompare(comp(a))).map(fileRow).join('')}</div></details>`).join('')
      + '<p class="fp-note">🔒 Só você vê os seus recibos. As conferências são automáticas e ajudam a achar erros; na dúvida, fale com o RH.</p>';
    return { top, html };
  }

  async function render(reload = true) {
    const host = $('folhaHost'); if (!host) return;
    if (reload) { if (st.loading) return; st.loading = true; if (!host.innerHTML) host.innerHTML = '<div class="fp-card"><p class="muted">Lendo as folhas…</p></div>'; try { await readAll(); } finally { st.loading = false; } }
    const foco = host.contains(document.activeElement) ? document.activeElement.id : '';
    destroyCharts();
    const busy = st.busy ? `<p class="fp-note" role="status">${esc(st.busy)}</p>` : '';
    if (!st.files.length) {
      host.innerHTML = `<div class="fp-card fp-empty"><div class="fp-top"><h2>Folha de pagamento</h2></div><p>Envie os recibos de pagamento (PDF) de cada mês. O app mostra:</p><ul>
        <li>se as contas, o imposto de renda, a previdência e o FGTS estão certos;</li><li>o que mudou de um mês para o outro;</li><li>gráficos do que varia, como horas extras e sobreaviso.</li></ul>
        ${envioHTML()}${busy}<p class="fp-note">🔒 Só você vê os seus recibos.</p></div>`;
      return;
    }
    const slips = st.slips.slice().sort((a, b) => (a.comp || '').localeCompare(b.comp || '') || Number(isMensal(a)) - Number(isMensal(b)) || (a.tipo || '').localeCompare(b.tipo || ''));
    const parte = slips.length ? st.parte : 'recibos';
    const t = parte === 'graficos' ? graficosHTML(slips) : parte === 'recibos' ? recibosHTML() : mesHTML(slips);
    const seg = slips.length ? `<div class="fp-seg" role="group" aria-label="Partes da folha">${[['mes', 'O mês'], ['graficos', 'Gráficos'], ['recibos', 'Recibos']].map(([k, n]) => `<button type="button" id="fpP-${k}" data-fp-parte="${k}" class="${k === parte ? 'on' : ''}" aria-pressed="${k === parte}">${n}</button>`).join('')}</div>` : '';
    host.innerHTML = `<div class="fp-card"><div class="fp-top">${t.top}${seg}</div>${busy}${t.html}</div>`;
    if (foco) $(foco)?.focus({ preventScroll: true });
    if (t.graficos) try { drawCharts(t); } catch (e) { console.warn('Folha: gráficos', e); }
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
      <p class="fp-note">🔒 O Fiscaliza não vê nem guarda a sua senha do portal: o botão só usa a página que você já abriu.</p></div>`;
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
    if (location.hash !== '#/folha') location.hash = '#/folha';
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
    if (added) { st.parte = 'mes'; st.uid = st.cmp = ''; window.CA_CLOUD?.scheduleSync?.(); document.dispatchEvent(new CustomEvent('ca-file-uploaded', { detail: { kind: KIND } })); }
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
    if (t.id === 'fpMes') { st.uid = t.value; st.cmp = ''; render(false); }
    if (t.id === 'fpCmp') { st.cmp = t.value; render(false); }
    if (t.id === 'fpPeriod') { guardar(PERIOD_KEY, t.value); render(false); }
    if (t.id === 'fpVerba') { guardar(VERBA_KEY, t.value); render(false); }
  });
  // "Ano a ano": o gráfico só é desenhado com o quadro aberto (fechado, ele não tem tamanho).
  document.addEventListener('toggle', (e) => { if (e.target.matches?.('[data-fp-anos]') && e.target.open !== st.anos) { st.anos = e.target.open; if (st.anos) render(false); } }, true);
  // Clicar no título de uma coluna ordena a tabela; de novo, inverte. Número começa pelo maior e texto, de A a Z; sem valor fica no fim. A mesma regra das outras abas (app/ordenar.js).
  document.addEventListener('click', (e) => {
    const th = e.target.closest?.('#folha .fp-tbl thead th'); if (!th) return;
    const corpo = th.closest('table').tBodies[0], antes = [...corpo.rows], k = th.cellIndex, de = th.dataset.ordem;
    const l = antes.map((tr) => { const t = tr.cells[k].textContent.trim(), num = t.replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'); return { tr, t, v: t === 'igual' ? 0 : /\d/.test(num) ? Number(num) : null, vazio: !t || t === 'não veio' }; });
    const cheios = l.filter((x) => !x.vazio), numeros = k > 0 || cheios.every((x) => /^\d+$/.test(x.t));
    const por = (inv) => [...cheios.slice().sort((a, b) => (numeros ? b.v - a.v : a.t.localeCompare(b.t, 'pt-BR', { numeric: true })) * (inv ? -1 : 1)), ...l.filter((x) => x.vazio)].map((x) => x.tr);
    const normal = por(false), inverte = de ? de === 'normal' : normal.every((tr, i) => tr === antes[i]);
    th.parentNode.querySelectorAll('th').forEach((x) => delete x.dataset.ordem); th.dataset.ordem = inverte ? 'inversa' : 'normal';
    corpo.append(...(inverte ? por(true) : normal));
  });
  document.addEventListener('click', async (e) => {
    const nav = e.target.closest?.('#folha [data-fp-parte],#folha [data-fp-ir],#folha [data-fp-vistos],#folha [data-fp-iguais]');
    if (nav) {
      if (nav.dataset.fpParte) { st.parte = nav.dataset.fpParte; st.anoAberto = nav.dataset.fpAno || ''; }
      else if (nav.dataset.fpIr) { st.uid = nav.dataset.fpIr; st.cmp = ''; }
      else if (nav.matches('[data-fp-vistos]')) st.showSeen = !st.showSeen;
      else st.iguais = !st.iguais;
      return render(false);
    }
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
    const t = e.target.closest?.('#folha [data-fp-seen],#folha [data-fp-open],#folha [data-fp-del]'); if (!t) return;
    if (t.dataset.fpSeen) { setSeen(t.dataset.fpSeen, !seen().has(t.dataset.fpSeen)); return render(false); }
    const f = st.files.find((x) => String(x.id) === (t.dataset.fpOpen || t.dataset.fpDel)); if (!f) return;
    if (t.dataset.fpOpen) { const url = URL.createObjectURL(f.blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); return; }
    const ok = window.caConfirm ? await window.caConfirm(`Remover a folha "${f.name}"? O arquivo é apagado deste aparelho e da sua conta.`, { ok: 'Remover', danger: true }) : confirm(`Remover a folha "${f.name}"?`);
    if (!ok) return;
    await fileDB('delete', f.id); window.CA_CLOUD?.markRemovedFile?.(KIND, f.name);
    if (!(await fileDB('getAll')).some((x) => x.kind === KIND)) window.CA_CLOUD?.markRemoved?.(KIND);
    window.CA_CLOUD?.scheduleSync?.();
    render();
  });
  // Arquivos que chegam da nuvem depois de abrir a aba.
  document.addEventListener('ca-cloud-files-restored', () => { if (!$('folha')?.classList.contains('hidden')) render(); });

  window.CA_RENDER_FOLHA = () => render();
})();
