/* Transparência: a tela da Vigilância Sanitária e a busca em todos os arquivos. Dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { entradas, orcamento, compras, dinheiroDe, resumirVisa } from '../public/app/visa-regras.js';
import { termos, expressao } from '../public/app/busca-transp-regras.js';

const cols = (s) => s.split('|').map((t) => ({ t })), TAXA = 'Vigilância Sanitária - Municipal';
test('vigilância: o que entrou, sem a Epidemiológica, com a devolução descontada', () => {
  const e = entradas([{ colunas: cols('Entidade|Conta|Descrição da Conta|Vínculo|Descrição do Vínculo|Orçado|Valor no Período'), linhas: [
    ['M', '411', 'Taxa de Fiscalização de Vigilância Sanitária - Principal', 1, TAXA, 200, 100], ['M', '911', 'Taxa de Fiscalização de Vigilância Sanitária - Principal', 1, TAXA, 0, -5], ['M', '411', 'Taxa - Multa e Juros', 1, TAXA, 0, 7], ['M', '411', 'Taxa - Dívida Ativa - Multa e Juros', 1, TAXA, 0, 3],
    ['S', '413', 'Remuneração de Depósitos Bancários', 1, TAXA, 0, 1], ['S', '417', 'Vigilância em Saúde', 2, 'União - Pf/visa Sus', 40, 50], ['S', '417', 'Vigilância em Saúde', 3, 'VSE', 900, 900], ['S', '413', 'x', 4, 'EPI - Motos Vigilância Epidemiológica', 0, 80]] }]);
  assert.equal(e.v, 156); assert.equal(e.previsto, 240); assert.deepEqual(e.grupos.map((x) => [x.nome, x.v]), [['Taxa do ano', 95], ['Repasse do SUS', 50], ['Multas e juros', 7], ['Taxas atrasadas (dívida ativa)', 3], ['Rendimento do banco', 1]]);
});
test('vigilância: salários e compras do orçamento, e o que falta pagar', () => {
  const o = orcamento([{ colunas: cols('Descrição da Ação|Valor Orçado|Valor Empenhado - No Período|Valor Empenhado - Até o Período|Valor Liquidado - Até o Período|Valor Pago - No Período|Valor Pago - Até o Período'), linhas: [['Manutenção do RH - Folha de Pagamento - Vigilância Sanitária', 100, 9, 90, 90, 9, 80], ['Ações de Saúde - Vigilância Sanitária', 50, 9, 40, 30, 9, 10], ['Folha Pagamento - Vigilância Epidemiológica', 999, 9, 999, 999, 9, 999]] }]);
  assert.deepEqual([o.salarios.pago, o.salarios.falta, o.compras.orcado, o.compras.falta, o.total.pago], [80, 10, 50, 20, 90]);
});
test('vigilância: compras, com o empenho anulado de fora e o nome do dinheiro', () => {
  const t = { colunas: cols('Entidade|Credor - Nome/Razão|Empenho|Emissão|Descrição Despesa|Histórico/Objeto|Valor - Empenhado|Valor - Liquidado|Valor - Pago') };
  const l = compras(t, [[['S', 'ALFA', '1 / 2026', '2026-01-02', 'Veículos', 'carro', 100, 100, '1.20'], null], [['S', 'BETA', '2 / 2026', '2026-03-02', 'Locação de imóveis', 'sede', 10, 5, 5], TAXA], [['S', 'GAMA', '3 / 2026', '2026-02-02', 'x', 'anulado', 0, 0, 0], null]]);
  assert.deepEqual(l.map((x) => [x.credor, x.falta, x.dinheiro, x.tipo]), [['BETA', 0, 'Taxa', 'Aluguéis'], ['ALFA', 98.8, '', 'Veículos, combustível e transporte']]);
  assert.equal(dinheiroDe(`União - Pf/visa Sus - E.a e ${TAXA}`), 'Taxa e SUS'); assert.equal(dinheiroDe('VSE'), '');
});
test('vigilância: com que dinheiro foi pago, só da subfunção dela', () => {
  const g = (subfuncao, natureza_despesa, fonte_recursos, valor, conta_contabil = '622130400') => ({ subfuncao, natureza_despesa, fonte_recursos, valor, conta_contabil, natureza_conta: 'C' });
  const r = resumirVisa(2026, 10, [g('304', '31900000', '1501', 60), g('304', '31900000', '2501', 20), g('304', '31900000', '1500', 6), g('304', '33904600', '1500', 4), g('304', '33900000', '1600', 5), g('304', '44900000', '1501', 7, '622130300'), g('304', '33900000', '1501', 99, '622130100'), g('305', '31900000', '1500', 500), { conta_contabil: '621200000', natureza_receita: '1121', fonte_recursos: '1501', valor: 300, natureza_conta: 'C' }]);
  assert.deepEqual([r.salarios, r.compras, r.guardado, r.comum], [{ comum: 80, impostos: 10 }, { sus: 5, comum: 7 }, 20, 300]); assert.equal(resumirVisa(2026, 11, []), null);
});
test('busca: palavras sem acento, datas, números de empenho, valores e frases', () => {
  const acha = (busca, linha) => { const l = termos(busca); return l.length > 0 && l.every((r) => new RegExp(r, 'i').test(linha)); }, linha = '["FUNDO", "VEÍCULO ELÉTRICO (ZA)", "427 - 0 / 2026", "2026-02-03", 120000, 118560.5, "12345678000199"]';
  for (const b of ['veiculo eletrico', 'elétrico do veículo', '"veículo elétrico"', '427/2026', '03/02/2026', '120.000,00', '120.000', 'R$ 118.560,50', '12.345.678/0001-99', '(za)']) assert.ok(acha(b, linha), b);
  for (const b of ['27/2026', '20.000,00', '118.560,00', '"elétrico veículo"', '03/02/2025', 'onibus']) assert.ok(!acha(b, linha), b);
  assert.deepEqual(termos('de a'), []); assert.deepEqual(termos('  '), []); assert.equal(expressao('a+b').includes('\\+'), true);
});
test('banco: a busca e as compras da Vigilância, só para o Administrador', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), banco = 'fiscaliza_visa_' + Date.now(), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', banco, '-At', '-c', t]).trim();
  psql(['-c', `create database ${banco}`]);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-lancamentos', 'transparencia-visao', 'transparencia-busca-vigilancia', 'transparencia-busca-vigilancia'].map((x) => 'supabase/' + x)]) psql(['-d', banco, '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`), F = 'FUNDO MUNICIPAL DE SAÚDE';
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2026, '', '[{"t":"Entidade"},{"t":"Credor"},{"t":"Empenho"},{"t":"Histórico"},{"t":"Pago"}]')`);
  como(1, `select public.transp_tabela_gravar('${id}', 0, '${JSON.stringify([[F, 'ALFA', '1 / 2026', 'CARRO PARA A VIGILÂNCIA SANITÁRIA', 118560.5], [F, 'BETA', '2 - 0 / 2026', 'aluguel da sede', 5], ['MUNICIPIO', 'GAMA', '2 / 2026', 'exigência da vigilância sanitária', 5], [F, 'DELTA', '4 / 2026', 'seringas', 5]])}')`); como(1, `select public.transp_tabela_publicar('${id}', 4)`);
  const env = como(1, `select public.transp_comecar('ordem', '${F}', 2026, '', '')`); como(1, `select public.transp_gravar('${env}', '[{"n":1,"credor":"BETA","empenho":"2-3/2026","pago":5,"pago_em":"2026-02-03","vinculo":"${TAXA}"}]')`); como(1, `select public.transp_publicar('${env}', 1)`);
  const visa = (u) => como(u, `select public.transp_vigilancia('${id}', '{"entidade":0,"historico":3,"empenho":2}')`); assert.deepEqual(JSON.parse(visa(1)).map((x) => [x[0][1], x[1]]), [['ALFA', null], ['BETA', TAXA]]); assert.equal(visa(2), '');
  const busca = (u, t, mais = '') => como(u, `select public.transp_buscar(array[${termos(t).map((x) => `$q$${x}$q$`)}], 1${mais})`), r = (...x) => { const y = JSON.parse(busca(1, ...x)); return [y.tabelas.map((z) => [z.n, z.linhas.length]), y.fila.n]; };
  assert.deepEqual(r('vigilancia sanitaria'), [[[2, 1]], 1]); assert.deepEqual(r('118.560,50'), [[[1, 1]], 0]); assert.deepEqual(r('2/2026'), [[[2, 1]], 1]); assert.deepEqual(r('03/02/2026 beta'), [[], 1]); assert.deepEqual(r('vigilancia', ", 'fila'"), [[], 1]);
  assert.equal(busca(2, 'alfa'), '');
});
