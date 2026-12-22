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

  // Variação do líquido em relação à folha mensal anterior: as verbas que mais pesaram.
  function liqChange(s, p) {
    if (!p || s.liq == null || p.liq == null) return null;
    const keys = new Set([...s.items.map(key), ...p.items.map(key)]);
    const parts = [];
    for (const k of keys) {
      const a = s.items.find((i) => key(i) === k), b = p.items.find((i) => key(i) === k);
      const d = r2((a ? amt(a) : 0) - (b ? amt(b) : 0));
      if (Math.abs(d) >= 0.01) parts.push({ name: label(a || b), d });
    }
    parts.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    return { diff: r2(s.liq - p.liq), pct: p.liq ? (s.liq / p.liq - 1) * 100 : 0, parts: parts.slice(0, 4) };
  }

  const API = { parsePage, analyze, liqChange, irTax, irReduction, inssTax, compOf, usarTabelas, tabelas: () => TAB, tabelasPadrao: TABELAS_PADRAO };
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

  const st = { files: [], slips: [], errors: [], loading: false, cache: new Map(), showSeen: false, busy: '', charts: [], dups: [], allSlips: [], tblAll: [], tblWin: 12, tblEnd: null, tblTo: '', verba: '', cmpA: '', cmpB: '' };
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
        done++; if (files.length > 3) { const h = $('folhaHost'); const p = h?.querySelector('.fp-progress'); const t = `Lendo as folhas… ${done} de ${files.length}`; if (p) p.textContent = t; else if (h && !st.slips.length) h.innerHTML = `<div class="panel"><p class="muted fp-progress">${t}</p></div>`; }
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
  #folha .fp-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
  #folha .fp-head h2{margin:0 0 4px}
  #folha .fp-note{color:var(--muted);font-size:12.5px;margin:6px 0 0}
  #folha .fp-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:14px 0}
  #folha .fp-kpis>div{border:1px solid var(--line);border-radius:14px;background:var(--surface);padding:14px 16px;min-width:0}
  #folha .fp-kpis small{display:block;color:var(--muted);font-size:12px}
  #folha .fp-kpis strong{display:block;font-size:21px;margin:4px 0 2px;font-variant-numeric:tabular-nums}
  #folha .fp-kpis span{color:var(--muted);font-size:12px}
  #folha .fp-sec{margin-top:14px}
  #folha .fp-sec h3{margin:0 0 10px;font-size:15px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  #folha .fp-month{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:10px}
  #folha .fp-month>b{display:block;margin-bottom:6px}
  #folha .fp-chg{font-size:12.5px;color:var(--muted);margin:0 0 6px}
  #folha .fp-n{display:flex;gap:9px;align-items:flex-start;padding:7px 0;border-top:1px solid var(--line);font-size:13.5px;line-height:1.45}
  #folha .fp-n:first-of-type{border-top:0}
  #folha .fp-n p{margin:0;flex:1;min-width:0}
  #folha .fp-n i{flex:none;font-style:normal;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;margin-top:1px}
  #folha .fp-n.erro i{background:var(--red-bg);color:var(--red)}
  #folha .fp-n.aviso i{background:var(--warn-bg);color:var(--warn)}
  #folha .fp-n.info i{background:var(--accent-soft);color:var(--accent)}
  #folha .fp-n.seen{opacity:.55}
  #folha .fp-n button{flex:none;height:28px;min-height:0!important;padding:0 10px;font-size:12px}
  #folha .fp-ok{color:var(--green);font-size:13.5px;margin:4px 0}
  #folha table.fp-tbl{width:100%;border-collapse:collapse;font-size:12.5px}
  #folha table.fp-tbl th,#folha table.fp-tbl td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  #folha table.fp-tbl th:first-child,#folha table.fp-tbl td:first-child{text-align:left;white-space:normal;min-width:170px;position:sticky;left:0;background:var(--surface);z-index:1}
  #folha table.fp-tbl tr.fp-grp td{font-weight:700;color:var(--muted);text-transform:uppercase;font-size:11px;letter-spacing:.05em;background:var(--surface-2)}
  #folha table.fp-tbl tr.fp-tot td{font-weight:700}
  #folha table.fp-tbl td.up{color:var(--green)}#folha table.fp-tbl td.dn{color:var(--red)}
  #folha table.fp-tbl td.miss{color:var(--text-3)}
  #folha table.fp-tbl small{color:var(--muted);font-weight:400}
  #folha .scroll table.fp-tbl{min-width:100%!important;width:max-content!important}
  #folha table.fp-tbl th,#folha table.fp-tbl td{text-align:right!important}
  #folha table.fp-tbl th:first-child,#folha table.fp-tbl td:first-child{text-align:left!important;max-width:280px}
  @media (max-width:560px){#folha .fp-n{flex-wrap:wrap}#folha .fp-n p{flex:1 1 calc(100% - 90px)}#folha .fp-n button{margin-left:auto}}
  #folha .fp-period{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}
  #folha .fp-period label{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:13px}
  #folha .fp-period select{width:auto;min-width:190px}
  #folha .fp-period .fp-note{margin:0}
  #folha .fp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:14px}
  #folha .fp-grid>.fp-sec{margin-top:0}
  @media (max-width:1100px){#folha .fp-grid{grid-template-columns:minmax(0,1fr)}}
  #folha .fp-grid2{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:14px;align-items:start}
  @media (max-width:800px){#folha .fp-grid2{grid-template-columns:minmax(0,1fr)}}
  #folha .fp-ch{position:relative;height:260px}
  #folha .fp-ch.tall{height:300px}
  #folha .fp-opt{margin-left:auto;font-weight:400;font-size:12.5px;color:var(--muted);display:inline-flex;gap:6px;align-items:center}
  #folha .fp-opt input{width:15px;height:15px;margin:0}
  #folha h3 small{font-weight:500}
  #folha .fp-hm{display:grid;grid-template-columns:44px repeat(12,minmax(0,1fr));gap:4px;overflow-x:auto}
  #folha .fp-hm-h{font-size:11px;font-weight:700;color:var(--muted);text-align:center;text-transform:uppercase}
  #folha .fp-hm-y{font-size:12px;font-weight:700;color:var(--muted);display:flex;align-items:center;font-variant-numeric:tabular-nums}
  #folha .fp-hm-c{position:relative;height:38px;min-height:0!important;padding:0 2px!important;border-radius:8px!important;border:1px solid var(--line)!important;background:color-mix(in srgb,var(--green) var(--a,40%),var(--surface))!important;color:var(--text)!important;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;box-shadow:none!important;display:flex;align-items:center;justify-content:center;cursor:pointer;min-width:0;overflow:hidden}
  #folha .fp-hm-c span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #folha .fp-hm-c:hover{outline:2px solid var(--accent);outline-offset:-1px}
  #folha .fp-hm-c.miss{background:transparent!important;border:1.5px dashed var(--line-strong)!important;color:var(--text-3)!important}
  #folha .fp-hm-c.off{border:0!important;background:transparent!important;cursor:default}
  #folha .fp-hm-w{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:var(--warn);box-shadow:0 0 0 1.5px var(--surface)}
  #folha .fp-hm-x{position:absolute;bottom:1px;right:4px;font-style:normal;font-size:10px;font-weight:800;color:var(--text)}
  #folha .fp-hm-leg{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}
  #folha .fp-hm-leg span{display:inline-flex;align-items:center;gap:5px}
  #folha .fp-hm-leg i{display:inline-block;width:12px;height:12px;border-radius:4px}
  #folha .fp-hm-leg i.lo{background:color-mix(in srgb,var(--green) 18%,var(--surface));border:1px solid var(--line)}
  #folha .fp-hm-leg i.hi{background:color-mix(in srgb,var(--green) 80%,var(--surface))}
  #folha .fp-hm-leg i.miss{border:1.5px dashed var(--line-strong)}
  #folha .fp-hm-leg i.w{width:8px;height:8px;border-radius:50%;background:var(--warn)}
  @media (max-width:560px){#folha .fp-hm{grid-template-columns:34px repeat(12,minmax(26px,1fr))}#folha .fp-hm-c{height:30px;font-size:0}#folha .fp-hm-c.miss span{font-size:10px}#folha .fp-hm-h{font-size:9.5px}}
  #folha .fp-raises{display:grid;gap:6px}
  #folha .fp-raises div{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:baseline;font-size:13px;border-bottom:1px solid var(--line);padding:6px 0}
  #folha .fp-raises span{grid-column:1/-1;grid-row:2;font-size:12px}
  #folha .fp-raises span{color:var(--muted);font-variant-numeric:tabular-nums}
  #folha .fp-raises em{font-style:normal;font-weight:700}
  #folha .up{color:var(--green)}#folha .dn{color:var(--red)}
  #folha .fp-fy{border:1px solid var(--line);border-radius:10px;padding:8px 12px;margin-bottom:8px}
  #folha .fp-fy summary{cursor:pointer;font-weight:650}
  #folha .fp-fy .fp-files{margin-top:8px}
  #folha .fp-month.fp-flash{outline:2px solid var(--accent);outline-offset:2px}
  #folha table.fp-years th:first-child,#folha table.fp-years td:first-child{min-width:56px!important}
  #folha table.fp-years th,#folha table.fp-years td{padding:7px 10px}
  #folha .fp-mi{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600}
  #folha .fp-mi select{width:auto;min-width:110px}
  #folha .fp-period .fp-opt{margin-left:0}
  #folha .fp-dupwarn{border-color:var(--warn)!important;background:var(--warn-bg)}
  #folha .fp-dupwarn h3{color:var(--warn)}
  #folha .fp-dupwarn ul{margin:6px 0 10px;padding-left:20px;font-size:13px;line-height:1.6}
  #folha .fp-file.dup{border-color:var(--warn)}
  #folha .fp-crow{display:grid;grid-template-columns:minmax(70px,auto) minmax(0,1fr);gap:10px;align-items:center;margin-bottom:8px;font-size:12.5px}
  #folha .fp-crow span{color:var(--muted);font-variant-numeric:tabular-nums}
  #folha .fp-cbar{display:flex;height:22px;border-radius:6px;overflow:hidden;background:var(--surface-2)}
  #folha .fp-cbar span{height:100%;border-right:2px solid var(--surface);min-width:0}
  #folha .fp-cbar span:last-child{border-right:0}
  #folha table.fp-leg{margin-top:10px}
  #folha table.fp-leg td:first-child{min-width:0!important}
  #folha table.fp-leg td i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:7px;vertical-align:-1px}
  #folha .fp-cmpctl{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin-bottom:10px;font-size:13px}
  #folha .fp-cmpctl label{display:inline-flex;gap:6px;align-items:center;font-weight:600}
  #folha .fp-cmpctl select{width:auto;min-width:150px}
  #folha table.fp-cmp .neg{color:var(--muted)}
  #folha .miss{color:var(--text-3)}
  #folha select.fp-mini{width:auto;margin-left:auto;font-size:12.5px;height:30px;min-height:0;padding:0 8px}
  #folha .fp-vstats{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12.5px;color:var(--muted);margin-top:8px}
  #folha .fp-vstats b{color:var(--text)}
  #folha .fp-tnav{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-bottom:10px}
  #folha .fp-tnav .fp-note{margin:0}
  #folha .fp-seg{display:inline-flex;border:1px solid var(--line-strong);border-radius:9px;overflow-x:auto;max-width:100%}
  #folha .fp-seg button{border:0!important;border-radius:0!important;height:30px;min-height:0!important;padding:0 11px;font-size:12px;background:transparent;box-shadow:none!important;color:var(--muted);white-space:nowrap;flex:none}
  #folha .fp-seg button+button{border-left:1px solid var(--line-strong)!important}
  #folha .fp-seg button.on{background:var(--accent-soft);color:var(--accent);font-weight:700}
  #folha .fp-slide{display:flex;align-items:center;gap:6px;flex:1 1 220px;min-width:0}
  #folha .fp-slide input{flex:1;min-width:0;accent-color:var(--accent);height:auto;padding:0;border:0;background:none}
  #folha .fp-slide button{height:30px;width:30px;min-height:0!important;padding:0!important;font-size:16px;line-height:1}
  #folha .fp-portal{margin-top:12px;border:1px dashed var(--line);border-radius:12px;padding:10px 14px;font-size:14px}
  #folha .fp-portal h3{margin:0 0 6px}
  #folha .fp-favorito{display:inline-block;padding:6px 14px;border-radius:999px;background:var(--accent,#2563eb);color:#fff!important;font-weight:600;text-decoration:none;cursor:grab}
  #folha .fp-files{display:grid;gap:8px}
  #folha .fp-file{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;border:1px solid var(--line);border-radius:10px;padding:8px 12px;font-size:13px}
  #folha .fp-file>div{min-width:0}
  #folha .fp-file small{display:block;color:var(--muted)}
  #folha .fp-file .acts{display:flex;gap:6px}
  #folha .fp-file button{height:30px;min-height:0!important;padding:0 10px;font-size:12px}
  #folha .fp-err{color:var(--red);font-size:13px}
  #folha .fp-empty ul{margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:13.5px;line-height:1.6}
  `;
  document.head.appendChild(css);

  const LV = { erro: 'Erro', aviso: 'Atenção', info: 'Info' };
  function notesHTML(notes, s, prev) {
    const sn = seen();
    const list = notes.filter((n) => n.comp === s.comp && n.tipo === s.tipo).sort((a, b) => ['erro', 'aviso', 'info'].indexOf(a.level) - ['erro', 'aviso', 'info'].indexOf(b.level));
    const vis = list.filter((n) => st.showSeen || !sn.has(n.id));
    const ch = isMensal(s) ? liqChange(s, prev) : null;
    const chTxt = ch ? `<p class="fp-chg">Líquido ${ch.diff >= 0 ? 'subiu' : 'caiu'} ${money(Math.abs(ch.diff))} (${ch.diff >= 0 ? '+' : ''}${numBR(ch.pct, 1)}%) em relação a ${monthLabel(prev.comp)}${ch.parts.length ? ': ' + ch.parts.map((x) => `${esc(x.name)} ${x.d > 0 ? '+' : '−'}${money(Math.abs(x.d)).replace('R$', 'R$ ').replace(/\s+/g, ' ')}`).join(' · ') : ''}.</p>` : '';
    const body = vis.length ? vis.map((n) => `<div class="fp-n ${n.level}${sn.has(n.id) ? ' seen' : ''}"><i>${LV[n.level]}</i><p>${esc(n.text)}</p><button type="button" data-fp-seen="${esc(n.id)}" title="${sn.has(n.id) ? 'Mostrar de novo como pendente' : 'Já conferi: esconder este aviso'}">${sn.has(n.id) ? 'Desfazer' : 'Conferido'}</button></div>`).join('')
      : `<p class="fp-ok">✓ ${list.length ? 'Todos os avisos desta folha foram conferidos.' : 'Nenhuma inconsistência encontrada.'}</p>`;
    return `<div class="fp-month"${s.comp ? ` id="fp-m-${s.comp}${isMensal(s) ? '' : '-x'}"` : ''}><b>${s.comp ? monthLabel(s.comp, true).replace(/^./, (c) => c.toUpperCase()) : 'Mês não identificado'}${!isMensal(s) ? ' · ' + esc(s.tipo) : ''}${s.employer ? ` <small class="muted">· ${esc(s.employer)}</small>` : ''}</b>${chTxt}${body}</div>`;
  }

  function tableHTML(list) {
    if (!list.length) return '';
    const cols = list;
    const rowsV = new Map(), rowsD = new Map();
    for (const s of cols) for (const i of s.items) { const m = i.d > 0 && !(i.v > 0) ? rowsD : rowsV; if (!m.has(key(i))) m.set(key(i), label(i)); }
    const cell = (s, k, prevS, side) => {
      const i = s.items.find((x) => key(x) === k);
      if (!i) return '<td class="miss">—</td>';
      const v = side === 'v' ? i.v : i.d, o = prevS?.items.find((x) => key(x) === k), ov = o ? (side === 'v' ? o.v : o.d) : null;
      const cls = ov == null || near(ov, v, 0.01) ? '' : (side === 'v') === (v > ov) ? 'up' : 'dn';
      return `<td class="${cls}"${i.ref ? ` title="Referência ${numBR(i.ref)}"` : ''}>${numBR(v)}${i.ref ? `<br><small>${numBR(i.ref)}</small>` : ''}</td>`;
    };
    const head = `<tr><th>Verba</th>${cols.map((s) => `<th>${monthLabel(s.comp)}${!isMensal(s) ? '<br><small>' + esc(s.tipo) + '</small>' : ''}</th>`).join('')}</tr>`;
    const grp = (t) => `<tr class="fp-grp"><td colspan="${cols.length + 1}">${t}</td></tr>`;
    const rows = (m, side) => [...m].map(([k, name]) => `<tr><td>${esc(name)}</td>${cols.map((s, c) => cell(s, k, c ? cols[c - 1] : null, side)).join('')}</tr>`).join('');
    const tot = (t, f) => `<tr class="fp-tot"><td>${t}</td>${cols.map((s) => `<td>${f(s) == null ? '—' : numBR(f(s))}</td>`).join('')}</tr>`;
    const info = (t, f) => (cols.some((s) => f(s) != null) ? `<tr><td>${t}</td>${cols.map((s) => `<td>${f(s) == null ? '—' : numBR(f(s))}</td>`).join('')}</tr>` : '');
    return `<div class="scroll"><table class="fp-tbl no-arrange no-mcard"><thead>${head}</thead><tbody>${grp('Vencimentos')}${rows(rowsV, 'v')}${tot('Total de vencimentos', (s) => s.totV)}${grp('Descontos')}${rows(rowsD, 'd')}${tot('Total de descontos', (s) => s.totD)}${tot('Líquido', (s) => s.liq)}${grp('Bases')}${info('Salário base', (s) => s.salBase)}${info('Base da previdência', (s) => s.basePrev)}${info('Base do IR', (s) => s.baseIR)}${info('Base do FGTS', (s) => s.baseFGTS)}${info('FGTS do mês', (s) => s.valFGTS)}</tbody></table></div>`;
  }

  /* ---------------- Visão geral: período, agregados e gráficos ---------------- */
  const PERIOD_KEY = 'ca_folha_period', EXTRAS_KEY = 'ca_folha_extras';
  const getPeriod = () => { try { return localStorage.getItem(PERIOD_KEY) || 'last12'; } catch (e) { return 'last12'; } };
  const setPeriod = (p) => { try { localStorage.setItem(PERIOD_KEY, p); } catch (e) { /* ignora */ } };
  const getExtras = () => { try { return localStorage.getItem(EXTRAS_KEY) !== '0'; } catch (e) { return true; } };
  const monthsBack = (ym, n) => { let [y, m] = ym.split('-').map(Number); m -= n; while (m < 1) { m += 12; y--; } return y + '-' + String(m).padStart(2, '0'); };
  const shortMoney = (n) => { const a = Math.abs(n); return (n < 0 ? '−' : '') + (a >= 1e6 ? numBR(a / 1e6, 1) + ' mi' : a >= 1000 ? numBR(a / 1000, 1) + ' mil' : numBR(a, 0)); };
  // Grupos de desconto (a cor segue o grupo, em todos os gráficos).
  const DGROUPS = [
    ['ir', 'Imposto de renda', '--s2', (n) => RE_IR.test(n)],
    ['prev', 'Previdência', '--s7', (n) => RE_PREV.test(n) && !RE_PREV_EXTRA.test(n)],
    ['saude', 'Saúde', '--s3', (n) => /saude|plano|unimed|odont|copartic|medic|hospital|amil|bradesco saude|sulamerica/.test(n)],
    ['tempo', 'Faltas e horas', '--s4', (n) => RE_TIME.test(n)],
    ['emprest', 'Empréstimos', '--s6', (n) => /emprest|consig|financ|cartao|adiantamento/.test(n)],
    ['assoc', 'Sindicato e associações', '--s5', (n) => /sindic|associa|mensalidade sind|contrib.*sind/.test(n)],
    ['outros', 'Outros descontos', '--s-other', () => true],
  ];
  const dgroup = (i) => DGROUPS.find((g) => g[3](norm(i.desc)))[0];
  const cssv = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';

  // Uma linha por mês (soma das folhas do mês; 13º e férias entram se "extras").
  function monthly(slips, extras) {
    const map = new Map();
    for (const s of slips) {
      if (!s.comp || (!extras && !isMensal(s))) continue;
      const m = map.get(s.comp) || { comp: s.comp, bruto: 0, desc: 0, liq: 0, g: {}, salBase: null, n: 0, extra: false };
      m.bruto += s.totV || 0; m.desc += s.totD || 0; m.liq += s.liq != null ? s.liq : (s.totV || 0) - (s.totD || 0); m.n++;
      if (!isMensal(s)) m.extra = true;
      if (isMensal(s) && s.salBase != null) m.salBase = s.salBase;
      for (const i of s.items) if (i.d > 0 && !(i.v > 0)) { const g = dgroup(i); m.g[g] = (m.g[g] || 0) + i.d; }
      map.set(s.comp, m);
    }
    return [...map.values()].sort((a, b) => a.comp.localeCompare(b.comp)).map((m) => ({ ...m, bruto: r2(m.bruto), desc: r2(m.desc), liq: r2(m.liq) }));
  }
  function heatmapHTML(allMonths, notes, sn) {
    if (!allMonths.length) return '';
    const years = [...new Set(allMonths.map((m) => m.comp.slice(0, 4)))].sort().reverse();
    const first = allMonths[0].comp, last = allMonths.at(-1).comp;
    const byComp = new Map(allMonths.map((m) => [m.comp, m]));
    const vals = allMonths.filter((m) => !m.extra).map((m) => m.liq);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const openBy = new Map(); for (const n of notes) if (!sn.has(n.id) && n.level !== 'info') openBy.set(n.comp, (openBy.get(n.comp) || 0) + 1);
    const rows = years.map((y) => `<div class="fp-hm-y">${y}</div>` + MONTHS.map((mn, k) => {
      const c = y + '-' + String(k + 1).padStart(2, '0'), m = byComp.get(c);
      if (!m) return c < first || c > last ? '<div class="fp-hm-c off"></div>' : `<button type="button" class="fp-hm-c miss" data-fp-month="${c}" title="${mn}/${y}: sem folha enviada"><span>—</span></button>`;
      const t = hi > lo ? (m.liq - lo) / (hi - lo) : 0.6, a = Math.round(18 + Math.max(0, Math.min(1, t)) * 62);
      const w = openBy.get(c);
      return `<button type="button" class="fp-hm-c" data-fp-month="${c}" style="--a:${a}%" title="${mn}/${y}: líquido ${money(m.liq)}${m.extra ? ' (com 13º ou férias)' : ''} · bruto ${money(m.bruto)}${w ? ' · ' + w + ' aviso' + (w > 1 ? 's' : '') + ' a conferir' : ''}"><span>${shortMoney(m.liq)}</span>${w ? '<i class="fp-hm-w" aria-label="avisos"></i>' : ''}${m.extra ? '<i class="fp-hm-x">+</i>' : ''}</button>`;
    }).join('')).join('');
    return `<div class="fp-hm" role="group" aria-label="Líquido por mês e ano"><div></div>${MONTHS.map((m) => `<div class="fp-hm-h">${m}</div>`).join('')}${rows}</div>
      <p class="fp-note fp-hm-leg"><span><i class="lo"></i>líquido menor</span><span><i class="hi"></i>maior</span><span><i class="miss"></i>sem folha</span><span><i class="w"></i>aviso a conferir</span><span><b>+</b> com 13º ou férias</span> · clique num mês para ver a conferência dele.</p>`;
  }

  function yearsHTML(allMonths) {
    const by = new Map();
    for (const m of allMonths) { const y = m.comp.slice(0, 4); const a = by.get(y) || { y, n: 0, bruto: 0, desc: 0, liq: 0, ir: 0, prev: 0, months: new Set() }; a.bruto += m.bruto; a.desc += m.desc; a.liq += m.liq; a.ir += m.g.ir || 0; a.prev += m.g.prev || 0; a.months.add(m.comp); by.set(y, a); }
    const list = [...by.values()].sort((a, b) => a.y.localeCompare(b.y));
    const rows = list.map((a, k) => {
      const p = list[k - 1], ch = p && p.liq ? (a.liq / p.liq - 1) * 100 : null;
      return `<tr><td><b>${a.y}</b></td><td>${a.months.size}</td><td>${money(a.bruto)}</td><td>${money(a.desc)}</td><td>${money(a.ir)}</td><td>${money(a.prev)}</td><td><b>${money(a.liq)}</b></td><td>${money(a.liq / a.months.size)}</td><td class="${ch == null ? '' : ch >= 0 ? 'up' : 'dn'}">${ch == null ? '—' : (ch >= 0 ? '+' : '') + numBR(ch, 1) + '%'}</td></tr>`;
    }).reverse().join('');
    return { list, html: `<div class="scroll"><table class="fp-tbl fp-years no-arrange no-mcard"><thead><tr><th>Ano</th><th>Meses</th><th>Bruto</th><th>Descontos</th><th>IR</th><th>Previdência</th><th>Líquido</th><th>Líquido por mês</th><th>vs. ano anterior</th></tr></thead><tbody>${rows}</tbody></table></div><p class="fp-note">Ano em andamento ou com meses sem folha fica menor na soma: compare pelo "líquido por mês".</p>` };
  }

  function raisesHTML(mensal) {
    const ch = [];
    for (let k = 1; k < mensal.length; k++) { const a = mensal[k - 1], b = mensal[k]; if (a.salBase != null && b.salBase != null && !near(a.salBase, b.salBase, 0.01)) ch.push({ comp: b.comp, from: a.salBase, to: b.salBase }); }
    if (!ch.length) return '<p class="fp-note">Nenhuma mudança no salário base nas folhas enviadas.</p>';
    return `<div class="fp-raises">${ch.slice().reverse().map((c) => { const p = (c.to / c.from - 1) * 100; return `<div><b>${monthLabel(c.comp)}</b><span>${money(c.from)} → ${money(c.to)}</span><em class="${p >= 0 ? 'up' : 'dn'}">${p >= 0 ? '+' : ''}${numBR(p, 1)}%</em></div>`; }).join('')}</div>`;
  }

  function topVerbas(slips) {
    const m = new Map();
    for (const s of slips) for (const i of s.items) if (i.v > 0) { const k = key(i); const o = m.get(k) || { name: label(i), v: 0 }; o.v += i.v; m.set(k, o); }
    const list = [...m.values()].sort((a, b) => b.v - a.v);
    const top = list.slice(0, 8), rest = list.slice(8).reduce((a, x) => a + x.v, 0);
    if (rest > 0) top.push({ name: 'Outras verbas', v: rest, other: true });
    return top.map((x) => ({ ...x, v: r2(x.v) }));
  }

  function destroyCharts() { for (const c of st.charts || []) { try { c.destroy(); } catch (e) { /* ignora */ } } st.charts = []; }
  function baseOpts(extra = {}) {
    const text = cssv('--muted'), grid = cssv('--grid');
    return {
      responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
      plugins: { datalabels: { display: false }, legend: { position: 'bottom', labels: { color: text, boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14 } },
        tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${extra.pct ? numBR(c.parsed.y, 1) + '%' : money(c.parsed.y ?? c.parsed)}` } } },
      scales: { x: { ticks: { color: text, maxRotation: 0, autoSkip: true, maxTicksLimit: innerWidth < 600 ? 5 : 12 }, grid: { display: false } },
        y: { ticks: { color: text, callback: (v) => (extra.pct ? v + '%' : shortMoney(v)) }, grid: { color: grid }, border: { display: false }, beginAtZero: !!extra.zero } },
    };
  }
  /* ---------- Período: últimos 12 / 24 meses, um ano, um mês, de… até…, tudo ---------- */
  function parsePeriod(p, lastComp, firstComp) {
    const L = lastComp || '9999-12', F = firstComp || '0000-01';
    let m;
    if (p === 'all') return { from: F, to: L, name: 'todo o período', kind: 'all' };
    if (p === 'last24') return { from: monthsBack(L, 23), to: L, name: 'últimos 24 meses', kind: 'last24' };
    if ((m = /^(?:y:)?(\d{4})$/.exec(p))) return { from: m[1] + '-01', to: m[1] + '-12', name: m[1], kind: 'y:' + m[1] };
    if ((m = /^m:(\d{4}-\d{2})$/.exec(p))) return { from: m[1], to: m[1], name: monthLabel(m[1]), kind: 'm', month: m[1] };
    if ((m = /^r:(\d{4}-\d{2}):(\d{4}-\d{2})$/.exec(p))) { const [a, b] = m[1] <= m[2] ? [m[1], m[2]] : [m[2], m[1]]; return { from: a, to: b, name: monthLabel(a) + ' a ' + monthLabel(b), kind: 'r' }; }
    return { from: monthsBack(L, 11), to: L, name: 'últimos 12 meses', kind: 'last12' };
  }
  const isTimeDisc = (i) => i.d > 0 && !(i.v > 0) && RE_TIME.test(norm(i.desc));
  const lbl = (c) => { const [y, m] = c.split('-'); return MONTHS[Number(m) - 1] + '/' + y.slice(2); };
  const SER = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];

  /* ---------- Folhas repetidas ---------- */
  function dupHTML() {
    if (!st.dups.length) return '';
    const dupFiles = dupOnlyFiles();
    return `<div class="panel fp-sec fp-dupwarn"><h3>⚠ ${st.dups.length === 1 ? 'Uma folha foi enviada repetida' : st.dups.length + ' folhas foram enviadas repetidas'}</h3>
      <p class="fp-note" style="margin-top:0">O app achou recibos iguais (mesmo mês, mesmas verbas e valores) em mais de um arquivo e considerou só um de cada: os valores <b>não</b> foram somados nem aparecem em colunas repetidas.</p>
      <ul>${st.dups.map((d) => `<li>${d.s.comp ? monthLabel(d.s.comp) : 'mês ?'}${!isMensal(d.s) ? ' · ' + esc(d.s.tipo) : ''}: <b>${esc(d.s.fileName)}</b> é igual a <b>${esc(d.of.fileName)}</b></li>`).join('')}</ul>
      ${dupFiles.length ? `<button type="button" class="danger" data-fp-deldups>Remover ${dupFiles.length === 1 ? 'o arquivo repetido' : 'os ' + dupFiles.length + ' arquivos repetidos'}</button>` : ''}</div>`;
  }
  function dupOnlyFiles() {
    const dupU = new Set(st.dups.map((d) => d.s.uid));
    return st.files.filter((f) => { const all = st.allSlips.filter((s) => s.fileId === f.id); return all.length && all.every((s) => dupU.has(s.uid)); });
  }

  /* ---------- Destino do bruto (barra 100% por ano) ---------- */
  function aggOf(list) {
    const g = { bruto: 0, liq: 0, n: new Set() };
    for (const s of list) { g.bruto += s.totV || 0; g.liq += s.liq != null ? s.liq : (s.totV || 0) - (s.totD || 0); if (s.comp) g.n.add(s.comp); for (const i of s.items) if (i.d > 0 && !(i.v > 0)) { const k = dgroup(i); g[k] = (g[k] || 0) + i.d; } }
    return g;
  }
  const PARTS = [['liq', 'Líquido (o que caiu na conta)', '--green'], ...DGROUPS.map((g) => [g[0], g[1], g[2]])];
  function destinoHTML(pSlips, P) {
    const tot = aggOf(pSlips), totSum = PARTS.reduce((a, p) => a + (tot[p[0]] || 0), 0);
    if (!totSum) return '<p class="fp-note">Sem folhas no período.</p>';
    const bar = (g) => { const sum = PARTS.reduce((a, p) => a + (g[p[0]] || 0), 0); return `<div class="fp-cbar">${PARTS.filter((p) => (g[p[0]] || 0) > 0.004).map((p) => { const pc = g[p[0]] / sum * 100; return `<span style="width:${pc}%;background:var(${p[2]})" title="${esc(p[1])}: ${money(g[p[0]])} (${numBR(pc, 1)}%)"></span>`; }).join('')}</div>`; };
    const years = [...new Set(pSlips.map((s) => s.comp?.slice(0, 4)).filter(Boolean))].sort().reverse();
    const rows = [`<div class="fp-crow"><b>${esc(P.name.replace(/^./, (c) => c.toUpperCase()))}</b>${bar(tot)}</div>`]
      .concat(years.length > 1 ? years.map((y) => `<div class="fp-crow"><span>${y}</span>${bar(aggOf(pSlips.filter((s) => s.comp?.startsWith(y))))}</div>`) : []).join('');
    const n = tot.n.size || 1;
    const leg = PARTS.filter((p) => (tot[p[0]] || 0) > 0.004).map((p) => `<tr><td><i style="background:var(${p[2]})"></i>${esc(p[1])}</td><td><b>${money(tot[p[0]] / totSum * 100)}</b></td><td>${money(tot[p[0]])}</td><td>${money(tot[p[0]] / n)}</td></tr>`).join('');
    return `${rows}<div class="scroll"><table class="fp-tbl fp-leg no-arrange no-mcard"><thead><tr><th>Para onde foi</th><th>De cada R$ 100</th><th>Total</th><th>Por mês</th></tr></thead><tbody>${leg}<tr class="fp-tot"><td>Bruto</td><td>${money(100)}</td><td>${money(totSum)}</td><td>${money(totSum / n)}</td></tr></tbody></table></div>`;
  }

  /* ---------- Ponto: faltas, horas, esquecimento de batida ---------- */
  function pontoData(slips) {
    const by = new Map();
    for (const s of slips) for (const i of s.items) if (isTimeDisc(i)) { const k = key(i); const o = by.get(k) || { name: label(i), tot: 0, ref: 0, months: new Set() }; o.tot += i.d; o.ref += i.ref || 0; if (s.comp) o.months.add(s.comp); by.set(k, o); }
    return [...by.entries()].sort((a, b) => b[1].tot - a[1].tot);
  }
  function pontoHTML(pSlips, allSlips) {
    const all = pontoData(allSlips);
    if (!all.length) return '<p class="fp-note">Nenhum desconto de ponto (faltas, horas, atrasos, esquecimento de batida) nas folhas enviadas.</p>';
    const per = pontoData(pSlips);
    const cols = all.slice(0, 5);
    const years = [...new Set(allSlips.map((s) => s.comp?.slice(0, 4)).filter(Boolean))].sort().reverse();
    const yrow = (y) => { const ys = allSlips.filter((s) => s.comp?.startsWith(y)); const d = new Map(pontoData(ys)); const total = [...d.values()].reduce((a, o) => a + o.tot, 0); const months = new Set(ys.filter((s) => s.items.some(isTimeDisc)).map((s) => s.comp)).size; return `<tr><td><b>${y}</b></td><td>${months || '—'}</td>${cols.map(([k]) => { const o = d.get(k); return `<td>${o ? money(o.tot) + `<br><small>${o.months.size} ${o.months.size === 1 ? 'mês' : 'meses'}${o.ref ? ' · ref. ' + numBR(o.ref) : ''}</small>` : '<span class="miss">—</span>'}</td>`; }).join('')}<td><b>${total ? money(total) : '—'}</b></td></tr>`; };
    return `${per.length ? '<div class="fp-ch" style="height:240px"><canvas id="fpChPonto" role="img" aria-label="Descontos de ponto por mês"></canvas></div>' : '<p class="fp-note">Nenhum desconto de ponto neste período.</p>'}
      <div class="scroll" style="margin-top:10px"><table class="fp-tbl no-arrange no-mcard"><thead><tr><th>Ano</th><th>Meses com desconto</th>${cols.map(([, o]) => `<th>${esc(o.name)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${years.map(yrow).join('')}</tbody></table></div>
      <p class="fp-note">"ref." é a referência somada do recibo (horas ou dias). Passe o mouse nas barras para ver o valor de cada mês.</p>`;
  }

  /* ---------- Comparar dois meses ---------- */
  function compareHTML(A, B) {
    if (!A || !B) return '';
    const m = new Map();
    for (const [side, s] of [['a', A], ['b', B]]) for (const i of s.items) { const k = key(i); const o = m.get(k) || { name: label(i), a: 0, b: 0, ha: false, hb: false }; o[side] += amt(i); o['h' + side] = true; m.set(k, o); }
    const rows = [...m.values()].sort((x, y) => Math.abs(y.b - y.a) - Math.abs(x.b - x.a));
    const v = (has, n) => (has ? `<span class="${n < 0 ? 'neg' : ''}">${n < 0 ? '−' : ''}${money(Math.abs(n))}</span>` : '<span class="miss">—</span>');
    const d = (n) => (Math.abs(n) < 0.005 ? '<span class="miss">igual</span>' : `<span class="${n > 0 ? 'up' : 'dn'}">${n > 0 ? '+' : '−'}${money(Math.abs(n))}</span>`);
    const tot = (t, a, b) => `<tr class="fp-tot"><td>${t}</td><td>${money(a)}</td><td>${money(b)}</td><td>${d(b - a)}</td></tr>`;
    const nm = (s) => monthLabel(s.comp) + (!isMensal(s) ? ' · ' + esc(s.tipo) : '');
    return `<div class="scroll"><table class="fp-tbl fp-cmp no-arrange no-mcard"><thead><tr><th>Verba</th><th>${nm(A)}</th><th>${nm(B)}</th><th>Efeito no líquido</th></tr></thead><tbody>
      ${rows.map((o) => `<tr><td>${esc(o.name)}</td><td>${v(o.ha, o.a)}</td><td>${v(o.hb, o.b)}</td><td>${d(o.b - o.a)}</td></tr>`).join('')}
      ${tot('Vencimentos', A.totV || 0, B.totV || 0)}${tot('Descontos', -(A.totD || 0), -(B.totD || 0))}${tot('Líquido', A.liq || 0, B.liq || 0)}</tbody></table></div>
      <p class="fp-note">Descontos aparecem com sinal de menos. Ordenado pelas verbas que mais mudaram.</p>`;
  }

  /* ---------- Verbas mês a mês com linha do tempo ---------- */
  function verbasCtrlHTML() {
    const all = st.tblAll, n = all.length; if (!n) return '';
    const win = Math.min(st.tblWin, n);
    let end = st.tblEnd; if (end == null || end >= n) { end = all.findLastIndex((s) => s.comp <= st.tblTo); if (end < 0) end = n - 1; }
    end = Math.max(win - 1, end); st.tblEnd = end;
    const wins = [6, 12, 24, 36].filter((w) => w < n).concat([n]);
    return `<div class="fp-tnav">
      <div class="fp-seg" role="group" aria-label="Quantos meses mostrar">${wins.map((w) => `<button type="button" data-fp-win="${w}" class="${w === win ? 'on' : ''}">${w === n ? 'Todas' : w + ' meses'}</button>`).join('')}</div>
      ${win < n ? `<div class="fp-slide"><button type="button" data-fp-step="-1" aria-label="Recuar um mês">‹</button><input type="range" id="fpTblPos" min="${win - 1}" max="${n - 1}" step="1" value="${end}" aria-label="Mover a janela de meses"><button type="button" data-fp-step="1" aria-label="Avançar um mês">›</button></div>` : ''}
      <span class="fp-note" id="fpTblLbl"></span></div>`;
  }
  function verbasFill() {
    const all = st.tblAll, win = Math.min(st.tblWin, all.length), end = st.tblEnd;
    const cols = all.slice(end - win + 1, end + 1);
    const t = $('fpTblTable'), l = $('fpTblLbl');
    if (t) t.innerHTML = tableHTML(cols);
    if (l && cols.length) l.textContent = `${monthLabel(cols[0].comp)} a ${monthLabel(cols.at(-1).comp)} · ${cols.length} de ${all.length} folhas`;
    const r = $('fpTblPos'); if (r && Number(r.value) !== end) r.value = end;
  }

  /* ---------- Gráficos ---------- */
  function drawCharts(d) {
    destroyCharts();
    if (typeof Chart === 'undefined') return;
    const mk = (id, cfg) => { const el = $(id); if (el) st.charts.push(new Chart(el, cfg)); };
    const many = d.months.length > 36, pr = many ? 0 : 3;
    const line = (label, data, color, extra = {}) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: pr, pointHoverRadius: 5, tension: 0.25, spanGaps: false, ...extra });
    const noLegend = (o) => { o.plugins.legend.display = false; return o; };
    // Variação do líquido mês a mês
    const vo = noLegend(baseOpts({ zero: true }));
    vo.interaction = { mode: 'nearest', axis: 'x', intersect: false };
    vo.plugins.tooltip.callbacks.label = (c) => ` ${c.raw >= 0 ? '+' : '−'}${money(Math.abs(c.raw))} sobre ${monthLabel(d.vars[c.dataIndex].prev)}`;
    vo.plugins.tooltip.callbacks.afterLabel = (c) => d.vars[c.dataIndex].parts.map((x) => `${x.name}: ${x.d > 0 ? '+' : '−'}${money(Math.abs(x.d))}`);
    mk('fpChVar', { type: 'bar', data: { labels: d.vars.map((v) => lbl(v.comp)), datasets: [{ label: 'Variação do líquido', data: d.vars.map((v) => v.diff), backgroundColor: d.vars.map((v) => cssv(v.diff >= 0 ? '--green' : '--red')), borderRadius: 4, maxBarThickness: 26 }] }, options: vo });
    // Maiores verbas
    const tv = d.top, hOpts = noLegend(baseOpts({ zero: true }));
    hOpts.indexAxis = 'y'; hOpts.interaction = { mode: 'nearest', axis: 'y', intersect: false };
    hOpts.scales = { x: { ticks: { color: cssv('--muted'), callback: (v) => shortMoney(v) }, grid: { color: cssv('--grid') }, border: { display: false }, beginAtZero: true }, y: { ticks: { color: cssv('--text'), autoSkip: false, callback: function (v) { const s = this.getLabelForValue(v); return s.length > 26 ? s.slice(0, 25) + '…' : s; } }, grid: { display: false } } };
    hOpts.plugins.tooltip.callbacks.label = (c) => ` ${money(c.parsed.x)}`;
    mk('fpChTop', { type: 'bar', data: { labels: tv.map((x) => x.name), datasets: [{ label: 'Total no período', data: tv.map((x) => x.v), backgroundColor: tv.map((x) => cssv(x.other ? '--s-other' : '--s1')), borderRadius: 4, barThickness: 14 }] }, options: hOpts });
    // Peso dos descontos no bruto
    const pct = (m, v) => (m.bruto ? r2(v / m.bruto * 100) : null);
    mk('fpChLoad', { type: 'line', data: { labels: d.months.map((m) => lbl(m.comp)), datasets: [line('Todos os descontos', d.months.map((m) => pct(m, m.desc)), cssv('--s8')), line('Imposto de renda', d.months.map((m) => pct(m, m.g.ir || 0)), cssv('--s2')), line('Previdência', d.months.map((m) => pct(m, m.g.prev || 0)), cssv('--s7'))] }, options: baseOpts({ pct: true, zero: true }) });
    // Ponto (barras empilhadas por verba)
    if (d.ponto.keys.length) {
      const po = baseOpts({ zero: true }); po.scales.x.stacked = true; po.scales.y.stacked = true;
      po.plugins.tooltip.callbacks.label = (c) => c.raw ? ` ${c.dataset.label}: ${money(c.raw)}${d.ponto.refs[c.datasetIndex][c.dataIndex] ? ' (ref. ' + numBR(d.ponto.refs[c.datasetIndex][c.dataIndex]) + ')' : ''}` : null;
      po.plugins.tooltip.filter = (c) => !!c.raw;
      mk('fpChPonto', { type: 'bar', data: { labels: d.ponto.comps.map(lbl), datasets: d.ponto.keys.map((k, i) => ({ label: k.name, data: d.ponto.vals[i], backgroundColor: cssv(k.other ? '--s-other' : SER[i]), borderColor: cssv('--surface'), borderWidth: { top: 2 }, borderRadius: 3, maxBarThickness: 30 })) }, options: po });
    }
    // Evolução de uma verba
    if (d.verba) {
      const eo = noLegend(baseOpts({ zero: true }));
      eo.plugins.tooltip.callbacks.label = (c) => c.raw == null ? ' não veio' : ` ${money(c.raw)}${d.verba.refs[c.dataIndex] ? ' · ref. ' + numBR(d.verba.refs[c.dataIndex]) : ''}`;
      mk('fpChVerba', { type: 'bar', data: { labels: d.verba.comps.map(lbl), datasets: [{ label: d.verba.name, data: d.verba.vals, backgroundColor: cssv(d.verba.side === 'd' ? '--s8' : '--s1'), borderRadius: 3, maxBarThickness: 26 }] }, options: eo });
    }
    // Ano a ano
    const ys = d.years, yOpts = baseOpts({ zero: true });
    yOpts.scales.x.stacked = true; yOpts.scales.y.stacked = true;
    const bar = (label, data, color) => ({ label, data, backgroundColor: color, borderColor: cssv('--surface'), borderWidth: { top: 2 }, borderRadius: 3, maxBarThickness: 46 });
    mk('fpChYears', { type: 'bar', data: { labels: ys.map((a) => a.y), datasets: [bar('Líquido', ys.map((a) => r2(a.liq)), cssv('--green')), bar('Imposto de renda', ys.map((a) => r2(a.ir)), cssv('--s2')), bar('Previdência', ys.map((a) => r2(a.prev)), cssv('--s7')), bar('Outros descontos', ys.map((a) => r2(a.desc - a.ir - a.prev)), cssv('--s-other'))] }, options: yOpts });
    // FGTS acumulado
    if (d.fgts.length) {
      const fo = noLegend(baseOpts({ zero: true }));
      fo.plugins.tooltip.callbacks.label = (c) => ` acumulado ${money(c.raw)} · no mês ${money(d.fgts[c.dataIndex].m)}`;
      mk('fpChFgts', { type: 'line', data: { labels: d.fgts.map((x) => lbl(x.comp)), datasets: [line('FGTS depositado', d.fgts.map((x) => x.acc), cssv('--s3'), { pointRadius: d.fgts.length > 36 ? 0 : 2, fill: { target: 'origin' }, backgroundColor: 'color-mix(in srgb,' + cssv('--s3') + ' 14%, transparent)' })] }, options: fo });
    }
  }

  async function render(reload = true) {
    const host = $('folhaHost'); if (!host) return;
    if (reload) { if (st.loading) return; st.loading = true; if (!host.innerHTML) host.innerHTML = '<div class="panel"><p class="muted">Lendo as folhas…</p></div>'; try { await readAll(); } finally { st.loading = false; } }
    destroyCharts();
    const slips = st.slips.slice().sort((a, b) => (a.comp || '').localeCompare(b.comp || '') || (a.tipo || '').localeCompare(b.tipo || ''));
    const notes = analyze(slips), sn = seen();
    const open = notes.filter((n) => !sn.has(n.id));
    const cnt = (lv) => open.filter((n) => n.level === lv).length;
    const mensal = slips.filter((s) => isMensal(s) && s.comp);
    const prevOf = (s) => { const l = slips.filter((x) => isMensal(x) && x.comp && x.comp < s.comp && (x.cnpj || x.employer) === (s.cnpj || s.employer)); return l.at(-1) || null; };
    const upload = `<button type="button" data-fp-portal>Buscar no portal da Prefeitura</button> <label class="primary link-btn" for="fpUpload" style="cursor:pointer">＋ Enviar folhas (PDF)</label><input id="fpUpload" type="file" accept=".pdf,application/pdf" multiple hidden>`;
    let html = `<div class="panel"><div class="fp-head"><div><h2>Folha de pagamento</h2><p class="fp-note">🔒 Privado · só você vê. O recibo é lido no seu navegador e fica guardado na sua conta. Pode enviar vários arquivos (ou anos) de uma vez.</p></div><div>${upload}</div></div>${st.portal ? portalHTML() : ''}${st.busy ? `<p class="fp-note">${esc(st.busy)}</p>` : ''}`;
    if (!st.files.length) {
      html += `<div class="fp-empty"><p style="margin:14px 0 0">Envie os recibos de pagamento (holerite ou contracheque em PDF) de cada mês. O app confere:</p><ul>
        <li>as contas do recibo (soma dos vencimentos, dos descontos e o líquido);</li>
        <li>o IRRF pela tabela do ano (com a redução de 2026) e a previdência (INSS ou regime próprio);</li>
        <li>o FGTS e as verbas em percentual, como adicional por tempo de serviço e insalubridade;</li>
        <li>mês a mês: verba que deixou de vir, desconto novo, horas pagas a outro valor, meses sem folha e folhas enviadas repetidas.</li></ul>
        <p class="fp-note">E mostra a evolução do salário, para onde vai o bruto, o ponto (faltas e horas), comparações entre meses e o resumo de cada ano.</p></div></div>`;
      host.innerHTML = html; return;
    }
    // Período
    const extras = getExtras();
    const allMonths = monthly(slips, true), allMensal = monthly(slips, false);
    const years = [...new Set(allMonths.map((m) => m.comp.slice(0, 4)))].sort().reverse();
    const lastComp = allMonths.at(-1)?.comp, firstComp = allMonths[0]?.comp;
    st.lastComp = lastComp;
    let period = getPeriod(); if (/^(?:y:)?\d{4}$/.test(period) && !years.includes(period.slice(-4))) period = 'last12';
    const P = parsePeriod(period, lastComp, firstComp);
    const inP = (c) => c >= P.from && c <= P.to;
    const pSlipsAll = slips.filter((s) => s.comp && inP(s.comp));
    const pSlips = pSlipsAll.filter((s) => extras || isMensal(s));
    const pMonths = monthly(pSlipsAll, extras);
    const sum = { bruto: 0, desc: 0, liq: 0, g: {} };
    for (const m of pMonths) { sum.bruto += m.bruto; sum.desc += m.desc; sum.liq += m.liq; for (const [g, v] of Object.entries(m.g)) sum.g[g] = (sum.g[g] || 0) + v; }
    const nMonths = pMonths.length;
    const sel = P.kind;
    // Mês em mm/aaaa (o campo "month" do navegador segue o idioma do computador e pode vir em inglês).
    const meses = []; if (firstComp && lastComp) { let [y, m] = lastComp.split('-').map(Number); const [y0, m0] = firstComp.split('-').map(Number);
      while (y > y0 || (y === y0 && m >= m0)) { meses.push(`${y}-${String(m).padStart(2, '0')}`); if (--m < 1) { m = 12; y--; } } }
    const mIn = (id, v, lab) => `<label class="fp-mi">${lab}<select id="${id}">${(meses.includes(v) ? meses : [v, ...meses]).map((c) => `<option value="${c}"${c === v ? ' selected' : ''}>${c.slice(5)}/${c.slice(0, 4)}</option>`).join('')}</select></label>`;
    html += `<div class="fp-period"><label>Período <select id="fpPeriod" aria-label="Período dos gráficos e da conferência">
        <option value="last12"${sel === 'last12' ? ' selected' : ''}>Últimos 12 meses</option>
        <option value="last24"${sel === 'last24' ? ' selected' : ''}>Últimos 24 meses</option>
        ${years.map((y) => `<option value="y:${y}"${sel === 'y:' + y ? ' selected' : ''}>Ano de ${y}</option>`).join('')}
        <option value="m"${sel === 'm' ? ' selected' : ''}>Um mês…</option>
        <option value="r"${sel === 'r' ? ' selected' : ''}>De… até…</option>
        <option value="all"${sel === 'all' ? ' selected' : ''}>Todo o período${years.length > 1 ? ` (${years.at(-1)} a ${years[0]})` : ''}</option></select></label>
      ${sel === 'm' ? mIn('fpPM', P.from, 'Mês') : ''}${sel === 'r' ? mIn('fpPFrom', P.from, 'De') + mIn('fpPTo', P.to, 'até') : ''}
      <label class="fp-opt"><input type="checkbox" data-fp-extras ${extras ? 'checked' : ''}> incluir 13º e férias nos totais</label>
      <span class="fp-note">${nMonths} ${nMonths === 1 ? 'mês' : 'meses'} com folha no período · ${slips.length} ${slips.length === 1 ? 'folha' : 'folhas'} no total</span></div></div>`;
    html += dupHTML();
    // Resumo
    const last = slips.filter((s) => isMensal(s) && s.comp && inP(s.comp)).at(-1) || pSlipsAll.at(-1) || mensal.at(-1) || slips.at(-1);
    if (last) {
      const ch = isMensal(last) ? liqChange(last, prevOf(last)) : null;
      const taxes = (sum.g.ir || 0) + (sum.g.prev || 0);
      html += `<div class="fp-kpis">
        <div><small>Líquido · ${last.comp ? monthLabel(last.comp) : '—'}</small><strong>${last.liq != null ? money(last.liq) : '—'}</strong><span>${ch ? `${ch.diff >= 0 ? '+' : '−'}${money(Math.abs(ch.diff))} sobre o mês anterior` : 'bruto ' + money(last.totV)}</span></div>
        <div><small>Líquido · ${esc(P.name)}</small><strong>${money(sum.liq)}</strong><span>média de ${money(nMonths ? sum.liq / nMonths : 0)} por mês</span></div>
        <div><small>Bruto · ${esc(P.name)}</small><strong>${money(sum.bruto)}</strong><span>descontos de ${money(sum.desc)} (${sum.bruto ? numBR(sum.desc / sum.bruto * 100, 1) : '0'}%)</span></div>
        <div><small>IR + previdência</small><strong>${money(taxes)}</strong><span>${sum.bruto ? numBR(taxes / sum.bruto * 100, 1) + '% do bruto' : ''} · IR ${money(sum.g.ir || 0)}</span></div>
        <div><small>Avisos a conferir</small><strong>${open.length}</strong><span>${[cnt('erro') && cnt('erro') + ' erro' + (cnt('erro') > 1 ? 's' : ''), cnt('aviso') && cnt('aviso') + ' de atenção', cnt('info') && cnt('info') + ' informativo' + (cnt('info') > 1 ? 's' : '')].filter(Boolean).join(' · ') || 'tudo conferido'}</span></div></div>`;
    }
    html += `<div class="panel fp-sec"><h3>Mapa dos meses</h3>${heatmapHTML(allMonths, notes, sn)}</div>`;
    // Destino do bruto + variação do líquido
    const vars = [];
    for (const s of slips.filter((x) => isMensal(x) && x.comp && inP(x.comp))) { const p = prevOf(s); const c = liqChange(s, p); if (c) vars.push({ comp: s.comp, prev: p.comp, diff: r2(c.diff), parts: c.parts }); }
    html += `<div class="fp-grid">
      <div class="panel fp-sec"><h3>Destino de cada R$ 100 do bruto <small class="muted">· ${esc(P.name)}</small></h3>${destinoHTML(pSlips, P)}</div>
      <div class="panel fp-sec"><h3>Quanto o líquido mudou de um mês para o outro</h3>${vars.length ? '<div class="fp-ch"><canvas id="fpChVar" role="img" aria-label="Variação do líquido mês a mês"></canvas></div><p class="fp-note">Só folhas mensais. Passe o mouse numa barra para ver as verbas que explicam a mudança.</p>' : '<p class="fp-note">Precisa de pelo menos dois meses seguidos no período.</p>'}</div>
      <div class="panel fp-sec"><h3>Maiores verbas <small class="muted">· ${esc(P.name)}</small></h3><div class="fp-ch" style="height:${Math.max(150, 46 + topVerbas(pSlips).length * 32)}px"><canvas id="fpChTop" role="img" aria-label="Vencimentos que mais somaram no período"></canvas></div></div>
      <div class="panel fp-sec"><h3>Peso dos descontos no bruto</h3><div class="fp-ch tall"><canvas id="fpChLoad" role="img" aria-label="Percentual do bruto que vai para descontos, imposto de renda e previdência"></canvas></div><p class="fp-note">Quanto de cada R$ 100 de bruto ficou em descontos, mês a mês.</p></div>
    </div>`;
    // Ponto
    html += `<div class="panel fp-sec"><h3>Ponto: faltas, horas e esquecimentos de batida <small class="muted">· gráfico: ${esc(P.name)} · tabela: todos os anos</small></h3>${pontoHTML(pSlipsAll, slips)}</div>`;
    // Comparar dois meses
    const opts = slips.filter((s) => s.comp).slice().reverse();
    const defB = st.cmpB && opts.find((s) => s.uid === st.cmpB) || last || opts[0];
    const defA = st.cmpA && opts.find((s) => s.uid === st.cmpA) || (defB && prevOf(defB)) || opts[1] || opts[0];
    const optHTML = (cur) => opts.map((s) => `<option value="${esc(s.uid)}"${s === cur ? ' selected' : ''}>${monthLabel(s.comp)}${!isMensal(s) ? ' · ' + esc(s.tipo) : ''}</option>`).join('');
    html += `<div class="panel fp-sec"><h3>Comparar dois meses</h3><div class="fp-cmpctl"><label>Mês <select id="fpCmpA">${optHTML(defA)}</select></label><span>com</span><label><select id="fpCmpB" aria-label="Segundo mês">${optHTML(defB)}</select></label></div>${compareHTML(defA, defB)}</div>`;
    // Evolução de uma verba
    const vmap = new Map();
    for (const s of slips) for (const i of s.items) { const k = key(i); const o = vmap.get(k) || { name: label(i), side: i.d > 0 && !(i.v > 0) ? 'd' : 'v', tot: 0, n: 0 }; o.tot += i.v || i.d || 0; o.n++; vmap.set(k, o); }
    const vlist = [...vmap.entries()].sort((a, b) => (a[1].side === b[1].side ? b[1].tot - a[1].tot : a[1].side === 'v' ? -1 : 1));
    const vk = st.verba && vmap.has(st.verba) ? st.verba : (vlist.find(([, o]) => o.side === 'd' && /esquec|batida|hora|falta/.test(norm(o.name))) || vlist[0])?.[0];
    let verba = null;
    if (vk) {
      const comps = [...new Set(pSlips.map((s) => s.comp))].sort();
      const vals = [], refs = [];
      for (const c of comps) { let v = null, r = 0; for (const s of pSlips.filter((x) => x.comp === c)) for (const i of s.items) if (key(i) === vk) { v = (v || 0) + (i.v || i.d || 0); r += i.ref || 0; } vals.push(v == null ? null : r2(v)); refs.push(r); }
      const got = vals.filter((v) => v != null);
      verba = { name: vmap.get(vk).name, side: vmap.get(vk).side, comps, vals, refs, got };
    }
    const vstats = verba && verba.got.length ? `<div class="fp-vstats"><span>Veio em <b>${verba.got.length}</b> de ${verba.comps.length} meses</span><span>Média <b>${money(verba.got.reduce((a, b) => a + b, 0) / verba.got.length)}</b></span><span>Menor <b>${money(Math.min(...verba.got))}</b></span><span>Maior <b>${money(Math.max(...verba.got))}</b></span><span>Total <b>${money(verba.got.reduce((a, b) => a + b, 0))}</b></span></div>` : '<p class="fp-note">Essa verba não veio no período.</p>';
    html += `
      <div class="panel fp-sec"><h3>Evolução de uma verba <small class="muted">· ${esc(P.name)}</small></h3><select id="fpVerba" aria-label="Verba" style="width:100%;margin-bottom:10px">${['v', 'd'].map((sd) => `<optgroup label="${sd === 'v' ? 'Vencimentos' : 'Descontos'}">${vlist.filter(([, o]) => o.side === sd).map(([k, o]) => `<option value="${esc(k)}"${k === vk ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</optgroup>`).join('')}</select>${verba && verba.got.length ? '<div class="fp-ch" style="height:220px"><canvas id="fpChVerba" role="img" aria-label="Valor da verba mês a mês"></canvas></div>' : ''}${vstats}</div>`;
    // Verbas mês a mês (linha do tempo própria)
    st.tblAll = slips.filter((s) => s.comp); st.tblTo = P.to;
    html += `<div class="panel fp-sec"><h3>Verbas mês a mês</h3>${verbasCtrlHTML()}<div id="fpTblTable"></div><p class="fp-note">Verde: vencimento maior ou desconto menor que no mês anterior; vermelho: o contrário. O número pequeno é a referência (horas, dias ou %). Use a barra para andar pelos meses.</p></div>`;
    // FGTS
    let acc = 0; const fgts = slips.filter((s) => s.comp && s.valFGTS > 0).map((s) => ({ comp: s.comp, m: s.valFGTS, acc: r2(acc += s.valFGTS) }));
    html += `
      <div class="panel fp-sec"><h3>FGTS depositado</h3>${fgts.length ? `<div class="fp-ch"><canvas id="fpChFgts" role="img" aria-label="FGTS depositado acumulado"></canvas></div><p class="fp-note">Soma de ${money(acc)} em ${fgts.length} ${fgts.length === 1 ? 'folha' : 'folhas'} (o "FGTS do mês" do recibo, sem os rendimentos da Caixa). Confira com o extrato do FGTS no app do FGTS.</p>` : '<p class="fp-note">Os recibos enviados não trazem o valor do FGTS do mês.</p>'}</div>`;
    // Conferência
    const pList = slips.filter((s) => s.comp && inP(s.comp));
    html += `<div class="panel fp-sec"><h3>Conferência mês a mês <small class="muted">· ${esc(P.name)}</small><label class="muted" style="font-weight:400;font-size:12.5px;display:inline-flex;gap:6px;align-items:center;margin-left:auto"><input type="checkbox" data-fp-showseen ${st.showSeen ? 'checked' : ''} style="width:15px;height:15px;margin:0"> mostrar os já conferidos</label></h3>
      ${pList.slice().reverse().map((s) => notesHTML(notes, s, prevOf(s))).join('') || '<p class="fp-note">Nenhuma folha neste período.</p>'}
      ${slips.filter((s) => !s.comp).map((s) => notesHTML(notes, s, null)).join('')}
      <p class="fp-note">Conferência automática para ajudar: na dúvida, fale com o RH. IRRF pela tabela mensal da Receita (e a redução da Lei 15.270/2025 a partir de 2026); INSS pela tabela progressiva do ano.</p></div>`;
    // Ano a ano
    const Y = yearsHTML(allMonths);
    html += `<div class="panel fp-sec"><h3>Ano a ano</h3><div class="fp-ch"><canvas id="fpChYears" role="img" aria-label="Líquido, imposto de renda, previdência e outros descontos por ano"></canvas></div>${Y.html}</div>`;
    // Arquivos
    const bySlip = new Map(); for (const s of st.allSlips) { if (!bySlip.has(s.fileId)) bySlip.set(s.fileId, []); bySlip.get(s.fileId).push(s); }
    const dupOf = new Map(st.dups.map((d) => [d.s.uid, d.of]));
    const fileRow = (f) => {
      const ss = bySlip.get(f.id) || [], err = st.errors.find((e) => e.f.id === f.id);
      const dd = ss.filter((s) => dupOf.has(s.uid));
      return `<div class="fp-file${dd.length ? ' dup' : ''}"><div><b>${esc(f.name)}</b><small>${err ? `<span class="fp-err">${esc(err.msg)}</span>` : ss.map((s) => `${s.comp ? monthLabel(s.comp) : 'mês ?'} · ${esc(s.tipo)}${s.liq != null ? ' · líquido ' + money(s.liq) : ''}`).join(' | ')}${dd.length ? `<br><span class="fp-err">Repetida: igual a ${esc(dupOf.get(dd[0].uid).fileName)}, não entra nas contas</span>` : ''}</small></div><div class="acts"><button type="button" data-fp-open="${f.id}">Abrir</button><button type="button" class="danger" data-fp-del="${f.id}">Remover</button></div></div>`;
    };
    const fYearComp = (f) => bySlip.get(f.id)?.map((s) => s.comp).filter(Boolean).sort().at(-1) || '';
    const fGroups = new Map(); for (const f of st.files) { const y = fYearComp(f).slice(0, 4) || 'Sem mês'; if (!fGroups.has(y)) fGroups.set(y, []); fGroups.get(y).push(f); }
    const fKeys = [...fGroups.keys()].sort().reverse();
    html += `<div class="panel fp-sec"><h3>Folhas enviadas (${st.files.length})</h3>${st.files.length <= 12 ? `<div class="fp-files">${st.files.slice().reverse().map(fileRow).join('')}</div>`
      : fKeys.map((y, k) => `<details class="fp-fy"${k === 0 ? ' open' : ''}><summary>${y} <small class="muted">· ${fGroups.get(y).length} ${fGroups.get(y).length === 1 ? 'arquivo' : 'arquivos'}</small></summary><div class="fp-files">${fGroups.get(y).slice().sort((a, b) => fYearComp(b).localeCompare(fYearComp(a))).map(fileRow).join('')}</div></details>`).join('')}</div>`;
    host.innerHTML = html;
    verbasFill();
    // Dados do gráfico de ponto
    const pk = pontoData(pSlipsAll), pComps = [...new Set(pSlipsAll.map((s) => s.comp))].sort();
    const keys = pk.slice(0, 7).map(([k, o]) => ({ k, name: o.name })); if (pk.length > 7) keys.push({ other: true, name: 'Outros', ks: new Set(pk.slice(7).map(([k]) => k)) });
    const pv = keys.map((K) => pComps.map((c) => { let v = 0; for (const s of pSlipsAll.filter((x) => x.comp === c)) for (const i of s.items) if (isTimeDisc(i) && (K.other ? K.ks.has(key(i)) : key(i) === K.k)) v += i.d; return r2(v); }));
    const pr = keys.map((K) => pComps.map((c) => { let v = 0; for (const s of pSlipsAll.filter((x) => x.comp === c)) for (const i of s.items) if (isTimeDisc(i) && (K.other ? K.ks.has(key(i)) : key(i) === K.k)) v += i.ref || 0; return r2(v); }));
    try { drawCharts({ months: pMonths, sum, top: topVerbas(pSlips), years: Y.list, allMensal, vars, ponto: { keys, comps: pComps, vals: pv, refs: pr }, verba, fgts }); } catch (e) { console.warn('Folha: gráficos', e); }
  }

  // Favorito "Enviar ao Fiscaliza": roda no portal da Prefeitura (Atende.Net/IPM, já logado), baixa os recibos
  // (public/ipm/favorito.js) e abre esta página, que recebe os PDFs por postMessage. A senha do portal nunca passa por aqui.
  const favoritoJS = () => `javascript:(function(){if(!/(^|\\.)atende\\.net$/.test(location.hostname)){alert('Abra o portal da Prefeitura (atende.net), entre com o seu login e clique de novo neste favorito.');return}var s=document.createElement('script');s.charset='utf-8';s.src='${location.origin}/ipm/favorito.js?t='+Date.now();document.body.appendChild(s)})()`;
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
    if (added) { window.CA_CLOUD?.scheduleSync?.(); document.dispatchEvent(new CustomEvent('ca-file-uploaded', { detail: { kind: KIND } })); }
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
    if (t.matches?.('[data-fp-showseen]')) { st.showSeen = t.checked; render(false); }
    if (t.id === 'fpPeriod') { const L = st.lastComp || ''; setPeriod(t.value === 'm' ? 'm:' + L : t.value === 'r' ? 'r:' + monthsBack(L, 11) + ':' + L : t.value); st.tblEnd = null; render(false); }
    if (t.id === 'fpPM' && /^\d{4}-\d{2}$/.test(t.value)) { setPeriod('m:' + t.value); st.tblEnd = null; render(false); }
    if ((t.id === 'fpPFrom' || t.id === 'fpPTo') && $('fpPFrom')?.value && $('fpPTo')?.value) { setPeriod('r:' + $('fpPFrom').value + ':' + $('fpPTo').value); st.tblEnd = null; render(false); }
    if (t.id === 'fpCmpA' || t.id === 'fpCmpB') { st.cmpA = $('fpCmpA').value; st.cmpB = $('fpCmpB').value; render(false); }
    if (t.id === 'fpVerba') { st.verba = t.value; render(false); }
    if (t.matches?.('[data-fp-extras]')) { try { localStorage.setItem(EXTRAS_KEY, t.checked ? '1' : '0'); } catch (x) { /* ignora */ } render(false); }
  });
  document.addEventListener('input', (e) => { if (e.target.id === 'fpTblPos') { st.tblEnd = Number(e.target.value); verbasFill(); } });
  document.addEventListener('click', async (e) => {
    const nav = e.target.closest?.('#folha [data-fp-win],#folha [data-fp-step]');
    if (nav) {
      if (nav.dataset.fpWin) { const w = Number(nav.dataset.fpWin), n = st.tblAll.length; st.tblWin = w; if (st.tblEnd != null) st.tblEnd = Math.max(Math.min(w, n) - 1, st.tblEnd); const h = nav.closest('.fp-sec'); h.querySelector('.fp-tnav').outerHTML = verbasCtrlHTML(); verbasFill(); }
      else { const n = st.tblAll.length, w = Math.min(st.tblWin, n); st.tblEnd = Math.min(n - 1, Math.max(w - 1, st.tblEnd + Number(nav.dataset.fpStep))); verbasFill(); }
      return;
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
    const t = e.target.closest?.('#folha [data-fp-seen],#folha [data-fp-open],#folha [data-fp-del],#folha [data-fp-month]'); if (!t) return;
    if (t.dataset.fpMonth) {
      // Mapa dos meses: abre o ano daquele mês e vai até a conferência dele.
      const c = t.dataset.fpMonth; setPeriod('y:' + c.slice(0, 4)); st.tblEnd = null; await render(false);
      const el = $('fp-m-' + c) || $('fp-m-' + c + '-x');
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('fp-flash'); setTimeout(() => el.classList.remove('fp-flash'), 1600); }
      else window.CA_TOAST?.('Não há folha de ' + monthLabel(c, true) + '. Envie o recibo desse mês.');
      return;
    }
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
