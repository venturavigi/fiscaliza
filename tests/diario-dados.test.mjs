// O Diário Oficial alimentando a aba Transparência: leitura das publicações, contas das telas, documentos que faltam, envios repetidos e arquivo no link errado. Dados inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { extrair, ehSaude, valorDe, lerItens, linhasPdf, fornecedor, precisaOriginal } from '../supabase/functions/diario-dados/diario-dados.js';
import { orcamento, pessoal, licitacoes, juntarContratos, contratosDaPlanilha, conferirDocumentos, linhaDoEnvio, envioRepetido, repetidas, foraDosTotais, novidadesSaude } from '../public/app/diario-transp-regras.js';
import { GUIA, consulta, lerConsulta, reconhecer, filtroDoArquivo } from '../public/app/consultas-regras.js';
import { lerPublicacao } from '../public/app/contratos-regras.js';

const decreto = (n, ementa, corpo) => ({ categoria: 'Decretos', titulo: `DECRETO ${n}/26`, texto: `DECRETO Nº ${n}/26\nde 10 de dezembro de 2026\n${ementa}\nO PREFEITO MUNICIPAL, no uso das atribuições,\nDECRETA:\n${corpo}` });
const troca = decreto(4001, 'ABRE CRÉDITO SUPLEMENTAR NO VALOR DE R$ 3.000,00', `Art. 1º Fica aberto o crédito no valor de R$ 3.000,00.
02.010 – Secretaria Municipal de Educação
0012.0361.0001 – Educação/Ensino
Material 3.000,00
Art. 2º Fica anulado parcialmente:
03.001 – Secretaria de Obras
0015.0451.0002 – Urbanismo/Infra
Obras 1.000,50
Material 1.999,50`);

test('decreto de orçamento: quem ganhou, quem perdeu e se a soma bate', () => {
  const d = extrair(troca);
  assert.equal(d.v, 3000); assert.equal(d.origem, 'anulacao'); assert.equal(d.ok, true);
  assert.deepEqual(d.partes.map((p) => [p.s, p.o, p.f, p.v]), [[1, 'Secretaria Municipal de Educação', 'Educação', 3000], [-1, 'Secretaria de Obras', 'Urbanismo', 3000]]);
  assert.equal(ehSaude(troca, d), false); assert.equal(valorDe('R$ R$ 2,869,02'), 2869.02); assert.equal(valorDe('0001'), null);
  const errado = extrair(decreto(4002, 'ABRE CRÉDITO SUPLEMENTAR', 'Art. 1º Fica aberto o crédito no valor de R$ 500,00, por excesso de arrecadação.\n02.010 – Fundo Municipal de Saúde\n0010.0301.0001 – Saúde/Básica\nMaterial 400,00'));
  assert.equal(errado.ok, false); assert.equal(errado.v, 500); assert.equal(errado.origem, 'excesso'); assert.equal(ehSaude({}, errado), true);
  assert.deepEqual(extrair(decreto(4003, 'REVOGA O DECRETO Nº 4001/26', 'Art. 1º Fica revogado.')), { t: 'revoga', decreto: '4001/26' });
  const linha = (d2, id, dia) => ({ ...extrair(d2), id, titulo: d2.titulo, d: dia });
  const l = [linha(troca, 1, '2026-11-10'), linha(troca, 2, '2026-11-11'), linha(decreto(4002, 'ABRE CRÉDITO SUPLEMENTAR', 'Art. 1º valor de R$ 400,00, excesso de arrecadação.\n02.010 – Fundo Municipal de Saúde\n0010.0301.0001 – Saúde/Básica\nMaterial 400,00'), 3, '2026-12-01')];
  const r = orcamento(l); assert.equal(r.decretos.length, 2, 'o decreto publicado duas vezes conta uma'); assert.equal(r.novo, 400); assert.equal(r.movido, 3000);
  assert.deepEqual(r.grupos.map((x) => [x.nome, x.saldo]), [['Educação', 3000], ['Saúde', 400], ['Obras', -3000]]);
  const v = orcamento([...l, { t: 'revoga', decreto: '4001/26', id: 4, titulo: 'DECRETO 4003/26', d: '2026-12-02' }]); assert.equal(v.movido, 0); assert.equal(v.revogados, 1);
  assert.equal(orcamento(l, { de: '2026-12-01', ate: '2026-12-31' }).decretos.length, 1);
});

test('portaria: cargo e área, nunca o nome', () => {
  const port = (em, corpo) => ({ categoria: 'Portarias', titulo: 'PORTARIA RH 1/2026', texto: `PORTARIA RH Nº 1/2026\nde 1 de dezembro de 2026\n${em}\nO PREFEITO MUNICIPAL RESOLVE:\n${corpo}` });
  const a = extrair(port('NOMEIA PROFESSOR DE ARTES / FULANA INVENTADA DE TAL', 'Art. 1º Nomear FULANA INVENTADA DE TAL para o cargo efetivo de Professor de Artes, do quadro.'));
  assert.deepEqual([a.ato, a.vinculo, a.cargo, a.area], ['entrada', 'Efetivo', 'Professor de Artes', 'Educação']); assert.ok(!/fulana|inventada/i.test(JSON.stringify(a)));
  const b = extrair(port('EXONERA CICRANO INVENTADO', 'Art. 1º Exonerar o servidor do cargo em comissão de Diretor de Saúde, a partir de hoje.')); assert.deepEqual([b.ato, b.area], ['saida', 'Saúde']); assert.ok(!/cicrano/i.test(JSON.stringify(b)));
  assert.equal(extrair(port('NOMEIA MEMBROS DA COMISSÃO DE AVALIAÇÃO', 'Art. 1º x')), null); assert.equal(extrair(port('RETIFICA A PORTARIA 2/2026', 'Art. 1º x')), null);
  const p = pessoal([{ m: '2026-11', ato: 'entrada', cargo: 'Médico', area: 'Saúde', vinculo: 'Efetivo', n: 2 }, { m: '2026-12', ato: 'saida', cargo: 'Médico', area: 'Saúde', vinculo: 'Efetivo', n: 1 }]);
  assert.deepEqual([p.entradas, p.saidas, p.meses.length, p.cargos[0].entradas], [2, 1, 2, 2]); assert.equal(pessoal([{ m: '2026-11', ato: 'entrada', n: 2 }], '2026-12').entradas, 0);
});

const homologa = { categoria: 'Licitações', titulo: 'HOMOLOGAÇÃO PROCESSO ADMINISTRATIVO Nº 010/2026', texto: `MUNICÍPIO DE INDAIAL
PROCESSO ADMINISTRATIVO Nº 10/2026
PREGÃO ELETRÔNICO Nº 5/2026
Participantes vencedores
12345 - LOJA INVENTADA LTDA
Item Produto Unidade Quantidade Unitário Total
1 CANETA AZUL UNIDADE 100 1,50 150,00
ponta fina
2 PAPEL A4 CAIXA 10 200,00 2.000,00
Total do Fornecedor: 2.150,00
67890 - BELTRANO INVENTADO
Item Produto Unidade Quantidade Unitário Total
3 BORRACHA UNIDADE 10 1,00 10,00
Total do Fornecedor: 99,00
Total da Homologação: 2.249,00` };
test('licitação: vencedores, itens que batem com o total e a linha do tempo', () => {
  const d = extrair(homologa); assert.deepEqual([d.p, d.mod, d.num, d.fase, d.v], ['10/2026', 'Pregão', '5/2026', 'resultado', 2249]);
  assert.deepEqual(d.venc, [{ n: 'LOJA INVENTADA LTDA', v: 2150 }, { n: 'Pessoa física', v: 99 }], 'quem não é empresa não tem o nome guardado');
  assert.deepEqual(d.itens.map((x) => [x.d, x.u, x.q, x.p, x.e]), [['CANETA AZUL ponta fina', 'unidade', 100, 1.5, 0], ['PAPEL A4', 'caixa', 10, 200, 0]], 'soma que não bate não vira preço');
  assert.equal(fornecedor('JOSE INVENTADO 123.456.789-09'), 'JOSE INVENTADO'); assert.equal(lerItens('1 X UNIDADE 2 3,00 7,00', true).length, 0);
  const edital = extrair({ categoria: 'Licitações', titulo: 'PROCESSO ADMINISTRATIVO Nº 010/2025', texto: 'MUNICÍPIO DE INDAIAL - 10430\nPROCESSO ADMINISTRATIVO Nº 10/2026\nPREGÃO ELETRÔNICO Nº 5/2026 - 10430\nObjeto: Material de escritório para as escolas.\nInício da sessão: 20/01/2027 às 9h' });
  assert.deepEqual([edital.fase, edital.p, edital.abre], ['edital', '10/2026', '2027-01-20']);
  const l = [{ ...edital, id: 1, titulo: 'e', d: '2026-12-01' }, { ...d, id: 9, titulo: 'h', d: '2026-12-20', ni: 2 }], r = licitacoes(l, '2026-12-22');
  assert.equal(r.length, 1); assert.deepEqual([r[0].situacao, r[0].dias, r[0].passos.length, r[0].obj], ['Com resultado', 19, 2, 'Material de escritório para as escolas']);
  assert.equal(licitacoes([l[0]], '2026-12-22')[0].situacao, 'Recebendo propostas'); assert.equal(licitacoes([l[0]], '2027-01-21')[0].situacao, 'Aguardando resultado');
  const outro = { ...edital, org: 's', id: 2, titulo: 'x', d: '2026-12-02' }; assert.equal(licitacoes([l[0], outro], '2026-12-22').length, 2, 'a Saúde numera à parte');
  assert.equal(linhasPdf([{ str: 'B', transform: [1, 0, 0, 1, 50, 700], width: 5 }, { str: 'A', transform: [1, 0, 0, 1, 10, 700], width: 5 }, { str: 'C', transform: [1, 0, 0, 1, 10, 650], width: 5 }]).replace(/ +/g, ' ').trim().split('\n').filter(Boolean).join('|'), 'A B|C');
  assert.equal(precisaOriginal('', null), true);
});

test('contrato no Diário e na planilha do portal conta uma vez, com o que cada um tem', () => {
  const pub = (id, titulo, empresa, cnpj, data) => lerPublicacao({ id, titulo, categoria: 'Contratos', data, inicio: `CONTRATANTE: MUNICÍPIO DE INDAIAL\nCONTRATADA: ${empresa}\nCNPJ: ${cnpj}\nOBJETO: Mesas` });
  const diario = [pub(1, 'CONTRATO Nº 0001/2026', 'ALFA LTDA', '11.222.333/0001-81', '2026-12-01'), pub(2, 'CONTRATO Nº 0001/2026', 'ALFA LTDA', '11.222.333/0001-81', '2026-12-03'), pub(3, 'CONTRATO Nº 0002/2026', 'BETA LTDA', '22.333.444/0001-81', '2026-12-02')];
  const portal = contratosDaPlanilha({ ano: 2026, entidade: 'MUNICIPIO', colunas: ['Número', 'Contratado', 'CNPJ', 'Valor Total', 'Início', 'Vigência Final'].map((t) => ({ t })), linhas: [['1/2026', 'Alfa Ltda', '11222333000181', 5000, '2026-12-01', '2027-12-01'], ['2/2026', 'GAMA LTDA', '33444555000181', 70, '2026-12-01', null], ['9/2026', 'DELTA LTDA', '', 9, null, null]] });
  assert.equal(portal.length, 3);
  const r = juntarContratos(diario, portal); assert.deepEqual([r.lista.length, r.juntos, r.soPortal, r.repetidos], [4, 1, 2, 1], 'mesmo número com outra empresa não é o mesmo contrato');
  const x = r.lista.find((y) => y.id === 1); assert.equal(x.valor, 5000); assert.equal(x.fim, '2027-12-01');
  assert.equal(lerPublicacao({ id: 1, titulo: 'ATA DE REGISTRO DE PREÇOS Nº 1/2026', categoria: 'Ata de registro de preços', data: '2026-12-01', inicio: 'VALOR TOTAL: R$ R$ 1.300,00' }).valor, 1300);
  assert.deepEqual(contratosDaPlanilha({ ano: 2026, colunas: [{ t: 'Cor' }], linhas: [['azul']] }), []);
});

test('o que o app tem, o que falta e o envio repetido', () => {
  const env = (categoria, ano, criado_em, entidade = 'MUNICIPIO DE INDAIAL') => ({ tipo: 'ordem', entidade, ano, categoria, criado_em });
  const vazio = conferirDocumentos({ envios: [], tabelas: [], hoje: '2026-12-22' }); assert.deepEqual([vazio.tem, vazio.faltam, vazio.total], [0, 5, 5]); for (const x of vazio.arquivos) assert.ok(x.categoria || consulta(x.slug)?.link, x.slug);
  const B = 'I - Fornecimento de Bens', L = 'II - Locações', P = 'III - Prestação de Serviços', F = 'FUNDO MUNICIPAL DE SAÚDE', envios = [env(B, 2026, '2026-12-20'), env(P, 2026, '2026-10-01'), env(L, 2025, '2026-01-01'), env(B, 2025, '2026-12-20', F)];
  const d = conferirDocumentos({ envios, tabelas: [{ consulta: 'contratos-e-seus-aditivos', ano: 2026, criado_em: '2026-10-05' }, { consulta: 'obras', ano: 2020, criado_em: '2020-01-01' }], hoje: '2026-12-22' });
  assert.deepEqual(d.arquivos.map((x) => x.situacao), ['tem', 'velho', 'falta', 'falta', 'tem'], 'opcional e ano anterior não contam como falta');
  assert.deepEqual(d.arquivos[3].escolher, [['Entidade', 'Fundo Municipal de Saúde'], ['Categoria', P], ['Ano', 2026]]); assert.deepEqual(d.arquivos.map((x) => x.formato), ['PDF', 'PDF', 'PDF', 'PDF', 'XLSX ou CSV']);
  assert.equal(linhaDoEnvio(d.arquivos, env(P, 2026, '', F), '2026-12-22'), d.arquivos[3]); assert.equal(linhaDoEnvio(d.arquivos, env(L, 2026, ''), '2026-12-22'), null); assert.equal(linhaDoEnvio(d.arquivos, env(B, 2025, ''), '2026-12-22'), null);
  assert.deepEqual(foraDosTotais(envios), ['Município, 2026: locações e obras', 'Município, 2025: bens, serviços e obras', 'Fundo Municipal de Saúde, 2025: locações, serviços e obras']);
  assert.deepEqual(foraDosTotais(envios.slice(0, 2), { ano: 2026 }), ['Município, 2026: locações e obras', 'Fundo Municipal de Saúde: tudo']); assert.deepEqual(foraDosTotais([]), []); assert.deepEqual(foraDosTotais(envios, { entidade: F }).length, 1);
  const g = [{ chave: 'a', marca: '1' }, { chave: 'b', marca: '2' }, { chave: 'c', marca: null }];
  assert.ok(envioRepetido({ chave: 'a', marca: '1' }, g).igual); assert.equal(envioRepetido({ chave: 'z', marca: '2' }, g).outro.chave, 'b'); assert.ok(envioRepetido({ chave: 'a', marca: '9' }, g).antes); assert.ok(envioRepetido({ chave: 'c', marca: '9' }, g).antes); assert.deepEqual(envioRepetido({ chave: 'z', marca: '9' }, g), {});
  const n = [{ id: 5, d: '2026-12-20' }, { id: 3, d: '2026-11-01' }]; assert.equal(novidadesSaude(n, 0, '2026-12-22').length, 1); assert.equal(novidadesSaude(n, 5, '2026-12-22').length, 0); assert.equal(novidadesSaude(n, 2, '2026-12-22').length, 2);
});

test('arquivo enviado no link errado: o app reconhece pelo conteúdo, e na dúvida não adivinha', () => {
  const csv = (...l) => l.map((x) => x.split(';')), de = (r) => [r.certeza, r.slug];
  for (const x of GUIA.flatMap((g) => g.itens).filter((y) => y.so !== 'link')) assert.deepEqual(de(reconhecer(csv(x.nome, 'Coluna A;Coluna B', 'x;1', 'y;2'))), ['certa', x.slug], x.nome);
  assert.deepEqual(de(reconhecer(csv('Obra;Empresa;Situação;Valor', 'Ponte;ALFA LTDA;Andamento;1,00', 'Rua;BETA LTDA;Pronta;2,00'))), ['provavel', 'obras']);
  assert.deepEqual(de(reconhecer(csv('Número;Contratado;Objeto;Vigência;Contrato', '1;ALFA LTDA;Mesa;01/01/2027;1/2026', '2;BETA LTDA;Cadeira;01/01/2027;2/2026'))), ['provavel', 'contratos-e-seus-aditivos']);
  assert.deepEqual(de(reconhecer(csv('Coluna A;Coluna B', 'x;1', 'y;2'))), ['', '']);
  assert.notEqual(reconhecer(csv('Secretaria de Obras', 'Coluna A;Coluna B', 'x;1', 'y;2')).certeza, 'certa');
  assert.deepEqual(filtroDoArquivo(csv('Entidade: FUNDO MUNICIPAL DE SAÚDE;Exercício: 2025', 'A;B', 'x;1', 'y;2')), { entidade: 'FUNDO MUNICIPAL DE SAUDE', ano: 2025 });
});

test('contratos do portal: ano e número em colunas separadas, aditivos à parte, e a cópia de uma entidade não conta junto com a de todas', () => {
  const colunas = ['Contrato - Ano', 'Contrato - Número', 'Contrato - Status', 'Contrato - Situação', 'Aditivo - Tipo', 'Aditivo - Ano', 'Aditivo - Número', 'Objeto', 'Fornecedor - Nome Razão', 'Vigência - Início', 'Vigência - Fim', 'Vencimento', 'Valor'];
  const l = (n, ad, v, ini = '01/12/2026') => ['2026', n, 'Vigente', 'Ativo', ad && 'Prazo', ad && '2026', ad, 'Mesas', 'ALFA LTDA', ini, '01/12/2027', '01/12/2027', v];
  const t = { ano: 2026, ...lerConsulta([colunas, l('0244', '', '10,00'), l('0245', '', '20,00', 46357), l('0245', '1', '5,00'), l('0245', '2', '6,00')]) };
  const c = contratosDaPlanilha(t, t.linhas); assert.deepEqual(c.map((x) => [x.numero, x.tipo, x.valor, x.data, x.fim]), [['244/26', 'Contrato', 10, '2026-12-01', '2027-12-01'], ['245/26', 'Contrato', 20, '2026-12-01', '2027-12-01'], ['245/26', 'Aditivo', 5, '2026-12-01', '2027-12-01'], ['245/26', 'Aditivo', 6, '2026-12-01', '2027-12-01']]);
  assert.equal(juntarContratos([], c).lista.length, 4);
  const x = (id, entidade, ano = 2026, consulta = 'c') => ({ id, entidade, ano, consulta });
  assert.deepEqual([...repetidas([x(1, 'MUNICIPIO DE INDAIAL'), x(2, 'TODAS AS ENTIDADES'), x(3, 'MUNICIPIO DE INDAIAL', 2025), x(4, 'MUNICIPIO DE INDAIAL', 2026, 'd')])], [1]);
  assert.equal(filtroDoArquivo([['Entidade', 'Valor', 'Item'], ['MUNICIPIO DE INDAIAL', '1,00', 'a'], ['FUNDO MUNICIPAL DE SAUDE', '2,00', 'b']]).entidade, 'TODAS AS ENTIDADES');
});
