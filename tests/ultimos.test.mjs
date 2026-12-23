/* Transparência: os últimos lançamentos de todos os tipos em uma lista só. Dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { COM_DIA, tabelasComDia, juntarUltimos } from '../public/app/ultimos-regras.js';

const c = (...t) => t.map((x) => ({ t: x })), M = 'MUNICIPIO DE INDAIAL';
const EMP = { id: 'e', consulta: 'empenho-emitido', ano: 2026, colunas: c('Entidade', 'Credor - Nome/Razão', 'Empenho', 'Emissão', 'Descrição Despesa', 'Histórico/Objeto', 'Valor - Empenhado') }, TRI = { id: 't', consulta: 'tributos-arrecadados', ano: 2026, colunas: c('Data da Arrecadação', 'Conta', 'Descrição da Conta', 'Vínculo', 'Descrição do Vínculo', 'Valor Arrecadado', 'Entidade') };
test('todos os tipos juntos, do mais novo para o mais antigo, alternando os tipos do mesmo dia', () => {
  const r = { desde: '2026-12-16', tabelas: [{ tabela: 'e', linhas: [[M, 'ALFA', '1 / 2026', '2026-12-21', 'Material', 'Papel', '5'], [M, 'BETA', '2 / 2026', '2026-12-21', 'Material', null, 9], [M, 'GAMA', '3 / 2026', '2026-12-22', 'Obras', 'Rua', 1]] },
    { tabela: 't', linhas: [['2026-12-21', 1, 'IPTU', 1, 'Saúde', 2.1, M], ['2026-12-21', 1, 'IPTU', 2, 'Educação', 1.2, M]] }, { tabela: 'sumiu', linhas: [[1]] }],
  fila: [{ credor: 'ALFA', descricao: null, categoria: 'I - Fornecimento de Bens', vinculo: 'Educação', liquidado_em: '2026-12-10', pago_em: '2026-12-21', valor: '7.00', pago: '7.00', a_pagar: 0, entidade: M }, { credor: 'BETA', liquidado_em: '2026-12-21', pago_em: null, valor: 8, pago: 1, a_pagar: 7, entidade: M }],
  diario: [{ id: 1, d: '2026-12-23', titulo: 'DECRETO 1', u: 'x', dados: { t: 'orcamento', v: 100 } }, { id: 2, d: '2026-12-21', titulo: 'EXTRATO 2', u: 'x', dados: { t: 'contrato', empresa: 'ALFA', obj: 'Papel' } }] };
  const l = juntarUltimos(r, [EMP, TRI], '2026-12-23');
  assert.deepEqual(l.map((x) => [x.d.slice(8), x.tipo, x.nome, x.oque, x.v]), [['23', 'Mudança no orçamento', '', 'DECRETO 1', 100], ['22', 'Empenho', 'GAMA', 'Rua', 1], ['21', 'Empenho', 'BETA', 'Material', 9], ['21', 'Imposto ou taxa', '', 'IPTU', 3.3], ['21', 'Pagamento', 'ALFA', 'Fornecimento de Bens, com dinheiro de: Educação', 7], ['21', 'Conta a pagar', 'BETA', '', 8], ['21', 'Contrato', 'ALFA', 'EXTRATO 2. Papel', null], ['21', 'Empenho', 'ALFA', 'Papel', 5]]);
  assert.deepEqual(juntarUltimos(null, [], '2026-12-23'), []);
});
test('só pede as planilhas com dia, e a do ano anterior só no começo do ano', () => {
  const v = { ...EMP, id: 'v', ano: 2025 }, sem = { id: 's', consulta: 'obras', ano: 2026, colunas: c('Entidade') };
  assert.deepEqual(tabelasComDia([EMP, v, TRI, sem], '2026-12-23').map((t) => t.id), ['e', 't']); assert.deepEqual(tabelasComDia([EMP, v], '2026-01-05').map((t) => t.id), ['e', 'v']); assert.deepEqual(tabelasComDia([v], '2026-12-23').map((t) => t.id), ['v']);
  assert.ok(!('compras' in COM_DIA)); // o portal não diz o dia da compra
});
test('banco: a janela conta do último lançamento do portal, sem datas futuras, só para o Administrador', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', 'fiscaliza_ultimos', '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_ultimos', '-c', 'create database fiscaliza_ultimos']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-lancamentos', 'transparencia-visao', 'transparencia-busca-vigilancia', 'transparencia-ficha', 'transparencia-ultimos', 'transparencia-ultimos'].map((x) => 'supabase/' + x)]) psql(['-d', 'fiscaliza_ultimos', '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`), dia = (n) => sql(`select public.transp_hoje() - ${n}`);
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2026, '', '[{"t":"Entidade"},{"t":"Emissão"}]')`); como(1, `select public.transp_tabela_gravar('${id}', 0, '[["novo","${dia(10)}"],["velho","${dia(40)}"],["futuro","${dia(-30)}"],["sem dia",null]]')`); como(1, `select public.transp_tabela_publicar('${id}', 4)`);
  const env = como(1, "select public.transp_comecar('ordem', 'M', 2026, '', '')"); como(1, `select public.transp_gravar('${env}', '[{"n":1,"credor":"ALFA","empenho":"1","pago":4,"pago_em":"${dia(12)}","liquidado_em":"${dia(30)}"},{"n":2,"credor":"BETA","empenho":"2","pago":4,"pago_em":"${dia(17)}","liquidado_em":"${dia(18)}"}]')`); como(1, `select public.transp_publicar('${env}', 2)`);
  sql(`insert into public.dom_publicacoes (id, titulo, categoria, data, entidade, texto) values (1, 'D1', 'Decretos', '${dia(1)}', 'P', 'x'), (2, 'D2', 'Decretos', '${dia(1)}', 'P', 'x'); insert into public.dom_dados (id, v, dados, saude, falhou, tentativas) values (1, 1, '{"t":"orcamento","v":3,"partes":[1]}', false, false, 0), (2, 1, null, false, false, 0)`);
  const ver = (u) => como(u, `select public.transp_ultimos('[{"tabela":"${id}","c":1}]', 7)`), r = JSON.parse(ver(1));
  assert.equal(r.portal, dia(10)); assert.equal(r.desde, dia(16)); assert.deepEqual(r.tabelas[0].linhas.map((x) => x[0]), ['novo']); assert.deepEqual(r.fila.map((x) => x.credor), ['ALFA']); assert.deepEqual(r.diario.map((x) => [x.titulo, x.dados]), [['D1', { t: 'orcamento', v: 3 }]]); assert.equal(ver(2), '');
});
