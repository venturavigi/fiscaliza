/* A busca de cada aba da Transparência e das janelas: o que casa com o quê. Nomes e números inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { palavras, casaTexto, colunaDaSoma } from '../public/app/filtro-regras.js';

const casa = (texto, busca) => casaTexto(texto, palavras(busca));
const linha = 'CONSTRUÇÕES EXEMPLO S/A 12.345.678/0001-90 Pavimentação da Rua das Flores 16/03/2026 R$\u00a01.234,56 427/2026';

test('acento, maiúscula, ordem e pedaço de palavra não atrapalham', () => {
  for (const b of ['construcoes', 'exemplo constru', 'pavimentação flores', 'S/A', 's.a', '"rua das flores"', 'rua de flores']) assert.ok(casa(linha, b), b);
  for (const b of ['construcoes outra', '"flores rua"', 'asfalto']) assert.ok(!casa(linha, b), b);
});
test('número vale com ou sem pontos, traço e barra', () => {
  for (const b of ['12345678000190', '12.345.678/0001-90', '12345678', '1234,56', '1.234,56', 'R$ 1.234,56', '16/03/2026', '03/2026', '427/2026']) assert.ok(casa(linha, b), b);
  for (const b of ['98765432', '1.234,57', '17/03/2026']) assert.ok(!casa(linha, b), b);
});
test('busca vazia ou só com pontuação mostra tudo', () => { for (const b of ['', '  ', '...', 'R$', '"']) { assert.deepEqual(palavras(b), [], b); assert.ok(casa(linha, b)); } assert.deepEqual(palavras('de'), ['de']); });
test('a soma do que foi achado sai da coluna que forma a soma da fonte', () => {
  const colunas = [{ tipo: 'texto' }, { tipo: 'dinheiro' }, { tipo: 'dinheiro' }], linhas = [['a', 10, 4.1], ['b', 5, 0.2]];
  assert.equal(colunaDaSoma(colunas, linhas, 4.3), 2); assert.equal(colunaDaSoma(colunas, linhas, 15), 1); assert.equal(colunaDaSoma(colunas, linhas, 99), -1); assert.equal(colunaDaSoma(colunas, linhas, null), -1);
});
test('toda lista da Transparência com "Mostrar mais" diz quantos achou, para a busca da aba não contar só o que está na tela', () => {
  const pasta = new URL('../public/app/', import.meta.url), fora = ['transparencia-consultas.js', 'transparencia-origem.js', 'transparencia-procurar.js']; // janelas e a Visão geral têm a busca delas
  for (const f of readdirSync(pasta).filter((x) => /^transparencia.*\.js$/.test(x) && !fora.includes(x))) { const t = readFileSync(new URL(f, pasta), 'utf8'); assert.ok((t.match(/data-achados=\$/g) || []).length >= (t.match(/>Mostrar mais/g) || []).length, f); }
});
