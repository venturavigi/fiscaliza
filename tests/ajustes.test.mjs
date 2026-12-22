// Manutenção: abas, horários, cor, campos extras, tabelas da Folha e textos dos modelos originais. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ABAS, abasAjustadas, podeVer, horariosDaAgenda, problemaNaAgenda, corLegivel, CORES, camposDe, textoDosCampos, problemaNosCampos, lerNumero, comDeducao, problemaNaTabela } from '../public/app/ajustes-regras.js';
import { MODELOS, ajustarModelo, problemaNoTexto, valoresIniciais } from '../public/app/rh-modelos.js';
import { planilhasDoBackup } from '../public/app/backup-planilhas.js';

const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../public/folha.js', import.meta.url), 'utf8'), ctx);
const F = ctx.window.CA_FOLHA;

test('abas: sem ajuste, ficam como vieram; com ajuste, mudam nome, ordem e quem vê', () => {
  assert.deepEqual(abasAjustadas({}).map((a) => a.nome), ABAS.map((a) => a.nome));
  const de = (nivel, aj) => abasAjustadas(aj).filter((a) => podeVer(a, nivel)).map((a) => a.id);
  assert.ok(!de('fiscal', {}).includes('folha') && !de('coordenacao', {}).includes('ruas') && de('administrador', {}).includes('folha'));
  const aj = { abas: { ordem: ['visao', 'folha', 'agenda'], nomes: { folha: 'Holerite', agenda: '  ' }, quem: { folha: 'todos', visao: 'administrador', rh: 'inventado', diario: 've_tudo' } } };
  assert.deepEqual(abasAjustadas(aj).slice(0, 4).map((a) => a.nome), ['Visão Geral', 'Holerite', 'Agenda', 'Calendário']);
  assert.ok(de('fiscal', aj).includes('folha') && de('fiscal', aj).includes('visao') && de('fiscal', aj).includes('rh') && !de('fiscal', aj).includes('diario'));
  assert.equal(abasAjustadas(aj).length, ABAS.length);
});

test('horários da Agenda', () => {
  const p = horariosDaAgenda({});
  assert.equal(p.todos.length, 16); assert.equal(p.todos[0], '08:00'); assert.equal(p.tarde[0], '13:00'); assert.equal(p.todos.at(-1), '16:30');
  assert.deepEqual(horariosDaAgenda({ agenda: { manha: ['07:00', '08:00'], tarde: null } }).todos, ['07:00', '07:30']);
  assert.ok(problemaNaAgenda({ manha: ['08:00', '12:00'], tarde: ['11:00', '17:00'] }));
  assert.equal(horariosDaAgenda({ agenda: { manha: ['12:00', '08:00'] } }).todos.length, 16, 'ajuste errado não quebra a Agenda');
});

test('cor: as sugeridas dão para ler; amarelo claro não', () => {
  for (const [c, n] of CORES) assert.ok(corLegivel(c), n);
  assert.ok(!corLegivel('#ffe066') && !corLegivel('red;}') && !corLegivel(null));
});

test('campos extras: só os visíveis, com o valor em português, também no Excel do backup', () => {
  const campos = { retornos: [{ id: 'c_1', rotulo: 'Processo', tipo: 'texto' }, { id: 'c_2', rotulo: 'Prazo', tipo: 'data' }, { id: 'c_3', rotulo: 'Velho', tipo: 'texto', oculto: true }] };
  const cs = camposDe({ campos }, 'retornos');
  assert.equal(textoDosCampos(cs, { c_1: '12/26', c_2: '2027-02-01', c_3: 'x' }), 'Processo: 12/26 · Prazo: 01/02/2027');
  assert.equal(textoDosCampos(cs, null), '');
  assert.ok(problemaNosCampos([{ id: 'a', rotulo: 'X', tipo: 'texto' }, { id: 'b', rotulo: 'x ', tipo: 'texto' }]));
  assert.ok(problemaNosCampos([{ id: 'a', rotulo: 'X', tipo: 'lista', opcoes: [] }]));
  const dados = { equipes: [{ id: 'e', nome: 'E' }], hoje: '2026-12-22', retornos: [{ id: 'r', equipe_id: 'e', estabelecimento: 'Bar', data_vistoria: '2026-12-01', data_retorno: '2026-12-31', extras: { c_1: '777' } }] };
  const [sem, com] = [{}, { retornos: cs }].map((c) => planilhasDoBackup({ ...dados, campos: c })[0].bytes.length);
  assert.ok(com > sem);
});

test('tabelas: números em português, dedução calculada e erros de digitação', () => {
  assert.equal(lerNumero('1.621,00'), 1621); assert.equal(lerNumero('R$ 7.350'), 7350); assert.equal(lerNumero('0,133145'), 0.133145); assert.equal(lerNumero('2428.80'), 2428.8); assert.equal(lerNumero('abc'), null); assert.equal(lerNumero(''), null);
  for (const t of F.tabelasPadrao.ir) {
    assert.equal(problemaNaTabela('ir', t), '', t.from);
    assert.ok(problemaNaTabela('ir', { ...t, rows: t.rows.map((r, i) => (i === 2 ? [r[0], r[1], 100] : [...r])) }));
  }
  assert.equal(comDeducao([[2428.8, 0], [2826.65, 0.075]])[1][2], 182.16);
  const t = { from: '2027-01', rows: [[1700, 0.075], [3000, 0.09]] };
  assert.equal(problemaNaTabela('inss', t), '');
  assert.ok(problemaNaTabela('inss', { ...t, rows: [[1700, 0.075], [300, 0.09]] }));
  assert.ok(problemaNaTabela('inss', { ...t, rows: [[1700, 0.75], [3000, 0.9]] }));
  assert.ok(problemaNaTabela('inss', { ...t, from: '2027-13' }));
});

test('tabelas guardadas: valem do mês delas em diante, sem mexer nos meses anteriores', () => {
  const antes = F.inssTax(3000, '2026-12'), ir = F.irTax(9000, '2027-01');
  assert.equal(F.inssTax(3000, '2027-01'), antes);
  // Como vem do banco: o "sem limite" vira nulo.
  F.usarTabelas(JSON.parse(JSON.stringify({ inss: [{ from: '2027-01', rows: [[2000, 0.1]] }], ir: [{ from: '2027-01', dep: 200, simplificado: 650, rows: [[5000, 0, 0], [Infinity, 0.2, 1000]] }] })));
  assert.equal(F.inssTax(3000, '2027-01'), 200); assert.equal(F.inssTax(3000, '2026-12'), antes);
  assert.equal(F.irTax(9000, '2027-01'), 800); assert.equal(F.irTax(9000, '2026-12'), ir);
  F.usarTabelas({}); assert.equal(F.inssTax(3000, '2027-01'), antes);
  F.usarTabelas(null); assert.equal(F.irTax(9000, '2027-01'), ir);
});

test('modelos originais: mudar texto, valor padrão e tirar um bloco, sem perder as contas', () => {
  const m = MODELOS.find((x) => x.id === 'licenca');
  const n = ajustarModelo(m, { nome: 'Licença', textos: { pedido: 'Eu, {{Nome completo}}, peço.\n\nCargo: {{Cargo}}.', fecho: ' ' }, padroes: { destino: 'Fulana de Tal' } });
  const b = n.montar(valoresIniciais(n, { nome_completo: 'Ana Teste', cargo: 'Fiscal' }, '2026-12-22'));
  assert.equal(n.nome, 'Licença');
  assert.ok(b[0].linhas.includes('Fulana de Tal'));
  assert.deepEqual(b.filter((x) => x.recuo).map((x) => x.texto), ['Eu, Ana Teste, peço.', 'Cargo: Fiscal.']);
  assert.ok(!JSON.stringify(b).includes('No aguardo'));
  const folgas = MODELOS.find((x) => x.id === 'folgas');
  const dias = ajustarModelo(folgas, { textos: { dias: 'Dias:\n- {{Dias de folga}}' } }).montar({ linhas: [{ data: '2026-12-01' }, { data: '2026-12-02' }] }).find((x) => x.linhas?.[0] === 'Dias:');
  assert.deepEqual(dias.linhas, ['Dias:', '- 01/12/2026', '- 02/12/2026']);
});

test('modelos originais: avisa campo que não existe e coluna a menos', () => {
  const m = MODELOS.find((x) => x.id === 'escala'), b = (i) => m.blocos.find((x) => x.i === i);
  assert.equal(problemaNoTexto(m, b('texto'), 'Oi {{Motivo}}'), '');
  assert.match(problemaNoTexto(m, b('texto'), 'Oi {{Motivos}}'), /não existe/);
  assert.match(problemaNoTexto(m, b('texto'), 'Oi {{Motivo}'), /incompletas/);
  assert.match(problemaNoTexto(m, b('tabela'), 'Data | Entrada'), /4 colunas/);
  for (const o of MODELOS) for (const x of o.blocos.filter((y) => y.i)) assert.equal(problemaNoTexto(o, x, x.texto), '', o.id + '.' + x.i);
  for (const o of MODELOS) { const is = o.blocos.map((x) => x.i).filter(Boolean); assert.equal(new Set(is).size, is.length, o.id); }
});
