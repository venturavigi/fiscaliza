import { S, q } from './base.js?v=8';

const cache = new Map();
export async function feriadosDoAno(ano) {
  if (cache.has(ano)) return cache.get(ano);
  const key = `vs_feriados_${ano}`;
  try { const salvo = JSON.parse(localStorage.getItem(key) || 'null'); if (salvo && Date.now() - salvo.quando < 86400000) { cache.set(ano, salvo.dados); return salvo.dados; } } catch {}
  try {
    const r = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`, { signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw Error('API');
    const dados = (await r.json()).filter((x) => x.type === 'national').map((x) => ({ dia: x.date, nome: x.name }));
    cache.set(ano, dados); try { localStorage.setItem(key, JSON.stringify({ quando: Date.now(), dados })); } catch {}
    return dados;
  } catch {
    return [];
  }
}
export async function feriadosDoPeriodo(inicio, fim) {
  const anos = [...new Set([Number(inicio.slice(0, 4)), Number(fim.slice(0, 4))])];
  const todos = (await Promise.all(anos.map(feriadosDoAno))).flat().filter((x) => x.dia >= inicio && x.dia <= fim);
  try {
    const { data } = await S.sb.from('feriados_excecoes').select('dia,nome,ativo,manual').gte('dia', inicio).lte('dia', fim);
    const excecoes = new Map((data || []).map((x) => [x.dia, x]));
    const nacionais = todos.map((x) => excecoes.has(x.dia) ? { ...x, ...excecoes.get(x.dia), manual: false } : { ...x, ativo: true, manual: false });
    const nacionaisDatas = new Set(todos.map((x) => x.dia));
    const manuais = (data || []).filter((x) => x.manual && !nacionaisDatas.has(x.dia));
    return [...nacionais, ...manuais].sort((a, b) => a.dia.localeCompare(b.dia));
  } catch { return todos.map((x) => ({ ...x, ativo: true })); }
}
export async function alternarFeriado(dia, nome, ativo) {
  const { error } = await S.sb.from('feriados_excecoes').upsert({ dia, nome, ativo, manual: false, atualizado_por: S.user.id }, { onConflict: 'dia' });
  if (error) throw error;
  cache.clear(); dispatchEvent(new Event('vs-feriados-mudou'));
}
export async function adicionarFeriado(dia, nome) {
  const { error } = await S.sb.from('feriados_excecoes').upsert({ dia, nome: String(nome || '').trim().slice(0, 120), ativo: true, manual: true, criado_por: S.user.id, atualizado_por: S.user.id }, { onConflict: 'dia' });
  if (error) throw error;
  cache.clear(); dispatchEvent(new Event('vs-feriados-mudou'));
}

