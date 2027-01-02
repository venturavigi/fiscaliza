// Contas sem tela de public/app/regras.js que valem para o app inteiro: senha nova, níveis, mensagens de erro e datas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senhaRuim, cuidaDe, podeFazerBackup, traduzirErro, sessaoVencida, dataEstranha, lerPlanilha, qtd, SEM_CONEXAO } from '../public/app/regras.js';

test('senha nova: recusa a curta, a padrão, as óbvias e as que têm o nome ou o usuário', () => {
  const quem = { usuario: 'joana.pt', nome: 'Joana da Silva Teste', email: 'joana.pt@fiscaliza.local' };
  for (const s of ['', '1234567', '12345678', '87654321', '00000000', 'aaaaaaaa', 'senha1234', 'Fiscaliza2027', 'joana.pt', 'JOANA.PT', 'Joana2027!', 'minhaSilva99']) assert.notEqual(senhaRuim(s, quem), '', s);
  for (const s of ['cafe-com-7-bolos', 'Tr4vessia!', 'ruadapraia55']) assert.equal(senhaRuim(s, quem), '', s);
  assert.equal(senhaRuim('cafe-com-7-bolos'), '', 'sem saber quem é');
});
test('cada nível só cuida de quem está abaixo; backup de Administrativo para cima', () => {
  const pode = (meu) => ['pendente', 'fiscal', 'administrativo', 'coordenacao', 'administrador'].filter((n) => cuidaDe(meu, n));
  assert.deepEqual(pode('fiscal'), []); assert.deepEqual(pode(undefined), []);
  assert.deepEqual(pode('administrativo'), ['pendente', 'fiscal']);
  assert.deepEqual(pode('coordenacao'), ['pendente', 'fiscal', 'administrativo']);
  assert.equal(pode('administrador').length, 5);
  assert.deepEqual(['pendente', 'fiscal', 'administrativo', 'coordenacao', 'administrador'].map(podeFazerBackup), [false, false, true, true, true]);
});
test('mensagens de erro: o inglês do servidor vira português e o português volta igual', () => {
  assert.equal(traduzirErro(new TypeError('Failed to fetch')), SEM_CONEXAO);
  assert.match(traduzirErro({ message: 'JWT expired' }), /sessão venceu/);
  assert.match(traduzirErro({ message: 'duplicate key value violates unique constraint "x"' }), /Já existe/);
  assert.match(traduzirErro({ message: 'relation "x" does not exist' }), /^Não deu certo\..*detalhe/);
  const meu = 'Você só muda o nível de quem está abaixo do seu, e para um nível também abaixo do seu.';
  assert.equal(traduzirErro({ message: meu }), meu);
  assert.equal(sessaoVencida({ code: 'PGRST301' }), true); assert.equal(sessaoVencida({ message: meu }), false);
});
test('datas: a que não existe e a fora do limite são recusadas com o motivo', () => {
  assert.equal(dataEstranha('', '', '2000-01-01', ''), '');
  assert.match(dataEstranha('31/02/2026', '', '', ''), /não existe/);
  assert.match(dataEstranha('01/01/0026', '0026-01-01', '2000-01-01', ''), /01\/01\/2000/);
  assert.match(dataEstranha('01/01/2099', '2099-01-01', '', '2027-12-31'), /31\/12\/2027/);
  assert.equal(dataEstranha('01/01/2027', '2027-01-01', '2000-01-01', '2027-12-31'), '');
  const r = lerPlanilha('Bom;Rua A;10/12/2026;15\nAntiga;Rua B;10/12/1026;5'); assert.equal(r.itens.length, 1);
});

test('quantidade com a palavra certa: 1 arquivo, 2 arquivos, 0 arquivos', () => {
  assert.equal(qtd(1, 'arquivo', 'arquivos'), '1 arquivo');
  assert.equal(qtd(0, 'arquivo', 'arquivos'), '0 arquivos');
  assert.equal(qtd(1200, 'arquivo', 'arquivos'), '1.200 arquivos');
  assert.equal(qtd(null, 'arquivo', 'arquivos'), '0 arquivos');
});
