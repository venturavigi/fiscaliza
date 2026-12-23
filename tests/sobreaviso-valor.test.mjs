// Sobreaviso da escala x recibo da própria pessoa (public/app/sobreaviso-valor-regras.js). Valores inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sobreavisoPago, valorUnidade, aReceber, conferirSobreaviso } from '../public/app/sobreaviso-valor-regras.js';

const recibo = (comp, ref, v, op = {}) => ({ comp, tipo: 'Mensal', salBase: 5000, items: [{ desc: 'SALARIO', ref: 30, v: 5000, d: 0 }, ...(v ? [{ desc: 'Sobre-Aviso', ref, v, d: 0 }] : [])], ...op });
// 1 e 2 são terça e quarta (12 h); 5 é sábado (24 h); 25 é sexta, feriado (24 h).
const escalas = [{ mes: '2026-12-01', feriados: [25], itens: [{ servidor_id: 'eu', dias: [1, 2, 5, 25] }, { servidor_id: 'outro', dias: [3] }] }];
const base = { escalas, id: 'eu' };

test('valor da hora: último recibo com sobreaviso, em horas ou em dias', () => {
  assert.deepEqual(valorUnidade([recibo('2026-10', 100, 800), recibo('2026-11', 60, 600), recibo('2026-12', 0, 0)]), { valor: 10, por: 'hora', comp: '2026-11' });
  assert.equal(valorUnidade([recibo('2026-11', 24, 240)]).por, 'hora'); // poucas horas: R$ 10 é pouco para um dia
  assert.equal(valorUnidade([recibo('2026-11', 5, 600)]).por, 'dia');
  assert.equal(valorUnidade([recibo('2026-11', 0, 600)]), null);
  assert.equal(sobreavisoPago([recibo('2026-11', 0, 0)]), null);
});
test('a receber: pago no recibo do mês seguinte, pelo valor da hora', () => {
  const x = aReceber({ ...base, mes: '2026-12', recibos: [recibo('2026-11', 60, 600)] });
  assert.deepEqual([x.horas, x.dias.length, x.valor, x.no, x.pago], [72, 4, 720, '2027-01', null]);
  assert.equal(aReceber({ ...base, mes: '2026-11', recibos: [] }), null); // mês sem escala guardada
  assert.equal(aReceber({ ...base, mes: '2026-12', recibos: [recibo('2026-11', 60, 600)], feriadosDe: () => [2] }).horas, 84);
});
test('avisa só quando o recibo do mês seguinte não bate com a escala', () => {
  const c = (...r) => conferirSobreaviso({ ...base, comp: '2027-01', recibos: [recibo('2026-11', 60, 600), ...r] });
  assert.equal(c(recibo('2027-01', 72, 720)), null);
  assert.match(c(recibo('2027-01', 60, 600)), /4 dias, 72 horas, mas este recibo pagou 60 horas .*Faltam 12 horas, cerca de R\$\s120,00/);
  assert.match(c(recibo('2027-01', 96, 960)), /Vieram a mais 24 horas/);
  assert.match(c(recibo('2027-01', 0, 0)), /não pagou nada de sobreaviso\. Seriam cerca de R\$\s720,00/);
  assert.equal(c(recibo('2027-01', 60, 600, { tipo: '13º Salário' })), null); // só o recibo mensal conta
  assert.equal(conferirSobreaviso({ ...base, comp: '2026-12', recibos: [recibo('2026-12', 60, 600)] }), null); // novembro não tem escala
});
test('quem não está na escala: só avisa se foi pago', () => {
  const c = (r) => conferirSobreaviso({ escalas, id: 'ninguem', comp: '2027-01', recibos: [r] });
  assert.equal(c(recibo('2027-01', 0, 0)), null);
  assert.match(c(recibo('2027-01', 12, 120)), /não tem dias na escala/);
  assert.equal(conferirSobreaviso({ escalas, id: '', comp: '2027-01', recibos: [recibo('2027-01', 12, 120)] }), null);
});
