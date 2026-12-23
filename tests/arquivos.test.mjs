// Leitura de arquivos (zip do Word/LibreOffice, .doc antigo) e classificação por área; modelos RH a partir de arquivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paragrafosDocx, paragrafosOdt, textoDoc, classificar, lerZip, ehNorma, textoHtml } from '../public/app/ler-arquivo.js';
import { textoDoModelo, modeloDeTexto, analisarTexto } from '../public/app/rh-importar.js';
import { valoresIniciais } from '../public/app/rh-modelos.js';

test('parágrafos e tabelas do Word (.docx)', () => {
  const xml = '<w:document><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:t>TÍTULO</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t xml:space="preserve">Eu </w:t></w:r><w:r><w:t>______, CPF</w:t></w:r><w:r><w:br/><w:t>linha 2</w:t></w:r></w:p>'
    + '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>DATA</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Motivo</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  const ps = paragrafosDocx(xml);
  assert.deepEqual(ps[0], { texto: 'TÍTULO', alinhar: 'centro' });
  assert.equal(ps[1].texto, 'Eu ______, CPF'); assert.equal(ps[2].texto, 'linha 2');
  assert.deepEqual(ps[3].tabela, [['DATA', 'Motivo']]);
});

test('parágrafos do LibreOffice (.odt)', () => {
  const xml = '<office:text><text:p text:style-name="P1">Exmo.<text:s/>Sr.</text:p><text:p/><text:h>Seção</text:h>'
    + '<table:table><table:table-row><table:table-cell><text:p>A</text:p></table:table-cell><table:table-cell/></table:table-row></table:table></office:text>';
  const ps = paragrafosOdt(xml);
  assert.equal(ps[0].texto, 'Exmo. Sr.'); assert.equal(ps[1].texto, ''); assert.equal(ps[2].texto, 'Seção');
  assert.deepEqual(ps[3].tabela, [['A', '']]);
});

test('zip com arquivo guardado sem compressão', async () => {
  // zip mínimo com "a.txt" = "oi" (método 0)
  const nome = new TextEncoder().encode('a.txt'), dados = new TextEncoder().encode('oi');
  const local = new Uint8Array(30 + nome.length + dados.length), dv = new DataView(local.buffer);
  dv.setUint32(0, 0x04034b50, true); dv.setUint16(26, nome.length, true); local.set(nome, 30); local.set(dados, 30 + nome.length);
  const central = new Uint8Array(46 + nome.length), dc = new DataView(central.buffer);
  dc.setUint32(0, 0x02014b50, true); dc.setUint32(20, dados.length, true); dc.setUint16(28, nome.length, true); dc.setUint32(42, 0, true); central.set(nome, 46);
  const fim = new Uint8Array(22), df = new DataView(fim.buffer);
  df.setUint32(0, 0x06054b50, true); df.setUint16(10, 1, true); df.setUint32(16, local.length, true);
  const zip = await lerZip(new Uint8Array([...local, ...central, ...fim]).buffer);
  assert.equal(new TextDecoder().decode(await zip['a.txt']()), 'oi');
});

test('Word antigo (.doc): texto legível em 8 bits', () => {
  const t = 'Legislação sobre alimentos e outros\rCarteira de saúde: art. 87\r';
  const bytes = new Uint8Array([0, 1, 2, ...[...t].map((c) => c.charCodeAt(0)), 0, 0, 3]);
  const r = textoDoc(bytes.buffer);
  assert.match(r, /Legislação sobre alimentos/); assert.match(r, /Carteira de saúde: art\. 87/);
});

test('classificação por área e tipo', () => {
  assert.deepEqual(classificar('RESOLUÇÃO-RDC Nº 216, DE 15 DE SETEMBRO DE 2004\nDispõe sobre Regulamento Técnico de Boas Práticas para Serviços de Alimentação.', 'RDC_216.pdf'),
    { titulo: 'RESOLUÇÃO-RDC Nº 216, DE 15 DE SETEMBRO DE 2004', tipo: 'RDC', area: 'Alimentos' });
  assert.equal(classificar('NR 24 - NORMA REGULAMENTADORA 24\nCONDIÇÕES SANITÁRIAS E DE CONFORTO NOS LOCAIS DE TRABALHO', 'NR 24.pdf').area, 'Saúde do Trabalhador');
  assert.equal(classificar('LEI COMPLEMENTAR Nº 121 DE 21 DE DEZEMBRO DE 2011\nINSTITUI O CÓDIGO SANITÁRIO DO MUNICÍPIO DE INDAIAL. habitação esgoto', 'x.pdf').area, 'Geral');
  assert.equal(classificar('DECRETO Nº 24.980 REGULAMENTA ... QUE DISPÕEM SOBRE HABITAÇÃO URBANA E RURAL.', 'd.pdf').area, 'Habitação e Saneamento');
  const c = classificar('Lei complementar 121/11\nCarteira de saúde: art. 87', 'colinha Legislação de alimentos.doc');
  assert.equal(c.tipo, 'Resumo / colinha'); assert.equal(c.area, 'Alimentos');
  assert.ok(ehNorma('RDC')); assert.ok(!ehNorma('Resumo / colinha'));
});

test('modelo RH a partir de arquivo: campos adivinhados', () => {
  const ps = [{ texto: 'NOTIFICAÇÃO DE FOLGAS', alinhar: '' },
    { texto: 'Informamos que o(a) servidor(a)_______________, ocupante do cargo de ___________, tem direito a ______ (____) dias, com início em ________.', alinhar: '' },
    { tabela: [['DATA', 'Horário', 'Motivo'], ['', '', '']] },
    { texto: 'Indaial, ____________ de 2026.', alinhar: '' },
    { texto: '_______________________', alinhar: '' }, { texto: 'Chefe Imediato', alinhar: '' },
    { texto: 'Nome: NOME COMPLETO DO(A) ESTAGIÁRIO(A)', alinhar: '' }, { texto: 'Telefone:', alinhar: '' }];
  const t = textoDoModelo(ps);
  assert.match(t, /^## NOTIFICAÇÃO DE FOLGAS/);
  assert.match(t, /servidor\(a\) \{\{Nome completo\}\}, ocupante do cargo de \{\{Cargo\}\}/);
  assert.match(t, /\{\{Quantidade:numero\}\} \(\{\{Quantidade:extenso\}\}\) dias, com início em \{\{Início:data\}\}/);
  assert.match(t, /\[tabela: DATA \| Horário \| Motivo\]/);
  assert.match(t, /Indaial, \{\{hoje\}\}\./);
  assert.match(t, /\[assinatura: Chefe Imediato\]/);
  assert.match(t, /Nome: \{\{Nome completo\}\}/);
  assert.match(t, /Telefone: \{\{Telefone\}\}/);
  const m = modeloDeTexto({ id: 'u1', nome: 'Folgas', texto: t });
  const ks = m.campos.map((c) => c.k);
  assert.deepEqual(ks.filter((k) => ['nome_completo', 'cargo', 'telefone', 'data_doc', 'tabela'].includes(k)).sort(), ['cargo', 'data_doc', 'nome_completo', 'tabela', 'telefone']);
  const v = valoresIniciais(m, { nome_completo: 'Ana Teste', cargo: 'Fiscal' }, '2026-12-17');
  v.c_quantidade = '3'; v.tabela = [{ c0: '2026-12-20', c1: '08:00', c2: 'Plantão' }];
  const blocos = m.montar(v), j = JSON.stringify(blocos);
  assert.match(j, /\*\*Ana Teste\*\*/); assert.match(j, /\*\*3\*\* \(três\) dias/); assert.match(j, /17 de dezembro de 2026/);
  assert.deepEqual(blocos.find((b) => b.t === 'tabela').linhas, [['20/12/2026', '08:00', 'Plantão']]);
  assert.ok(!/undefined|NaN/.test(j));
});

test('modelo RH a partir de arquivo já preenchido: acha os dados de alguém', () => {
  const P = (...l) => l.map((texto) => ({ texto, alinhar: '' }));
  const t = textoDoModelo(P('Eu Ana Teste da Silva, brasileiro(a), estado civil: casado(a), residente e domiciliado(a) na cidade de Indaial, inscrito(a) no CPF sob n° 123.456.789-00, servidor(a) público(a) municipal, ocupante do cargo de Fiscal Sanitário, venho requerer 30 (trinta) dias de férias em gozo, de acordo com o artigo 93º da Lei 105/10, com início em 05/01/2027.',
    'Telefone: (47) 99123-4567', 'Indaial, 18 de dezembro de 2026.'));
  assert.match(t, /^Eu \{\{Nome completo\}\}, \{\{Nacionalidade\}\}, estado civil: \{\{Estado civil\}\}, .* cidade de \{\{Cidade onde mora\}\}, .* CPF sob n° \{\{CPF\}\}, .* cargo de \{\{Cargo\}\}, venho requerer \{\{Dias:numero\}\} \(\{\{Dias:extenso\}\}\) dias .* Lei 105\/10, com início em \{\{Início:data\}\}\./);
  assert.match(t, /Telefone: \{\{Telefone\}\}/); assert.match(t, /Indaial, \{\{hoje\}\}\./);
  const m = modeloDeTexto({ id: 'u2', nome: 'Férias', texto: t });
  const ks = m.campos.map((c) => c.k);
  for (const k of ['nome_completo', 'nacionalidade', 'estado_civil', 'cidade', 'cpf', 'cargo', 'telefone']) assert.ok(m.campos.find((c) => c.k === k)?.perfil, k);
  assert.ok(ks.includes('c_dias') && ks.includes('c_inicio'));
});

test('modelo RH: formulário com rótulos, datas, horários e os dados de quem envia', () => {
  const P = (...l) => l.map((texto) => ({ texto, alinhar: '' }));
  const f = textoDoModelo(P('Nome: Maria Souza', 'CPF:              RG:', 'Data de nascimento: 12/03/1985', 'Endereço: Rua das Flores, 123', 'E-mail: maria@exemplo.com', 'Matrícula: 12345',
    'Nome do servidor: ………………', 'Cargo: [CARGO]', 'Conforme Lei Complementar nº 121/2011, processo 1234-2026.', 'Trabalhei 8 (oito) horas no dia 10/12/2026, das 18:00 às 22:00, no período de 05/01/2027 a 03/02/2027.'));
  for (const c of ['Nome: {{Nome completo}}', 'CPF: {{CPF}} RG: {{RG}}', 'Data de nascimento: {{Data de nascimento}}', 'Endereço: {{Endereço (rua e número)}}', 'E-mail: {{E-mail pessoal}}',
    'Matrícula: {{Matrícula}}', 'Nome do servidor: {{Nome completo}}', 'Cargo: {{Cargo}}', 'Lei Complementar nº 121/2011, processo 1234-2026.',
    '{{Horas:numero}} ({{Horas:extenso}}) horas no dia {{Dia:data}}, das {{Entrada:hora}} às {{Saída:hora}}', 'período de {{Início:data}} a {{Término:data}}']) assert.ok(f.includes(c), c);
  const m = modeloDeTexto({ id: 'u3', nome: 'x', texto: f });
  assert.equal(m.campos.find((c) => c.k === 'nascimento').tipo, 'data');
  assert.equal(m.campos.find((c) => c.k === 'c_entrada').tipo, 'hora');
  // Dados de quem envia, escritos iguais no arquivo, e o nome debaixo da assinatura.
  const d = textoDoModelo(P('A servidora ANA TESTE DA SILVA, Fiscal Sanitário, CPF 12345678900, fone 47 98888-7777.', '____________________', 'Ana Teste da Silva'),
    { nome_completo: 'Ana Teste da Silva', cpf: '123.456.789-00', telefone: '(47) 98888-7777', cargo: 'Fiscal Sanitário' });
  assert.equal(d, 'A servidora {{Nome completo}}, {{Cargo}}, CPF {{CPF}}, fone {{Telefone}}.\n\n[assinatura: {{Nome completo}}]');
  const ma = modeloDeTexto({ id: 'u4', nome: 'x', texto: d });
  const ass = ma.montar({ nome_completo: 'Bruno Lima' }).find((b) => b.t === 'assinatura');
  assert.equal(ass.texto, 'Bruno Lima');
});

test('texto do modelo: blocos especiais', () => {
  const { blocos } = analisarTexto('# TÍTULO\n\n>> Indaial, {{hoje}}.\n\n[nota: só com carimbo]\n\n[assinatura: Servidor]');
  assert.deepEqual(blocos.map((b) => b.t), ['titulo', 'direita', 'nota', 'espaco', 'assinatura']);
});

test('planilhas (.xlsx e .ods) viram uma linha por linha da planilha', async () => {
  const { textosCompartilhados, linhasPlanilhaXlsx, linhasOds } = await import('../public/app/ler-arquivo.js');
  const comp = textosCompartilhados('<sst><si><t>CNAE</t></si><si><r><t>Padaria </t></r><r><t>e confeitaria</t></r></si></sst>');
  assert.deepEqual(comp, ['CNAE', 'Padaria e confeitaria']);
  const xml = '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2"><v>4721102</v></c><c r="B2" t="s"><v>1</v></c><c r="C2"/></row>'
    + '<row r="3"><c r="A3" t="inlineStr"><is><t>Só &amp; texto</t></is></c></row><row r="4"/></sheetData>';
  assert.deepEqual(linhasPlanilhaXlsx(xml, comp), ['CNAE', '4721102 | Padaria e confeitaria', 'Só & texto']);
  const ods = '<office:spreadsheet><table:table table:name="Atividades"><table:table-row><table:table-cell><text:p>4723-7/00</text:p></table:table-cell>'
    + '<table:table-cell table:number-columns-repeated="1000"/><table:table-cell><text:p>Bebidas</text:p></table:table-cell></table:table-row>'
    + '<table:table-row table:number-rows-repeated="100"><table:table-cell/></table:table-row></table:table></office:spreadsheet>';
  assert.equal(linhasOds(ods), '### Atividades\n4723-7/00 | Bebidas');
});

test('busca de vários itens (códigos CNAE) mostra as linhas de cada um', async () => {
  const { itensDaBusca, buscarItens, destacar } = await import('../public/app/busca-itens.js');
  const itens = itensDaBusca(`4721.1/02.00 - PADARIA E CONFEITARIA COM PREDOMINÂNCIA DE REVENDA
4729.6/99.00 - COMÉRCIO VAREJISTA DE PRODUTOS ALIMENTÍCIOS EM GERAL OU ESPECIALIZADO EM PRODUTOS
ALIMENTÍCIOS NÃO ESPECIFICADOS ANTERIORMENTE
4723.7/00.00 - COMÉRCIO VAREJISTA DE BEBIDAS
licença sanitária`);
  assert.equal(itens.length, 4);
  assert.deepEqual(itens[0].codigo, ['4721', '1', '02', '00']);
  assert.match(itens[1].descricao, /ESPECIFICADOS ANTERIORMENTE$/);
  assert.deepEqual(itens[3].palavras, ['licenca', 'sanitaria']);
  const linhas = [
    'Código | Atividade | Risco',
    '4721-1/02 | Padaria e confeitaria com predominância de revenda | Médio',
    '4721102 | outra tabela',
    '47211020 | não é o mesmo número',
    '14721-1/02 | também não',
    'Comércio varejista de bebidas | sem código',
    '4723-7/00 | Bebidas | Baixo',
    '4729.6/99.00 | Alimentos em geral',
    'Precisa de Licença Sanitária para funcionar',
  ];
  const r = buscarItens(linhas, itens);
  assert.deepEqual(r[0].achados.map((a) => a.n), [1, 2]);
  assert.deepEqual(r[1].achados.map((a) => a.n), [7]);
  assert.deepEqual(r[2].achados.map((a) => a.n), [5, 6]);
  assert.deepEqual(r[3].achados.map((a) => a.n), [8]);
  assert.deepEqual(destacar(linhas[1], itens[0])[0], { t: '4721-1/02', marca: true });
  assert.equal(destacar(linhas[8], itens[3]).find((x) => x.marca).t, 'Licença');
});

test('linha da busca colorida pelo nível de risco', async () => {
  const { riscoDasLinhas } = await import('../public/app/busca-itens.js');
  const r = riscoDasLinhas(['Código | Atividade | Nível de risco', '4721-1/02 | Padaria | ALTO', '4723-7/00 | Bebidas | Médio', '4772-5/00 | Cosméticos | medio',
    '9602-5/01 | Alto da Glória | Baixo', '### Outra aba', 'Lista com risco alto no texto', 'Código;Descrição;Grau de risco', '4729699;Alimentos;Medio']);
  assert.deepEqual([1, 2, 3, 4, 6, 8].map(r), ['alto', 'medio', 'medio', '', 'alto', 'medio']);
});

test('código CNAE da linha e o endereço da atividade no site do IBGE', async () => {
  const { cnaeDaLinha, linkIBGE } = await import('../public/app/busca-itens.js');
  const casos = { '0111-3/01 | Cultivo de arroz | I - Baixo': '0111301', '5620101;Refeições;Alto': '5620101', '4721.1/02.00 - PADARIA E CONFEITARIA': '4721102',
    'Ver a atividade 5620-1/01 na lista': '5620101', 'Código CNAE | Descrição | Nível de Risco': '', 'RESOLUÇÃO NORMATIVA n° 01, de 12 de setembro de 2025': '',
    'CNPJ 12.345.678/0001-90': '', 'Telefone 3333-4444': '', 'Condomínios residenciais para idosos | III - Alto': '' };
  for (const [l, c] of Object.entries(casos)) assert.equal(cnaeDaLinha(l), c, l);
  assert.equal(linkIBGE('5620101'), 'https://concla.ibge.gov.br/busca-online-cnae.html?subclasse=5620101&tipo=cnae&versao=9&view=subclasse');
});

test('sugestões do documento enquanto escreve o item (a partir de 3 letras)', async () => {
  const { sugestoesDoItem } = await import('../public/app/busca-itens.js');
  const linhas = ['Código | Atividade | Grau de risco', '4721-1/02 | Padaria e confeitaria com predominância de revenda | Médio',
    '4723-7/00 | Comércio varejista de bebidas | Baixo', '4721-1/04 | Padaria (fabricação própria) | Alto', 'Texto solto sobre padaria artesanal'];
  assert.deepEqual(sugestoesDoItem(linhas, 'pa'), []);
  assert.deepEqual(sugestoesDoItem(linhas, 'PADA').map((x) => x.texto), ['4721-1/02 - Padaria e confeitaria com predominância de revenda',
    '4721-1/04 - Padaria (fabricação própria)', 'Texto solto sobre padaria artesanal']);
  assert.deepEqual(sugestoesDoItem(linhas, '47237').map((x) => x.texto), ['4723-7/00 - Comércio varejista de bebidas']);
  assert.deepEqual(sugestoesDoItem(linhas, 'grau').map((x) => x.n), [0]);
  assert.equal(sugestoesDoItem(linhas, 'padaria', 1).length, 1);
});

test('página .html antiga (Windows-1252) é lida sem perder os acentos', () => {
  const latin = Uint8Array.from([...'<p>Minist\xe9rio da Sa\xfade</p>'].map((c) => c.charCodeAt(0)));
  assert.equal(textoHtml(latin.buffer), '<p>Ministério da Saúde</p>');
  assert.equal(textoHtml(new TextEncoder().encode('<p>Ministério</p>').buffer), '<p>Ministério</p>');
});

test('limite de tamanho: 2 MB para todos, 25 MB para o Administrador, igual no banco', async () => {
  const { separarPorTamanho, limiteTexto, LIMITE_GERAL, LIMITE_ADMINISTRADOR } = await import('../public/app/arquivo-limite.js');
  const f = (name, size) => ({ name, size }), lista = [f('certo.pdf', LIMITE_GERAL), f('foto.jpg', LIMITE_GERAL + 1), f('enorme.zip', LIMITE_ADMINISTRADOR + 1)];
  for (const n of ['fiscal', 'administrativo', 'coordenacao', undefined]) {
    const r = separarPorTamanho(lista, n);
    assert.deepEqual(r.cabem.map((x) => x.name), ['certo.pdf']);
    assert.match(r.aviso, /limite de 2 MB por arquivo: "foto\.jpg" \(2,1 MB\), "enorme\.zip" \(25,1 MB\)\..*Administrador/);
  }
  const adm = separarPorTamanho(lista, 'administrador');
  assert.deepEqual(adm.cabem.map((x) => x.name), ['certo.pdf', 'foto.jpg']);
  assert.doesNotMatch(adm.aviso, /Administrador/);
  assert.equal(limiteTexto('administrador'), '25 MB');
  assert.equal(separarPorTamanho(lista.slice(0, 1), 'fiscal').aviso, '');
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../supabase/arquivos-limite.sql', import.meta.url), 'utf8'), new RegExp(`bytes <= ${LIMITE_GERAL} `));
});
