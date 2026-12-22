import test from 'node:test';
import assert from 'node:assert/strict';
import { consultar, aplicarFila, camposMudados, conflitos, igual, buscarNormas, buscarArquivos, termosDaBusca } from '../public/app/offline-regras.js';

const p = (s) => new URLSearchParams(s);
const rs = [
  { id: 'a', dia: '2026-12-21', hora: '09:00:00', fim: null, n: 2, criado_em: '2026-12-01T10:00:00+00:00' },
  { id: 'b', dia: '2026-12-22', hora: '08:00:00', fim: '2026-12-23', n: 10, criado_em: '2026-12-02T10:00:00+00:00' },
  { id: 'c', dia: '2026-12-29', hora: '08:00:00', fim: null, n: 1, criado_em: '2026-12-03T10:00:00+00:00' },
];
const ids = (s) => consultar(rs, p(s)).linhas.map((r) => r.id).join('');

test('consulta no aparelho responde como o banco', () => {
  assert.equal(ids('select=*&dia=like.2026-12-2%25&hora=like.08:%25'), 'bc'); assert.equal(ids('select=*&dia=like.2026-12-2_&n=eq.2'), 'a'); assert.equal(ids('select=*&dia=like.12'), '');
  assert.equal(ids('select=*&dia=gte.2026-12-21&dia=lte.2026-12-27&order=hora.asc'), 'ba');
  assert.equal(ids('fim=is.null'), 'ac');
  assert.equal(ids('fim=not.is.null'), 'b');
  assert.equal(ids('id=in.(a,"c")&order=n.desc'), 'ac');
  assert.equal(ids('or=(fim.not.is.null,id.eq.c)'), 'bc');
  assert.equal(ids('id=neq.a&order=criado_em.desc'), 'cb');
  assert.equal(ids('criado_em=gt.2026-12-01T21:00:00.000Z'), 'bc');
  assert.equal(ids('order=fim.desc'), 'acb'); // vazio primeiro na ordem decrescente, como no Postgres
  const r = consultar(rs, p('select=id,n&order=n&offset=1&limit=1'));
  assert.deepEqual(r, { linhas: [{ id: 'a', n: 2 }], total: 3 });
});

test('o que foi feito sem internet aparece por cima da cópia', () => {
  const base = [{ id: 'r1', estabelecimento: 'Padaria', data_vistoria: '2026-12-01', dias_retorno: 10, dias_extra: 1, data_retorno: '2026-12-12' }, { id: 'r2', estabelecimento: 'Bar' }];
  const fila = [
    { tabela: 'retornos', tipo: 'mudar', id: 'r1', dados: { dias_retorno: 30 }, quem: 'u', quando: 'x' },
    { tabela: 'retornos', tipo: 'apagar', id: 'r2' },
    { tabela: 'retornos', tipo: 'incluir', id: 'r3', dados: { estabelecimento: 'Mercado', data_vistoria: '2026-12-31', dias_retorno: 1 }, quem: 'u', quando: 'x' },
    { tabela: 'agendamentos', tipo: 'apagar', id: 'r1' },
  ];
  const l = aplicarFila('retornos', base, fila, { diasExtra: 2 });
  assert.deepEqual(l.map((r) => [r.id, r.data_retorno]), [['r1', '2027-01-01'], ['r3', '2027-01-03']]);
  assert.equal(l[1].criado_por, 'u');
  assert.equal(base[0].dias_retorno, 10);
});

test('manda só o que mudou e percebe a mudança de outra pessoa no mesmo campo', () => {
  const antes = { titulo: 'Vistoria', hora: '08:00:00', equipes: ['x', 'y'], extras: { a: 1, b: 2 }, observacao: '' };
  assert.deepEqual(camposMudados(antes, { titulo: 'Vistoria', hora: '08:00', equipes: ['y', 'x'], extras: { b: 2, a: 1 }, observacao: 'levar termômetro' }), { observacao: 'levar termômetro' });
  assert.equal(igual(null, undefined), true);
  const op = { tipo: 'mudar', dados: { observacao: 'A' }, base: { observacao: '' } };
  assert.deepEqual(conflitos(op, { observacao: '', titulo: 'outro título' }), []);
  assert.deepEqual(conflitos(op, { observacao: 'A' }), []);
  assert.deepEqual(conflitos(op, { observacao: 'B' }), ['observacao']);
  assert.deepEqual(conflitos({ tipo: 'apagar', base: { titulo: 'x' } }, { titulo: 'y' }), ['titulo']);
});

test('busca da legislação no aparelho: radical, sinônimos, trecho marcado', () => {
  const sinonimos = [{ termos: ['banheiro', 'instalação sanitária', 'sanitário'] }];
  const normas = [{ id: 'n1', ementa: 'Dispõe sobre boas práticas para serviços de alimentação' }];
  const dispositivos = [
    { id: 'd1', norma_id: 'n1', ordem: 1, rotulo: 'Art. 1º', texto: 'As instalações sanitárias devem possuir lavatórios.', revogado: false },
    { id: 'd2', norma_id: 'n1', ordem: 2, rotulo: 'Art. 2º', texto: 'O alimento deve ser protegido.', revogado: false },
  ];
  const b = (q) => buscarNormas({ q }, { normas, dispositivos, sinonimos });
  assert.deepEqual(b('banheiro').map((h) => h.dispositivo_id), ['d1']);
  assert.match(b('banheiro')[0].trecho, /\x01instalações sanitárias\x02/);
  assert.deepEqual(b('alimentos').map((h) => h.rotulo).sort(), ['Art. 2º', 'Ementa']);
  assert.deepEqual(b('banheiro lavatorio').map((h) => h.dispositivo_id), ['d1']);
  assert.deepEqual(b('boas praticas de alimentação').map((h) => h.rotulo), ['Ementa']);
  assert.deepEqual(b('de para'), []);
  assert.deepEqual(termosDaBusca('o banheiro', sinonimos), ['banheiro', 'instalação sanitária', 'sanitário']);
});

test('busca dentro dos arquivos no aparelho', () => {
  const as = [{ id: '1', aba: 'arquivos', nome: 'Grau de risco.xlsx', texto: 'x '.repeat(80) + '4721-1/02 PADARIA E CONFEITARIA alto', criado_em: '2026' }, { id: '2', aba: 'legislacao', nome: 'padaria', texto: '', criado_em: '2026' }];
  const r = buscarArquivos({ termo: 'padaria confeitaria', p_aba: 'arquivos' }, as);
  assert.equal(r.length, 1); assert.match(r[0].trecho, /^….*PADARIA/);
});

test('aplicativo Android declara as telas que a biblioteca liga ao abrir (sem elas ele fecha na hora)', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  for (const a of ['LauncherActivity', 'ManageDataLauncherActivity', 'FocusActivity']) assert.match(m, new RegExp(`<activity android:name="com\\.google\\.androidbrowserhelper\\.trusted\\.${a}"`));
});
