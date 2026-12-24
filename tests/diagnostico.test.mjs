/* Transparência: a aba "Diagnóstico" (problemas, sugestões e a fila fora da ordem). Dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { problemas, frase, iptuDoAno, iptuDoPortal, emprestimosNovos, parcelasEObras, pesoDaDivida, mesesParaZerar, extenso } from '../public/app/diagnostico-regras.js';

const RUIM = { hoje: '2026-12-24', caixas: [{ ano: 2024, saldo: -2e6 }, { ano: 2025, saldo: -9.5e6 }], iptu: [{ ano: 2023, previsto: 10e6, v: 4e6 }, { ano: 2024, previsto: 12e6, v: 5e6 }, { ano: 2025, previsto: 14e6, v: 6e6 }, { ano: 2026, previsto: 15e6, v: 6e6, ate: '2026-12-21' }],
  vencido: 6e6, mais90: 4e6, atraso: 706, gastos: [{ ano: 2025, bimestre: 6, parcelas: 3e6, obras: 8e6 }, { ano: 2026, bimestre: 5, parcelas: 5e6, obras: 2e6 }], novos: { ano: 2026, previsto: 5e6, v: 1e6 }, fora: { desde: '2026-10-01', ate: '2026-12-22', n: 1000, fora: 250 } };
const ids = (d) => problemas(d).map((x) => x.id + ' ' + x.nivel), um = (d, id) => problemas(d).find((x) => x.id === id);

test('os graves vêm primeiro, e cada problema traz texto e sugestão', () => {
  assert.deepEqual(ids(RUIM), ['caixa grave', 'iptu grave', 'vencidas grave', 'emprestimos atencao', 'fila atencao']);
  for (const x of problemas(RUIM)) { assert.ok(x.titulo && x.texto && x.sugestao, x.id); assert.doesNotMatch(x.titulo + x.texto + x.sugestao + x.efeito, /NaN|undefined|null|[—→]/, x.id); }
  assert.match(um(RUIM, 'caixa').texto, /fim de 2025.*Em 2024, faltava R\$ 2 milhões.*Tribunal de Contas/); assert.match(um(RUIM, 'iptu').texto, /R\$ 15 milhões de IPTU, e entraram R\$ 6 milhões até 21\/12.*desde 2023, entra menos da metade/);
  assert.match(um(RUIM, 'vencidas').efeito, /R\$ 1,5 milhão por mês, levaria 4 meses/); assert.match(um(RUIM, 'emprestimos').texto, /de janeiro a outubro de 2026.*Em 2025 era o contrário/); assert.equal(um(RUIM, 'fila').destaque, '1 em cada 4');
});
test('o problema some quando o número melhora ou quando a fonte não respondeu', () => {
  assert.deepEqual(ids({ hoje: '2026-12-24' }), []);
  assert.deepEqual(ids({ hoje: '2026-12-24', caixas: [{ ano: 2025, saldo: 1 }], iptu: [{ ano: 2025, previsto: 10, v: 9 }], vencido: 0, gastos: [{ ano: 2025, bimestre: 6, parcelas: 1, obras: 2 }], fora: { n: 100, fora: 9, desde: '2026-10-01' } }), []);
  assert.equal(um({ ...RUIM, caixas: [{ ano: 2024, saldo: -9e6 }, { ano: 2025, saldo: -1e6 }] }, 'caixa').nivel, 'atencao'); // ainda falta, mas melhorou
  assert.equal(um({ ...RUIM, mais90: 0 }, 'vencidas').nivel, 'atencao'); assert.doesNotMatch(um({ ...RUIM, caixas: [{ ano: 2026, saldo: -1e6 }] }, 'caixa').texto, /Tribunal/); // a notícia é das contas de 2025
});
test('IPTU: antes de novembro vale o último ano fechado, porque ainda há parcelas a vencer', () => {
  const cedo = um({ ...RUIM, hoje: '2026-06-10' }, 'iptu'); assert.equal(cedo.ano, 2025); assert.doesNotMatch(cedo.texto, /2026/); assert.equal(um(RUIM, 'iptu').ano, 2026);
  assert.doesNotMatch(um({ ...RUIM, iptu: [{ ano: 2024, previsto: 10, v: 8 }, { ano: 2025, previsto: 10, v: 7 }, { ano: 2023, previsto: 10, v: 7 }], hoje: '2026-03-01' }, 'iptu').texto, /metade/);
});
test('a frase do alto só diz o que os números mostram', () => {
  assert.equal(frase(problemas(RUIM), true).join(''), 'A Prefeitura arrecada mais do que no ano passado, mas gasta contando com dinheiro que não chega. O caixa ficou negativo, as contas atrasam e as parcelas dos empréstimos já passam do que vai para obras.');
  assert.equal(frase([{ id: 'vencidas' }], false).join(''), 'As contas atrasam.'); assert.equal(frase([{ id: 'iptu' }], false).join(''), 'A Prefeitura gasta contando com dinheiro que não chega.'); assert.match(frase([], true).join(''), /^Nenhum dos problemas/);
});
test('leitura das fontes: IPTU, empréstimos novos, parcelas e as outras cidades', () => {
  const x = (cod_conta, coluna, valor) => ({ cod_conta, coluna, valor }), I = 'IPTULiquidoExcetoTransferenciasEFUNDEB', L = 'DESPESAS LIQUIDADAS ATÉ O BIMESTRE (h)';
  assert.deepEqual(iptuDoAno(2025, [x(I, '<MR>', 1), x(I, 'TOTAL (ÚLTIMOS 12 MESES)', 40), x(I, 'PREVISÃO ATUALIZADA 2025', 100)]), { ano: 2025, previsto: 100, v: 40 }); assert.equal(iptuDoAno(2025, []), null);
  const D = 'Imposto sobre a Propriedade Predial e Territorial Urbana', rec = [{ ano: 2026, conta: '4111250010', desc: D + ' - Principal', previsto: 100, v: 50, dia: '2026-12-01' }, { ano: 2026, conta: '4111250030', desc: D + ' - Dívida Ativa', previsto: 10, v: 5, dia: '2026-12-21' }, { ano: 2026, conta: '9111250010', desc: D + ' - Principal', previsto: -10, v: -3 }, { ano: 2026, conta: '42112010', desc: 'Operações de crédito', previsto: 54, v: 8 }, { ano: 2025, conta: '4111250010', desc: D, previsto: 1, v: 1 }];
  assert.deepEqual(iptuDoPortal(rec, 2026), { ano: 2026, previsto: 100, v: 52, ate: '2026-12-21' }); assert.equal(iptuDoPortal(rec, 2027), null); assert.deepEqual(emprestimosNovos(rec, 2026), { ano: 2026, previsto: 54, v: 8 });
  assert.deepEqual(parcelasEObras({ ano: 2026, bimestre: 5, gastos: [{ nome: 'Juros da dívida', v: 3 }, { nome: 'Pagamento da dívida', v: 2 }, { nome: 'Obras e equipamentos', v: 4 }] }), { ano: 2026, bimestre: 5, parcelas: 5, obras: 4 });
  assert.equal(pesoDaDivida(1, 'X', [x('TotalDespesas', L, 200), x('JurosEEncargosDaDivida', L, 6), x('AmortizacaoDaDivida', L, 4)]).pc, 5); assert.equal(pesoDaDivida(1, 'X', []), null);
  assert.deepEqual([34478088, 1500000, 1000000, 999900, 500000, 1950000, 0].map(extenso), ['R$ 34,5 milhões', 'R$ 1,5 milhão', 'R$ 1 milhão', 'R$ 1 milhão', 'R$ 500 mil', 'R$ 2 milhões', 'R$ 0']); assert.deepEqual([mesesParaZerar(27.2e6, 1.5e6), mesesParaZerar(3, 3), mesesParaZerar(0, 1), mesesParaZerar(1, 0)], [19, 1, 0, 0]);
});
test('banco: conta mais antiga aberta do mesmo órgão, tipo e fonte, só para o Administrador', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), sql = (t) => psql(['-d', 'fiscaliza_diagnostico', '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_diagnostico', '-c', 'create database fiscaliza_diagnostico']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-diagnostico', 'transparencia-diagnostico'].map((x) => 'supabase/' + x)]) psql(['-d', 'fiscaliza_diagnostico', '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`), dia = (n) => sql(`select public.transp_hoje() - ${n}`), env = como(1, "select public.transp_comecar('ordem', 'M', 2026, 'I - Bens', '')");
  const itens = [['ESPERA', 'Educação', 100, null, 9], ['FUROU', 'Educação', 20, 5, 0], ['QUASE', 'Educação', 75, 6, 0], ['OUTRA FONTE', 'Saúde', 20, 7, 0], ['ANTIGO', 'Educação', 300, 200, 0]].map(([credor, vinculo, liq, pago, aberto], i) => ({ n: i + 1, credor, vinculo, empenho: String(i), liquidado_em: dia(liq), vence_em: dia(liq), pago: pago == null ? 0 : 10, pago_em: pago == null ? null : dia(pago), a_pagar: aberto }));
  como(1, `select public.transp_gravar('${env}', '${JSON.stringify(itens)}')`); como(1, `select public.transp_publicar('${env}', 5)`);
  const r = JSON.parse(como(1, 'select public.transp_fora_da_ordem()')); assert.deepEqual([r.n, r.fora, Number(r.v), r.ate, r.desde.slice(8)], [3, 1, 10, dia(5), '01']); assert.deepEqual([r.linhas[0][0], r.linhas[0][8], r.linhas[0][9]], ['FUROU', 'ESPERA', dia(100)]); assert.equal(como(2, 'select public.transp_fora_da_ordem()'), '');
});
