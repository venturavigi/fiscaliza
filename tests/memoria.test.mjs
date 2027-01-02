import test from 'node:test';
import assert from 'node:assert/strict';
import { criarMemoria } from '../public/app/memoria.js';

const controlada = () => { const r = []; return { ler: () => new Promise((ok, erro) => r.push({ ok, erro })), r }; };
const passo = () => new Promise((ok) => setTimeout(ok));

test('o que foi lido é lembrado, e adiantar não lê duas vezes', async () => {
  const m = criarMemoria(() => 'ana'); let n = 0;
  await m.adiantar('agenda', async () => ++n); await m.adiantar('agenda', async () => ++n);
  assert.equal(n, 1); assert.equal(m.lembrado('agenda'), 1);
  assert.equal(await m.ler('agenda', async () => ++n), 2); assert.equal(m.lembrado('agenda'), 2);
  await m.adiantar('vazio', async () => null); await m.adiantar('vazio', async () => 'de novo'); assert.equal(m.lembrado('vazio'), null, 'nada no banco também é resposta');
});
test('quem abre a aba enquanto ela é adiantada aproveita a mesma leitura; quem gravou lê de novo', async () => {
  const m = criarMemoria(() => 'ana'), c = controlada();
  m.adiantar('x', c.ler); const a = m.ler('x', c.ler, true); await passo(); assert.equal(c.r.length, 1);
  const b = m.ler('x', c.ler); await passo(); assert.equal(c.r.length, 2);
  c.r[1].ok('nova'); assert.equal(await b, 'nova'); c.r[0].ok('velha'); await a; await passo();
  assert.equal(m.lembrado('x'), 'nova', 'a leitura atrasada não troca a mais nova');
});
test('cada conta, nível e equipe só vê o que é dela, e sair apaga tudo', async () => {
  let dono = 'ana|fiscal'; const m = criarMemoria(() => dono);
  await m.ler('retornos', async () => 'da ana'); dono = 'bia|fiscal'; assert.equal(m.lembrado('retornos'), undefined);
  dono = 'ana|administrador'; assert.equal(m.lembrado('retornos'), undefined);
  dono = 'ana|fiscal'; assert.equal(m.lembrado('retornos'), 'da ana');
  const c = controlada(), p = m.ler('agenda', c.ler); await passo(); m.esquecer(); c.r[0].ok('atrasada'); await p; await passo();
  assert.equal(m.lembrado('retornos'), undefined); assert.equal(m.lembrado('agenda'), undefined, 'a resposta que chega depois da saída não fica');
});
test('leitura que falhou não apaga o que havia nem fica guardada', async () => {
  const m = criarMemoria(() => 'ana'); await m.ler('x', async () => 1);
  await assert.rejects(m.ler('x', async () => { throw new Error('caiu'); })); assert.equal(m.lembrado('x'), 1);
  await m.adiantar('y', async () => { throw new Error('caiu'); }); assert.equal(m.lembrado('y'), undefined);
});
test('guarda só as últimas leituras', async () => {
  const m = criarMemoria(() => 'ana', 2); for (const k of ['a', 'b', 'c']) await m.ler(k, async () => k);
  assert.equal(m.lembrado('a'), undefined); assert.equal(m.lembrado('c'), 'c');
});
