// Aba Transparência: leitura do arquivo do portal e, com Postgres local (PGTESTE="pasta porta"), o banco. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
  assert.throws(() => interpretar(tabelaDoPdf(pdf().slice(0, 1))), /última página/); assert.throws(() => tabelaDoPdf([[{ x: 1, y: 700, w: 5, s: 'Oi' }]]), /impressora/);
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
  for (const f of ['tests/sql/supabase-simulado', 'supabase/setup', 'supabase/vigilancia', 'supabase/transparencia', 'supabase/transparencia']) psql([...banco, '-f', f + '.sql']);
  sql(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local'), ('00000000-0000-4000-8000-000000000002', 'fis@fiscaliza.local'), ('00000000-0000-4000-8000-000000000003', 'novo@fiscaliza.local');
    update public.perfis set nivel = 'fiscal' where id = '00000000-0000-4000-8000-000000000002'; update public.perfis set nivel = 'pendente' where id = '00000000-0000-4000-8000-000000000003';`);
  const como = (u, t) => sql(`set role authenticated; set request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000${u}'; ${t}`);
  const enviar = (tipo, itens, ano = 2026) => { const id = como(1, `select public.transp_comecar('${tipo}', 'MUNICIPIO', ${ano}, '', 'a.csv')`); como(1, `select public.transp_gravar('${id}', '${JSON.stringify(itens.map((x, i) => ({ n: i + 1, ...x })))}')`); como(1, `select public.transp_publicar('${id}', ${itens.length})`); return id; };
  const painel = () => JSON.parse(como(2, "select public.transp_painel(null, 2026)"));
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
  assert.equal(como(2, "select credor || '|' || a_pagar || '|' || total from public.transp_credores(null, '12.345', '', 'valor', 10, 0)"), 'LOJA|5.00|1');
  assert.equal(como(2, "select count(*) from public.transp_credores(null, '', 'atrasado', 'valor', 10, 0)"), '0');
  assert.equal(JSON.parse(como(2, "select public.transp_credor('99999999000199', array['loja'])")).a_pagar, 0, 'com CNPJ guardado, o nome não liga a outra empresa');
  assert.equal(JSON.parse(como(2, "select public.transp_credor('12345678000190')")).pago, 30);
  assert.equal(JSON.parse(como(3, "select public.transp_painel(null, 2026)")).aberto.v, 0, 'conta não liberada não vê nada');
  const meio = como(1, "select public.transp_comecar('ordem', 'MUNICIPIO', 2026, '', '')");
  for (const t of ['Açaí & Cia. Ltda - MATRIZ', 'MAR S/A', 'Pão ME EPP', 'ÉÏ-ñ 3']) assert.equal(sql(`select public.transp_nome('${t}')`), nomeIgual(t));
  assert.throws(() => como(1, `select public.transp_publicar('${meio}', 3)`), /incompleto/); assert.equal(painel().aberto.v, 5);
  sql("create or replace function public.transp_limite() returns bigint language sql immutable as $$ select 1000::bigint $$");
  assert.throws(() => enviar('ordem', [{ credor: 'LOJA', a_pagar: 9 }], 2025), /limite/); assert.equal(painel().aberto.v, 5);
});
