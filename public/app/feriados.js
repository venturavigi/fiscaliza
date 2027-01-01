/* Feriados: os nacionais são calculados (feriados-regras.js); o resto fica em feriados_excecoes (um por dia). */
import { S } from './base.js?v=70645680';
import { nacionaisDoAno, juntarFeriados } from './feriados-regras.js?v=8a80d5d0';

/* Por padrão sem os pontos facultativos: a Agenda e as horas do Sobreaviso só contam feriado. { facultativos: true } traz todos. */
export async function feriadosDoPeriodo(inicio, fim, { facultativos = false, estrito = false } = {}) {
  const nacionais = [];
  for (let a = Number(inicio.slice(0, 4)); a <= Number(fim.slice(0, 4)); a++) nacionais.push(...nacionaisDoAno(a));
  let banco = [];
  try {
    const { data, error } = await S.sb.from('feriados_excecoes').select('*').gte('dia', inicio).lte('dia', fim);
    if (error) throw error;
    banco = data || [];
  } catch (e) { if (estrito) throw e; }
  return juntarFeriados(nacionais.filter((x) => x.dia >= inicio && x.dia <= fim), banco).filter((x) => facultativos || x.tipo !== 'facultativo');
}
const gravar = async (linhas) => {
  const { error } = await S.sb.from('feriados_excecoes').upsert(linhas.map((l) => ({ ...l, atualizado_por: S.user.id })), { onConflict: 'dia' });
  if (error) throw error;
  dispatchEvent(new Event('vs-feriados-mudou'));
};
const manual = (f, ativo) => ({ dia: f.dia, nome: String(f.nome || '').trim().slice(0, 120), ativo, manual: true, tipo: f.tipo === 'facultativo' ? 'facultativo' : 'feriado' });
/* Tirar ou devolver um dia: o nacional só fica marcado como tirado; os outros guardam o tipo. */
export const alternarFeriado = (f, ativo) => gravar([f.tipo === 'nacional' ? { dia: f.dia, nome: f.nome, ativo, manual: false, tipo: 'feriado' } : manual(f, ativo)]);
export const tirarFeriados = (lista) => gravar(lista.map((f) => manual(f, false)));
export const adicionarFeriados = (lista) => gravar(lista.map((f) => manual(f, true)));
