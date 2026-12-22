// Conversas e confirmações de leitura (public/app/mensagens-regras.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { organizar } from '../public/app/mensagens-regras.js';

const em = (n) => `2026-12-22T10:${String(n).padStart(2, '0')}:00+00:00`;
const msg = (id, remetente, para, n, extra = {}) => ({ id, remetente, destino: para ? 'pessoa' : 'todos', para_pessoa: para, texto: id, conversa: id, criado_em: em(n), ...extra });
const leu = (mensagem_id, usuario_id, avisado = false, n = 30) => ({ mensagem_id, usuario_id, avisado, lida_em: em(n) });
const ids = (l) => l.map((m) => m.id);

test('mensagens: a conversa entre duas pessoas vira uma linha com o histórico', () => {
  const msgs = [msg('p', 'ana', 'eu', 1), msg('r', 'eu', 'ana', 2, { conversa: 'p', responde_a: 'p' }), msg('t', 'ana', 'eu', 3, { conversa: 'p', responde_a: 'r' }), msg('x', 'ana', 'eu', 4)];
  let o = organizar([...msgs].reverse(), [leu('p', 'eu')], 'eu');
  assert.deepEqual(ids(o.novas), ['x', 't']);
  assert.deepEqual(ids(o.novas[1].historico), ['p', 'r', 't']);
  assert.deepEqual(ids(o.lidas), [], 'com mensagem nova, a conversa aparece só no post-it');
  assert.deepEqual(ids(o.enviadas), ['r']);
  o = organizar(msgs, [leu('p', 'eu'), leu('t', 'eu')], 'eu');
  assert.deepEqual(ids(o.lidas), ['t']);
  o = organizar(msgs, [{ ...leu('p', 'eu'), arquivada: true }, { ...leu('t', 'eu'), arquivada: true }], 'eu');
  assert.deepEqual(ids(o.lidas), [], 'tirada da lista');
});
test('mensagens: resposta a um aviso geral fica separada por pessoa', () => {
  const msgs = [msg('g', 'eu', null, 1), msg('a', 'ana', 'eu', 2, { conversa: 'g', responde_a: 'g' }), msg('b', 'bia', 'eu', 3, { conversa: 'g', responde_a: 'g' })];
  const o = organizar(msgs, [], 'eu');
  assert.deepEqual(o.novas.map((m) => ids(m.historico)), [['g', 'b'], ['g', 'a']]);
  assert.deepEqual(ids(o.enviadas[0].historico), ['g']);
});
test('mensagens: confirmação de leitura para quem enviou', () => {
  const msgs = [msg('g', 'eu', null, 1), msg('a', 'ana', 'eu', 2, { conversa: 'g', responde_a: 'g' }), msg('z', 'eu', 'bia', 5)];
  const l = [leu('g', 'ana'), leu('g', 'bia', false, 31), leu('g', 'caio', false, 32), leu('g', 'davi', true), leu('z', 'bia', true)];
  const c = organizar(msgs, l, 'eu').confirmacoes;
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].quem.map((x) => x.usuario_id), ['bia', 'caio'], 'Ana respondeu e o Davi já foi confirmado');
  assert.equal(c[0].em, em(32));
  assert.deepEqual(organizar(msgs, l, 'bia').confirmacoes, [], 'só para quem enviou');
});
