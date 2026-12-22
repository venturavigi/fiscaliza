// Contas da escala de sobreaviso (public/app/sobreaviso-regras.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { moverMes, diasNoMes, horasDia, horasDe, limparDias, diasEmTexto, escalados, pintar, sobreavisoAgora } from '../public/app/sobreaviso-regras.js';

test('sobreaviso: meses, viradas de ano e fevereiro', () => {
  assert.equal(moverMes('2026-12-01', 1), '2027-01-01');
  assert.equal(moverMes('2026-01-01', -1), '2025-12-01');
  assert.equal(diasNoMes('2028-02-01'), 29);
});
test('sobreaviso: 12 horas em dia útil e 24 em fim de semana e feriado', () => {
  assert.equal(horasDia('2026-12-01', 1), 12); // terça
  assert.equal(horasDia('2026-12-01', 5), 24); // sábado
  assert.equal(horasDia('2026-12-01', 6), 24); // domingo
  assert.equal(horasDia('2026-12-01', 25, [25]), 24); // sexta, feriado
  assert.equal(horasDe([1, 5, 25], '2026-12-01', [25]), 60);
  assert.equal(horasDe([], '2026-12-01', []), 0);
});
test('sobreaviso: dias repetidos, fora do mês e em texto', () => {
  assert.deepEqual(limparDias(['3', 3, 0, 31, 1], '2026-11-01'), [1, 3]);
  assert.equal(diasEmTexto([8, 1, 2, 3, 10, 11]), '1 a 3, 8, 10, 11');
});
test('sobreaviso: arrastar marca e desmarca o intervalo, nos dois sentidos', () => {
  assert.deepEqual(pintar([1], 3, 5, true), [1, 3, 4, 5]);
  assert.deepEqual(pintar([1, 3, 4, 5], 5, 4, false), [1, 3]);
});
test('sobreaviso: quem está escalado no dia', () => {
  assert.deepEqual(escalados([{ servidor: 'Ana', dias: [1, 2] }, { servidor: 'Bia', dias: ['2'] }, { servidor: 'Caio' }], 2).map((x) => x.servidor), ['Ana', 'Bia']);
});
test('sobreaviso: aviso diz quando termina, juntando os dias seguidos', () => {
  const e = [{ mes: '2026-12-01', itens: [{ servidor_id: 'a', dias: [1, 5, 31] }, { servidor_id: 'c', dias: [21, 22, 23, 24, 25, 26, 27] }], feriados: [] },
    { mes: '2027-01-01', itens: [{ servidor_id: 'b', dias: [2] }, { servidor_id: 'd', dias: [1] }], feriados: [1] }];
  const em = (...d) => new Date(...d);
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2026, 11, 1, 10)), { dia: '2026-12-02', hora: 6 }); // terça
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2026, 11, 2, 5, 59)), { dia: '2026-12-02', hora: 6 });
  assert.equal(sobreavisoAgora(e, 'a', em(2026, 11, 2, 6)), null);
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2026, 11, 5, 10)), { dia: '2026-12-05', hora: 24 }); // sábado
  assert.equal(sobreavisoAgora(e, 'a', em(2026, 11, 6, 3)), null);
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2026, 11, 31, 20)), { dia: '2027-01-01', hora: 6 }); // virada do ano
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2027, 0, 1, 2)), { dia: '2027-01-01', hora: 6 });
  assert.equal(sobreavisoAgora(e, 'b', em(2026, 11, 1, 10)), null);
  assert.deepEqual(sobreavisoAgora(e, 'a', em(2026, 11, 1, 10), () => [1]), { dia: '2026-12-01', hora: 24 });
  assert.deepEqual(sobreavisoAgora(e, 'c', em(2026, 11, 22, 1)), { dia: '2026-12-27', hora: 24 }); // semana inteira
  const virada = [{ mes: '2026-12-01', itens: [{ servidor_id: 'a', dias: [30, 31] }], feriados: [] }, { mes: '2027-01-01', itens: [{ servidor_id: 'a', dias: [1, 2, 3] }], feriados: [1] }];
  assert.deepEqual(sobreavisoAgora(virada, 'a', em(2026, 11, 30, 9)), { dia: '2027-01-03', hora: 24 }); // passa para o mês seguinte
});
