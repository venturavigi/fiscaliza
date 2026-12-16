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
