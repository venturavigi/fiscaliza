// Retornos, leitura de normas e regras do banco. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { situacao, ordenarRetornos, lerPlanilha, trechoHTML } from '../public/app/regras.js';
import { lerNorma, htmlParaLinhas } from '../public/app/legis-texto.js';

test('situação do retorno junta status e dias em atraso', () => {
  assert.equal(situacao({ data_retorno: '2026-12-11' }, '2026-12-16').texto, 'Atrasado há 5 dias');
  assert.equal(situacao({ data_retorno: '2026-12-11' }, '2026-12-16').atraso, true);
  assert.equal(situacao({ data_retorno: '2026-12-15' }, '2026-12-16').texto, 'Atrasado há 1 dia');
  assert.equal(situacao({ data_retorno: '2026-12-16' }, '2026-12-16').texto, 'Retorno hoje');
  assert.equal(situacao({ data_retorno: '2027-02-08' }, '2026-12-16').texto, 'Aguardando · faltam 54 dias');
  assert.equal(situacao({ data_retorno: '2026-12-01', concluido_em: '2026-12-10' }, '2026-12-16').texto, 'Concluído em 10/12');
  const l = ordenarRetornos([{ id: 'a', data_retorno: '2027-01-01' }, { id: 'b', data_retorno: '2026-12-01' }, { id: 'c', data_retorno: '2026-11-01', concluido_em: '2026-11-02' }], '2026-12-16');
  assert.deepEqual(l.map((x) => x.id), ['b', 'a', 'c']);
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
test('regras de acesso e busca no banco', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' ');
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  psql(['-c', 'drop database if exists fiscaliza_teste', '-c', 'create database fiscaliza_teste']);
  for (const f of ['tests/sql/supabase-simulado.sql', 'supabase/setup.sql', 'supabase/vigilancia.sql', 'supabase/vigilancia.sql']) psql(['-d', 'fiscaliza_teste', '-f', f]);
  assert.match(psql(['-d', 'fiscaliza_teste', '-f', 'tests/sql/regras.sql']), /regras ok/);
});
