// O favorito da Transparência: as consultas que ele busca precisam ser as que o app guarda, e a verificação contra robôs é sempre da pessoa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIA, SEM_ANO, lerConsulta } from '../public/app/consultas-regras.js';
import { CATEGORIAS } from '../public/app/transparencia-regras.js';
import { guardadoPorAno } from '../public/app/busca-regras.js';

const texto = readFileSync(new URL('../public/ipm/transparencia.js', import.meta.url), 'utf8');
/* Roda só o começo do arquivo, até a lista das consultas ficar pronta. */
const LISTA = new Function('document', 'window', 'URL', texto.slice(texto.indexOf("'use strict'"), texto.indexOf('  // ---------- o que j')) + '\nreturn LISTA;')({ currentScript: null }, {}, URL);

test('busca todas as consultas que o app guarda', () => {
  const guardadas = GUIA.flatMap((g) => g.itens).filter((x) => x.so !== 'link').map((x) => x.slug), slugs = new Set(LISTA.map((x) => x.slug));
  // Terceirizados: a página do portal só tem relatórios soltos de 2017, sem consulta.
  assert.deepEqual(guardadas.filter((s) => !slugs.has(s)), ['agentes-publicos-terceirizados']);
  assert.deepEqual([...slugs].filter((s) => !guardadas.includes(s)), ['ordem-cronologica-para-pagamento']);
  assert.equal(new Set(LISTA.map((x) => x.id)).size, LISTA.length);
  assert.deepEqual([...new Set(LISTA.filter((x) => x.unica).map((x) => x.slug))].sort(), [...SEM_ANO].sort());
});
test('pagamentos: as quatro categorias das duas entidades, em PDF, que traz os totais para conferir', () => {
  const p = LISTA.filter((x) => x.slug === 'ordem-cronologica-para-pagamento');
  assert.equal(p.length, CATEGORIAS.length * 2); assert.ok(p.every((x) => x.formato === 'pdf'));
  assert.equal(new Set(p.map((x) => x.campos(2024).map((c) => c[1]).join())).size, 8);
});
test('não mexe na verificação contra robôs', () => {
  assert.ok(!/turnstile_token|cf-turnstile-response|numeroSolicitacao|challenges\.cloudflare|ControleCaptcha|getResponse\(/.test(texto));
  assert.equal((texto.match(/turnstile/g) || []).length, 2); // só olha se o quadro dela está na tela
});
test('o favorito dos holerites leva ao da Transparência quando está no portal dela', () => {
  assert.match(readFileSync(new URL('../public/ipm/favorito.js', import.meta.url), 'utf8'), /transparencia\(\\\/\|\$\).*\n?.*ipm\/transparencia\.js/);
});
test('o ano escolhido chega à caixa certa de cada consulta', () => {
  const passado = new Date().getFullYear() - 2;
  for (const x of LISTA.filter((y) => !y.unica)) assert.ok(x.campos(passado).some(([, v]) => v.includes(String(passado))), x.slug);
  assert.deepEqual(LISTA.find((x) => x.slug === 'compras').campos(2023), [['ano', '2023', 'multi']]);
  assert.deepEqual(LISTA.find((x) => x.slug === 'pagamentos').campos(2023), [['dataInicial', '01/01/2023', 'texto'], ['dataFinal', '31/12/2023', 'texto']]);
});
test('o que está guardado, ano por ano', () => {
  const t = (consulta, ano, criado_em, entidade = 'TODAS AS ENTIDADES') => ({ id: consulta + ano + entidade, consulta, ano, criado_em, entidade, linhas: 5 });
  const g = guardadoPorAno({ hoje: '2026-12-23', envios: [{ tipo: 'ordem', entidade: 'MUNICÍPIO DE INDAIAL', ano: 2026, categoria: CATEGORIAS[0], linhas: 9, criado_em: '2026-12-22T10:00:00Z' }],
    tabelas: [t('compras', 2026, '2026-10-01T10:00:00Z'), t('compras', 2024, '2025-02-01T10:00:00Z'), t('compras', 2025, '2025-05-01T10:00:00Z'), t('obras', 2026, '2026-12-22T10:00:00Z', 'MUNICIPIO DE INDAIAL'), t('obras', 2026, '2026-12-20T10:00:00Z'), t('convenios', 2026, '2026-12-22T10:00:00Z')] });
  const l = g.grupos.flatMap((x) => x.linhas), de = (id) => l.find((x) => x.id === id);
  assert.deepEqual(g.anos, [2026, 2025, 2024, 2023, 2022]); assert.equal(l[0].anos[0].linhas, 9);
  assert.deepEqual(de('compras').anos.map((c) => c && c.velho), [true, true, false, null, null]); // 2025 foi buscado antes de o ano acabar
  assert.equal(de('obras').anos[0].tabela.entidade, 'TODAS AS ENTIDADES'); assert.equal(de('convenios').unica.c.linhas, 5);
  assert.equal(g.emDia, 3); assert.equal(g.ultima, '2026-12-22T10:00:00Z');
});
test('colunas do portal: valor do empenho é dinheiro, conta comprida é texto e endereço fica inteiro', () => {
  const link = 'https://indaial.atende.net/atende.php?rot=1&file=A52998224725B';
  const { colunas, linhas } = lerConsulta([['Empenho', 'Valor Empenho', 'Vínculo', 'Link'], ['1/2026', '1.000,50', '3339030010000000123', link], ['2/2026', '20,00', '3339030010000000124', link]]);
  assert.deepEqual(colunas.map((c) => c.tipo), ['texto', 'dinheiro', 'texto', 'texto']); assert.deepEqual(linhas[0], ['1/2026', 1000.5, '3339030010000000123', link]);
});
