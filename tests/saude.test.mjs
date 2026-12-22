import test from 'node:test';
import assert from 'node:assert/strict';
import { medidores, ocupacao, ritmo, diasDeAcesso, podeExcluir, contarEnvios, tamanho, LIMITES } from '../public/app/saude-regras.js';
const MB = 1048576, por = (l, id) => l.find((x) => x.id === id);

test('medidores: total, uso, aviso em 75% e 90% e o que não deu para medir', () => {
  const l = medidores({ banco: 375 * MB, arquivos: 990 * MB, ativos: 9, funcao: 0, conectados: 2, publicacoes: null });
  assert.deepEqual([por(l, 'banco').nivel, por(l, 'banco').pcTxt, por(l, 'banco').totalTxt], ['atencao', '75%', '500 MB']);
  assert.equal(por(l, 'arquivos').nivel, 'erro'); assert.equal(por(l, 'arquivos').totalTxt, '1 GB');
  assert.deepEqual([por(l, 'ativos').pcTxt, por(l, 'ativos').totalTxt, por(l, 'funcao').pcTxt], ['menos de 1%', '50.000', '0%']);
  assert.equal(por(l, 'publicacoes').nivel, 'sem');
  const cheio = por(medidores({ banco: 600 * MB }), 'banco'); assert.equal(cheio.pc, 100); assert.equal(cheio.pcTxt, '120%'); assert.equal(cheio.livreTxt, '0 MB');
  assert.equal(tamanho(2048), '2 KB');
});
test('ocupação do banco: soma por assunto e o resto é do sistema', () => {
  const l = ocupacao({ dom_publicacoes: 10, doe_publicacoes: 20, normas: 5, norma_dispositivos: 5, arquivos: 1, transp_itens: 3, ruas_ceps: 2, retornos: 4 }, 60);
  assert.equal(l[0].nome, 'Diários Oficiais'); assert.equal(l[0].bytes, 30);
  assert.equal(l.find((x) => /Legislação/.test(x.nome)).bytes, 11); assert.equal(l.reduce((s, x) => s + x.bytes, 0), 60);
});
test('ritmo: só com 7 dias de medidas', () => {
  const m = (dia, banco) => ({ dia, banco });
  assert.equal(ritmo([m('2026-12-20', 1), m('2026-12-22', 50 * MB)], 'banco', LIMITES.banco), null);
  assert.match(ritmo([m('2026-12-01', 50 * MB), m('2026-12-11', 100 * MB)], 'banco', LIMITES.banco), /Cresceu 50 MB em 10 dias.*cerca de 3 meses/);
  assert.equal(ritmo([m('2026-12-01', 50 * MB), m('2026-12-11', 50 * MB)], 'banco', LIMITES.banco), 'Quase não mudou em 10 dias.');
  assert.match(ritmo([m('2026-12-01', 50 * MB), m('2026-12-11', 510 * MB)], 'banco', LIMITES.banco), /Já passou/);
});
test('acessos: zero nos dias sem uso e vazio antes de começar a contar, na virada do ano', () => {
  const l = diasDeAcesso([{ dia: '2027-01-01', vezes: 3, pessoas: 2 }], '2027-01-02', '2026-12-31', 4);
  assert.deepEqual(l.map((d) => [d.dia, d.vezes]), [['2026-12-30', null], ['2026-12-31', 0], ['2027-01-01', 3], ['2027-01-02', 0]]);
});
test('o que pode ser excluído: lixeira, arquivos grandes, empresas e Transparência', () => {
  assert.deepEqual(podeExcluir({ lixeira: { itens: 0 }, maiores: [{ nome: 'a', tamanho: 1000 }], tabelas: { transp_itens: 1000 } }), []);
  const l = podeExcluir({ lixeira: { itens: 1, bytes: 5 }, maiores: [{ nome: 'a.pdf', tamanho: 2 * MB, aba: 'arquivos', pasta: 'Notas & Cia' }, { nome: 'b.pdf', tamanho: MB, aba: 'legislacao' }], tabelas: { transp_itens: 2 * MB, empresas_partes: 3 * MB } });
  assert.match(l[0].nome, /1 item /); assert.equal(l[1].link, '#/arquivos/Notas%20%26%20Cia'); assert.equal(l[2].link, '#/legislacao'); assert.deepEqual(l.slice(3).map((x) => x.onde), ['banco', 'banco']);
});
test('publicações: conta os envios do mês, menos ramo apagado', () => {
  assert.equal(contarEnvios([{ activity_type: 'push', timestamp: '2026-12-01T00:00:00Z' }, { activity_type: 'branch_deletion', timestamp: '2026-12-02T00:00:00Z' }, { activity_type: 'pr_merge', timestamp: '2026-11-30T23:00:00Z' }], '2026-12'), 1);
});
