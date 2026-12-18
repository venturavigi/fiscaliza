// Aba Colinha: leitura do editor (nós do DOM simulados), HTML do editor, cores e o PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { lerDOM, paraHTML, limpar, normalizarCor, textoPuro, iguais } from '../public/app/colinha-texto.js';

// Nós mínimos, como os do navegador: texto (3) e elemento (1) com atributos.
const txt = (s) => ({ nodeType: 3, nodeName: '#text', nodeValue: s });
const el = (nome, attrs, ...filhos) => ({ nodeType: 1, nodeName: nome.toUpperCase(), getAttribute: (a) => attrs?.[a] ?? null, childNodes: filhos.map((f) => (typeof f === 'string' ? txt(f) : f)) });
const div = (...f) => el('div', null, ...f);

test('cores: normaliza e deixa preto e branco como cor normal', () => {
  assert.equal(normalizarCor('#FF0000'), '#ff0000');
  assert.equal(normalizarCor('rgb(0, 0, 128)'), '#000080');
  assert.equal(normalizarCor('#f00'), '#ff0000');
  assert.equal(normalizarCor('red'), '#ff0000');
  assert.equal(normalizarCor('#000000'), '');
  assert.equal(normalizarCor('rgb(10, 10, 10)'), '');
  assert.equal(normalizarCor('#ffffff'), '');
  assert.equal(normalizarCor('url(javascript:alert(1))'), '');
});

test('editor: parágrafos, títulos, negrito, cor, centralizado e <br>', () => {
  const raiz = div(
    el('p', { style: 'text-align: center' }, el('b', null, 'Legislação sobre alimentos')),
    el('p', null, el('br')),
    el('h3', null, el('span', { style: 'color: rgb(255, 0, 0)' }, 'Lei complementar 121/11')),
    el('p', null, 'Carteira de saúde: ', el('font', { color: '#000080' }, el('b', null, 'art. 87')), el('br')),
    el('p', null, 'linha 1', el('br'), 'linha   2'),
  );
  const l = lerDOM(raiz);
  assert.deepEqual(l, [
    { t: 'p', a: 'c', p: [{ x: 'Legislação sobre alimentos', b: 1 }] },
    { t: 'p', p: [] },
    { t: 'h', p: [{ x: 'Lei complementar 121/11', b: 1, c: '#ff0000' }] },
    { t: 'p', p: [{ x: 'Carteira de saúde: ' }, { x: 'art. 87', b: 1, c: '#000080' }] },
    { t: 'p', p: [{ x: 'linha 1' }] },
    { t: 'p', p: [{ x: 'linha 2' }] },
  ]);
  assert.equal(textoPuro(l).split('\n')[3], 'Carteira de saúde: art. 87');
});

test('colado do Word: tira estilos, o:p e scripts, guarda negrito e cor', () => {
  const raiz = el('body', null,
    el('style', null, 'p{}'), '\n',
    el('p', { class: 'MsoNormal', style: 'margin:0;font-family:Arial' }, el('span', { style: 'font-weight:700;color:#C5000B' }, 'Decreto 31455/87'), el('o:p', null, ' ')), '\n',
    el('p', null, el('script', null, 'alert(1)'), el('span', { style: 'font-weight: normal' }, 'Estrados:'), ' art.\u00a018'),
    el('p', null, ' '), el('p', null, ' '), el('p', null, 'fim'),
  );
  assert.deepEqual(lerDOM(raiz), [
    { t: 'p', p: [{ x: 'Decreto 31455/87', b: 1, c: '#c5000b' }] },
    { t: 'p', p: [{ x: 'Estrados: art. 18' }] },
    { t: 'p', p: [] },
    { t: 'p', p: [{ x: 'fim' }] },
  ]);
});

test('HTML do editor escapa o texto e só usa as tags do app', () => {
  const h = paraHTML([{ t: 'h', a: 'c', p: [{ x: '<img src=x onerror=alert(1)>', b: 1, c: '#ff0000' }] }, { t: 'p', p: [] }, { t: 'p', p: [{ x: 'a', c: 'red;background:url(x)' }] }]);
  assert.equal(h, '<h3 style="text-align:center"><span style="color:#ff0000"><b>&lt;img src=x onerror=alert(1)&gt;</b></span></h3><p><br></p><p>a</p>');
  assert.equal(paraHTML([]), '<p><br></p>');
  assert.ok(iguais([{ t: 'p', p: [{ x: 'a' }, { x: 'b' }] }], [{ t: 'p', p: [{ x: 'ab ' }] }]));
  assert.deepEqual(limpar([{ t: 'p', p: [] }, { t: 'p', p: [{ x: 'x' }] }, { t: 'p', p: [] }]), [{ t: 'p', p: [{ x: 'x' }] }]);
});

test('PDF da colinha: várias páginas, cores e caracteres que a fonte não tem', async () => {
  globalThis.window = globalThis;
  vm.runInThisContext(readFileSync(new URL('../public/vendor/pdf-lib.min.js', import.meta.url), 'utf8'));
  const { gerarColinhaPDF, nomeArquivo } = await import('../public/app/colinha-pdf.js');
  const linhas = [{ t: 'h', p: [{ x: 'Lei complementar Municipal 121/11', c: '#ff0000' }] }];
  for (let i = 0; i < 120; i++) linhas.push({ t: 'p', p: [{ x: `Item ${i} com texto comprido para quebrar a linha em mais de uma, conforme o artigo ` }, { x: `art. ${i}º § 1º – “alínea”`, b: 1, c: '#000080', u: 1 }, { x: ' 😀 ≥ ' }] });
  const pdf = await gerarColinhaPDF({ titulo: 'Legislação sobre alimentos e outros', categoria: 'Alimentos', linhas, atualizado: '18/12/2026' });
  const { PDFDocument } = window.PDFLib;
  const d = await PDFDocument.load(pdf);
  assert.ok(d.getPageCount() >= 4, 'quebra em páginas');
  assert.equal(d.getTitle(), 'Legislação sobre alimentos e outros');
  assert.equal(nomeArquivo('Leis: alimentos/saúde?'), 'Colinha - Leis alimentos saúde.pdf');
});
