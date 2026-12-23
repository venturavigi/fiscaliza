// Os outros formatos do portal, com dados inventados.
import test from 'node:test'; import assert from 'node:assert/strict';
import { tabelaQualquer, linhasDocx, linhasJson } from '../public/app/leitura-portal.js';
import { reconhecer, lerConsulta, filtroDoArquivo } from '../public/app/consultas-regras.js';

const t = (x, y, s, w = s.length * 3) => ({ x, y, s, w });
const contratos = ({ total = 3, paginas = 2 } = {}) => {
  const topo = (n) => [t(498, 812, 'Pág'), t(525, 812, String(n)), t(537, 812, '/'), t(546, 812, String(paginas)), t(236, 810, 'MUNICIPIO DE INDAIAL'), t(216, 787, 'Contratos e aditivos'), t(120, 778, 'Entidade Igual MUNICIPIO DE INDAIAL / Ano Igual 2026'),
    t(35, 740, 'Número'), t(90, 740, 'Contratado'), t(230, 740, 'Objeto'), t(400, 740, 'Valor'), t(470, 740, 'Data'), t(400, 731, 'Total'), t(470, 731, 'Vigência'), t(31, 12, 'Rodapé')];
  const reg = (y, n, emp, obj, v) => [t(35, y, n), ...emp.map((s, i) => t(90, y - 9 * i, s)), ...obj.map((s, i) => t(230, y - 9 * i, s)), t(425 - v.length * 3, y, v), t(470, y, '10/06/2027')];
  return [[...topo(1), ...reg(715, '1/2026', ['LOJA INVENTADA', 'LTDA'], ['Mesas'], '1.000,00'), ...reg(694, '2/2026', ['BAR EXEMPLO ME'], ['Lanches para', 'eventos da', 'cidade'], '25.500,00')], [...topo(2), ...reg(715, '3/2026', ['OBRA SA'], ['Ponte'], '9,90'), ...(total == null ? [] : [t(400, 690, 'Total de Registros:'), t(520, 690, String(total))])]];
};
test('contratos em PDF: títulos em duas linhas, células quebradas, reconhecido e conferido', () => {
  const b = tabelaQualquer(contratos()); assert.ok(b.pdf.conferido); assert.deepEqual(reconhecer(b, 'x.pdf').slug, 'contratos-e-seus-aditivos'); assert.deepEqual(filtroDoArquivo(b), { entidade: 'MUNICIPIO DE INDAIAL', ano: 2026 });
  const r = lerConsulta(b); assert.deepEqual(r.colunas.map((c) => [c.t, c.tipo]), [['Número', 'texto'], ['Contratado', 'texto'], ['Objeto', 'texto'], ['Valor Total', 'dinheiro'], ['Data Vigência', 'data']]);
  assert.deepEqual(r.linhas, [['1/2026', 'LOJA INVENTADA LTDA', 'Mesas', 1000, '2027-06-10'], ['2/2026', 'BAR EXEMPLO ME', 'Lanches para eventos da cidade', 25500, '2027-06-10'], ['3/2026', 'OBRA SA', 'Ponte', 9.9, '2027-06-10']]);
  assert.equal(tabelaQualquer(contratos({ total: null })).pdf.conferido, false); assert.equal(lerConsulta(tabelaQualquer(contratos({ total: null }))).linhas.length, 3);
});
test('PDF incompleto ou que não fecha com o total é recusado', () => {
  assert.throws(() => tabelaQualquer(contratos({ total: 9 })), /9 linha/); assert.throws(() => tabelaQualquer(contratos({ paginas: 5 })), /são 5/); assert.throws(() => tabelaQualquer([[t(1, 700, 'Oi')]]), /tabela neste PDF/);
});
test('Word e JSON', () => {
  assert.deepEqual(linhasDocx('<w:tr><w:tc><w:p><w:t>A &amp; B</w:t></w:p></w:tc><w:tc><w:p><w:t>1,00</w:t></w:p></w:tc></w:tr>'), [['A & B', '1,00']]);
  assert.deepEqual(linhasJson('{"dados":[{"Contrato":"1/2026","Valor_Total":5},{"Contrato":"2/2026"}]}'), [['Contrato', 'Valor Total'], ['1/2026', 5], ['2/2026', '']]); assert.throws(() => linhasJson('{"a":'), /incompleto/);
});
