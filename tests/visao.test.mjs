/* As cinco abas da Transparência: o dinheiro contado uma vez só, os prazos e os nomes. Dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { juntarTudo, resumir, maisRapidas, esperando, grupoDoGasto, gastoInterno, credorInterno, origemDaReceita, orgaoBonito, emFila } from '../public/app/visao-regras.js';
import { dividaLonga, caixaDosImpostos } from '../public/app/siconfi-regras.js';
import { regraDe, REGRAS } from '../public/app/origens-regras.js';

const M = 'MUNICIPIO DE INDAIAL', S = 'FUNDO MUNICIPAL DE SAÚDE', PREV = 'INDAPREV - INST.APOS.PENS.SERV.PUBL.INDL.';
const rec = (ano, conta, v, entidade = M) => ({ ano, entidade, conta, desc: 'x', previsto: v * 2, v });
const dados = () => juntarTudo({
  receitas: [rec(2026, '4111250', 100), rec(2026, '4171151', 50), rec(2026, '9171151', -10), rec(2026, '4721501', 30, PREV), rec(2025, '4111250', 90)],
  credores: [{ ano: 2026, l: [[[M, 'ALFA LTDA'], 2, ['80', '70', '40']], [[S, 'Alfa Ltda'], 1, [10, 10, 10]], [[M, M], 5, [60, 60, 55]], [[M, PREV], 1, [30, 30, 25]]] }, { ano: 2025, l: [[[M, 'ALFA LTDA'], 1, [20, 20, 12]]] }],
  despesas: [{ ano: 2026, l: [[[M, 'Material de expediente'], 2, [80, 70, 40]], [[S, 'Material de expediente'], 1, [10, 10, 10]], [[M, 'Vencimentos e salários'], 5, [60, 60, 55]], [[M, 'Contribuição patronal para RPPS - Prefeitura'], 1, [30, 30, 25]]] }, { ano: 2025, l: [[[M, 'Material de expediente'], 1, [20, 20, 12]]] }],
  restos: [{ ano: 2026, l: [[[M, 'ALFA LTDA - MATRIZ'], 1, [3, 5]], [[M, PREV], 1, [7, 9]]] }],
  filas: { hoje: '2026-12-23', anos: [[2026, 9, 20]], abertos: [['ALFA', 'ALFA LTDA', M, 2, 35, 1, 5, '2026-12-03'], ['12345678000199', 'BETA ME', M, 1, 4, 1, 4, '2026-11-23']], pagos: [['ALFA', 'ALFA LTDA', M, 2026, 4, 20000, 4, 8, '2026-12-01'], ['BETA', 'BETA ME', M, 2026, 1, 50000, 1, 0, '2026-12-01']] },
});
test('visão geral: entrou, saiu e falta pagar sem contar nada duas vezes', () => {
  const r = resumir(dados(), { ano: 2026 });
  assert.equal(r.entrou, 140); assert.equal(r.internoEntrou, 30); // o que o INDAPREV recebe da Prefeitura não é dinheiro novo
  assert.equal(r.saiuDoAno, 105); assert.equal(r.saiuDeAntes, 3); assert.equal(r.internoSaiu, 25);
  assert.equal(r.falta, 40); assert.equal(r.faltaDoAno, 35); assert.equal(r.faltaDeAntes, 5); // o empenho de 2025 em aberto já está nos restos
  assert.equal(r.vencido, 9); assert.equal(r.credoresVencidos, 2); assert.equal(r.maisAntigo, 30);
  assert.deepEqual(r.entradas.map((x) => [x.nome, x.v]), [['Impostos e taxas', 100], ['União', 40]]);
});
test('visão geral: com um órgão escolhido, o que ele paga a outro conta; outro ano muda o pago, não a dívida', () => {
  assert.equal(resumir(dados(), { ano: 2026, entidade: M }).saiu, 130); assert.equal(resumir(dados(), { ano: 2026, entidade: S }).saiu, 10);
  const r = resumir(dados(), { ano: 2025 }); assert.equal(r.saiu, 12); assert.ok(r.semRestos); assert.equal(r.falta, 40);
});
test('empresas: nomes diferentes viram uma só, a fila não soma de novo, a folha fica de fora', () => {
  const r = resumir(dados(), { ano: 2026 }), a = r.empresas.find((x) => x.chave === 'ALFA'); assert.equal(r.empresas.length, 2);
  assert.equal(a.recebeu, 53); assert.equal(a.falta, 35); assert.equal(a.naFila, 35); assert.deepEqual(a.porAno, [[2025, 12], [2026, 53]]); assert.equal(a.dias, 2);
  assert.deepEqual(maisRapidas(r.empresas).map((x) => x.nome), ['ALFA LTDA']); // a Beta teve um pagamento só
  assert.deepEqual(esperando(r.empresas).map((x) => [x.chave, x.atraso]), [['BETA', 30], ['ALFA', 20]]);
});
test('visão geral: grupos de gasto, origem da receita e nomes dos órgãos', () => {
  for (const [d, g] of [['Auxílio-alimentação', 'Salários e benefícios'], ['Gêneros de alimentação', 'Alimentação'], ['Juros da dívida contratual', 'Empréstimos: parcelas e juros'], ['Locação de imóveis', 'Aluguéis'], ['Locação de software', 'Informática'], ['Locação de mão de obra', 'Outros serviços'], ['Obras contratadas', 'Obras, ruas e prédios'], ['Combustíveis e lubrificantes automotivos', 'Veículos, combustível e transporte'], ['Medicamentos para uso domiciliar', 'Atendimento de saúde e remédios'], ['Material de expediente', 'Materiais e equipamentos'], ['Taxas', 'Outros']]) assert.equal(grupoDoGasto(d), g, d);
  assert.ok(gastoInterno('Aporte para cobertura do déficit atuarial do RPPS')); assert.ok(!gastoInterno('FGTS')); assert.ok(credorInterno('FUNDO MUNICIPAL DE SAÚDE')); assert.ok(!credorInterno('FUNDIÇÃO ALFA LTDA'));
  assert.deepEqual(['4111250', '4171151', '4172150', '9172150', '4175150', '4721501', '4211100'].map(origemDaReceita), ['Impostos e taxas', 'União', 'Estado', 'Estado', 'Fundeb', 'Entre órgãos do município', 'Empréstimos']);
  assert.equal(orgaoBonito(M), 'Prefeitura'); assert.equal(orgaoBonito('OUTRO'), 'OUTRO');
});
test('dívidas: o reservado e não entregue fica fora do que falta pagar', () => {
  const r = resumir(dados(), { ano: 2025 }); assert.deepEqual(r.reservas, [{ d: 'Material de expediente', entidade: M, empenhado: 80, entregue: 70, v: 10 }]); assert.equal(r.falta, 40);
});
test('dívidas: empréstimos, aposentadorias e dinheiro de impostos dos relatórios do Tesouro', () => {
  const x = (cod_conta, coluna, valor, conta = '') => ({ cod_conta, coluna, valor, conta }), AT = 'RGF2DividaConsolidadaPrevidenciariaPassivoAtuarial';
  assert.deepEqual(dividaLonga(2026, [x('DividaConsolidada', 'SALDO DO EXERCÍCIO ANTERIOR', 9), x('DividaConsolidada', 'Até o 1º Quadrimestre', 8), x('DividaConsolidada', 'Até o 2º Quadrimestre', 7), x(AT, 'Até o 2º Quadrimestre', 50)]), { ano: 2026, quadrimestre: 2, divida: 7, previdencia: 50 }); assert.equal(dividaLonga(2026, []), null);
  const i = 'Recursos Não Vinculados de Impostos ', c = caixaDosImpostos(2025, [x('DisponibilidadeDeCaixaBruta', 'a', 10, i), x('RestosAPagarLiquidadosENaoPagosDoExercicio', 'c', 30, i), x('DisponibilidadeDeCaixaLiquidaAposRP', 'i', -20, i), x('DisponibilidadeDeCaixaLiquidaAposRP', 'i', 99, 'TOTAL DOS RECURSOS NÃO VINCULADOS (I)')]);
  assert.equal(c.saldo, -20); assert.equal(c.partes.reduce((s, y) => s + y[1], 0), c.saldo); assert.equal(caixaDosImpostos(2021, [x('DisponibilidadeDeCaixaLiquidaAposRP', 'i', 5, 'TOTAL DOS RECURSOS NÃO VINCULADOS (I)')]), null);
});
test('as seis abas têm a sua origem no balão, e nenhuma parte sumiu do "Mais"', () => {
  const s = readFileSync(new URL('../public/app/transparencia.js', import.meta.url), 'utf8'), abas = [...s.slice(s.indexOf('const ABAS'), s.indexOf('/* O resto')).matchAll(/\['[a-z]+', '([^']+)'\]/g)].map((x) => x[1]);
  assert.deepEqual(abas, ['Visão geral', 'Diagnóstico', 'Entradas', 'Saídas', 'Dívidas', 'Empresas']);
  for (const p of abas) assert.notEqual(regraDe('transparencia', p, [{ e: (x) => x.split(',').includes('.vs-tr'), titulo: () => '', coluna: () => '', texto: () => '' }]).regra.n, REGRAS.transparencia.at(-1).n, p);
  for (const m of s.slice(s.indexOf('const GRUPOS'), s.indexOf('const PARTES')).matchAll(/\['([a-z]+)', '[^']+', \d+/g)) assert.ok(new RegExp(`[ {]${m[1]}: \\(\\) =>`).test(s), m[1]);
});
test('fila de pedidos: no máximo dois de cada vez, e um erro não prende os outros', async () => {
  const naVez = emFila(2); let juntos = 0, maior = 0;
  const pedido = (i) => naVez(async () => { maior = Math.max(maior, ++juntos); await new Promise((r) => setTimeout(r, 5)); juntos--; if (i === 1) throw new Error('caiu'); return i; });
  const r = await Promise.allSettled([0, 1, 2, 3, 4].map(pedido)); assert.equal(maior, 2); assert.deepEqual(r.map((x) => x.value ?? x.reason.message), [0, 'caiu', 2, 3, 4]);
});
test('banco: as somas por empresa, só para o Administrador e sem as linhas quebradas', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', 'fiscaliza_visao', '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_visao', '-c', 'create database fiscaliza_visao']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-lancamentos', 'transparencia-visao', 'transparencia-visao'].map((x) => 'supabase/' + x)]) psql(['-d', 'fiscaliza_visao', '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`);
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2026, '', '[{"t":"Entidade"},{"t":"Credor"},{"t":"Empenho"},{"t":"Valor"},{"t":"Pago"}]')`);
  como(1, `select public.transp_tabela_gravar('${id}', 0, '[["M","ALFA","1 / 2026",10,"4.50"],["M","ALFA","36 - 0 / 2026",5,1],["S","ALFA","1039-1/2026",2,2],["lixo da linha","de cima","sobra",9,9]]')`); como(1, `select public.transp_tabela_publicar('${id}', 4)`);
  const somas = (u) => como(u, `select public.transp_somas('${id}', '{0,1}', '{3,4}', 2)`); assert.deepEqual(JSON.parse(somas(1)).sort(), [[['M', 'ALFA'], 2, [15, 5.5, 0]], [['S', 'ALFA'], 1, [2, 2, 0]]]); assert.equal(somas(2), '');
  const env = como(1, "select public.transp_comecar('ordem', 'M', 2026, '', '')"); como(1, `select public.transp_gravar('${env}', '[{"n":1,"credor":"ALFA","empenho":"1","a_pagar":10,"vence_em":"2020-01-01"},{"n":2,"credor":"BETA","empenho":"2","pago":4,"pago_em":"2026-02-03","liquidado_em":"2026-02-01"}]')`); como(1, `select public.transp_publicar('${env}', 2)`);
  const f = JSON.parse(como(1, 'select public.transp_filas()')); assert.deepEqual(f.abertos.map((x) => [x[0], x[4], x[6], x[7]]), [['ALFA', 10, 10, '2020-01-01']]); assert.deepEqual(f.pagos.map((x) => [x[0], x[3], x[5], x[7]]), [['BETA', 2026, 4, 2]]); assert.deepEqual(f.anos.map((x) => [x[0], Number(x[1])]), [[2026, 2]]); assert.equal(como(2, 'select public.transp_filas()'), '');
});
