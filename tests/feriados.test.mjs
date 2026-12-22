import test from 'node:test';
import assert from 'node:assert/strict';
import { nacionaisDoAno, juntarFeriados, conferirFeriados, lerFeriados, anoDoArquivo } from '../public/app/feriados-regras.js';

test('feriados nacionais calculados, com a Sexta-feira Santa certa em cada ano', () => {
  const sexta = (a) => nacionaisDoAno(a).find((f) => f.nome === 'Sexta-feira Santa').dia;
  assert.equal(sexta(2024), '2024-03-29'); assert.equal(sexta(2025), '2025-04-18'); assert.equal(sexta(2026), '2026-04-03'); assert.equal(sexta(2027), '2027-03-26');
  assert.equal(nacionaisDoAno(2027).length, 10);
  assert.deepEqual(nacionaisDoAno(2026).filter((f) => f.dia > '2026-12-01').map((f) => f.dia), ['2026-12-25']);
});

test('nacional tirado, municipal, facultativo e a conferência do arquivo', () => {
  const l = juntarFeriados(nacionaisDoAno(2027), [
    { dia: '2027-04-21', nome: 'Tiradentes', ativo: false, manual: false },
    { dia: '2027-03-21', nome: 'Aniversário de Indaial', ativo: true, manual: true, tipo: 'feriado' },
    { dia: '2027-02-09', nome: 'Carnaval', ativo: true, manual: true, tipo: 'facultativo' },
  ]);
  const de = (d) => l.find((f) => f.dia === d);
  assert.equal(de('2027-04-21').ativo, false); assert.equal(de('2027-03-21').tipo, 'feriado'); assert.equal(de('2027-02-09').tipo, 'facultativo');
  const r = conferirFeriados([{ dia: '2027-03-21' }, { dia: '2027-12-25' }, { dia: '2027-04-21' }, { dia: '2027-06-29' }], l);
  assert.deepEqual([r.novos.length, r.jaEstavam.length, r.tirados.length], [1, 2, 1]);
});

test('decreto em incisos: tipo, intervalo, linha quebrada; leis e assinatura ficam de fora', () => {
  const t = `DECRETO Nº 1234, DE 10 DE DEZEMBRO DE 2026
Dispõe sobre os feriados e pontos facultativos no exercício de 2027.
Considerando a Lei nº 9.093, de 12 de setembro de 1995,
Art. 1º Ficam estabelecidos:
I - 1º de janeiro, sexta-feira, Confraternização Universal (feriado nacional);
II - 8 e 9 de fevereiro, segunda e terça-feira, Carnaval (ponto facultativo);
III - 10 de fevereiro, Quarta-feira de Cinzas (ponto facultativo até as 14 horas);
IV - 21 de março, domingo, Aniversário do
Município (feriado municipal);
V - 26 de março, Sexta-feira Santa (feriado nacional);
VI - 24 a 26 de dezembro, recesso (ponto facultativo).
Art. 2º Este Decreto entra em vigor na data de sua publicação.
Indaial, 10 de dezembro de 2026.`;
  assert.equal(anoDoArquivo(t, 2026), 2027);
  assert.deepEqual(lerFeriados(t, 2026).map((f) => [f.dia.slice(5), f.nome, f.tipo[0]]), [
    ['01-01', 'Confraternização Universal', 'f'], ['02-08', 'Carnaval', 'f'], ['02-09', 'Carnaval', 'f'], ['02-10', 'Quarta-feira de Cinzas', 'f'],
    ['03-21', 'Aniversário do Município', 'f'], ['03-26', 'Sexta-feira Santa', 'f'], ['12-24', 'Recesso', 'f'], ['12-25', 'Recesso', 'f'], ['12-26', 'Recesso', 'f']]);
  assert.deepEqual(lerFeriados(t, 2026).filter((f) => f.tipo === 'feriado').map((f) => f.dia.slice(5)), ['01-01', '03-21', '03-26']);
});

test('tabela com barras e lista por seções', () => {
  const tab = lerFeriados('Calendário 2027\nData | Dia | Evento | Tipo\n21/03/2027 | Domingo | Aniversário de Indaial | Feriado Municipal\n27/05/2027 | Quinta-feira | Corpus Christi | Ponto Facultativo', 2026);
  assert.deepEqual(tab, [{ dia: '2027-03-21', nome: 'Aniversário de Indaial', tipo: 'feriado' }, { dia: '2027-05-27', nome: 'Corpus Christi', tipo: 'facultativo' }]);
  const sec = lerFeriados('Ano de 2027\nFeriados municipais:\n21 de março - Aniversário\nPontos facultativos:\nCarnaval: 9 de fevereiro\n28/10 - Dia do Servidor Público', 2026);
  assert.deepEqual(sec.map((f) => [f.dia.slice(5), f.nome, f.tipo]), [['02-09', 'Carnaval', 'facultativo'], ['03-21', 'Aniversário', 'feriado'], ['10-28', 'Dia do Servidor Público', 'facultativo']]);
});

test('decreto por grupos, com a data abreviada e mais de uma por linha', () => {
  const t = `Art. 1º No exercício de 2027 são considerados:
I - feriados municipais:
a) 26/03 (sexta-feira) - Paixão de Cristo;
b) 27/05 (quinta-feira) - Corpus Christi;
II - pontos facultativos:
a) 08/02 e 09/02 (segunda e terça-feira) - Carnaval;
b) 28 de outubro (quinta-feira) - Dia do Servidor Público;
c) 24 e 31 de dezembro - vésperas de Natal e de Ano Novo.
III - feriados nacionais:
a) 02/11 (terça-feira) - Finados;
Art. 2º Revogam-se as disposições em contrário.`;
  assert.deepEqual(lerFeriados(t, 2026).map((f) => [f.dia.slice(5), f.nome, f.tipo]), [
    ['02-08', 'Carnaval', 'facultativo'], ['02-09', 'Carnaval', 'facultativo'], ['03-26', 'Paixão de Cristo', 'feriado'], ['05-27', 'Corpus Christi', 'feriado'],
    ['10-28', 'Dia do Servidor Público', 'facultativo'], ['11-02', 'Finados', 'feriado'], ['12-24', 'Vésperas de Natal e de Ano Novo', 'facultativo'], ['12-31', 'Vésperas de Natal e de Ano Novo', 'facultativo']]);
});
