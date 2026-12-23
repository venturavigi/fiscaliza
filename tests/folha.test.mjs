// Folha de pagamento: leitura do recibo pela posição do texto e conferências. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../public/folha.js', import.meta.url), 'utf8');
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(code, ctx);
const F = ctx.window.CA_FOLHA;

// Monta as linhas de uma página: cada linha é [y, [x, texto], ...].
const page = (lines) => lines.map(([y, ...items]) => ({ y, items: items.map(([x, s]) => ({ x, s, w: s.length * 4.5 })) }));
function recibo(comp, { he = 10, heValor = 340.91, inss = 549.24, ir = 141.48, liq } = {}) {
  const totV = Math.round((5000 + heValor) * 100) / 100, totD = Math.round((inss + ir + 300) * 100) / 100;
  const br = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const base = Math.round((5000 + heValor) * 100) / 100;
  return page([
    [800, [40, 'DEMONSTRATIVO DE PAGAMENTO']],
    [780, [40, 'EMPRESA INVENTADA LTDA'], [400, 'Competência:'], [470, comp]],
    [768, [40, 'CNPJ: 11.222.333/0001-81']],
    [748, [300, 'Cargo:'], [330, 'ANALISTA'], [420, 'Regime:'], [460, 'CLT']],
    [720, [40, 'Cód.'], [80, 'Descrição'], [300, 'Ref.'], [380, 'Proventos'], [480, 'Descontos']],
    [704, [40, '001'], [80, 'SALARIO MENSAL'], [305, '30,00'], [400, '5.000,00']],
    [690, [40, '250'], [80, 'HORAS EXTRAS 50%'], [305, br(he)], [405, br(heValor)]],
    [676, [40, '310'], [80, 'INSS'], [305, '14,00'], [505, br(inss)]],
    [662, [40, '320'], [80, 'IRRF'], [305, '27,50'], [505, br(ir)]],
    [648, [40, '330'], [80, 'VALE TRANSPORTE 6%'], [310, '6,00'], [505, '300,00']],
    [628, [80, 'Totais'], [400, br(totV)], [505, br(totD)]],
    [612, [380, 'Valor Líquido'], [505, br(liq ?? Math.round((totV - totD) * 100) / 100)]],
    [582, [40, 'Salário Base'], [140, 'Sal. Contr. INSS'], [250, 'Base Cálc. FGTS'], [360, 'FGTS do Mês'], [460, 'Base Cálc. IRRF']],
    [570, [40, '5.000,00'], [140, br(base)], [250, br(base)], [360, br(Math.round(base * 8) / 100)], [460, br(Math.round((base - inss) * 100) / 100)]],
  ]);
}

test('lê verbas, totais, bases e o mês do recibo', () => {
  const [s] = F.parsePage(recibo('10/2026'));
  assert.equal(s.comp, '2026-10');
  assert.equal(s.cnpj, '11.222.333/0001-81');
  assert.equal(s.items.length, 5);
  assert.equal(JSON.stringify([s.totV, s.totD, s.liq]), '[5340.91,990.72,4350.19]');
  assert.equal(JSON.stringify([s.salBase, s.basePrev, s.baseFGTS, s.baseIR]), '[5000,5340.91,5340.91,4791.67]');
  assert.equal(s.items.find((i) => i.code === '250').ref, 10);
});

test('tabelas de 2026: INSS progressivo e IRRF com a redução da Lei 15.270', () => {
  assert.equal(F.inssTax(5340.91, '2026-10'), 549.24);
  const tax = F.irTax(4791.67, '2026-10');
  assert.equal(tax, 408.98);
  assert.equal(Math.round((tax - F.irReduction(5340.91, tax, '2026-10')) * 100) / 100, 141.48);
  assert.equal(F.irReduction(4000, 300, '2026-03'), 300);
  assert.equal(F.irReduction(9000, 1500, '2026-03'), 0);
  assert.equal(F.irReduction(4000, 300, '2025-12'), 0);
});

test('recibo certo não gera aviso', () => {
  const slips = [...F.parsePage(recibo('10/2026')), ...F.parsePage(recibo('11/2026'))];
  const notes = F.analyze(slips).map((n) => n.text);
  assert.equal(notes.length, 0, notes.join(' / '));
});

test('avisa INSS errado, hora extra a outro valor, líquido que não bate e mês faltando', () => {
  const slips = [...F.parsePage(recibo('09/2026')), ...F.parsePage(recibo('10/2026')),
    ...F.parsePage(recibo('12/2026', { he: 12, heValor: 360, inss: 500, liq: 4000 }))];
  const notes = F.analyze(slips).filter((n) => n.comp === '2026-12');
  const has = (re) => notes.some((n) => re.test(n.text));
  assert.ok(has(/^INSS: pela tabela progressiva/), 'INSS');
  assert.ok(has(/^Horas Extras 50%: veio R\$\s?30,00 por unidade/), 'hora extra');
  assert.ok(has(/líquido do recibo é/), 'líquido');
  assert.ok(has(/Faltam folhas de nov\/2026/), 'mês faltando');
});

const folha = (comp, verbas, liq = 0) => ({ comp, tipo: 'Mensal', liq, items: Object.entries(verbas).map(([desc, x]) => ({ code: '', desc, ref: 0, v: x > 0 ? x : 0, d: x < 0 ? -x : 0 })) });

test('o que mudou entre dois meses: efeito no líquido, verba que não veio e verba igual', () => {
  const a = folha('2026-11', { SALARIO: 5000, SOBREAVISO: 640, IRRF: -200 }, 5440);
  const b = folha('2026-12', { SALARIO: 5000, SOBREAVISO: 960, IRRF: -260, 'ESQUECIMENTO DE BATIDA': -36 }, 5664);
  const c = F.liqChange(b, a);
  assert.equal(c.diff, 224);
  assert.equal(JSON.stringify(c.parts.map((p) => [p.name, p.antes, p.agora, p.d])),
    '[["Sobreaviso",640,960,320],["Irrf",-200,-260,-60],["Esquecimento de Batida",null,-36,-36],["Salario",5000,5000,0]]'.replace('Irrf', 'IRRF'));
  assert.equal(F.liqChange(b, null), null);
});

test('soma a mesma verba quando ela vem em duas linhas do recibo', () => {
  const a = folha('2026-11', { SOBREAVISO: 100 }), b = folha('2026-12', { SOBREAVISO: 100 });
  b.items.push({ code: '', desc: 'SOBREAVISO', ref: 0, v: 50, d: 0 });
  assert.equal(F.liqChange(b, a).parts[0].agora, 150);
});

test('escolhe para os gráficos só as verbas que variam', () => {
  const so = [480, 640, 320, 640, 800, 480, 640, 960, 320, 800, 640, 960];
  const slips = so.map((x, k) => folha('2026-' + String(k + 1).padStart(2, '0'), {
    SALARIO: k < 6 ? 5000 : 5200, // um reajuste só: não varia
    SOBREAVISO: x, IRRF: -200 - x / 10,
    ...(k % 3 === 0 ? { 'ESQUECIMENTO DE BATIDA': -18 } : {}),
    ...(k === 4 ? { 'DIFERENCA SALARIAL': 900 } : {}), // veio uma vez só
  }));
  assert.equal(JSON.stringify(F.variaveis(slips)), '["sobreaviso","esquecimento de batida"]');
});

test('série de uma verba: mês sem recibo e mês em que ela não veio', () => {
  const slips = [folha('2026-01', { SOBREAVISO: 100 }), folha('2026-03', { SALARIO: 1 }), folha('2026-04', { SOBREAVISO: 300 })];
  const s = F.serie(slips, 'sobreaviso');
  assert.equal(JSON.stringify(s.comps), '["2026-01","2026-02","2026-03","2026-04"]');
  assert.equal(JSON.stringify(s.vals), '[100,null,0,300]');
  assert.equal(JSON.stringify([s.meses, s.vieram, s.total]), '[3,2,400]');
});

test('variáveis com impostos, para a pessoa escolher o dado do gráfico', () => {
  const slips = [1, 2, 3, 4].map((k) => folha('2026-0' + k, { SALARIO: 5000, IRRF: -200 - k }));
  assert.equal(F.variaveis(slips).length, 0);
  assert.equal(JSON.stringify(F.variaveis(slips, Infinity, true)), '["irrf"]');
});

test('recibos faltando: do primeiro até o mês passado, sem contar o 13º', () => {
  const slips = [folha('2026-08', {}), folha('2026-10', {}), { ...folha('2026-09', {}), tipo: '13º Salário' }];
  assert.equal(JSON.stringify(F.faltando(slips, new Date(2026, 11, 23))), '["2026-09","2026-11"]');
  assert.equal(F.faltando([], new Date(2026, 11, 23)).length, 0);
});

test('peso dos descontos: só as folhas mensais', () => {
  const a = { ...folha('2026-01', {}), totV: 5000, totD: 1000 }, b = { ...folha('2026-01', {}), tipo: '13º', totV: 100, totD: 100 };
  assert.equal(JSON.stringify(F.pesoDescontos([a, b])), '[{"comp":"2026-01","bruto":5000,"desc":1000,"pct":20}]');
});

test('resumo do ano: 13º separado, adiantamento uma vez só, isentos e saúde', () => {
  const slips = [
    folha('2026-01', { SALARIO: 5000, 'VALE ALIMENTACAO': 400, FALTAS: -100, INSS: -500, IRRF: -200, 'PLANO DE SAUDE': -180 }, 4420),
    { ...folha('2026-07', { 'ADIANTAMENTO 13 SALARIO': 2500 }, 2500), tipo: 'Adiantamento 13º Salário' },
    { ...folha('2026-12', { '13 SALARIO': 5000, 'DESC ADIANTAMENTO 13': -2500, INSS: -500, IRRF: -250 }, 1750), tipo: 'Parcela Final 13º Salário' },
    folha('2025-12', { SALARIO: 9999 }),
  ];
  const r = F.resumoAno(slips, '2026');
  assert.equal(JSON.stringify(r.normal), '{"bruto":4900,"prev":500,"ir":200}');
  assert.equal(JSON.stringify(r.decimo), '{"bruto":5000,"prev":500,"ir":250,"liquido":4250}');
  assert.equal(JSON.stringify([r.isento, r.saude, r.liquido, r.meses]), '[400,180,8670,1]');
});

test('desenho do recibo: texto escapado, claro sobre quadro escuro, e nada além de números nos caminhos', () => {
  const c = { window: {} }; vm.createContext(c); vm.runInContext(readFileSync(new URL('../public/folha-recibo.js', import.meta.url), 'utf8'), c);
  const svg = c.window.CA_RECIBO.paginaSVG({ w: 100, h: 50, t: [[5, 9, 8, 30, 'A <b>', 1], [5, 40, 8, 0, 'x', 0]], l: [['M0 0L50 0L50 12L0 12Z', '#222222', '', 0], ['M0 0"/><script>', '#000000', '', 0]], i: [[[1, 0, 0, 1, 0, 0], 'https://fora/x.png']] });
  assert.match(svg, /font-weight="700"[^>]*fill="#ffffff"[^>]*>A &lt;b&gt;</);
  assert.match(svg, /y="40"[^>]*sans-serif">x</);
  assert.ok(!/script|https:\/\/fora/.test(svg));
});
