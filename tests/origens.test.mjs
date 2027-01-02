import test from 'node:test';
import assert from 'node:assert/strict';
import { ABAS } from '../public/app/ajustes-regras.js';
import { CHEGADAS, ORIGENS, REGRAS, GERAIS, origem, origensDaAba, regraDe } from '../public/app/origens-regras.js';

const el = (classe, o = {}) => ({ e: (s) => s.split(',').includes(classe), titulo: () => o.titulo || '', coluna: () => o.coluna || '', texto: () => o.texto || '' });
const nomes = (aba, parte, ...acima) => { const r = regraDe(aba, parte, acima); return r && r.regra.o; };

test('origens: toda aba do app tem de onde vem, e a última regra vale para o resto da tela', () => {
  for (const id of [...ABAS.map((a) => a.id), 'usuarios', 'manutencao', 'perfil']) { assert.ok(REGRAS[id]?.length, id); assert.ok(!REGRAS[id].at(-1).s && !REGRAS[id].at(-1).p, 'resto de ' + id); }
});
test('origens: as regras usam origens que existem, e nenhuma origem fica sem uso', () => {
  for (const r of [...GERAIS, ...Object.values(REGRAS).flat()]) { assert.ok(r.n && r.d && r.o.length, r.n); for (const o of r.o) assert.ok(origem(o), o); }
  const usadas = new Set(Object.keys(REGRAS).flatMap(origensDaAba));
  for (const o of ORIGENS) { assert.ok(usadas.has(o.id), o.id); assert.ok(CHEGADAS[o.chega] && o.quando && o.caminho.at(-1).startsWith('Tela'), o.id); }
});
test('origens: vale o quadro mais próximo do mouse', () => {
  const tela = el('.vs-view');
  assert.deepEqual(nomes('visao', '', el('b'), el('.vs-tempo-topo'), tela), ['tempo']);
  assert.deepEqual(nomes('visao', '', el('b'), tela), ['equipe']);
  assert.deepEqual(nomes('retornos', '', el('td', { coluna: 'Data retorno' }), tela), ['conta']);
  assert.deepEqual(nomes('retornos', '', el('td', { coluna: 'Endereço' }), tela), ['equipe']);
});
test('origens: na Transparência depende da parte aberta e do título do quadro', () => {
  const q = (titulo) => [el('.vs-fato', { titulo }), el('.vs-tr'), el('.vs-view')];
  assert.deepEqual(nomes('transparencia', 'Repasses', ...q('Emendas de deputados e senadores')), ['transferegov']);
  assert.deepEqual(nomes('transparencia', 'Repasses', ...q('O que a União mandou')), ['siconfi']);
  assert.deepEqual(nomes('transparencia', 'Saúde 3', ...q('Novidades da Saúde no Diário Oficial')), ['dom']);
  assert.deepEqual(nomes('transparencia', 'A receber', ...q('Por entidade')), ['portal']);
  assert.deepEqual(nomes('diario', 'Diário do Estado (SC)', el('.panel'), el('.vs-view')), ['doe']);
  assert.deepEqual(nomes('agenda', '', el('.vs-emp-ficha', { titulo: 'Endereço' }), el('.vs-dlg')), ['receita']);
});
