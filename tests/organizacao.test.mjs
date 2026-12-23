// Manutenção > Organização: organograma, acessos por nível e mapa do app. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { organograma, acessosDo, quadroDeAcessos, paradaDe, vizinhas, PECAS, LIGACOES, GRUPOS, TAREFAS, IDS_COM_REGRA, IDS_DAS_ABAS } from '../public/app/organizacao-regras.js';

test('organograma: cada pessoa ativa aparece uma vez, no nível e na equipe dela', () => {
  const equipes = [{ id: 'a', nome: 'Alimentos' }, { id: 'b', nome: 'Saúde' }];
  const o = organograma([{ id: 1, nome: 'Zeca', nivel: 'fiscal', ativo: true, equipe_id: 'a' }, { id: 2, nome: 'Ana', nivel: 'fiscal', ativo: true, equipe_id: 'a' }, { id: 3, nome: 'Bia', nivel: 'coordenacao', ativo: true, equipe_id: 'b' },
    { id: 4, nome: 'Caio', nivel: 'fiscal', ativo: true, equipe_id: null }, { id: 5, nome: 'Davi', nivel: 'pendente', ativo: true }, { id: 6, nome: 'Eva', nivel: 'fiscal', ativo: false, equipe_id: 'a' }], equipes);
  assert.deepEqual(o.equipes[0].fiscais.map((p) => p.nome), ['Ana', 'Zeca']);
  assert.deepEqual(o.equipes[1].outros.map((p) => p.nome), ['Bia']);
  assert.deepEqual([o.semEquipe, o.pendentes, o.desativados].map((l) => l.map((p) => p.nome)), [['Caio'], ['Davi'], ['Eva']]);
  assert.equal(o.niveis.find((n) => n.id === 'fiscal').pessoas.length, 3);
});

test('acessos: toda aba tem regra, e o desenho segue os Ajustes do app', () => {
  assert.deepEqual([...IDS_COM_REGRA].sort(), [...IDS_DAS_ABAS].sort(), 'aba nova precisa entrar em REGRAS (organizacao-regras.js)');
  const de = (aj, nivel, id, o) => acessosDo(aj, nivel, o).find((a) => a.id === id);
  assert.equal(de({}, 'fiscal', 'folha').alcance, 'nao');
  assert.equal(de({}, 'administrador', 'folha').alcance, 'proprio');
  const aj = { abas: { nomes: { folha: 'Holerite' }, quem: { folha: 'todos', diario: 'coordenacao' } } };
  assert.deepEqual([de(aj, 'fiscal', 'folha').nome, de(aj, 'fiscal', 'folha').alcance, de(aj, 'administrativo', 'diario').alcance, de(aj, 'coordenacao', 'diario').alcance], ['Holerite', 'proprio', 'nao', 'tudo']);
  assert.equal(de({}, 'fiscal', 'agenda').alcance, 'equipe');
  assert.equal(de({}, 'fiscal', 'usuarios').alcance, 'nao');
  assert.equal(de({}, 'administrativo', 'manutencao').alcance, 'nao');
});

test('acessos: quem está acima nunca perde uma aba que o de baixo vê', () => {
  for (const l of quadroDeAcessos({})) for (let i = 1; i < 4; i++) assert.ok(!(l.niveis[i].alcance === 'nao' && l.niveis[i - 1].alcance !== 'nao'), l.nome);
});

test('sobreaviso: para uma pessoa, vale a caixa de Configurações; quem monta a escala vê sempre', () => {
  const s = (nivel, sobreaviso) => acessosDo({}, nivel, { sobreaviso }).find((a) => a.id === 'sobreaviso').alcance;
  assert.deepEqual([s('fiscal', true), s('fiscal', false), s('administrativo', false), s('coordenacao', false)], ['parte', 'nao', 'nao', 'tudo']);
});

test('a parada de cada pessoa ao entrar: senha padrão, sem liberação ou o nível dela', () => {
  assert.deepEqual([{ nivel: 'fiscal', ativo: true, trocar_senha: true }, { nivel: 'pendente', ativo: true }, { nivel: 'fiscal', ativo: false }, { nivel: 'fiscal', ativo: true }].map(paradaDe), ['senha', 'espera', 'espera', 'nivel']);
});

test('mapa: as ligações usam peças que existem e nenhuma peça fica solta', () => {
  const ids = new Set(PECAS.map((p) => p.id));
  for (const [a, b, t] of LIGACOES) assert.ok(ids.has(a) && ids.has(b) && t, a + ' → ' + b);
  for (const p of PECAS) { assert.ok(GRUPOS[p.grupo], p.id); assert.ok(vizinhas(p.id).ids.size > 1, p.id); }
  const manual = readFileSync(new URL('../public/manual/index.html', import.meta.url), 'utf8');
  for (const p of PECAS) if (p.manual) assert.ok(manual.includes(`id="${p.manual}"`), 'capítulo ' + p.manual);
});

test('tarefas automáticas: as mesmas que os arquivos de supabase/ agendam, no horário certo', () => {
  const pasta = new URL('../supabase/', import.meta.url), cron = {};
  for (const f of readdirSync(pasta).filter((x) => x.endsWith('.sql'))) for (const m of readFileSync(new URL(f, pasta), 'utf8').matchAll(/cron\.schedule\('([\w-]+)',\s*'(\S+) (\S+) /g)) cron[m[1]] = [m[2], m[3]];
  assert.deepEqual(TAREFAS.map((t) => t.tarefa).sort(), Object.keys(cron).sort());
  for (const t of TAREFAS) { const [min, hora] = cron[t.tarefa]; if (/^\d+$/.test(hora)) assert.equal(t.hora, `${(Number(hora) + 21) % 24}h${min === '0' ? '' : min.padStart(2, '0')}`, t.tarefa); }
});
test('toda tarefa pode ser posta em ordem de horário, também a que roda o dia todo', async () => {
  const { minutos, TAREFAS } = await import('../public/app/organizacao-regras.js');
  assert.deepEqual(['0h05', '6h', '22h às 6h', 'A cada 5 min'].map(minutos), [5, 360, 1320, -1]); assert.ok(TAREFAS.every((t) => Number.isFinite(minutos(t.hora))));
});
