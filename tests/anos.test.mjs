// Transparência: comparar os anos, contratos com mudança, documentos e o CSV do portal com aspas soltas. Dados inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pareceEmpresa, cortarEm, juntarAnos, compararAnos, variacao, pctBR, contratosMexidos, documentosDe } from '../public/app/anos-regras.js';
import { lerCsv } from '../public/app/transparencia-regras.js';

test('compara dois anos, junta o mesmo nome e separa quem é nova', () => {
  const itens = juntarAnos({ 2026: [['ALFA LTDA', null, 2, 150], ['Alfa  Ltda - MATRIZ', null, 1, 50], ['BETA SA', null, 1, 10], ['', null, 1, 9]], 2025: [['ALFA LTDA', null, 1, 100], ['GAMA ME', null, 1, 30]] });
  const c = compararAnos(itens, 2026, 2025); assert.equal(c.total, 210); assert.equal(c.totalAntes, 130);
  assert.deepEqual(c.subiram.map((x) => [x.nome, x.dif, x.pct]), [['ALFA LTDA', 100, 100]]); assert.deepEqual(c.novas.map((x) => [x.nome, x.pct]), [['BETA SA', null]]); assert.deepEqual(c.cairam.map((x) => [x.nome, x.dif]), [['GAMA ME', -30]]);
  assert.equal(variacao(5, 0), null); assert.equal(pctBR(12.34), '+12,3%'); assert.equal(pctBR(null), '');
});
test('o ano que ainda corre corta os outros no mesmo dia', () => {
  assert.equal(cortarEm([{ ano: 2026, criado_em: '2026-12-22T21:00:00Z' }], 2026), '12-22'); assert.equal(cortarEm([{ ano: 2025, criado_em: '2026-12-22T21:00:00Z' }], 2025), null);
  for (const x of ['ALFA COMERCIO LTDA', 'Construtora Beta', 'GAMA ME']) assert.ok(pareceEmpresa(x), x);
  for (const x of ['MUNICIPIO DE INDAIAL', 'JOAO INVENTADO', 'FUNDO MUNICIPAL DE SAUDE', 'CAIXA ECONOMICA FEDERAL']) assert.ok(!pareceEmpresa(x), x);
});
test('contratos com mudança: o reajuste de preço vem primeiro, e o app não soma os valores', () => {
  const a = (numero, adit, mudou, valor) => ({ numero, empresa: 'ALFA LTDA', tipo: 'Aditivo', adit, mudou, valor }), k = (numero, valor) => ({ numero, empresa: 'ALFA LTDA', tipo: 'Contrato', adit: '', valor });
  const l = contratosMexidos([a('1/26', '1/2026', 'Prazo', 0), a('1/26', '2/2026', 'Prazo', 0), k('1/26', 9), k('2/26', 5), a('2/26', '1/2026', 'Valor Equilíbrio', 6), k('3/26', 1)]);
  assert.deepEqual(l.map((x) => [x.numero, x.preco, x.mudancas.length, x.valor]), [['2/26', true, 1, 5], ['1/26', false, 2, 9]]);
});
test('documentos do portal: com data ou só com o ano, e link só seguro', () => {
  const c = (...t) => t.map((x) => ({ t: x }));
  assert.deepEqual(documentosDe({ consulta: 'x', colunas: c('Grupo', 'Documento', 'Data', 'Link') }, [['G', 'Termo 1', '2024-01-02', 'https://a.net/1'], ['G', 'Termo 2', null, 'javascript:alert(1)'], ['G', '', null, '']]).map((x) => [x.nome, x.data, x.link]), [['Termo 1', '2024-01-02', 'https://a.net/1'], ['Termo 2', '', '']]);
  assert.equal(documentosDe({ consulta: 'x', colunas: c('Grupo', 'Documento', 'Ano', 'Link', 'Resumo') }, [['G', 'LOA', '2026', 'https://a.net', 'Anual']])[0].data, '2026');
});
test('CSV do portal: aspas soltas e quebra de linha dentro do texto não partem a linha', () => {
  const s = '"Credor";"Objeto";"Valor"\n"ALFA";"Cano de 1/2" pol.\nREF NF 1; entrega";"1,00"\r\n"BETA";"projeto "Novo Ciclo"";"2,00"\n"GAMA";"diz ""oi"" e sai";""\n"DELTA";"";"3,00"';
  assert.deepEqual(lerCsv(s), [['Credor', 'Objeto', 'Valor'], ['ALFA', 'Cano de 1/2" pol. REF NF 1; entrega', '1,00'], ['BETA', 'projeto "Novo Ciclo"', '2,00'], ['GAMA', 'diz "oi" e sai', ''], ['DELTA', '', '3,00']]);
});
test('as somas prontas do banco, só para o Administrador', { skip: !process.env.PGTESTE }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', 'fiscaliza_anos', '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_anos', '-c', 'create database fiscaliza_anos']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-anos'].map((x) => 'supabase/' + x)]) psql(['-d', 'fiscaliza_anos', '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`);
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2025, '', '[{"t":"Credor"},{"t":"Emissão"},{"t":"Valor"}]')`);
  como(1, `select public.transp_tabela_gravar('${id}', 0, '[["ALFA","2025-01-02",10],["ALFA","2025-12-30",5],["BETA","2025-02-01","7.50"],["BETA","2025-02-01","texto"]]')`); como(1, `select public.transp_tabela_publicar('${id}', 4)`);
  const g = (u, resto) => como(u, `select public.transp_agrupar('${id}', array[0], array[2]${resto})`);
  assert.deepEqual(JSON.parse(g(1, '')), [['ALFA', null, 2, 15, 0], ['BETA', null, 2, 7.5, 0]]); assert.deepEqual(JSON.parse(g(1, ", 1, '12-22'")).map((x) => x[3]), [10, 7.5], 'só até o mesmo dia do ano'); assert.equal(g(2, ''), '');
  sql(`insert into public.dom_publicacoes (id, titulo, categoria, data, entidade, texto) values (1, 'H1', 'Licitações', '2026-10-01', 'P', 'x'), (2, 'H2', 'Licitações', '2026-12-01', 'P', 'x');
    insert into public.dom_dados (id, v, dados, saude, falhou, tentativas) values (1, 1, '{"t":"licitacao","org":"m","mod":"Pregão","num":"1/2026","venc":[{"n":"ALFA"}],"itens":[{"d":"Leite 1 litro","u":"Litro","q":1,"p":4,"v":4,"e":0},{"d":"Pá","u":"un","q":1,"p":3,"v":3,"e":0}]}', false, false, 0), (2, 1, '{"t":"licitacao","org":"m","mod":"Pregão","num":"2/2026","venc":[{"n":"BETA"}],"itens":[{"d":"LEITE 1 LITRO","u":"litro","q":1,"p":5,"v":5,"e":0},{"d":"Pá","u":"un","q":1,"p":3,"v":3,"e":0}]}', false, false, 0)`);
  const p = JSON.parse(como(1, 'select public.transp_precos_mudaram()')); assert.equal(p.length, 1); assert.deepEqual([p[0].antes.p, p[0].agora.p, p[0].agora.e], [4, 5, 'BETA']); assert.equal(como(2, 'select public.transp_precos_mudaram()'), '');
  const env = como(1, "select public.transp_comecar('ordem', 'M', 2026, '', '')"); como(1, `select public.transp_gravar('${env}', '[{"n":1,"credor":"ALFA","pago":10,"liquidado_em":"2026-01-01","pago_em":"2026-01-11","a_pagar":0},{"n":2,"credor":"ALFA","pago":5,"pago_em":"2026-01-11","a_pagar":0}]')`); como(1, `select public.transp_publicar('${env}', 2)`);
  assert.deepEqual(JSON.parse(como(1, 'select public.transp_esperas()')), [['ALFA', 2026, 15, 2, 10, 1]]); assert.equal(como(2, 'select public.transp_esperas()'), '');
});
