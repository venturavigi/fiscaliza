// Novas e lista única de conversas (public/app/mensagens-regras.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { organizar, resumoDe } from '../public/app/mensagens-regras.js';

const em = (n) => `2026-12-22T10:${String(n).padStart(2, '0')}:00+00:00`;
const msg = (id, remetente, para, n, extra = {}) => ({ id, remetente, destino: para ? 'pessoa' : 'todos', para_pessoa: para, texto: id, conversa: id, criado_em: em(n), ...extra });
const leu = (mensagem_id, usuario_id, avisado = false, n = 30) => ({ mensagem_id, usuario_id, avisado, lida_em: em(n) });
const ids = (l) => l.map((m) => m.id);

test('mensagens: a conversa entre duas pessoas vira uma linha com o histórico', () => {
  const msgs = [msg('p', 'ana', 'eu', 1), msg('r', 'eu', 'ana', 2, { conversa: 'p', responde_a: 'p' }), msg('t', 'ana', 'eu', 3, { conversa: 'p', responde_a: 'r' }), msg('x', 'ana', 'eu', 4)];
  let o = organizar([...msgs].reverse(), [leu('p', 'eu')], 'eu');
  assert.deepEqual(ids(o.novas), ['x', 't']);
  assert.deepEqual(ids(o.novas[1].historico), ['p', 'r', 't']);
  assert.deepEqual(ids(o.conversas), [], 'com mensagem nova, a conversa aparece só no post-it');
  o = organizar(msgs, [leu('p', 'eu'), leu('t', 'eu')], 'eu');
  assert.deepEqual(ids(o.conversas), ['t']);
});
test('mensagens: uma linha por conversa, com a última fala de qualquer um, a mais recente em cima', () => {
  const msgs = [msg('p', 'ana', 'eu', 1), msg('b', 'bia', 'eu', 2), msg('r', 'eu', 'ana', 3, { conversa: 'p', responde_a: 'p' }), msg('s', 'eu', 'caio', 4)];
  const o = organizar(msgs, [leu('p', 'eu'), leu('b', 'eu'), leu('r', 'ana')], 'eu');
  assert.deepEqual(ids(o.conversas), ['s', 'r', 'b']);
  assert.deepEqual(ids(o.conversas[1].historico), ['p', 'r']);
  assert.equal(o.conversas[1].leituras.length, 1, 'a linha sabe que Ana leu a resposta');
});
test('mensagens: conversa tirada da lista some, e volta com mensagem nova', () => {
  const msgs = [msg('p', 'ana', 'eu', 1), msg('r', 'eu', 'ana', 2, { conversa: 'p', responde_a: 'p' })], fora = [{ ...leu('p', 'eu'), arquivada: true }];
  assert.deepEqual(ids(organizar(msgs, fora, 'eu').conversas), []);
  msgs.push(msg('t', 'ana', 'eu', 3, { conversa: 'p', responde_a: 'r' }));
  assert.deepEqual(ids(organizar(msgs, fora, 'eu').novas), ['t']);
  const o = organizar(msgs, [...fora, leu('t', 'eu')], 'eu');
  assert.deepEqual(o.conversas.map((m) => ids(m.historico)), [['p', 'r', 't']]);
});
test('mensagens: resposta a um aviso geral fica separada por pessoa', () => {
  const msgs = [msg('g', 'eu', null, 1), msg('a', 'ana', 'eu', 2, { conversa: 'g', responde_a: 'g' }), msg('b', 'bia', 'eu', 3, { conversa: 'g', responde_a: 'g' })];
  const o = organizar(msgs, [], 'eu');
  assert.deepEqual(o.novas.map((m) => ids(m.historico)), [['g', 'b'], ['g', 'a']]);
  assert.deepEqual(o.conversas.map((m) => ids(m.historico)), [['g']]);
});
test('mensagens: conta nova não recebe como novos os avisos gerais antigos', () => {
  const msgs = [msg('g', 'ana', null, 1), msg('h', 'ana', null, 6), msg('p', 'ana', 'eu', 2)];
  const o = organizar(msgs, [], 'eu', em(5));
  assert.deepEqual(ids(o.novas), ['h', 'p'], 'o que foi enviado só para a pessoa sempre aparece');
  assert.deepEqual(ids(o.conversas), []);
  assert.deepEqual(ids(organizar(msgs, [], 'eu').novas), ['h', 'p', 'g']);
});

test('mensagens: na lista, o endereço do retorno anexado não aparece', () => {
  const link = 'https://exemplo.test/#/retornos/00000000-0000-4000-8000-000000000001';
  assert.equal(resumoDe('Veja isto.\n\n' + link), 'Veja isto.');
  assert.equal(resumoDe(link), 'Um retorno');
  assert.equal(resumoDe(link.replace('retornos', 'agenda')), 'Um agendamento');
  assert.equal(resumoDe('x'.repeat(300)).length, 120);
});

test('mensagens: aviso meu para todos guarda na conversa o que escrevi depois para todos', () => {
  const a = { id: 'a', conversa: 'a', remetente: 'eu', destino: 'todos', texto: '1', criado_em: '2027-01-01T10:00:00Z' };
  const r = organizar([a, { ...a, id: 'b', texto: '2', responde_a: 'a', criado_em: '2027-01-01T11:00:00Z' }], [], 'eu');
  assert.equal(r.conversas.length, 1); assert.deepEqual(r.conversas[0].historico.map((m) => m.texto), ['1', '2']);
});
