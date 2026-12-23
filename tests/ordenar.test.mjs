import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ordenarPor, proximaOrdem } from '../public/app/ordenar.js';

const l = [{ n: 'Água', v: 10, d: '2026-02-01' }, { n: 'zinco', v: null, d: null }, { n: 'item 10', v: 9, d: '2026-11-30' }, { n: 'Item 2', v: 1200.5, d: '2025-12-31' }];
const nomes = (x) => x.map((i) => i.n);

test('número e data começam pelo maior, texto de A a Z, e sem valor fica no fim', () => {
  assert.deepEqual(nomes(ordenarPor(l, (x) => x.v)), ['Item 2', 'Água', 'item 10', 'zinco']);
  assert.deepEqual(nomes(ordenarPor(l, (x) => x.v, true)), ['item 10', 'Água', 'Item 2', 'zinco']);
  assert.deepEqual(nomes(ordenarPor(l, (x) => x.d)), ['item 10', 'Água', 'Item 2', 'zinco']);
  assert.deepEqual(nomes(ordenarPor(l, (x) => x.n)), ['Água', 'Item 2', 'item 10', 'zinco']);
  assert.deepEqual(nomes(ordenarPor([{ n: 'a', v: false }, { n: 'b', v: true }], (x) => x.v)), ['b', 'a']);
  assert.equal(l[1].n, 'zinco'); // não mexe na lista original
});

test('cada clique inverte, e o primeiro nunca fica sem efeito', () => {
  const valor = (x, k) => x[k];
  let o = proximaOrdem({ k: null, inverte: false }, 'v', l, valor); assert.deepEqual(o, { k: 'v', inverte: false });
  o = proximaOrdem(o, 'v', l, valor); assert.deepEqual(o, { k: 'v', inverte: true });
  assert.deepEqual(proximaOrdem(o, 'n', l, valor), { k: 'n', inverte: false });
  const pronta = ordenarPor(l, (x) => x.v); // já do maior para o menor
  assert.deepEqual(proximaOrdem({ k: null, inverte: false }, 'v', pronta, valor), { k: 'v', inverte: true });
});

// Tabela nova sem ordem: usar Ordem ou useOrdem, ou acrescentar aqui com o motivo.
const SEM_ORDEM = { 'rh.js': 1 /* prévia do documento */, 'manutencao.js': 2 /* a ordem das abas e as faixas do imposto são o próprio conteúdo */, 'empresas.js': 1 /* tem o menu próprio, com ordem e filtro */, 'transparencia-consultas.js': 1 /* prévia das 5 primeiras linhas do arquivo */ };
test('toda tabela do app ordena ao clicar no título', () => {
  const pasta = new URL('../public/app/', import.meta.url);
  for (const f of readdirSync(pasta).filter((x) => x.endsWith('.js') && x !== 'ordenar.js')) {
    const t = readFileSync(new URL(f, pasta), 'utf8'), todas = (t.match(/<table class/g) || []).length, com = (t.match(/<thead onClick=\$\{clicar/g) || []).length;
    assert.equal(todas - com, SEM_ORDEM[f] || 0, f);
  }
});
