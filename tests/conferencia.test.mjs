/* Conferência entre o Diário e o portal, caminho do dinheiro, contas das partes novas e os números provisórios. Dados inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { consertar, mesmoNome, textoParecido, conferirContratos, caminhos, colunasDoCaminho, tributo, parteDoTributo, porTributo, ritmo, grupoDaReceita, situacaoDaObra, lerLinhas, juntar } from '../public/app/conferencia-regras.js';
import { REGRAS, regraDe } from '../public/app/origens-regras.js';

const PASTA = new URL('../public/app/', import.meta.url), fontes = readdirSync(PASTA).filter((f) => /^transparencia.*\.js$/.test(f)).map((f) => [f, readFileSync(new URL(f, PASTA), 'utf8')]);

test('conferência: conserta os nomes que o portal escreve errado e tira o CPF do fim', () => {
  assert.equal(consertar('CONSTRUçõES IMOBILIáRIAS LTDA'), 'CONSTRUÇÕES IMOBILIÁRIAS LTDA');
  assert.equal(consertar('PÃO E SÃO LTDA'), 'PÃO E SÃO LTDA');
  assert.ok(!/\d{11}/.test(consertar('FULANO INVENTADO 12345678901')));
  assert.ok(mesmoNome('ALFA CONSTRUÇÕES LTDA', 'Alfa Construcoes Ltda.')); assert.ok(!mesmoNome('ALFA LTDA', 'BETA LTDA'));
  assert.ok(textoParecido('Aquisição de mesas e cadeiras novas para as escolas municipais', 'mesas e cadeiras para escolas municipais') >= 0.5);
});
const pub = (id, numero, empresa, data, mais) => ({ id, tipo: 'Contrato', numero, empresa, data, assinado: data, objeto: 'Compra de mesas e cadeiras para as escolas', titulo: 'Extrato ' + numero, ...mais });
const port = (id, numero, empresa, data, valor, mais) => ({ id, tipo: 'Contrato', numero, empresa, data, valor, objeto: 'Mesas e cadeiras para as escolas', ...mais });
test('conferência: cada contrato fica em uma situação só, com os dois lados da diferença', () => {
  const r = conferirContratos({ hoje: '2026-12-23', portalEm: '2026-12-21', pncp: [{ numero: '4/2026', empresa: 'DELTA LTDA', valor: 90 }],
    diario: [pub(1, '1/2026', 'ALFA LTDA', '2026-10-01'), pub(2, '2/2026', 'BETA LTDA', '2026-10-01', { valor: 100 }), pub(3, '3/2026', 'GAMA LTDA', '2026-10-05'), pub(5, '5/2026', 'GAMA LTDA', '2026-12-18'), pub(4, '4/2026', 'DELTA LTDA', '2026-10-01'), { ...pub(9, '9/2026', 'ALFA LTDA', '2026-10-01'), tipo: 'Registro de preços' }],
    portal: [port('a', '0001/2026', 'Alfa Ltda', '2026-10-03', 50), port('b', '2/2026', 'BETA LTDA', '2026-10-01', 130), port('c', '4/2026', 'DELTA LTDA', '2026-10-01', 95), port('d', '7/2026', 'ZETA LTDA', '2026-11-01', 10), port('e', '0/2026', 'VELHA LTDA', '2026-01-01', 10)] });
  const s = Object.fromEntries(r.itens.map((x) => [x.numero.replace(/^0+(?=\d)/, ''), x]));
  assert.equal(s['1/2026'].situacao, 'confirmado'); assert.equal(s['3/2026'].situacao, 'faltou'); assert.equal(s['5/2026'].situacao, 'aguardando'); assert.equal(s['7/2026'].situacao, 'portal');
  assert.deepEqual(s['2/2026'].difere.map((x) => [x.campo, x.diario, x.portal, x.dif]), [['Valor', 100, 130, 30]]);
  assert.deepEqual(s['4/2026'].difere.map((x) => [x.campo, x.fonte, x.dif]), [['Valor no PNCP', 'PNCP', 5]]);
  assert.equal(r.atas, 1); assert.equal(r.antes, 1); assert.equal(Object.values(r.contas).reduce((a, b) => a + b), r.itens.length);
});
test('conferência: portal buscado antes dos 30 dias não acusa falta', () => {
  assert.equal(conferirContratos({ hoje: '2026-12-23', portalEm: '2026-10-10', diario: [pub(3, '3/2026', 'GAMA LTDA', '2026-10-05')], portal: [] }).itens[0].situacao, 'aguardando');
});
test('caminho do dinheiro: a licitação do Diário encontra os empenhos do portal, e o pago a mais aparece', () => {
  const g = (o) => ({ entidade: 'MUNICIPIO DE INDAIAL', credor: 'ALFA LTDA', num: '10', ano: '2026', modalidade: 'Pregão Eletrônico', contrato: null, n: 1, empenhado: 100, liquidado: 100, pago: 100, de: '2026-05-01', ate: '2026-06-01', ...o });
  const lic = { mod: 'Pregão Eletrônico', num: '010/2026', org: '', obj: 'Mesas', situacao: 'Com resultado', venc: [{ n: 'ALFA LTDA', v: 150 }], passos: [{ d: '2026-04-01', fase: 'resultado', titulo: 'x', u: '' }] };
  const l = caminhos({ licitacoes: [lic], grupos: [g(), g({ pago: 80, ano: '2026' }), g({ num: null, modalidade: '', contrato: '33/2026', credor: 'BETA LTDA' })], contratos: [] });
  const c = l.find((x) => x.licitacao); assert.equal(c.homologado, 150); assert.equal(c.pago, 180); assert.equal(c.empresas[0].passou, 30); assert.ok(c.passou);
  assert.ok(l.some((x) => x.semLicitacao && x.titulo === 'Contrato 33/2026'));
  assert.equal(colunasDoCaminho([{ t: 'Credor' }]), null);
});
test('impostos, receitas e obras: nome curto, ritmo do ano e situação', () => {
  const iptu = 'Imposto sobre a Propriedade Predial e Territorial Urbana - Dívida Ativa'; assert.equal(tributo(iptu), 'IPTU'); assert.equal(parteDoTributo(iptu), 'Dívida ativa'); assert.equal(tributo('Taxa de Vigilância Sanitária'), 'Taxa da Vigilância Sanitária');
  const p = porTributo([[iptu, '2026-01', 2, 10], [iptu, '2026-02', 1, 5.5]]); assert.equal(p[0].v, 15.5); assert.deepEqual(p[0].meses, { '01': 10, '02': 5.5 });
  assert.deepEqual(ritmo({ previsto: 200, entrou: 80, antesAte: 50, antesAno: 100, ate: '06-30' }), { esperado: 100, pc: 80, situacao: 'abaixo' });
  assert.equal(grupoDaReceita('4111250020000000000'), 'Impostos e taxas'); assert.equal(grupoDaReceita('4171151000000000000'), 'Repasses da União, do Estado e outros');
  const o = (situacao, fim, pc = 10) => situacaoDaObra({ situacao, fim, pc }, '2026-12-23'); assert.deepEqual([o('Em andamento', '2026-01-01'), o('Em andamento', '2027-01-01'), o('Paralisada', '2027-01-01'), o('Concluída', '2026-01-01'), o('Cadastro Indevido')], ['atrasada', 'andando', 'parada', 'pronta', 'engano']);
  assert.equal(lerLinhas({ colunas: [{ t: 'Valor Empenho' }], linhas: [['1898.05']] }, { v: /^valor empenho/ })[0].v, 1898.05);
  assert.deepEqual(juntar([{ a: 'x', v: 1 }, { a: 'x', v: 2 }], (z) => z.a, 'v').map((z) => [z.nome, z.v, z.n]), [['x', 3, 2]]);
});
test('números provisórios: todo quadro e todo grupo de cartões da aba tem o seu, sem repetir', () => {
  const vistos = new Map();
  for (const [f, s] of fontes) {
    // As seis abas do alto (transparencia-visao.js, transparencia-diagnostico.js e transparencia-ultimos.js) e a página de uma empresa ficam sem número.
    for (const m of s.matchAll(/<\$\{(Quadro|Cartoes)\}([^]*?)(?=titulo=|itens=)(titulo=(?:"[^"]*"|\$\{[^}]*\})|itens=)/g)) { const num = /num=\$\{(\d+)\}/.exec(m[2])?.[1]; if (!num) continue; const nome = m[1] === 'Quadro' ? m[3] : f + m.index; vistos.set(num, [...(vistos.get(num) || []), nome]); }
    if (!/pecas|visao|diagnostico|ultimos/.test(f)) for (const m of s.matchAll(/<\$\{Quadro\} (?![^>]*?num=)[^>]*titulo="([^"]+)"/g)) assert.ok(['Recebido por ano', 'Gráfico'].includes(m[1]), `${f}: "${m[1]}" sem número`);
  }
  assert.ok(vistos.size > 100, String(vistos.size));
  // O mesmo número só se repete em versões do mesmo quadro: carregando, com erro ou sem a planilha.
  const iguais = { 407: 1, 408: 1, 1602: 3, 1702: 1, 2002: 1 }; for (const [k, l] of vistos) assert.ok(new Set(l).size <= (iguais[k] || 1) + (iguais[k] ? 1 : 0), `${k}: ${l}`);
});
test('origens: cada parte da Transparência tem a sua fonte', () => {
  const nome = (parte, titulo = '') => regraDe('transparencia', parte, [{ e: (s) => s.split(',').includes('.vs-fato'), titulo: () => titulo, coluna: () => '', texto: () => '' }, { e: (s) => s.split(',').includes('.vs-tr'), titulo: () => '', coluna: () => '', texto: () => '' }]).regra.n;
  const s = fontes.find(([f]) => f === 'transparencia.js')[1], bloco = s.slice(s.indexOf('const GRUPOS'), s.indexOf('const PARTES')), partes = [...bloco.matchAll(/\['[a-z]+', '([^']+)', (\d+)/g)].map((m) => m[1]); assert.equal(partes.length, 25);
  for (const p of partes) if (!/^(A receber|Pagamentos)$/.test(p)) assert.notEqual(nome(p), REGRAS.transparencia.at(-1).n, p);
  assert.equal(nome('Emendas e convênios'), 'Emendas e convênios no portal'); assert.equal(nome('Repasses', 'Emendas de deputados'), 'Emendas e convênios');
});
test('banco: os lançamentos por trás de cada número, só para o Administrador', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), psql = (a) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const sql = (t) => psql(['-d', 'fiscaliza_conf', '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_conf', '-c', 'create database fiscaliza_conf']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'diario-municipal', 'diario-municipal-dias', 'transparencia', 'transparencia-consultas', 'diario-dados', 'transparencia-so-administrador', 'transparencia-anos', 'transparencia-lancamentos', 'transparencia-lancamentos'].map((x) => 'supabase/' + x)]) psql(['-d', 'fiscaliza_conf', '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'); update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`);
  const id = como(1, `select public.transp_tabela_comecar('empenho-emitido', 'TODAS AS ENTIDADES', 2026, '', '[{"t":"Entidade"},{"t":"Credor"},{"t":"Data"},{"t":"Valor"},{"t":"Histórico"},{"t":"Lic"},{"t":"LicAno"},{"t":"Mod"}]')`);
  como(1, `select public.transp_tabela_gravar('${id}', 0, '[["M","ALFA LTDA","2026-01-02",10,"contrato nº 12/2026","","",""],["M","Alfa","2026-03-05",5,"x","7","2026","Pregão"],["S","BETA","2026-03-01","7.50","x","0","",""]]')`); como(1, `select public.transp_tabela_publicar('${id}', 3)`);
  const linhas = (u, f) => como(u, `select public.transp_linhas('${id}', '${JSON.stringify(f)}', 3, 10, 0)`), r = (f) => { const x = JSON.parse(linhas(1, f)); return [x.n, Number(x.soma), x.linhas.length]; };
  assert.deepEqual(r([]), [3, 22.5, 3]); assert.deepEqual(r([{ c: 1, nome: ['ALFA'] }]), [2, 15, 2]); assert.deepEqual(r([{ c: 2, comeca: '2026-03' }, { c: 0, v: ['S'] }]), [1, 7.5, 1]); assert.deepEqual(r([{ c: 2, ate: '02-28' }]), [1, 10, 1]); assert.deepEqual(r([{ c: 3, min: 7 }]), [2, 17.5, 2]);
  assert.equal(linhas(2, []), '');
  assert.deepEqual(JSON.parse(como(1, `select public.transp_mensal('${id}', 0, 2, 3)`)).map((x) => [x[0], x[1], Number(x[3])]), [['M', '2026-01', 10], ['M', '2026-03', 5], ['S', '2026-03', 7.5]]);
  const cam = `select public.transp_caminho('${id}', '{"entidade":0,"credor":1,"historico":4,"licitacao":5,"licitacao_ano":6,"modalidade":7,"data":2,"empenhado":3,"liquidado":3,"pago":3}')`; assert.deepEqual(JSON.parse(como(1, cam)).map((x) => [x.num || x.contrato, Number(x.pago)]).sort(), [['12/2026', 10], ['7', 5]]);
  const env = como(1, "select public.transp_comecar('ordem', 'M', 2026, '', '')"); como(1, `select public.transp_gravar('${env}', '[{"n":1,"credor":"ALFA","empenho":"1","a_pagar":10,"vence_em":"2020-01-01"},{"n":2,"credor":"BETA","empenho":"2","pago":4,"pago_em":"2026-02-03","liquidado_em":"2026-02-01"}]')`); como(1, `select public.transp_publicar('${env}', 2)`);
  const lanc = (u, p) => como(u, `select public.transp_lancamentos('${JSON.stringify(p)}', 10, 0)`), v = (p) => { const x = JSON.parse(lanc(1, p)); return [x.n, Number(x.soma)]; };
  assert.deepEqual(v({ de: 'abertos', faixa: 'mais90' }), [1, 10]); assert.deepEqual(v({ de: 'abertos', faixa: 'vencer' }), [0, 0]); assert.deepEqual(v({ de: 'pagos', mes: '2026-02' }), [1, 4]);
  assert.equal(lanc(2, { de: 'pagos' }), ''); assert.equal(como(2, `select public.transp_mensal('${id}', 0, 2, 3)`), ''); assert.equal(como(2, cam), ''); assert.equal(como(2, "select public.transp_atos_pessoal('{}')"), ''); assert.equal(como(1, "select public.transp_atos_pessoal('{}')"), '[]');
});
