// O favorito da Transparência: as consultas que ele busca precisam ser as que o app guarda, e a verificação contra robôs é sempre da pessoa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIA } from '../public/app/consultas-regras.js';
import { CATEGORIAS } from '../public/app/transparencia-regras.js';

const texto = readFileSync(new URL('../public/ipm/transparencia.js', import.meta.url), 'utf8');
/* Roda só o começo do arquivo, até a lista das consultas ficar pronta. */
const LISTA = new Function('document', 'window', 'URL', texto.slice(texto.indexOf("'use strict'"), texto.indexOf('  // ---------- o que j')) + '\nreturn LISTA;')({ currentScript: null }, {}, URL);

test('busca todas as consultas que o app guarda', () => {
  const guardadas = GUIA.flatMap((g) => g.itens).filter((x) => x.so !== 'link').map((x) => x.slug), slugs = new Set(LISTA.map((x) => x.slug));
  // Terceirizados: a página do portal só tem relatórios soltos de 2017, sem consulta.
  assert.deepEqual(guardadas.filter((s) => !slugs.has(s)), ['agentes-publicos-terceirizados']);
  assert.deepEqual([...slugs].filter((s) => !guardadas.includes(s)), ['ordem-cronologica-para-pagamento']);
  assert.equal(new Set(LISTA.map((x) => x.id)).size, LISTA.length);
});
test('pagamentos: as quatro categorias das duas entidades, em PDF, que traz os totais para conferir', () => {
  const p = LISTA.filter((x) => x.slug === 'ordem-cronologica-para-pagamento');
  assert.equal(p.length, CATEGORIAS.length * 2); assert.ok(p.every((x) => x.formato === 'pdf'));
  assert.equal(new Set(p.map((x) => x.campos.map((c) => c[1]).join())).size, 8);
});
test('não mexe na verificação contra robôs', () => {
  assert.ok(!/turnstile_token|cf-turnstile-response|numeroSolicitacao|challenges\.cloudflare|ControleCaptcha|getResponse\(/.test(texto));
  assert.equal((texto.match(/turnstile/g) || []).length, 2); // só olha se o quadro dela está na tela
});
test('o favorito dos holerites leva ao da Transparência quando está no portal dela', () => {
  assert.match(readFileSync(new URL('../public/ipm/favorito.js', import.meta.url), 'utf8'), /transparencia\(\\\/\|\$\).*\n?.*ipm\/transparencia\.js/);
});
