/* Seguir uma linha até a origem: nomes com letras quebradas, número do empenho, o mesmo contrato nas duas fontes e o último dia de cada nome. Dados inventados. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { letras, empenhoBase } from '../public/app/transparencia-regras.js';
import { mesmoNome } from '../public/app/conferencia-regras.js';
import { juntarContratos } from '../public/app/diario-transp-regras.js';
import { juntarTudo, resumir } from '../public/app/visao-regras.js';

const quebrar = (t) => new TextDecoder('windows-1252').decode(new TextEncoder().encode(t));
const NOMES = ['CONSTRUÇÕES SUSTENTÁVEIS LTDA', 'DEPARTAMENTO ESTADUAL DE TRÂNSITO', 'CONSÓRCIO PÚBLICO', 'INDÚSTRIA DE SOLUÇÕES', 'Ação de prevenção ao câncer', 'PÃO E MEL'];
const CERTOS = ['GUIMARÃES E CIA', 'IRMÃ DULCE', 'CIDADÃ', 'SEM ACENTO 10%', '', 'Praça João Müller'];
test('letras: conserta o que o portal quebrou e não mexe no que está certo', () => {
  for (const n of NOMES) assert.equal(letras(quebrar(n)), n);
  for (const n of [...NOMES, ...CERTOS]) assert.equal(letras(n), n);
  assert.ok(mesmoNome(quebrar(NOMES[0]), NOMES[0]));
});
const EMPENHOS = [['1934 - 0 / 2026', '1934/2026'], ['1934-3/2026', '1934/2026'], ['0012/2025', '12/2025'], ['12/2025', '12/2025']];
test('empenhoBase: a parcela e o empenho têm o mesmo número', () => { for (const [a, b] of EMPENHOS) assert.equal(empenhoBase(a), b, a); });
test('o contrato do Diário e o do portal contam uma vez, mesmo com o nome quebrado em um deles', () => {
  const d = { id: 1, tipo: 'Contrato', numero: '257/26', empresa: NOMES[0], data: '2026-10-01', valor: 10, titulo: 'EXTRATO' }, p = { id: 'p1', portal: true, tipo: 'Contrato', numero: '0257/2026', empresa: quebrar(NOMES[0]), data: '2026-10-01', valor: 10, titulo: '' };
  assert.equal(juntarContratos([d], [p]).lista.length, 1); assert.equal(juntarContratos([d], [{ ...p, empresa: 'OUTRA EMPRESA' }]).lista.length, 2);
});
test('último pagamento: o da fila no ano e, sem fila, o dia do último empenho pago', () => {
  const emp = (nome, v) => [['MUNICIPIO', nome], 1, [v, v, v]], m = juntarTudo({ credores: [{ ano: 2026, l: [emp('BANCO TESTE', 10), emp('ALFA LTDA', 20)] }], despesas: [{ ano: 2026, l: [[['MUNICIPIO', 'Outros'], 2, [30, 30, 30]]] }],
    diasEmpenho: [{ ano: 2026, l: [[['MUNICIPIO', 'BANCO TESTE'], '2026-05-06'], [['CAMARA', 'BANCO TESTE'], '2026-07-01']] }, { ano: 2025, l: [[['MUNICIPIO', 'BANCO TESTE'], '2025-12-30']] }],
    filas: { hoje: '2026-08-01', abertos: [], pagos: [['ALFA', 'ALFA LTDA', 'MUNICIPIO', 2026, 1, 20, 1, 5, '2026-06-02'], ['ALFA', 'ALFA LTDA', 'MUNICIPIO', 2025, 1, 9, 1, 5, '2025-06-02']], anos: [] } });
  const de = (nome, entidade = '') => resumir(m, { ano: 2026, entidade }).empresas.find((x) => x.nome === nome);
  assert.equal(de('ALFA LTDA').ultimoNoAno, '2026-06-02'); assert.equal(de('BANCO TESTE').ultimoNoAno, null); assert.equal(de('BANCO TESTE').ultimoEmpenho, '2026-07-01'); assert.equal(de('BANCO TESTE', 'MUNICIPIO').ultimoEmpenho, '2026-05-06');
});
test('banco: letras iguais às do app, pagamentos do empenho e último dia, só para o Administrador', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), banco = 'fiscaliza_ficha_' + Date.now(), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', banco, '-At', '-c', t]).trim();
  psql(['-c', `create database ${banco}`]);
  const F = 'FUNDO MUNICIPAL DE SAÚDE', ruim = quebrar(NOMES[0]), como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`), arquivo = (f) => psql(['-d', banco, '-f', f + '.sql']), json = (x) => `$q$${JSON.stringify(x)}$q$`;
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-lancamentos', 'transparencia-visao', 'transparencia-busca-vigilancia'].map((x) => 'supabase/' + x)]) arquivo(f);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2026, '', '[{"t":"Entidade"},{"t":"Credor"},{"t":"Empenho"},{"t":"Emissão"},{"t":"Pago"}]')`);
  como(1, `select public.transp_tabela_gravar('${id}', 0, ${json([[F, ruim, '12 - 0 / 2026', '2026-01-05', 10], [F, ruim, '13 - 0 / 2026', '2026-02-05', 5], [F, ruim, '14 - 0 / 2026', '2026-03-05', 0], [F, 'BETA', '112 - 0 / 2026', '2026-01-09', null]])})`); como(1, `select public.transp_tabela_publicar('${id}', 4)`);
  const env = como(1, `select public.transp_comecar('ordem', '${F}', 2026, '', '')`);
  como(1, `select public.transp_gravar('${env}', ${json([{ n: 1, credor: ruim, empenho: '12-1/2026', pago: 4, pago_em: '2026-02-03' }, { n: 2, credor: ruim, empenho: '12-2/2026', a_pagar: 6, vence_em: '2026-03-03' }, { n: 3, credor: 'BETA', empenho: '112-1/2026', pago: 1, pago_em: '2026-02-03' }])})`); como(1, `select public.transp_publicar('${env}', 3)`);
  arquivo('supabase/transparencia-ficha'); arquivo('supabase/transparencia-ficha');
  for (const n of [...NOMES.map(quebrar), ...NOMES, ...CERTOS]) assert.equal(sql(`select public.transp_letras($q$${n}$q$)`), letras(n));
  for (const [a, b] of EMPENHOS) assert.equal(sql(`select public.transp_empenho('${a}')`), b);
  const fila = (u) => como(u, `select public.transp_fila_empenho('12/2026', '${F}')`);
  assert.deepEqual(JSON.parse(fila(1)).map((x) => [x.credor, x.empenho]).sort(), [[NOMES[0], '12-1/2026'], [NOMES[0], '12-2/2026']]); assert.equal(fila(2), '');
  const dias = (u) => como(u, `select public.transp_ultimas('${id}', array[1], 3, 4)`);
  assert.deepEqual(JSON.parse(dias(1)), [[[NOMES[0]], '2026-02-05']]); assert.equal(dias(2), '');
  // As versões rápidas devolvem o mesmo que as antigas, também com valor vazio, texto, uma ou três colunas.
  como(1, `select public.transp_tabela_gravar(x, 0, ${json([[F, null, '1 / 2025', '2025-01-05', 'abc'], [F, 'BETA', '2 / 2025', 'sem data', '7.50'], [null, 'BETA', 'quebrada', '2025-02-02', 3], [F, 'BETA', '3 / 2025', '2025-03-01', -1]])}) from public.transp_tabela_comecar('empenho-emitido', 'X', 2025, '', '[{"t":"a"}]') x`);
  const PEDIDOS = ["transp_somas(t.id, '{1}', '{4}')", "transp_somas(t.id, '{0,1}', '{4,4}', 2)", "transp_somas(t.id, '{0,1,9}', '{4,3,4}', 2)", "transp_ultimas(t.id, '{1}', 3, 4)", "transp_ultimas(t.id, '{0,1}', 3, 4)"];
  const respostas = () => PEDIDOS.map((f) => como(1, `select string_agg((select jsonb_agg(x order by x)::text from jsonb_array_elements(public.${f}) x), ' ' order by t.ano) from public.transp_tabelas t`));
  const antes = respostas(); arquivo('supabase/transparencia-rapida'); arquivo('supabase/transparencia-rapida'); assert.ok(antes.every(Boolean)); assert.deepEqual(respostas(), antes); assert.equal(dias(2), ''); assert.equal(como(2, `select public.transp_somas('${id}', '{1}', '{4}')`), '');
  assert.equal(sql("select proconfig is null from pg_proc where oid = 'public.transp_numero(jsonb)'::regprocedure"), 't'); // com search_path fixo o banco não embute a função, e a aba volta a demorar
  const quantos = (f) => JSON.parse(como(1, `select public.transp_linhas('${id}', ${json([f])}, 4, 50, 0)`)).n;
  assert.equal(quantos({ c: 2, empenho: '12/2026' }), 1); assert.equal(quantos({ c: 1, contem: '^constru' }), 3);
});
