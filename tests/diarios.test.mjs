import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vemAntes, separarParte, juntarPrimeira } from '../public/app/diario-regras.js';

const p = (id, data) => ({ id, data });
test('ordem da lista: dia mais novo primeiro e, no mesmo dia, número maior', () => {
  assert.ok(vemAntes(p(1, '2026-12-22'), p(9, '2026-12-21')));
  assert.ok(vemAntes(p(10, '2026-12-22'), p(9, '2026-12-22')));
  assert.ok(!vemAntes(p(9, '2026-12-22'), p(9, '2026-12-22')));
});
test('parte pedida com um a mais diz se ainda há', () => {
  assert.deepEqual(separarParte([1, 2, 3], 2), { lista: [1, 2], haMais: true });
  assert.deepEqual(separarParte([1, 2], 2), { lista: [1, 2], haMais: false });
});
test('publicação nova atualiza a primeira parte sem fechar as outras já abertas', () => {
  const atual = { lista: [p(5, '2026-12-21'), p(4, '2026-12-21'), p(3, '2026-12-20'), p(2, '2026-12-19')], haMais: false };
  const r = juntarPrimeira({ lista: [p(6, '2026-12-22'), p(5, '2026-12-21')], haMais: true }, atual);
  assert.deepEqual(r.lista.map((x) => x.id), [6, 5, 4, 3, 2]);
  assert.equal(r.haMais, false);
  assert.equal(juntarPrimeira({ lista: [p(6, '2026-12-22')], haMais: true }, { lista: [p(6, '2026-12-22')], haMais: false }).haMais, true);
  assert.deepEqual(juntarPrimeira({ lista: [], haMais: false }, atual).lista, []);
  assert.deepEqual(juntarPrimeira({ lista: [p(1, '2026-01-01')], haMais: true }, null).lista.length, 1);
});
