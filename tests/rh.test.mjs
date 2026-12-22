// Documentos RH: modelos, números por extenso, datas e montagem dos blocos do PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { MODELOS, CAMPOS_PERFIL, valoresIniciais, partes, extenso, dataLonga, dataBR } from '../public/app/rh-modelos.js';

test('números por extenso', () => {
  assert.equal(extenso(1), 'um');
  assert.equal(extenso(15), 'quinze');
  assert.equal(extenso(30), 'trinta');
  assert.equal(extenso(45), 'quarenta e cinco');
  assert.equal(extenso(100), 'cem');
  assert.equal(extenso(115), 'cento e quinze');
});

test('datas', () => {
  assert.equal(dataBR('2026-12-17'), '17/12/2026');
  assert.equal(dataLonga('2026-03-01'), '1 de março de 2026');
  assert.equal(dataLonga(''), '');
});

test('negrito com ** e asterisco literal', () => {
  assert.deepEqual(partes('Eu **Ana**, CPF'), [{ texto: 'Eu ', negrito: false }, { texto: 'Ana', negrito: true }, { texto: ', CPF', negrito: false }]);
  assert.equal(partes('a \\* b').map((p) => p.texto).join(''), 'a * b');
});

test('cada modelo preenche com os dados da pessoa e monta blocos válidos', () => {
  const dados = { nome_completo: 'Ana Teste', cpf: '123.456.789-00', matricula: '4321', cargo: 'Fiscal Sanitário', nacionalidade: 'brasileira' };
  const tipos = new Set(['esq', 'titulo', 'p', 'tabela', 'direita', 'opcoes', 'nota', 'assinatura', 'espaco']);
  assert.equal(MODELOS.length, 6);
  const ids = new Set();
  for (const m of MODELOS) {
    assert.ok(!ids.has(m.id), 'id repetido ' + m.id); ids.add(m.id);
    const v = valoresIniciais(m, dados, '2026-12-17');
    for (const c of m.campos) if (c.perfil && dados[c.k]) assert.equal(v[c.k], dados[c.k], `${m.id}.${c.k} veio dos dados`);
    const blocos = m.montar(v);
    assert.ok(blocos.length > 3, m.id);
    for (const b of blocos) {
      assert.ok(tipos.has(b.t), `${m.id}: bloco ${b.t}`);
      if (b.t === 'tabela') { assert.equal(b.colunas.length, b.larguras.length); for (const l of b.linhas) assert.equal(l.length, b.colunas.length); }
    }
    const texto = JSON.stringify(blocos);
    assert.ok(texto.toUpperCase().includes('ANA TESTE'), m.id + ' leva o nome');
    assert.ok(!/undefined|null|NaN/.test(texto), m.id + ' sem undefined');
  }
});

test('campos vazios ficam com linha para preencher à mão', () => {
  const m = MODELOS.find((x) => x.id === 'ferias');
  const texto = JSON.stringify(m.montar(valoresIniciais(m, {}, '2026-12-17')));
  assert.ok(texto.includes('__________________'));
});

test('campos do perfil têm rótulo', () => {
  for (const [k, rotulo] of CAMPOS_PERFIL) { assert.ok(k && rotulo); }
});

test('Documentos RH: o Word (.docx) é um zip com o texto do documento, cabeçalho e rodapé', async () => {
  const { readFileSync } = await import('node:fs');
  const { montarDOCX } = await import('../public/app/rh-docx.js');
  const m = MODELOS[0];
  const v = valoresIniciais(m, { nome_completo: 'Ana Teste & Cia', matricula: '123' }, '2026-12-18');
  const png = (f) => new Uint8Array(readFileSync(new URL('../public/rh/' + f, import.meta.url)));
  const z = montarDOCX(m, m.montar(v), { topo: png('cabecalho-saude.png'), rodape: png('rodape-saude.png') });
  assert.equal(String.fromCharCode(z[0], z[1]), 'PK');
  const txt = new TextDecoder().decode(z);
  for (const p of ['[Content_Types].xml', 'word/document.xml', 'word/header1.xml', 'word/footer1.xml', 'word/media/cabecalho.png']) assert.ok(txt.includes(p), p);
  assert.ok(txt.includes('Ana Teste &amp; Cia'));
  assert.ok(!/Ana Teste & Cia/.test(txt));
});

test('PDF do documento: emoji, outro alfabeto e link comprido não impedem de gerar', async () => {
  globalThis.window = globalThis;
  vm.runInThisContext(readFileSync(new URL('../public/vendor/pdf-lib.min.js', import.meta.url), 'utf8'));
  const { gerarPDF } = await import('../public/app/rh-pdf.js');
  const texto = 'Ana 😀👩‍👧 日本 ' + 'x'.repeat(300) + ' fim';
  const pdf = await gerarPDF({ nome: 'Teste', cabecalho: 'nenhum' }, [{ t: 'titulo', texto }, { t: 'p', texto: '**Ana**, ' + texto }, { t: 'esq', linhas: [texto] },
    { t: 'tabela', larguras: [0.5, 0.5], colunas: ['A 😀', 'B'], linhas: [[texto, '']] }, { t: 'assinatura', texto: 'Ana 😀' }]);
  assert.ok(pdf.length > 500);
});
