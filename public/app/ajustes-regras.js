/* Ajustes que o Administrador faz em Manutenção, sem mexer no código (contas sem tela, testadas em tests/ajustes.test.mjs).
   Ficam em configuracoes.ajustes, uma parte por assunto; a parte que não existe vale como a de fábrica:
   { abas: { ordem, nomes, quem }, agenda: { manha: [início, fim], tarde: [início, fim] }, cor: '#rrggbb', tipos: ['Lei', …],
     campos: { agendamentos: [{ id, rotulo, tipo, opcoes, oculto }], retornos: [...] } } */

export const ABAS = [
  { id: 'visao', nome: 'Visão Geral', fixa: 'Todos (é a primeira tela)' },
  { id: 'agenda', nome: 'Agenda' },
  { id: 'calendario', nome: 'Calendário' },
  { id: 'retornos', nome: 'Retornos' },
  { id: 'sobreaviso', nome: 'Sobreaviso', fixa: 'Quem está marcado em Configurações' },
  { id: 'rh', nome: 'Documentos' },
  { id: 'arquivos', nome: 'Arquivos' },
  { id: 'legislacao', nome: 'Legislação' },
  { id: 'diario', nome: 'Diário Oficial' },
  { id: 'empresas', nome: 'Empresas' },
  { id: 'transparencia', nome: 'Transparência', quem: 'administrador', fixa: 'Só o Administrador' },
  { id: 'ruas', nome: 'Ruas', quem: 'administrador' },
  { id: 'folha', nome: 'Folha de Pagamento', quem: 'administrador' },
];
export const QUEM = { todos: 'Todos', ve_tudo: 'Administrativo, Coordenação e Administrador', coordenacao: 'Coordenação e Administrador', administrador: 'Só o Administrador' };
const NIVEL = { fiscal: 0, administrativo: 1, coordenacao: 2, administrador: 3 }, MINIMO = { todos: 0, ve_tudo: 1, coordenacao: 2, administrador: 3 };

/* As abas na ordem, com o nome e quem vê. Aba nova do app, que o ajuste guardado ainda não conhece, entra no fim. */
export function abasAjustadas(a) {
  const o = a?.abas || {}, ordem = Array.isArray(o.ordem) ? o.ordem : [];
  const pos = (x) => { const i = ordem.indexOf(x.id); return i < 0 ? 1000 : i; };
  return ABAS.map((x) => ({ ...x, original: x.nome, nome: String(o.nomes?.[x.id] || '').trim().slice(0, 30) || x.nome, quem: (!x.fixa && QUEM[o.quem?.[x.id]] && o.quem[x.id]) || x.quem || 'todos' }))
    .sort((x, y) => pos(x) - pos(y));
}
export const podeVer = (aba, nivel) => (NIVEL[nivel] ?? 0) >= MINIMO[aba.quem];

/* ---------- Agenda: horários de meia em meia hora ---------- */
export const AGENDA = { manha: ['08:00', '12:00'], tarde: ['13:00', '17:00'] };
const min = (h) => { const [a, b] = String(h).split(':').map(Number); return a * 60 + b; };
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const MEIAS_HORAS = Array.from({ length: 49 }, (_, i) => hm(i * 30));
export function problemaNaAgenda(g) {
  const ok = (p) => Array.isArray(p) && p.length === 2 && p.every((h) => MEIAS_HORAS.includes(h));
  if (!ok(g?.manha) || (g.tarde && !ok(g.tarde))) return 'Escolha os horários.';
  if (min(g.manha[0]) >= min(g.manha[1]) || (g.tarde && min(g.tarde[0]) >= min(g.tarde[1]))) return 'Cada período precisa terminar depois de começar.';
  if (g.tarde && min(g.tarde[0]) < min(g.manha[1])) return 'O segundo período precisa começar depois do fim do primeiro.';
  return '';
}
export function horariosDaAgenda(a) {
  const g = a?.agenda && !problemaNaAgenda(a.agenda) ? a.agenda : AGENDA;
  const lista = (p) => { const l = []; if (p) for (let m = min(p[0]); m < min(p[1]); m += 30) l.push(hm(m)); return l; };
  const manha = lista(g.manha), tarde = lista(g.tarde);
  return { manha, tarde, todos: [...manha, ...tarde] };
}

/* ---------- Cor principal ---------- */
export const COR = '#00838f';
export const CORES = [['#00838f', 'Turquesa'], ['#1d4ed8', 'Azul'], ['#1e3a8a', 'Azul-marinho'], ['#15803d', 'Verde'], ['#6d28d9', 'Roxo'], ['#be185d', 'Rosa'], ['#b91c1c', 'Vermelho'], ['#475569', 'Cinza']];
/* O texto dos botões é branco: a cor precisa ter contraste para dar para ler. */
export function corLegivel(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return false;
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05) >= 4.4;
}

/* ---------- Campos extras da Agenda e dos Retornos ---------- */
export const TIPOS_CAMPO = { texto: 'Texto', numero: 'Número', data: 'Data', lista: 'Lista para escolher', sim: 'Sim ou não' };
export const MAX_CAMPOS = 10;
export const camposDe = (a, tabela) => (Array.isArray(a?.campos?.[tabela]) ? a.campos[tabela] : []).filter((c) => c?.id && c.rotulo && !c.oculto);
const br = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : s);
export const valorDoCampo = (c, extras) => { const v = String(extras?.[c.id] ?? '').trim(); return !v ? '' : c.tipo === 'data' ? br(v) : v; };
/* "Nº do processo: 123 · Prazo: 01/02/2027" */
export const textoDosCampos = (campos, extras) => campos.map((c) => { const v = valorDoCampo(c, extras); return v && c.rotulo + ': ' + v; }).filter(Boolean).join(' · ');
export function problemaNosCampos(lista) {
  const nomes = lista.filter((c) => !c.oculto).map((c) => String(c.rotulo || '').trim().toLowerCase());
  if (nomes.some((n) => !n)) return 'Dê um nome para cada campo.';
  if (new Set(nomes).size !== nomes.length) return 'Há dois campos com o mesmo nome.';
  if (nomes.length > MAX_CAMPOS) return `No máximo ${MAX_CAMPOS} campos.`;
  if (lista.some((c) => !c.oculto && c.tipo === 'lista' && !(c.opcoes || []).length)) return 'Escreva as opções da lista, separadas por vírgula.';
  return '';
}

/* ---------- Tabelas da Folha (INSS e IRRF) ---------- */
/* "1.621,00" ou "1621.00" → 1621 */
export function lerNumero(t) {
  const s = String(t ?? '').replace(/R\$|%|\s/g, ''); if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
/* A "parcela a deduzir" de cada faixa do IRRF sai da própria tabela (a oficial pode ter um centavo de diferença, do arredondamento). */
export function comDeducao(rows) {
  let ded = 0;
  return rows.map(([lim, aliq], i) => { if (i) ded = r2(ded + (rows[i - 1][0] || 0) * (aliq - rows[i - 1][1])); return [lim, aliq, ded]; });
}
export function problemaNaTabela(tipo, t) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(t.from || '')) return 'Escolha o mês em que a tabela começa a valer.';
  if (tipo === 'reducao') {
    if ([t.ate, t.valor, t.fim, t.fixo, t.fator].some((n) => n == null)) return 'Preencha todos os valores.';
    return t.fim < t.ate ? 'O segundo limite precisa ser maior que o primeiro.' : t.fator >= 1 ? 'O fator é um número menor que 1 (como 0,133145).' : '';
  }
  const ult = t.rows.length - 1;
  for (let i = 0; i <= ult; i++) {
    const [lim, aliq] = t.rows[i], semLimite = tipo === 'ir' && i === ult;
    if (aliq == null || (lim == null && !semLimite)) return `Preencha a ${i + 1}ª faixa.`;
    if (aliq >= 0.5) return `A alíquota da ${i + 1}ª faixa parece errada (${String(r2(aliq * 100)).replace('.', ',')}%).`;
    if (i && lim != null && lim <= t.rows[i - 1][0]) return `O limite da ${i + 1}ª faixa precisa ser maior que o da faixa anterior.`;
    if (i && aliq <= t.rows[i - 1][1]) return `A alíquota da ${i + 1}ª faixa precisa ser maior que a da faixa anterior.`;
  }
  if (tipo === 'ir') {
    const certo = comDeducao(t.rows), i = t.rows.findIndex((r, k) => r[2] == null || Math.abs(r[2] - certo[k][2]) > 0.05);
    if (i >= 0) return `O valor a deduzir da ${i + 1}ª faixa deveria ser perto de ${certo[i][2].toFixed(2).replace('.', ',')}. Confira os limites, as alíquotas e esse valor.`;
  }
  if (tipo === 'ir' && (t.dep == null || t.simplificado == null)) return 'Preencha a dedução por dependente e o desconto simplificado.';
  return '';
}
