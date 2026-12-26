// Retornos, leitura de normas e regras do banco. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { situacao, ordenarRetornos, lerPlanilha, trechoHTML, sugerirUsuario, linkMapa, comCidade } from '../public/app/regras.js';
import { lerNorma, htmlParaLinhas } from '../public/app/legis-texto.js';
import { lerSenado, lerAlesc, lerAnvisa, lerDoe, pdfsDoe, textoDoe, enderecoPlanalto, enderecosVigencia, revogacaoCitada, doeBusca, ruasOverpass, lerDomRss, textoDom, domRss, domTextoUrl, termosAchados, lerDomEntidade, domEntidadeUrl, textoXmlWord, textoXmlOdt, textoDoc, textoRtf, textoPuro, textoLinhasPdf } from '../supabase/functions/legislacao/fontes.js';

test('situação do retorno junta status e dias em atraso', () => {
  assert.equal(situacao({ data_retorno: '2026-12-11' }, '2026-12-16').texto, 'Atrasado há 5 dias');
  assert.equal(situacao({ data_retorno: '2026-12-11' }, '2026-12-16').atraso, true);
  assert.equal(situacao({ data_retorno: '2026-12-15' }, '2026-12-16').texto, 'Atrasado há 1 dia');
  assert.equal(situacao({ data_retorno: '2026-12-16' }, '2026-12-16').texto, 'Retorno hoje');
  assert.equal(situacao({ data_retorno: '2027-02-08' }, '2026-12-16').texto, 'Faltam 54 dias');
  assert.equal(situacao({ data_retorno: '2026-12-01', concluido_em: '2026-12-10' }, '2026-12-16').texto, 'Concluído em 10/12');
  const l = ordenarRetornos([{ id: 'a', data_retorno: '2027-01-01' }, { id: 'b', data_retorno: '2026-12-01' }, { id: 'c', data_retorno: '2026-11-01', concluido_em: '2026-11-02' }], '2026-12-16');
  assert.deepEqual(l.map((x) => x.id), ['b', 'a', 'c']);
});

test('usuário sugerido: primeiro nome e iniciais dos sobrenomes', () => {
  assert.equal(sugerirUsuario('Guilherme Luiz Ventura'), 'guilherme.lv');
  assert.equal(sugerirUsuario('  Maria da Conceição dos Santos '), 'maria.cs');
  assert.equal(sugerirUsuario('Ângela'), 'angela');
  assert.equal(sugerirUsuario('Guilherme Luiz Ventura', ['guilherme.lv', 'guilherme.lv2']), 'guilherme.lv3');
  assert.equal(sugerirUsuario(''), '');
});

test('retorno em contato e link do mapa', () => {
  const s = situacao({ data_retorno: '2026-12-11', em_contato: true }, '2026-12-16');
  assert.equal(s.contato, true); assert.equal(s.texto, 'Em contato · atrasado há 5 dias');
  assert.equal(situacao({ data_retorno: '2026-12-20', em_contato: true }, '2026-12-16').contato, undefined, 'só conta depois do atraso');
  assert.equal(comCidade('Rua Tiradentes, 100'), 'Rua Tiradentes, 100, Indaial - SC');
  assert.equal(comCidade('Rua XV, 5, Blumenau'), 'Rua XV, 5, Blumenau');
  assert.equal(linkMapa('Rua das Flores, 100 - Indaial'), 'https://www.google.com/maps/search/?api=1&query=Rua%20das%20Flores%2C%20100%20-%20Indaial');
});

test('lê as linhas copiadas da planilha de retornos', () => {
  const tsv = ['ESTABELECIMENTO\tENDEREÇO\tDATA VISTORIA\tDIAS PARA RETORNO\tDATA RETORNO\tSTATUS\tDIAS EM ATRASO\tOBS',
    'Mercado Exemplo\tRua A, 1\t11/12/2026\t58\t08/02/2027\tAGUARDANDO\tAGUARDANDO\tprazo do recesso',
    'Sem data\tRua B\t\t10\t\t\t\t',
    'Lanchonete Teste\tRua C, 3\t30/11/2026\t\t11/12/2026\tRETORNO\t5 dias\t'].join('\n');
  const r = lerPlanilha(tsv);
  assert.equal(r.itens.length, 2); assert.equal(r.ignoradas, 1);
  assert.deepEqual(r.itens[0], { estabelecimento: 'Mercado Exemplo', endereco: 'Rua A, 1', data_vistoria: '2026-12-11', dias_retorno: 58, observacao: 'prazo do recesso' });
  assert.equal(r.itens[1].dias_retorno, 10, 'sem a coluna de dias, calcula pela data de retorno como a planilha (vistoria + dias + 1)');
  assert.equal(lerPlanilha('Bar;Rua;01/12/2026;30').itens[0].dias_retorno, 30, 'CSV com ponto e vírgula, sem título');
});

test('planilha: data que não existe e prazo fora do limite ficam de fora, com o motivo, e o resto entra', () => {
  const r = lerPlanilha('Bom;Rua A;10/12/2026;15\nData ruim;Rua B;31/02/2026;5\nSem data;Rua C;;5\nPrazo;Rua D;10/12/2026;9999\nBissexto;Rua E;29/02/2028;5');
  assert.deepEqual(r.itens.map((i) => i.estabelecimento), ['Bom', 'Bissexto']);
  assert.equal(r.ignoradas, 3);
  assert.match(r.motivos.join('|'), /Data ruim: a data "31\/02\/2026" não existe\|Sem data: sem a data da vistoria\|Prazo: os dias/);
});

test('trecho da busca vira HTML seguro', () => {
  assert.equal(trechoHTML('a \x01pia\x02 <script>'), 'a <mark>pia</mark> &lt;script&gt;');
});

test('lê uma norma no formato do Planalto: artigos, revogados riscados e alterações', () => {
  const h = `<p><b>LEI Nº 9.999, DE 2 DE MARÇO DE 2001.</b></p><p>Dispõe sobre normas sanitárias de exemplo.</p>
    <p>CAPÍTULO I</p><p>DAS DISPOSIÇÕES GERAIS</p><p>Art. 1&ordm; Texto do primeiro.</p>
    <p><strike>Art. 2º Texto antigo.</strike></p><p>Art. 2º Texto novo. <a href="x">(Redação dada pela Lei nº 12.345, de 2010)</a></p>
    <p>Art. 3º <a>(Revogado pela Lei nº 13.000, de 2015)</a></p><p>Art. 4º Lista: <strike>I - um;<br>II - dois</strike></p>`;
  const r = lerNorma(h, { html: true });
  assert.deepEqual([r.meta.tipo, r.meta.numero, r.meta.data], ['Lei', '9.999', '2001-03-02']);
  assert.match(r.meta.ementa, /^Dispõe sobre normas sanitárias/);
  const arts = r.dispositivos.filter((d) => d.tipo === 'artigo');
  assert.deepEqual(arts.map((d) => [d.rotulo, d.revogado]), [['Art. 1º', false], ['Art. 2º', true], ['Art. 2º', false], ['Art. 3º', true], ['Art. 4º', false]]);
  assert.equal(r.dispositivos.find((d) => d.tipo === 'capitulo').texto, 'CAPÍTULO I\nDAS DISPOSIÇÕES GERAIS');
  assert.deepEqual(r.eventos.map((e) => [e.tipo, e.ato, e.dispositivos]), [['altera', 'Lei nº 12.345, de 2010', 'Art. 2º'], ['revoga_parcial', 'Lei nº 13.000, de 2015', 'Art. 3º']]);
  assert.deepEqual(htmlParaLinhas('<p><s>a<br>b</s> c</p>'), ['~~a~~', '~~b~~ c'], 'riscado que atravessa linhas');
});

test('itens numerados de anexo (RDC) viram partes próprias', () => {
  const r = lerNorma('RESOLUÇÃO - RDC Nº 216, DE 15 DE SETEMBRO DE 2004\nDispõe sobre Boas Práticas.\nArt. 1º Aprovar.\nANEXO\n4.1.3 As instalações sanitárias...\n4.1.4 O dimensionamento...');
  assert.equal(r.meta.tipo, 'RDC'); assert.equal(r.meta.numero, '216');
  assert.deepEqual(r.dispositivos.filter((d) => d.tipo === 'artigo').map((d) => d.rotulo), ['Art. 1º', 'Item 4.1.3', 'Item 4.1.4']);
});

test('a função do servidor usa a mesma leitura de normas do app', () => {
  const a = readFileSync(new URL('../public/app/legis-texto.js', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../supabase/functions/legislacao/legis-texto.js', import.meta.url), 'utf8');
  assert.equal(a, b, 'copie public/app/legis-texto.js para supabase/functions/legislacao/');
});

// Regras de acesso e busca no banco: roda se houver um Postgres local (variável PGTESTE="host porta").
test('ementa de várias linhas: junta até o ponto, pula avisos e tira endereços de sites', () => {
  const ementa = (t) => lerNorma(t).meta.ementa;
  assert.equal(ementa('RESOLUÇÃO DE DIRETORIA COLEGIADA – RDC Nº 275, DE 21 DE OUTUBRO DE 2002 (*)\n(Publicada em DOU nº 206, de 23 de outubro de 2002)\nDispõe sobre o Regulamento Técnico de\nProcedimentos Operacionais Padronizados\naplicados aos Estabelecimentos\nProdutores/Industrializadores de Alimentos\ne a Lista de Verificação das Boas Práticas\nde Fabricação em Estabelecimentos\nProdutores/Industrializadores de Alimentos.\nA Diretoria Colegiada da Agência Nacional de Vigilância Sanitária no uso da\nArt. 1º Aprovar.'),
    'Dispõe sobre o Regulamento Técnico de Procedimentos Operacionais Padronizados aplicados aos Estabelecimentos Produtores/Industrializadores de Alimentos e a Lista de Verificação das Boas Práticas de Fabricação em Estabelecimentos Produtores/Industrializadores de Alimentos.');
  assert.equal(ementa('DECRETO ESTADUAL No. 31.455, de 20 de fevereiro de 1987.\nRegulamenta os artigos 30 e 31 da Lei no. 6.320, de 20 de dezembro de\n1983, que dispõem sobre Alimentos e Bebidas.\nO GOVERNADOR DO ESTADO DE SANTA CATARINA, usando da competência\nDECRETA:\nArt. 1º - Para efeitos.'),
    'Regulamenta os artigos 30 e 31 da Lei no. 6.320, de 20 de dezembro de 1983, que dispõem sobre Alimentos e Bebidas.');
  assert.equal(ementa('LEI Nº 13.589, DE 4 DE JANEIRO DE 2018.\nDispõe sobre a manutenção de instalações e\nMensagem de veto\nequipamentos de sistemas de climatização de ambientes.\nO PRESIDENTE DA REPÚBLICA Faço saber que\nArt. 1º Todos.'),
    'Dispõe sobre a manutenção de instalações e equipamentos de sistemas de climatização de ambientes.');
  assert.equal(ementa('DECRETO Nº 24.980, DE 14 DE MARÇO DE 1985\nREGULAMENTA OS ARTIGOS 25, § 1º E 2º E 26 DA LEI Nº\n6.320 (http://leisestaduais.com.br/sc/lei-ordinaria-n-6320-\n1983-santa-catarina-dispoe)\nDE 20 DE DEZEMBRO DE 1983, QUE DISPÕEM SOBRE\nHABITAÇÃO URBANA E RURAL.\nO GOVERNADOR DO ESTADO DE SANTA CATARINA, usando\nArt. 1º Para.'),
    'REGULAMENTA OS ARTIGOS 25, § 1º E 2º E 26 DA LEI Nº 6.320 DE 20 DE DEZEMBRO DE 1983, QUE DISPÕEM SOBRE HABITAÇÃO URBANA E RURAL.');
  assert.equal(ementa('RESOLUÇÃO - RE Nº 09, DE 16 DE JANEIRO DE 2003\n(Publicada no DOU nº14, de 20 de janeiro de 2003)\nO Diretor da Diretoria Colegiada da Agência\nArt. 1º Determinar.'), '');
  assert.equal(lerNorma('DECRETO ESTADUAL No. 31.455, de 20 de fevereiro de 1987.\nRegulamenta os artigos.').meta.numero, '31.455');
});

test('norma sem ementa: o resumo é o subtítulo da NR ou o que o Art. 1º determina', () => {
  const resumo = (t) => lerNorma(t).meta.resumo;
  assert.equal(resumo('RESOLUÇÃO - RE Nº 09, DE 16 DE JANEIRO DE 2003\n(Publicada no DOU nº14, de 20 de janeiro de 2003)\nO Diretor da Diretoria Colegiada da Agência Nacional\nconsiderando o interesse sanitário;\nArt. 1º Determinar a publicação de Orientação Técnica elaborada por Grupo Técnico Assessor, sobre\nPadrões Referenciais de Qualidade do Ar Interior, em anexo.\nArt. 2º Esta Resolução entra em vigor.'),
    'Determinar a publicação de Orientação Técnica elaborada por Grupo Técnico Assessor, sobre Padrões Referenciais de Qualidade do Ar Interior, em anexo.');
  assert.equal(resumo('09/07/2019 NR 24 - NORMA REGULAMENTADORA 24\nNR 24 - NORMA REGULAMENTADORA 24\nCONDIÇÕES SANITÁRIAS E DE CONFORTO NOS LOCAIS DE TRABALHO\nSumário\n24.1 Instalações sanitárias'),
    'Condições sanitárias e de conforto nos locais de trabalho.');
  assert.equal(resumo('LEI Nº 13.589, DE 4 DE JANEIRO DE 2018.\nDispõe sobre a manutenção de instalações.\nArt. 1º Todos.'), 'Dispõe sobre a manutenção de instalações.');
});

test('vigência: outra norma que revoga (no todo ou em parte) e endereços do Planalto', () => {
  const rdc = { tipo: 'RDC', numero: '216', ano: 2004 };
  assert.equal(revogacaoCitada('Art. 10. Fica revogada a Resolução RDC nº 216, de 15 de setembro de 2004.', rdc), 'total');
  assert.equal(revogacaoCitada('Art. 30. Revoga-se a Resolução - RDC n° 216/2004.', rdc), 'total');
  assert.equal(revogacaoCitada('Art. 9º Ficam revogados os arts. 5º e 6º da RDC nº 216, de 2004.', rdc), 'parcial');
  assert.equal(revogacaoCitada('§ 2º (Revogado pela RDC nº 216, de 2004)', rdc), null, '"revogado pela" fala do próprio dispositivo');
  assert.equal(revogacaoCitada('Art. 3º Revogam-se as disposições em contrário.', rdc), null);
  assert.equal(revogacaoCitada('Art. 5º Fica revogada a RDC nº 2160, de 2004.', rdc), null, 'outro número');
  assert.equal(revogacaoCitada('Art. 9º Revoga-se a RDC nº 216, de 1990.', rdc), null, 'outro ano');
  assert.deepEqual(enderecosVigencia({ tipo: 'Lei', numero: '6.437', ano: 1977, esfera: 'federal' }),
    ['https://www.planalto.gov.br/ccivil_03/leis/l6437.htm', 'https://www.planalto.gov.br/ccivil_03/leis/l6437compilado.htm']);
  assert.deepEqual(enderecosVigencia({ tipo: 'Lei', numero: '13.589', ano: 2018, esfera: 'federal' }), ['https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/L13589.htm']);
  assert.deepEqual(enderecosVigencia({ tipo: 'Decreto', numero: '31.455', ano: 1987, esfera: 'sc' }), []);
});

test('Senado: lista de leis vira normas com endereço do texto', () => {
  const j = { ListaDocumento: { documentos: { documento: [
    { id: '1', tipo: 'LEI-n', numero: '15587', ementa: 'Altera a Lei de crimes ambientais.', dataassinatura: '15/12/2026', anoassinatura: '2026' },
    { id: '2', tipo: 'DEC-n', numero: '012345', ementa: 'Regulamenta a vigilância sanitária.', dataassinatura: '01/03/2027', anoassinatura: '2027' },
  ] } } };
  const [a, b] = lerSenado(j);
  assert.deepEqual([a.tipo, a.numero, a.ano, a.data], ['Lei', '15587', 2026, '2026-12-15']);
  assert.equal(a.url, 'https://normas.leg.br/?urn=urn:lex:br:federal:lei:2026-12-15;15587');
  assert.equal(a.planalto, 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/L15587.htm');
  assert.equal(b.planalto, 'https://www.planalto.gov.br/ccivil_03/_ato2027-2030/2027/decreto/D12345.htm');
  assert.equal(enderecoPlanalto('Lei', '9294', 1996), null);
});

test('ALESC: CSV exportado vira normas estaduais', () => {
  const csv = 'Lei;"Tipo do Ato Normativo";"Data do Ato Normativo";Autor(es);Tema;Subtema(s);Município(s);Ementa;URL\n' +
    '"Lei nº 12.499, de 12 de dezembro de 2002";"Lei Ordinária";12/12/2002;;"Agricultura";Taxas;;"Cria a taxa de vigilância sanitária animal; e outras.\r\n\r\n";https://leis.alesc.sc.gov.br/ato-normativo/14139\n';
  const [l] = lerAlesc(csv);
  assert.deepEqual([l.tipo, l.numero, l.ano, l.data, l.url], ['Lei Ordinária', '12499', 2002, '2002-12-12', 'https://leis.alesc.sc.gov.br/ato-normativo/14139']);
  assert.equal(l.ementa, 'Cria a taxa de vigilância sanitária animal; e outras.');
});

test('Anvisa: extrato do DOU guarda RDC e deixa de fora as resoluções RE', () => {
  const h = '<a href="ActionDatalegis.php?acao=detalharAtosArvore&amp;tipo=RES&amp;numeroAto=00004887"><span>VIGENTE</span>Resolução - RE nº 4.887, de 14/12/2026 Defere petições.</a>' +
    '<a href="/action/ActionDatalegis.php?acao=detalharAtosArvore&tipo=RDC&numeroAto=00000999"><span>VIGENTE</span>Resolução da Diretoria Colegiada - RDC nº 999, de 15/12/2026 Dispõe sobre boas práticas.</a>';
  const r = lerAnvisa(h, 'https://anvisalegis.datalegis.net/action/ActionDatalegis.php?acao=abrirEmentario');
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].tipo, r[0].numero, r[0].data, r[0].ementa], ['RDC', '999', '2026-12-15', 'Dispõe sobre boas práticas.']);
  assert.equal(r[0].url, 'https://anvisalegis.datalegis.net/action/ActionDatalegis.php?acao=detalharAtosArvore&tipo=RDC&numeroAto=00000999');
});

test('Diário Oficial de SC: busca, edições e texto da publicação', () => {
  assert.deepEqual(doeBusca('Indaial', '2026-12-01', '2026-12-16'), { busca: 'Indaial', dtIni: '2026-12-01', dtFim: '2026-12-16', tipoBusca: 2, pagination: { from: 0, size: 50 }, resumo: false, aCdAssunto: [], aCdCategoria: [] });
  const j = { total: 2, materias: [
    { id: 1254297, nrJornal: '22904', cdJornal: 4752, publicacao: '2026-12-16T00:00:00.000Z', categoria: 'Infraestrutura', assunto: 'EXTRATO', cancelada: false,
      preview: 'https://portal.doe.sea.sc.gov.br/repositorio/2026/20261216/Materias/1254297/1254297_final.html', resumo: 'EXTRATO DO CONVÊNIO.  CONVENENTE: Município de Indaial.' },
    { id: 9, cancelada: true },
    { id: 10, nrJornal: '1', cdJornal: 1, publicacao: '2026-12-15T00:00:00.000Z', preview: 'https://outro.site/x.html', resumo: '' },
  ] };
  const [p, q] = lerDoe(j, 'Indaial');
  assert.deepEqual([p.id, p.edicao, p.data, p.assunto, p.termos[0]], [1254297, '22904', '2026-12-16', 'EXTRATO', 'Indaial']);
  assert.equal(p.extrato_url, 'https://portal.doe.sea.sc.gov.br/#/portal/edicao/4752/materia/1254297');
  assert.equal(p.resumo, 'EXTRATO DO CONVÊNIO. CONVENENTE: Município de Indaial.');
  assert.equal(q.preview_url, null, 'só guarda endereço do próprio portal');
  assert.deepEqual(pdfsDoe({ records: { data: [{ cdJornal: 4752, dsArquivo: '/2026/20261216/Jornal/22904-v1.pdf' }] } }), { 4752: 'https://portal.doe.sea.sc.gov.br/repositorio/2026/20261216/Jornal/22904-v1.pdf' });
  assert.equal(textoDoe('<html><head><style>p{}</style></head><body><p><b>EXTRATO</b> nº 1.</p><p>CONVENENTE: Indaial.</p></body></html>'), 'EXTRATO nº 1.\nCONVENENTE: Indaial.');
});

test('ruas de Indaial do OpenStreetMap: sem repetição e em ordem', () => {
  const r = ruasOverpass({ elements: [{ tags: { name: 'Rua Tiradentes' } }, { tags: { name: 'Avenida  Brasil' } }, { tags: { name: 'rua tiradentes' } }, { tags: {} }] });
  assert.deepEqual(r.map((x) => x.logradouro), ['Avenida Brasil', 'Rua Tiradentes']);
  assert.equal(r[0].cidade, 'Indaial');
});

test('regras de acesso e busca no banco', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' ');
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  psql(['-c', 'drop database if exists fiscaliza_teste', '-c', 'create database fiscaliza_teste']);
  for (const f of ['tests/sql/supabase-simulado.sql', 'supabase/setup.sql', 'supabase/vigilancia.sql', 'supabase/vigilancia.sql', 'supabase/diario-oficial.sql', 'supabase/diario-oficial.sql', 'supabase/contas-agenda-retornos.sql', 'supabase/contas-agenda-retornos.sql', 'supabase/configuracoes-arquivos-informes.sql', 'supabase/configuracoes-arquivos-informes.sql', 'supabase/rh-arquivos-areas.sql', 'supabase/rh-arquivos-areas.sql', 'supabase/mensagens.sql', 'supabase/mensagens.sql', 'supabase/ruas-postits.sql', 'supabase/ruas-postits.sql', 'supabase/contas-liberadas.sql', 'supabase/contas-liberadas.sql', 'supabase/arquivos-legislacao.sql', 'supabase/arquivos-legislacao.sql', 'supabase/permissoes-servidor.sql', 'supabase/busca-arquivos.sql', 'supabase/busca-arquivos.sql', 'supabase/agenda-so-equipe.sql', 'supabase/agenda-so-equipe.sql', 'supabase/mensagens-cor-alertas.sql', 'supabase/mensagens-cor-alertas.sql', 'supabase/arquivos-descricao-vermelho.sql', 'supabase/arquivos-descricao-vermelho.sql', 'supabase/areas-arquivos-iguais.sql', 'supabase/areas-arquivos-iguais.sql', 'supabase/diario-municipal.sql', 'supabase/diario-municipal.sql', 'supabase/colinhas.sql', 'supabase/colinhas.sql', 'supabase/aniversarios.sql', 'supabase/aniversarios.sql', 'supabase/manutencao.sql', 'supabase/manutencao.sql']) psql(['-d', 'fiscaliza_teste', '-f', f]);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras.sql']), /regras ok/);
  for (const f of ['supabase/arquivo-pastas.sql', 'supabase/usuarios-backup-exclusoes.sql', 'supabase/bot-administrador.sql', 'supabase/mensagens-conversa-informes.sql', 'supabase/mensagens-conversa-informes.sql']) psql(['-d', 'fiscaliza_teste', '-f', f]);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-mensagens.sql']), /regras das mensagens ok/);
  // O agendamento (pg_cron) não existe no Postgres de teste: o arquivo pula essa parte sozinho.
  for (const f of ['supabase/diario-municipal-dias.sql', 'supabase/diario-municipal-mais.sql', 'supabase/diarios-um-ano.sql', 'supabase/diarios-um-ano.sql']) psql(['-d', 'fiscaliza_teste', '-f', f]);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-diarios.sql']), /regras dos Diários ok/);
  psql(['-d', 'fiscaliza_teste', '-c', 'create schema if not exists net; create schema if not exists vault; create table if not exists vault.decrypted_secrets (name text, decrypted_secret text)',
    '-c', "create or replace function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as 'select 1::bigint'"]);
  for (let i = 0; i < 2; i++) psql(['-d', 'fiscaliza_teste', '-f', 'supabase/uso-recursos.sql']);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-uso.sql']), /regras do uso ok/);
  for (let i = 0; i < 2; i++) psql(['-d', 'fiscaliza_teste', '-f', 'supabase/arquivos-limite.sql']);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-limite.sql']), /regras do limite ok/);
  for (let i = 0; i < 2; i++) psql(['-d', 'fiscaliza_teste', '-f', 'supabase/recibos-leitura.sql']);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-recibos.sql']), /regras dos recibos ok/);
  for (const f of ['supabase/empresas.sql', 'supabase/empresas-ligacao.sql', 'supabase/transparencia.sql', 'supabase/transparencia-consultas.sql', 'supabase/diario-dados.sql', 'supabase/diarios-guardar-usados.sql', 'supabase/diarios-guardar-usados.sql']) psql(['-d', 'fiscaliza_teste', '-f', f]);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras-diarios-usados.sql']), /regras dos Diários usados ok/);
});

test('Diário dos Municípios: RSS da pesquisa vira publicações de Indaial', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?><rss><channel><title>DOM/SC</title>
<item>
<title>
PORTARIA RH 1677/2026</title>
<link>
https://diariomunicipal.sc.gov.br/?q=id:9109646</link>
<pubDate>
Wed, 16 Dec 2026 00:00:00 -0300</pubDate>
<description><![CDATA[

            PORTARIA Nº 1677/2026

            Normatiza Escala de Plantão &ndash; Vigilância Sanitária
]]></description>
<author>
&quot;Indaial - Prefeitura Municipal de Indaial&quot; &lt;@&gt;</author>
<category>
Portarias</category>
<enclosure lenght="121894" type="" url="https://diariomunicipal.sc.gov.br/arquivosbd/atos/2026/12/1797354793_156f_1677.26__portaria.pdf">
</enclosure>
</item>
<item><title>Duplicada</title><link>https://diariomunicipal.sc.gov.br/?q=id:9109646</link><pubDate>Wed, 16 Dec 2026 00:00:00 -0300</pubDate></item>
<item><title>EDITAL</title><link>https://diariomunicipal.sc.gov.br/?q=id:42</link><pubDate>Thu, 05 Mar 2026 00:00:00 -0300</pubDate>
<author>&quot;Indaial&quot; &lt;@&gt;</author><enclosure url="https://outro.site/x.pdf"></enclosure></item>
</channel></rss>`;
  const l = lerDomRss(xml);
  assert.equal(l.length, 2);
  assert.deepEqual({ ...l[0], resumo: undefined }, { id: 9109646, titulo: 'PORTARIA RH 1677/2026', categoria: 'Portarias', entidade: 'Prefeitura Municipal de Indaial',
    data: '2026-12-16', resumo: undefined, pdf_url: 'https://diariomunicipal.sc.gov.br/arquivosbd/atos/2026/12/1797354793_156f_1677.26__portaria.pdf' });
  assert.equal(l[0].resumo, 'PORTARIA Nº 1677/2026\nNormatiza Escala de Plantão – Vigilância Sanitária');
  assert.equal(l[1].data, '2026-03-05');
  assert.equal(l[1].entidade, 'Indaial');
  assert.equal(l[1].pdf_url, null); // PDF só do próprio Diário
  assert.match(domRss(3, 6491), /cod_entidade%3A6491.*codigoEntidade=6491&view=rss&AtoASolrDocument_page=3$/);
  assert.equal(domTextoUrl(5), 'https://static.dom.sc.gov.br/?r=ato/getHtml&id=5');
});

test('Diário dos Municípios: texto do ato e palavras dos alertas', () => {
  const h = '<html><head><meta name="pdf:PDFVersion" content="1.7"/><title>x</title></head><body><p>PORTARIA Nº 1729/2026</p><p>Concede licen&ccedil;a</p></body><p>Munic&iacute;pio de Indaial</p></html>';
  assert.equal(textoDom(h), 'PORTARIA Nº 1729/2026\nConcede licença\nMunicípio de Indaial');
  assert.deepEqual(termosAchados('Secretaria de Saúde – VIGILÂNCIA  sanitária', ['vigilancia sanitaria', 'alimento', 'ab', 'Saúde']), ['vigilancia sanitaria', 'Saúde']);
});

test('Diário dos Municípios: pesquisa por entidade num dia, com o tipo e o arquivo original', () => {
  const h = `<p>Foram encontradas 12 publicações.</p><div class='span5'><h4><a href="/atos/9137941">EXTRATO DE PUBLICAÇÃO - ATA DE REGISTRO DE PREÇOS Nº 164/2026</a></h4><span class="quiet">N.º 9137941 - 17/12/2026 12:55 - <span class="label">Autopublicação</span> - Ata de registro de preços - Prefeitura Municipal de Indaial<br></span><a href="/?r=site/autopublicacaoAssinado&amp;id=9137941">[Abrir/Salvar Original]</a><p>EXTRATO DE PUBLICAÇÃO -
            ATA DE REGISTRO DE PREÇOS Nº 164/2026

            CONTRATANTE: MUNICÍPIO DE INDAIAL – FUNDO MUNICIPAL DE SAÚDE...<p/><br><h4><a href="/atos/9120291">PORTARIA/INDAPREV N. º 39/26</a></h4><span class="quiet">N.º 9120291 - 17/12/2026 - Portarias - INDAPREV - Instituto de Aposentadoria e Pensões dos Servidores Públicos do Município de Indaial/SC<br></span><a href="https://diariomunicipal.sc.gov.br/arquivosbd/atos/2026/12/x_39.doc">[Abrir/Salvar Original]</a> &nbsp; <a href="#" id="yt0">[Imprimir Extrato]</a><p>PORTARIA/INDAPREV nº 39<p/><br><h4><a href="/atos/9120291">Repetida</a></h4>`;
  const r = lerDomEntidade(h);
  assert.equal(r.total, 12);
  assert.equal(r.itens.length, 2);
  assert.deepEqual(r.itens[0], { id: 9137941, titulo: 'EXTRATO DE PUBLICAÇÃO - ATA DE REGISTRO DE PREÇOS Nº 164/2026', categoria: 'Ata de registro de preços',
    entidade: 'Prefeitura Municipal de Indaial', data: '2026-12-17',
    resumo: 'EXTRATO DE PUBLICAÇÃO -\nATA DE REGISTRO DE PREÇOS Nº 164/2026\nCONTRATANTE: MUNICÍPIO DE INDAIAL – FUNDO MUNICIPAL DE SAÚDE...',
    original_url: 'https://diariomunicipal.sc.gov.br/?r=site/autopublicacaoAssinado&id=9137941' });
  assert.equal(r.itens[1].categoria, 'Portarias');
  assert.match(r.itens[1].entidade, /^INDAPREV - Instituto/);
  assert.equal(r.itens[1].original_url, 'https://diariomunicipal.sc.gov.br/arquivosbd/atos/2026/12/x_39.doc');
  assert.deepEqual(lerDomEntidade('<p>Foi encontrada 1 publicação.</p>'), { total: 1, itens: [] });
  assert.equal(domEntidadeUrl(118, '2026-12-17', 2), 'https://diariomunicipal.sc.gov.br/?r=pesquisa/entidade&id=118&data=2026-12-17&AtoASolrDocument_page=2');
});

test('Diário dos Municípios: texto dos arquivos originais (Word, LibreOffice, Word antigo e PDF)', () => {
  assert.equal(textoXmlWord('<w:body><w:p><w:r><w:t>DECRETO Nº 3103/26</w:t></w:r></w:p><w:p><w:r><w:t>Art. 1º</w:t></w:r><w:tab/><w:r><w:t xml:space="preserve">Fica aberto &amp; </w:t></w:r></w:p><w:p></w:p></w:body>'),
    'DECRETO Nº 3103/26\nArt. 1º Fica aberto &');
  assert.equal(textoXmlOdt('<office:document-content><office:font-face-decls><style:font-face style:name="Arial"/></office:font-face-decls><office:body><text:h>PORTARIA</text:h><text:p>Concede<text:s/>férias</text:p></office:body>'),
    'PORTARIA\nConcede férias');
  const doc = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 1, 2, ...new TextEncoder().encode('PORTARIA nº 39 concede pensão por morte\rArt. 1º - Conceder pensão por morte a fulana de tal.'), 0, 0, 0xff, 0xff, ...new TextEncoder().encode('Microsoft Office Word')]);
  // .doc antigo é cp1252: os acentos do teste são UTF-8, então só as letras sem acento importam aqui.
  assert.match(textoDoc(doc), /^PORTARIA n.+ 39 concede pens.+o por morte\nArt\. 1.+ - Conceder pens.+o por morte a fulana de tal\.$/);
  assert.equal(textoLinhasPdf(['DECRETO Nº 1\nABRE CRÉDITO\nno orçamento vigente,\ndestinados a atender\nArt. 2º - Fim.', 'Silvio\nPrefeito']),
    'DECRETO Nº 1\nABRE CRÉDITO no orçamento vigente, destinados a atender\nArt. 2º - Fim.\nSilvio\nPrefeito');
});

import { organizarPrevisao, horasDoGrafico, tempoDe, nomeDia, diaCurto, alertaMaisAtual } from '../public/app/tempo.js';
test('previsão do tempo: agora, sensação térmica, 24 horas e 8 dias', () => {
  const time = [], temp = [], chuva = [], vento = [], cod = [], dia = [];
  for (let d = 19; d <= 20; d++) for (let h = 0; h < 24; h++) { time.push(`2026-12-${d}T${String(h).padStart(2, '0')}:00`); temp.push(20 + h / 2); chuva.push(h); vento.push(5); cod.push(3); dia.push(h >= 6 && h < 19 ? 1 : 0); }
  const p = organizarPrevisao({
    current: { time: '2026-12-19T21:15', temperature_2m: 24.4, apparent_temperature: 26.6, relative_humidity_2m: 87, wind_speed_10m: 2.2, weather_code: 0, is_day: 0 },
    hourly: { time, temperature_2m: temp, precipitation_probability: chuva, wind_speed_10m: vento, weather_code: cod, is_day: dia },
    daily: { time: ['2026-12-19', '2026-12-20'], weather_code: [95, 3], temperature_2m_max: [33.2, 26], temperature_2m_min: [21, 23.4], precipitation_probability_max: [80, 40] },
  });
  assert.deepEqual(p.atual, { quando: '2026-12-19T21:15', temp: 24, sensacao: 27, umidade: 87, vento: 2, codigo: 0, deDia: false, chuva: 21 });
  assert.deepEqual(p.dias[0], { dia: '2026-12-19', codigo: 95, max: 33, min: 21, chuva: 80 });
  const h = horasDoGrafico(p);
  assert.equal(h.length, 24); assert.equal(h[0].t, '2026-12-19T21:00'); assert.equal(h[3].dia, '2026-12-20');
  const amanha = horasDoGrafico(p, '2026-12-20');
  assert.equal(amanha.length, 24); assert.equal(amanha[0].hora, 0);
  assert.equal(tempoDe(0, false)[0], '🌙'); assert.equal(tempoDe(95)[1], 'Trovoadas');
  assert.equal(nomeDia('2026-12-19'), 'sábado'); assert.equal(diaCurto('2026-12-21'), 'seg.');
});

test('atos em RTF (com nome .doc) e em texto puro', () => {
  const b = (t) => Uint8Array.from(t, (c) => c.charCodeAt(0));
  const rtf = String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}{\f1 Symbol{\*\falt Outra};}}{\*\generator X;}{\info{\title Nada}}{\stylesheet{\s0 Normal;}}
\pard\b PORTARIA N\'ba 46\b0\par Concede f\'e9rias a \u233\'e9rica\tab {\i fulana}.\par{\pict\bin3 }}}}\par Fim \{ok\}.}`;
  assert.equal(textoRtf(b(rtf)), 'PORTARIA Nº 46\nConcede férias a érica fulana.\nFim {ok}.');
  assert.equal(textoPuro(new TextEncoder().encode('  EDITAL DE  NOTIFICAÇÃO\r\n\r\n\r\n  DE TRANSITO')), 'EDITAL DE NOTIFICAÇÃO\n\nDE TRANSITO');
  assert.equal(textoPuro(b('N\xba 1 \xe9')), 'Nº 1 é');
  assert.equal(textoPuro(b('<!DOCTYPE HTML><html></html>')), '');
  assert.equal(textoPuro(Uint8Array.from([0x89, 0x50, 0, 1, 2])), '');
});

test('previsão: só o alerta mais atual da Defesa Civil, e nunca um que já terminou', () => {
  const a = (id, fim) => ({ id, fim });
  assert.equal(alertaMaisAtual([a(9, '2026-12-27 10:00:00'), a(10, '2026-12-28 10:00:00'), a(8, '2026-12-29 10:00:00')], '2026-12-26 14:00').id, 10);
  assert.equal(alertaMaisAtual([a(9, '2026-12-27 10:00:00'), a(10, '2026-12-26 13:59:00')], '2026-12-26 14:00').id, 9);
  assert.equal(alertaMaisAtual([a(10, '2026-12-26 13:00:00')], '2026-12-26 14:00'), null);
  assert.equal(alertaMaisAtual(undefined, '2026-12-26 14:00'), null);
});
