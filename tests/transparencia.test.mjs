// Aba Transparência: leitura do arquivo do portal e, com Postgres local (PGTESTE="pasta porta"), o banco. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { lerPublicacoes, porEmpresa, pedidosContratos, pedidosLicitacoes, lerContrato, lerLicitacao, vencendo } from '../public/app/contratos-regras.js';
import { limites, mesAMes, ultimoQuadrimestre } from '../public/app/siconfi-regras.js';
import { GUIA, lerConsulta, sugerirGrafico, agrupar } from '../public/app/consultas-regras.js';
import { tabelaDoPdf, nomeIgual, lerCsv, linhasHtml, linhasOds, lerTabela, interpretar, acharColunas, tipoDasColunas, dinheiro, dia, soCnpj, semaforo, vencimentos, mesesDoAno } from '../public/app/transparencia-regras.js';
import { ultimoBimestre, endereco, resumir, mudou, mudouTexto } from '../public/app/siconfi-regras.js';
import { montarXLSX } from '../public/app/planilha.js';

const ORDEM = `Portal da Transparência;;;;
Posição;Credor;Empenho;Liquidação;Data de Liquidação;Data de Vencimento;Novo Vencimento;Data de Pagamento;Empenhado;Liquidado;Pago;Pagar;Descrição
1;"PADARIA ""EXEMPLO""; LTDA";120/2026;1;01/10/2026;31/10/2026;;;1.500,00;1.234,56;0,00;1.234,56;Pães
2;OBRAS TESTE SA;121/2026;2;02/10/2026;01/11/2026;15/11/2026;20/11/2026;900,00;900,00;900,00;0,00;Obra
Total;;;;;;;;;;;1.234,56;
;;;;
`;
const arq = (nome, dados) => new File([dados], nome);

test('Ordem Cronológica em CSV: títulos, aspas, vencimento novo, linha de total', () => {
  const r = interpretar(lerCsv(ORDEM));
  assert.equal(r.tipo, 'ordem'); assert.equal(r.itens.length, 2); assert.equal(r.ignoradas, 1); assert.equal(r.soma, 1234.56); assert.deepEqual(r.anos, [2026]); assert.equal(r.semCnpj, 2);
  assert.deepEqual(r.itens[0], { n: 1, empenho: '120/2026', liquidacao: '1', descricao: 'Pães', credor: 'PADARIA "EXEMPLO"; LTDA', liquidado_em: '2026-10-01', vence_em: '2026-10-31', valor: 1234.56, pago: 0, a_pagar: 1234.56 });
  assert.equal(r.itens[1].vence_em, '2026-11-15'); assert.equal(r.itens[1].pago_em, '2026-11-20');
});
test('Siconfi: bimestre, resumo do relatório e divisão que precisa somar o total', () => {
  assert.deepEqual(ultimoBimestre('2026-12-22'), { ano: 2026, bimestre: 5 }); assert.deepEqual(ultimoBimestre('2027-02-28'), { ano: 2026, bimestre: 6 }); assert.deepEqual(ultimoBimestre('2027-03-01'), { ano: 2027, bimestre: 1 });
  assert.match(endereco(2026, 5, '01'), /no_anexo=RREO-Anexo%2001&co_esfera=M&id_ente=4207502$/);
  const r = 'Até o Bimestre (c)', l = 'DESPESAS LIQUIDADAS ATÉ O BIMESTRE (h)', d = 'DESPESAS LIQUIDADAS ATÉ O BIMESTRE (d)', x = (cod_conta, conta, coluna, valor) => ({ cod_conta, conta, coluna, valor }), G = 'RREO2TotalDespesas', I = 'RREO2TotalDespesasIntra';
  const a1 = [x('TotalReceitas', '', 'No Bimestre (b)', 1), x('TotalReceitas', '', r, 100), x('ReceitaTributaria', '', r, 60), x('TotalDespesas', '', l, 90), x('TotalDespesas', '', 'DESPESAS PAGAS ATÉ O BIMESTRE (j)', 80)];
  const a2 = [x(G, 'DESPESAS (EXCETO INTRA-ORÇAMENTÁRIAS) (I)', d, 80), x(G, 'Saúde', d, 50), x(G, 'Vigilância Sanitária', d, 20), x(G, 'FU10 - Administração Geral', d, 30), x(G, 'Educação', d, 30), x(G, 'Ensino Fundamental', d, 30), x(G, 'TOTAL (III) = (I + II)', d, 90), x(I, 'Saúde', d, 10), x(I, 'Vigilância Sanitária', d, 10), x(G, 'Saúde', 'DOTAÇÃO INICIAL', 999)];
  const s = resumir(2026, 5, a1, a2);
  assert.equal(s.receita, 100); assert.equal(s.pago, 80); assert.deepEqual(s.fontes, [{ nome: 'Impostos e taxas', v: 60 }]); assert.deepEqual(s.areas, [{ nome: 'Saúde', v: 60 }, { nome: 'Educação', v: 30 }]); assert.equal(s.vigilancia, 30); assert.equal(s.saude.length, 2);
  assert.deepEqual(resumir(2026, 5, a1, a2.slice(0, 4)).areas, []); assert.equal(resumir(2026, 6, [], []), null);
  assert.equal(mudouTexto(mudou(110, 100)), '+10%'); assert.equal(mudouTexto(mudou(90, 100)), '−10%'); assert.equal(mudou(1, 0), null);
});
test('Empenhos a Pagar e Pagamentos: CNPJ fica, CPF não', () => {
  const a = interpretar(lerCsv('Entidade;Empenho;Emissão;Vencimento;Credor;CPF/CNPJ;Valor Empenho;Total Pago;Valor a Pagar\nMUNICIPIO X;5/2026;01/02/2026;01/03/2026;FULANO DE TAL;123.456.789-09;10,00;0,00;10,00\nMUNICIPIO X;6/2026;01/02/2026;01/03/2026;LOJA;12.345.678/0001-90;20,00;5,00;15,00'));
  assert.equal(a.tipo, 'a_pagar'); assert.equal(a.itens[0].cnpj, undefined); assert.equal(a.itens[1].cnpj, '12345678000190'); assert.deepEqual(a.entidades, ['MUNICIPIO X']); assert.ok(!JSON.stringify(a.itens).includes('789'));
  const p = interpretar(lerCsv('Data,Credor,Nº Empenho,Valor Pago\n05/03/2026,"12.345.678/0001-90 - LOJA","6/2026","1.005,50"'));
  assert.equal(p.tipo, 'pagamento'); assert.equal(p.itens[0].credor, 'LOJA'); assert.equal(p.itens[0].cnpj, '12345678000190'); assert.equal(p.itens[0].pago_em, '2026-03-05'); assert.equal(p.soma, 1005.5);
  assert.throws(() => interpretar(lerCsv('Nome;Idade\nAna;3')), /Não reconheci/);
  assert.equal(tipoDasColunas(acharColunas(['Credor', 'Salário'])), '');
});
test('planilha .xlsx, .ods, página com nome .xls', async () => {
  const x = await lerTabela(arq('a.xlsx', montarXLSX([{ nome: 'P', colunas: ['Data', 'Credor', 'CPF/CNPJ', 'Valor Pago'].map((t) => ({ t })), linhas: [['05/03/2026', 'LOJA', '', '10,00']] }])));
  assert.equal(interpretar(x).itens[0].pago, 10, 'célula vazia no meio não desloca as outras');
  assert.deepEqual(linhasOds('<table:table-row><table:table-cell office:value-type="date" office:date-value="2026-03-05"><text:p>05/03/26</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell office:value="10.5"><text:p>10,50</text:p></table:table-cell></table:table-row>'), [['2026-03-05', '', '', 10.5]]);
  const h = '<table><tr><th>Data</th><th>Credor</th><th>Valor Pago</th></tr><tr><td>05/03/2026</td><td>A &amp; B</td><td>R$ 7,00</td></tr></table>';
  assert.equal(linhasHtml(h)[1][1], 'A & B'); assert.equal(interpretar(await lerTabela(arq('a.xls', h))).soma, 7);
  const latin = Uint8Array.from('Data;Credor;Valor Pago;Histórico\n05/03/2026;JOÃO;1,00;x', (c) => c.charCodeAt(0));
  assert.equal(interpretar(await lerTabela(arq('a.csv', latin))).itens[0].credor, 'JOÃO');
});
// O PDF da impressora do portal: títulos em três linhas, credor em várias, vínculo em duas, registro cortado pela página e as somas no fim.
const X = [50, 64.4, 104.2, 143.9, 218.5, 253.2, 288, 322.8, 357.6, 392.3, 434.3, 466.4, 496.6];
const pdf = (soma = '1.700,00', total = 3) => {
  const t = (x, y, s, w = s.length * 4.4) => ({ x, y, s, w });
  const topo = () => [t(236, 810, 'MUNICIPIO TESTE'), t(120, 778, 'Entidade Igual MUNICIPIO TESTE / Categoria Igual I - Fornecimento de Bens / Ano Igual 2026')];
  const cab = (y, longo) => [t(29, y + 30, 'Vínculo: 1500 - Descrição: ' + (longo ? 'Fundo de' : 'Educação')), ...(longo ? [t(29, y + 21, 'Petróleo')] : []),
    ...['Posição', 'Empenho', 'Liquidação', 'Credor', 'Data', 'Data', 'Novo', 'Data', 'Empenhado', 'Liquidado', 'Pago', 'Pagar', 'Justificativa'].map((s, i) => t(i ? X[i] : 34.6, y, s, [30, 36, 42, 26, 17, 17, 20, 17, 45, 38, 19, 22, 46][i])),
    ...[4, 5, 7].map((i) => t(X[i], y - 9, 'de')), t(X[4], y - 18, 'Liquidação'), t(X[5], y - 18, 'Vencimento'), t(X[6], y - 9, 'Vencimento'), t(X[7], y - 18, 'Pagamento')];
  const valor = (k, y, v) => (v === '0,00' ? t([436.8, 471.5][k], y, v, 15.6) : t([427.1, 461.9][k], y, v, 35.6));
  const reg = (y, pos, credor, pago, pagar, em) => [t(50, y, pos), t(64.4, y, '10' + pos + ' -'), t(64.4, y - 9, '0 / 2025'), t(104.2, y, pos + '/2026'), ...credor.map((s, i) => t(143.9, y - 9 * i, s)), t(218.5, y, '26/01/2026'), t(253.2, y, '27/02/2026'), ...(em ? [t(322.8, y, em)] : []),
    t(357.6, y, '1.000,00', 35.6), t(392.3, y, '1.000,00', 35.6), valor(0, y, pago), valor(1, y, pagar), t(496.6, y, 'Ordem de'), t(496.6, y - 9, 'pagamento')];
  const somas = (y, a, b) => [t(410, y, 'Soma:'), t(440, y, 'Soma:'), valor(0, y - 9, a), valor(1, y - 18, b)];
  return [[...topo(), ...cab(730), ...reg(700, '1', ['LOJA', 'EXEMPLO'], '0,00', '1.000,00')],
    [...topo(), ...cab(730), t(143.9, 700, 'LTDA'), ...reg(690, '2', ['BAR ME'], '1.000,00', '0,00', '05/03/2026'), ...somas(660, '1.000,00', '1.000,00'), ...cab(600, true), ...reg(570, '1', ['OBRA SA'], '300,00', '700,00'), ...somas(540, '300,00', '700,00'),
      ...somas(510, '1.300,00', soma), t(400, 480, 'Total de Registros:'), t(500, 480, String(total)), t(31, 11.8, 'IPM Sistemas')]];
};
test('PDF do portal: filtro, colunas, linhas quebradas, somas conferidas', () => {
  const r = interpretar(tabelaDoPdf(pdf()));
  assert.equal(r.tipo, 'ordem'); assert.ok(r.conferido); assert.deepEqual([r.entidades, r.anos, r.categoria, r.soma], [['MUNICIPIO TESTE'], [2026], 'I - Fornecimento de Bens', 1700]);
  assert.deepEqual(r.itens.map((i) => [i.empenho, i.credor, i.vinculo, i.pago, i.a_pagar, i.pago_em]), [['101/2025', 'LOJA EXEMPLO LTDA', 'Educação', 0, 1000, undefined], ['102/2025', 'BAR ME', 'Educação', 1000, 0, '2026-03-05'], ['101/2025', 'OBRA SA', 'Fundo de Petróleo', 300, 700, undefined]]);
  assert.throws(() => interpretar(tabelaDoPdf(pdf('1.700,01'))), /não bate/); assert.throws(() => interpretar(tabelaDoPdf(pdf('1.700,00', 4))), /4 linhas/);
  assert.throws(() => interpretar(tabelaDoPdf(pdf().slice(0, 1))), /totais no fim/); assert.throws(() => tabelaDoPdf([[{ x: 1, y: 700, w: 5, s: 'Oi' }]]), /impressora/);
  const emp = interpretar(lerCsv('Credor;Liquidado em;A Pagar\nTOTAL SAUDE INVENTADA LTDA;05/03/2026;10,00\nTotal geral;;10,00'.replace('Liquidado em', 'Data de Liquidação'))); assert.deepEqual([emp.itens.length, emp.ignoradas], [1, 1], 'empresa com nome começado por Total não é linha de soma');
  // A última página só com as somas, sem repetir os títulos; o número do total em outra altura ou no rodapé; e o PDF cortado.
  const t = (x, y, s, w = s.length * 4.4) => ({ x, y, s, w }), corta = (m) => { const [a, b] = pdf(), fim = b.filter((i) => i.y <= 510 && i.y > 400); return [a, b.filter((i) => i.y > 510 || i.y < 20), [...b.filter((i) => i.y > 760), ...m(fim)]]; };
  for (const [nome, m] of [['no alto', (f) => f.map((i) => ({ ...i, y: i.y + 220 }))], ['número abaixo', (f) => f.map((i) => ({ ...i, y: /^\d+$/.test(i.s) ? 40 : i.y }))], ['no rodapé', (f) => f.map((i) => ({ ...i, y: i.y < 490 ? 15 : i.y }))]]) { const x = interpretar(tabelaDoPdf(corta(m))); assert.ok(x.conferido, nome); assert.deepEqual([x.itens.length, x.soma, x.itens[2].vinculo], [3, 1700, 'Fundo de Petróleo'], nome); }
  const pag = (l, n) => l.map((p, i) => [...p, t(498, 812, 'Pág'), t(525, 812, String(i + 1)), t(537, 812, '/'), t(546, 812, String(n))]), semTotal = pdf().map((p) => p.filter((i) => i.y !== 480));
  assert.ok(interpretar(tabelaDoPdf(pag(semTotal, 2))).conferido); assert.throws(() => interpretar(tabelaDoPdf(pag(semTotal, 3))), /diz que são 3/);
  assert.equal(nomeIgual('Açaí & Cia. Ltda - MATRIZ'), 'ACAI CIA'); assert.equal(nomeIgual('MAR S/A'), 'MAR');
});
test('valores, datas e semáforo', () => {
  assert.equal(dinheiro('R$ 1.234.567,89'), 1234567.89); assert.equal(dinheiro('1234.5'), 1234.5); assert.equal(dinheiro('1.234'), 1234); assert.equal(dinheiro('(10,00)'), -10); assert.equal(dinheiro('-'), null); assert.equal(dinheiro(3.1), 3.1);
  assert.equal(dia('31/02/2026'), null); assert.equal(dia(46023), '2026-01-01'); assert.equal(dia(''), null); assert.equal(soCnpj('123.456.789-09'), null); assert.equal(soCnpj('12.ABC.345/01DE-35'), '12ABC34501DE35');
  assert.deepEqual([{}, { vence_em: 'x', atraso: 0 }, { vence_em: 'x', atraso: 30 }, { vence_em: 'x', atraso: 31 }].map((r) => semaforo(r)[0]), ['nada', 'baixo', 'medio', 'alto']);
  const v = vencimentos(Array.from({ length: 20 }, (_, i) => ({ mes: `20${20 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, v: 1, n: 1 })), 5);
  assert.equal(v.length, 5); assert.equal(v[0].v, 16); assert.equal(mesesDoAno(2026, [{ mes: '2026-02', v: '3', n: 1 }], [{ mes: '2025-02', v: 9 }])[1].antes, 9);
});

test('banco: quem grava, o que vale quando há duas telas, troca de envio e limite', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' ');
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const banco = ['-d', 'fiscaliza_transp'], sql = (t) => psql([...banco, '-At', '-c', t]).trim();
  psql(['-c', 'drop database if exists fiscaliza_transp', '-c', 'create database fiscaliza_transp']);
  for (const f of ['tests/sql/supabase-simulado', 'supabase/setup', 'supabase/vigilancia', 'supabase/diario-oficial', 'supabase/contas-agenda-retornos', 'supabase/configuracoes-arquivos-informes', 'supabase/rh-arquivos-areas', 'supabase/diario-municipal', 'supabase/diario-municipal-dias', 'supabase/transparencia', 'supabase/transparencia', 'supabase/transparencia-consultas', 'supabase/transparencia-consultas', 'supabase/diario-dados', 'supabase/diario-dados', 'supabase/transparencia-so-administrador', 'supabase/transparencia-so-administrador']) psql([...banco, '-f', f + '.sql']);
  sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local', '{"criado_pelo_app": "sim"}'), ('00000000-0000-4000-8000-000000000003', 'novo@fiscaliza.local', '{"criado_pelo_app": "sim"}');
    update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'; update public.perfis set nivel = 'pendente' where id = '00000000-0000-4000-8000-000000000003';`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`);
  const enviar = (tipo, itens, ano = 2026) => { const id = como(1, `select public.transp_comecar('${tipo}', 'MUNICIPIO', ${ano}, '', 'a.csv')`); como(1, `select public.transp_gravar('${id}', '${JSON.stringify(itens.map((x, i) => ({ n: i + 1, ...x })))}')`); como(1, `select public.transp_publicar('${id}', ${itens.length})`); return id; };
  const painel = () => JSON.parse(como(1, "select public.transp_painel(null, 2026)"));
  assert.throws(() => como(2, "select public.transp_comecar('ordem', 'X', 2026, '', '')"), /Administrador/);
  assert.throws(() => como(2, "insert into public.transp_envios (tipo, entidade, ano) values ('ordem', 'X', 2026)"), /permission denied/);
  enviar('a_pagar', [{ credor: 'Loja', cnpj: '12345678000190', vence_em: '2020-01-01', a_pagar: 100 }, { credor: 'Outra', a_pagar: 7 }]);
  assert.equal(painel().aberto.v, 107);
  enviar('ordem', [{ credor: 'LOJA', vence_em: '2020-01-01', a_pagar: 60 }, { credor: 'LOJA', vence_em: '2090-01-01', a_pagar: 5 }, { credor: 'LOJA', pago: 30, pago_em: '2026-02-10', liquidado_em: '2026-02-01', a_pagar: 0 }]);
  let p = painel(); assert.equal(p.aberto.v, 65, 'a dívida não conta duas vezes'); assert.equal(p.atrasado.v, 60); assert.equal(p.pago.v, 30); assert.equal(p.pago_meses[0].prazo, 9); assert.equal(p.credores[0].chave, '12345678000190', 'CNPJ completado pelo nome');
  enviar('pagamento', [{ credor: 'LOJA', cnpj: '12345678000190', pago: 30, pago_em: '2026-02-10' }, { credor: 'X', pago: 1, pago_em: '2026-03-10' }]);
  p = painel(); assert.equal(p.pago.v, 31, 'o pagamento não conta duas vezes'); assert.deepEqual(p.anos, [2026]);
  enviar('ordem', [{ credor: 'LOJA', vence_em: '2090-01-01', a_pagar: 5 }]);
  p = painel(); assert.equal(p.aberto.v, 5, 'o envio novo troca o antigo'); assert.equal(p.atrasado.n, 0);
  assert.equal(como(1, "select credor || '|' || a_pagar || '|' || total from public.transp_credores(null, '12.345', '', 'valor', 10, 0)"), 'LOJA|5.00|1');
  assert.equal(como(1, "select count(*) from public.transp_credores(null, '', 'atrasado', 'valor', 10, 0)"), '0');
  assert.equal(JSON.parse(como(1, "select public.transp_credor('99999999000199', array['loja'])")).a_pagar, 0, 'com CNPJ guardado, o nome não liga a outra empresa');
  assert.equal(JSON.parse(como(1, "select public.transp_credor('12345678000190')")).pago, 30);
  assert.equal(JSON.parse(como(3, "select public.transp_painel(null, 2026)")).aberto.v, 0, 'conta não liberada não vê nada');
  const meio = como(1, "select public.transp_comecar('ordem', 'MUNICIPIO', 2026, '', '')");
  for (const t of ['Açaí & Cia. Ltda - MATRIZ', 'MAR S/A', 'Pão ME EPP', 'ÉÏ-ñ 3']) assert.equal(sql(`select public.transp_nome('${t}')`), nomeIgual(t));
  assert.throws(() => como(1, `select public.transp_publicar('${meio}', 3)`), /incompleto/); assert.equal(painel().aberto.v, 5);
  // as outras consultas do portal e os contratos do Diário Oficial
  const tab = (linhas) => { const id = como(1, `select public.transp_tabela_comecar('obras', 'MUNICIPIO', 2026, 'o.xlsx', '[{"t":"Obra","tipo":"texto"}]')`); como(1, `select public.transp_tabela_gravar('${id}', 0, '${JSON.stringify(linhas)}')`); return id; };
  assert.throws(() => como(2, "select public.transp_tabela_comecar('obras', 'M', 2026, '', '[{}]')"), /Administrador/); assert.throws(() => como(2, "delete from public.transp_tabelas"), /permission denied/);
  const t1 = tab([['Ponte']]); assert.throws(() => como(1, `select public.transp_tabela_publicar('${t1}', 2)`), /incompleto/); como(1, `select public.transp_tabela_publicar('${t1}', 1)`);
  const t2 = tab([['Ponte'], ['Escola']]); como(1, `select public.transp_tabela_publicar('${t2}', 2)`); assert.equal(como(1, 'select linhas from public.transp_tabelas'), '2', 'a nova entra no lugar da anterior'); assert.equal(como(3, 'select count(*) from public.transp_tabela_partes'), '0');
  sql("insert into public.dom_publicacoes (id, titulo, categoria, data, entidade, texto) values (1, 'CONTRATO 1/2026', 'Contratos', current_date, 'Prefeitura Municipal de Indaial', 'OBJETO: x'), (2, 'DECRETO', 'Decretos', current_date, 'Prefeitura Municipal de Indaial', 'y')");
  assert.deepEqual(JSON.parse(como(1, 'select public.transp_contratos()')).map((x) => [x.titulo, x.inicio]), [['CONTRATO 1/2026', 'OBJETO: x']]); assert.equal(como(3, 'select public.transp_contratos()'), '[]');
  // o que a função diario-dados grava
  sql(`insert into public.dom_publicacoes (id, titulo, categoria, data, entidade, texto) values (3, 'PORTARIA RH 1/2026', 'Portarias', current_date, 'Prefeitura Municipal de Indaial', 'x'), (4, 'PORTARIA RH 1/2026', 'Portarias', current_date, 'Prefeitura Municipal de Indaial', 'x'), (5, 'HOMOLOGAÇÃO', 'Licitações', current_date, 'Prefeitura Municipal de Indaial', 'x'), (6, 'DECRETO 2', 'Decretos', current_date, 'Prefeitura Municipal de Indaial', null), (7, 'DECRETO', 'Decretos', current_date, 'Câmara', 'x')`);
  assert.equal(sql('select string_agg(id::text, \',\' order by id) from public.diario_dados_fila(1, 100)'), '1,2,3,4,5', 'sem texto ainda é da coleta, e só entra a Prefeitura');
  sql(`insert into public.dom_dados (id, v, dados, saude, falhou, tentativas) values (2, 1, '{"t":"orcamento","v":10,"origem":"excesso","partes":[],"ok":false}', true, false, 0), (3, 1, '{"t":"pessoal","ato":"entrada","cargo":"Médico","area":"Saúde","vinculo":"Efetivo"}', false, false, 0), (4, 1, '{"t":"pessoal","ato":"entrada","cargo":"Médico","area":"Saúde","vinculo":"Efetivo"}', false, false, 0),
    (5, 1, '{"t":"licitacao","org":"m","mod":"Pregão","num":"1/2026","venc":[{"n":"LOJA LTDA","v":3}],"itens":[{"d":"Caneta Azul","u":"un","q":2,"p":1.5,"v":3,"e":0}]}', false, false, 0), (1, 1, null, false, true, 1)`);
  assert.equal(sql('select count(*) from public.diario_dados_fila(1, 100)'), '0', 'a que falhou só volta no outro dia'); assert.equal(sql('select count(*) from public.diario_dados_fila(2, 100)'), '5', 'leitura nova relê tudo');
  const di = JSON.parse(como(1, 'select public.transp_diario()')); assert.equal(di.pessoal[0].n, 1, 'a portaria repetida conta uma'); assert.equal(di.licitacoes[0].itens, undefined); assert.equal(di.licitacoes[0].ni, 1); assert.equal(di.orcamento.length, 1);
  assert.equal(JSON.parse(como(1, "select public.transp_precos('AZUL loja', 10)")).itens[0].empresa, 'LOJA LTDA'); assert.equal(JSON.parse(como(1, "select public.transp_precos('verde', 10)")).total, 0); assert.equal(JSON.parse(como(1, 'select public.transp_saude_novidades()')).length, 1);
  assert.equal(como(3, 'select public.transp_diario()'), ''); assert.equal(como(3, 'select public.transp_saude_novidades()'), ''); assert.equal(JSON.parse(como(3, "select public.transp_precos('', 10)")).total, 0, 'conta não liberada não vê');
  assert.throws(() => como(2, 'select * from public.dom_dados'), /permission denied/); assert.throws(() => como(2, 'select public.diario_dados_chamar()'), /permission denied/); assert.throws(() => como(2, `select public.transp_marcar('${t2}', 'x')`), /Administrador/);
  const t3 = tab([['Ponte']]); como(1, `select public.transp_marcar('${t3}', 'abc')`); como(1, `select public.transp_tabela_publicar('${t3}', 1)`); assert.equal(como(1, 'select marca from public.transp_tabelas'), 'abc');
  // a aba inteira é só do Administrador: um Fiscal liberado não lê nada, nem pelas funções
  sql('grant select on public.transp_envios, public.transp_itens to authenticated');
  for (const x of ['envios', 'itens', 'tabelas', 'tabela_partes']) { assert.equal(como(2, `select count(*) from public.transp_${x}`), '0', x); assert.notEqual(como(1, `select count(*) from public.transp_${x}`), '0', x); }
  for (const f of ['transp_diario()', 'transp_saude_novidades()', 'transp_uso()']) { assert.equal(como(2, `select public.${f}`), '', f); assert.notEqual(como(1, `select public.${f}`), '', f); }
  assert.equal(como(2, 'select public.transp_contratos()'), '[]'); assert.equal(JSON.parse(como(2, "select public.transp_precos('', 10)")).total, 0); assert.equal(JSON.parse(como(2, 'select public.transp_painel(null, 2026)')).aberto.v, 0);
  sql("create or replace function public.transp_limite() returns bigint language sql immutable as $$ select 1000::bigint $$");
  assert.throws(() => enviar('ordem', [{ credor: 'LOJA', a_pagar: 9 }], 2025), /limite/); assert.equal(painel().aberto.v, 5);
});

test('contratos: lê os extratos do Diário Oficial', () => {
  const p = (id, categoria, titulo, inicio) => ({ id, data: '2026-12-1' + id, categoria, titulo, inicio });
  const l = lerPublicacoes([
    p(1, 'Contratos', 'EXTRATO DE PUBLICAÇÃO DO CONTRATO N° 0261/2026', 'CONTRATANTE: MUNICÍPIO DE INDAIAL – SECRETARIA DE DESENVOLVIMENTO SOCIAL\nCONTRATADA: ALFA LTDA\nCNPJ: 12.345.678.0001-90\nOBJETO:. REFORMA DA ESCOLA: TELHADO\nDATA DE ASSINATURA: 15/12/2026\n' + 'A1'.repeat(20)),
    p(2, 'Ata de registro de preços', 'EXTRATO - TERMO ADITIVO Nº 01 À ATA DE REGISTRO DE PREÇOS Nº 202/2025', 'CONTRATANTE: MUNICÍPIO DE INDAIAL - SECRETARIA DE GOVERNO - SECRETARIA DE EDUCAÇÃO.\nCONTRATADA: ALFA LTDA\nCNPJ: 12.345.678/0001-90\nOBJETO DO ADITIVO: prorrogação'),
    p(3, 'Ata de registro de preços', 'EXTRATO - ATA DE REGISTRO DE PREÇOS Nº 165/2026', 'CONTRATANTE: MUNICÍPIO DE INDAIAL – FUNDO MUNICIPAL DE SAÚDE\nFORNECEDOR REGISTRADO: BETA SA\nCNPJ:\nOBJETO DA ATA DE REGISTRO DE PREÇOS: sondas\nVALOR TOTAL: R$ 1.234,50'),
    p(4, 'Convênios', 'TERMO ADITIVO Nº 043 AO CONVÊNIO Nº 012/2023', 'CONVENENTE: FUNDO MUNICIPAL DE SAÚDE DE INDAIAL - 11.111.111/0001-11\nCONVENIADA: HOSPITAL\nCNPJ: 22.222.222/0001-22\nOBJETO DO TERMO ADITIVO DO CONVÊNIO: repasse'),
    p(5, 'Licitações', 'HOMOLOGAÇÃO PROCESSO ADMINISTRATIVO Nº 041/2026 - SAÚDE', 'TERMO DE HOMOLOGAÇÃO'), p(6, 'Licitações', 'PROCESSO ADMINISTRATIVO Nº 041/2026 - SAÚDE', 'PUBLICAÇÃO DE EDITAL\nObjeto: compra de luvas'), p(7, 'Licitações', 'PROCESSO ADMINISTRATIVO Nº 041/2026', 'Objeto: asfalto'),
    p(8, 'Contratos', 'EXTRATO DE PUBLICAÇÃO DO CONTRATO N° 0100/2026', ''),
  ]);
  assert.deepEqual([l[0].tipo, l[0].numero, l[0].secretaria, l[0].empresa, l[0].cnpj, l[0].objeto, l[0].assinado], ['Contrato', '0261/2026', 'Desenvolvimento Social', 'ALFA LTDA', '12345678000190', 'REFORMA DA ESCOLA: TELHADO', '2026-12-15']);
  assert.deepEqual([l[1].tipo, l[1].numero, l[1].secretaria], ['Aditivo', '202/2025', 'Várias secretarias']);
  assert.deepEqual([l[2].tipo, l[2].empresa, l[2].cnpj, l[2].valor, l[2].saude, l[2].secretaria], ['Registro de preços', 'BETA SA', null, 1234.5, true, 'Saúde']);
  assert.deepEqual([l[3].empresa, l[3].cnpj, l[3].secretaria], ['HOSPITAL', '22222222000122', 'Saúde']);
  assert.equal(l[4].objeto, 'compra de luvas', 'o objeto vem do edital do mesmo processo, sem misturar com o número igual da Prefeitura'); assert.equal(l[6].objeto, 'asfalto');
  assert.equal(l[7].empresa, ''); assert.deepEqual(porEmpresa(l).map((x) => [x.nome, x.n]), [['ALFA LTDA', 2], ['BETA SA', 1], ['HOSPITAL', 1]]);
});
test('PNCP: pedidos de até 365 dias, contratos que vão vencer e links', () => {
  assert.match(pedidosContratos('2026-12-22')[0], /dataInicial=20260101&dataFinal=20261222&cnpjOrgao=83102798000100/); assert.match(pedidosContratos('2026-12-22')[3], /20230101&dataFinal=20231231/); assert.match(pedidosLicitacoes('2026-12-22')[0], /dataFinal=20270620/);
  const c = (seq, fim, valorGlobal) => lerContrato({ numeroControlePNCP: `83102798000100-2-0000${seq}/2026`, niFornecedor: '12345678000190', tipoPessoa: 'PJ', nomeRazaoSocialFornecedor: 'ALFA', objetoContrato: 'x', valorGlobal, dataVigenciaFim: fim });
  const l = [c(12, '2027-01-10', 100), c(13, '2026-12-21', 5), c(14, '2028-01-01', 50), c(15, '2026-12-22', 7)], v = vencendo(l, '2026-12-22');
  assert.equal(l[0].link, 'https://pncp.gov.br/app/contratos/83102798000100/2026/12'); assert.deepEqual(v.faixas.map((f) => [f.n, f.v]), [[2, 107], [0, 0], [0, 0], [1, 50]]); assert.equal(v.vigentes[0].falta, 0);
  assert.equal(lerContrato({ niFornecedor: '12345678901', tipoPessoa: 'PF' }).cnpj, null, 'CPF não fica');
  assert.equal(lerLicitacao({ numeroControlePNCP: '83102798000100-1-000200/2026' }).link, 'https://pncp.gov.br/app/editais/83102798000100/2026/200');
});
test('Siconfi: limites da lei e arrecadação mês a mês', () => {
  const x = (cod_conta, coluna, valor) => ({ cod_conta, coluna, valor }), s = 'AplicacaoTotalDasDespesasComAcoesEServicosPublicosDeSaude';
  assert.deepEqual(limites([x(s, '% Mínimo a Aplicar no Exercício', 15), x(s, '% Aplicado Até o Bimestre', 28.5), x(s, 'Valor Apurado Até o Bimestre', 9)], [x('DespesaComPessoalTotal', '% sobre a RCL Ajustada', 45), x('DespesaComPessoalTotal', 'Valor', 8), x('PercentualLimiteMaximo', '% sobre a RCL Ajustada', 54)], [x('PercentualDaDCLSobreARCL', 'Até o 1º Quadrimestre', 20), x('PercentualDaDCLSobreARCL', 'Até o 2º Quadrimestre', 25)]).map((l) => [l.nome, l.pc, l.limite, !!l.minimo]), [['Saúde', 28.5, 15, true], ['Pessoal', 45, 54, false], ['Dívida', 25, 120, false]]);
  const r = 'ReceitasCorrentesLiquidasExcetoTransferenciasEFUNDEB', m = mesAMes([x(r, '<MR>', 3), x(r, '<MR-11>', 1), x('RREO3CotaParteDoICMS', '<MR-1>', 2)], 2026, 5);
  assert.deepEqual([m.meses[0], m.meses[11], m.impostos], [{ mes: '2025-11', v: 1 }, { mes: '2026-10', v: 3 }, [{ nome: 'ICMS (Estado)', v: 2 }]]); assert.equal(mesAMes([], 2026, 5), null);
  assert.deepEqual([ultimoQuadrimestre('2026-12-22'), ultimoQuadrimestre('2027-02-01')], [{ ano: 2026, quadrimestre: 2 }, { ano: 2026, quadrimestre: 3 }]);
});
test('consultas do portal: lê qualquer planilha, sem CPF, e guarda os nomes como o portal publica', () => {
  const r = lerConsulta([['MUNICIPIO DE INDAIAL'], ['Período: 2026'], ['Obra', 'CPF do fiscal', 'Empresa', 'Início', 'Valor Total'], ['Ponte', '123.456.789-00', 'ALFA - 123.456.789-00', '02/01/2026', 'R$ 1.000,50'], ['Escola', '1', 'BETA', '03/02/2026', '2.000,00'], ['Total', '', '', '', '3.000,50']]);
  assert.deepEqual(r.colunas, [{ t: 'Obra', tipo: 'texto' }, { t: 'Empresa', tipo: 'texto' }, { t: 'Início', tipo: 'data' }, { t: 'Valor Total', tipo: 'dinheiro' }]); assert.deepEqual(r.linhas, [['Ponte', 'ALFA', '2026-01-02', 1000.5], ['Escola', 'BETA', '2026-02-03', 2000]]);
  assert.deepEqual(sugerirGrafico(r), { por: 0, soma: 3 }); assert.deepEqual(agrupar(r.linhas, 1, 3).map((x) => [x.nome, x.v]), [['BETA', 2000], ['ALFA', 1000.5]]);
  const s = lerConsulta([['Matrícula', 'Nome', 'CPF', 'Cargo', 'Salário', 'Observação'], ['1', 'ANA INVENTADA', '529.982.247-25', 'Fiscal', '10,00', 'pago a 52998224725'], ['2', 'BIA INVENTADA', '1', 'Fiscal', '20,00', 'processo 12345678901']]);
  assert.deepEqual(s.colunas.map((c) => c.t), ['Matrícula', 'Nome', 'Cargo', 'Salário', 'Observação']); assert.deepEqual(s.linhas.map((l) => [l[1], l[4]]), [['ANA INVENTADA', 'pago a'], ['BIA INVENTADA', 'processo 12345678901']], 'o nome fica; o CPF sai, também escrito sem pontos');
  assert.throws(() => lerConsulta([['nada']]), /Não achei/);
  const itens = GUIA.flatMap((g) => g.itens); assert.equal(new Set(itens.map((x) => x.slug)).size, itens.length); assert.ok(itens.every((x) => /^[a-z0-9-]{2,90}$/.test(x.slug) && x.para));
});
test('PNCP: o repasse só aceita consultas de Indaial', async () => {
  const { onRequestGet } = await import('../functions/pncp/[[caminho]].js'), pedir = (u, site = 'same-origin') => onRequestGet({ request: new Request('https://x/pncp/' + u, { headers: { 'sec-fetch-site': site } }), params: { caminho: u.split('?')[0].split('/') } }), antes = globalThis.fetch; let alvo = '';
  globalThis.fetch = async (u) => { alvo = u; return new Response(null, { status: 204 }); };
  try {
    assert.deepEqual(await (await pedir('contratos?cnpjOrgao=83102798000100&dataInicial=20260101&dataFinal=20261222&x=1')).json(), { data: [], totalPaginas: 0 }); assert.ok(alvo.startsWith('https://pncp.gov.br/api/consulta/v1/contratos?') && !/x=1/.test(alvo));
    assert.equal((await pedir('contratos?cnpjOrgao=83102798000100', 'cross-site')).status, 403); assert.equal((await pedir('orgaos?a=1')).status, 404); assert.equal((await pedir('contratos?dataInicial=1')).status, 400); assert.equal((await pedir('contratacoes/proposta?codigoMunicipioIbge=1')).status, 400);
    assert.equal((await pedir('contratos?cnpjOrgao=11111111000111')).status, 400);
    globalThis.fetch = async () => { throw new Error('caiu'); }; assert.equal((await pedir('contratos?cnpjOrgao=83102798000100')).status, 502);
  } finally { globalThis.fetch = antes; }
});

/* ---------- Repasses (Siconfi e TransfereGov), com números inventados ---------- */
const { resumirMSC, soma: somaR, mesesDosRepasses, tresMeses, arrumarEmendas, aChegar, porAutor } = await import('../public/app/repasses-regras.js');
test('repasses: quem mandou, líquido do Fundeb, emendas e o gasto da Vigilância por fonte', () => {
  const rec = (cod, v, conta = '621200000', extra = {}) => ({ conta_contabil: conta, natureza_receita: cod, valor: v, natureza_conta: conta === '621200000' ? 'C' : 'D', ...extra }), gasto = (sub, conta, fonte, v) => ({ conta_contabil: conta, natureza_receita: null, subfuncao: sub, fonte_recursos: fonte, valor: v, natureza_conta: 'C' });
  const l = [rec('17115111', 1000), rec('17115111', 200, '621310100'), rec('17135031', 50), rec('17115401', 7), rec('17215001', 800), rec('17215001', 160, '621310100'), rec('17515001', 500), rec('24195101', 90, '621200000', { complemento_fonte: '3110' }), rec('11130311', 300), rec('21120101', 40), rec('79220101', 5), { conta_contabil: '621100000', natureza_receita: '17115111', valor: 9999, natureza_conta: 'D' },
    gasto('304', '622130400', '1500', 60), gasto('304', '622130300', '2600', 20), gasto('304', '622110000', '1500', 999), gasto('301', '622130400', '1500', 999)];
  const r = resumirMSC(2026, 11, l), v = (k, n) => r[k].find((x) => x.nome === n)?.v;
  assert.equal(v('uniao', 'FPM'), 800); assert.equal(v('uniao', 'SUS: Vigilância em Saúde'), 50); assert.equal(v('estado', 'ICMS'), 640); assert.equal(v('estado', 'CIDE (combustíveis)'), 7); assert.equal(somaR(r.fundeb), 500); assert.equal(r.fundebRetido, 360);
  assert.deepEqual([r.proprio, r.emprestimos, r.entreOrgaos], [300, 40, 5]); assert.deepEqual(r.emendas, [{ nome: 'Emendas de deputados federais e senadores', v: 90 }]); assert.deepEqual(r.gasto, { 304: { municipio: 60, uniao: 20 } });
  assert.equal(resumirMSC(2024, 12, [rec('17115401', 7)]).uniao[0].v, 7); assert.equal(resumirMSC(2026, 12, []), null);
});
test('repasses: mês a mês e a queda dos 3 meses mais novos', () => {
  const a = (ano, v) => ({ ano, bimestre: 5, linhas: Array.from({ length: 12 }, (_, k) => ({ cod_conta: 'RREO3CotaParteDoICMS', coluna: k ? `<MR-${k}>` : '<MR>', valor: v })) }), m = mesesDosRepasses([a(2026, 90), a(2025, 100)]);
  assert.equal(Object.keys(m).length, 24); assert.equal(m['2026-10'].ICMS, 90); assert.equal(m['2025-11'].ICMS, 90); assert.equal(m['2025-10'].ICMS, 100);
  assert.deepEqual(tresMeses(m), [{ nome: 'ICMS', quem: 'Estado', v: 270, antes: 300, pc: -10 }]); assert.deepEqual(tresMeses(mesesDosRepasses([a(2026, 90)])), []);
});
test('emendas: situação, o que ainda pode chegar e o mesmo autor escrito de dois jeitos', () => {
  const b = { tipo: 'especial', quem: 'Município', situacao: 'CIENTE', ano: 2026, para: 'X' }, l = arrumarEmendas([{ ...b, id: 1, autor: 'Fulano de Tal', v: 100 }, { ...b, id: 2, autor: 'Beltrana', v: 50 }, { ...b, id: 3, autor: 'Beltrana', v: 70, situacao: 'Impedido por Rejeição' }, { ...b, tipo: 'saude', id: '9-1', autor: 'FULANO DE TAL', quem: 'Fundo Municipal de Saúde', v: 30, pagos: [{ em: '2026-05-02', v: 30 }] },
    { ...b, tipo: 'convenio', id: 5, autor: 'COM. ESPORTE', ano: 2025, v: 200, recebido: 80, situacao: 'Em execução', fim: '2027-01-01' }, { ...b, tipo: 'convenio', id: 6, autor: '', ano: 2012, v: 250, recebido: 200, situacao: 'Prestação de Contas Aprovada', fim: '2016-01-01' }, { ...b, tipo: 'convenio', id: 7, autor: 'Beltrana', quem: 'ASSOCIACAO HOSPITAL', v: 10, recebido: 10, situacao: 'Em execução' }, { ...b, tipo: 'programa', id: 8, autor: '', orgao: 'Ministério da Cultura', v: 5, recebido: null, situacao: 'AUTORIZADO' }], { 1: [{ em: '2026-05-10', v: 60 }, { em: '2026-06-10', v: 40 }], 2: [] }, '2026-12-22');
  const x = (id) => l.find((y) => y.id === id); assert.deepEqual(['especial1', 'especial2', 'especial3', 'saude9-1', 'convenio5', 'convenio6', 'convenio7', 'programa8'].map((i) => x(i).estado), ['recebido', 'espera', 'impedida', 'recebido', 'parte', 'encerrado', 'recebido', 'previsto']);
  assert.deepEqual(l.map(aChegar).filter(Boolean).sort((p, q) => p - q), [50, 120]); assert.equal(x('especial1').quando, '2026-06-10'); assert.equal(x('convenio7').daqui, false); assert.equal(x('saude9-1').daqui, true); assert.equal(x('convenio5').autor, 'Comissão Esporte');
  assert.deepEqual(porAutor(l.filter((y) => y.daqui)).map((y) => [y.chave, y.v, y.n]), [['fulano de tal', 130, 2], ['comissao esporte', 80, 1]]);
});
test('TransfereGov: só Indaial, só os campos da tela, e cada pagamento na emenda certa', async () => {
  const { onRequestGet } = await import('../functions/transferegov/[[caminho]].js'), pedir = async (c, site = 'same-origin') => { const r = await onRequestGet({ request: new Request('https://x/t', { headers: { 'sec-fetch-site': site } }), params: { caminho: c } }); return { s: r.status, j: await r.json() }; }, antes = globalThis.fetch, urls = [];
  const dados = { 'parcerias/proposta': [{ id_proposta: 1, cd_ibge_recebedor: 4207502, nm_ente_recebedor: 'FUNDO MUNICIPAL DE SAUDE DE INDAIAL', ds_objeto: 'EQUIPAMENTO', situacao_proposta: 'Aprovada', dt_proposta: '2026-04-14', ed_cep: '1' }, { id_proposta: 2, cd_ibge_recebedor: 1, dt_proposta: '2026-01-01' }], 'parcerias/distribuicao-recurso-proposta': [{ id_proposta: 1, nr_emenda_proposta: '2026.9055.0013', nm_parlamentar_proposta: 'A', valor_emenda: 100 }, { id_proposta: 1, nr_emenda_proposta: '2026.4209.0002', nm_parlamentar_proposta: 'B', valor_emenda: 90 }, { id_proposta: 77, nr_emenda_proposta: '2026.1.1', valor_emenda: 5 }],
    'parcerias/parceria': [{ id_proposta: 1, id_parceria: 5 }], 'parcerias/documento-habil': [{ id_parceria: 5, id_documento_habil: 8, tx_observacao: 'EMENDA: (90550013) A' }, { id_parceria: 5, id_documento_habil: 9, tx_observacao: 'EMENDA: (42090002) B' }], 'parcerias/ordem-pagamento': [{ id_documento_habil: 8, in_situacao_op: 'Paga', vl_ordem_pagamento: 100, dt_emissao_ordem_bancaria: '2026-12-09T00:00:00' }, { id_documento_habil: 999, in_situacao_op: 'Paga', vl_ordem_pagamento: 7 }] };
  globalThis.fetch = async (u) => { urls.push(u); return new Response(JSON.stringify({ data: dados[u.split('.br/')[1].split('?')[0]] || [], total_pages: 1 })); };
  try {
    const r = await pedir(['saude']); assert.equal(r.s, 200); assert.deepEqual(r.j.itens.map((x) => [x.autor, x.v, x.pagos]), [['A', 100, [{ em: '2026-12-09', v: 100 }]], ['B', 90, []]]); assert.ok(!('ed_cep' in r.j.itens[0]) && urls.every((u) => u.startsWith('https://api-publica.transferegov.gestao.gov.br/')));
    for (const c of [[], ['outra'], ['saude', '1'], ['pagamento'], ['pagamento', 'x'], ['pagamento', '1', '2']]) assert.equal((await pedir(c)).s, 404); assert.equal((await pedir(['saude'], 'cross-site')).s, 403);
    globalThis.fetch = async () => { throw new Error('caiu'); }; assert.equal((await pedir(['saude'])).s, 502);
  } finally { globalThis.fetch = antes; }
});
