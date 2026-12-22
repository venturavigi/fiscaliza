/* Contas da aba Diário Oficial sem tela (testadas em tests/diarios.test.mjs). */

/* Quantos dias os dois Diários ficam guardados (o banco apaga o resto todo dia: supabase/diarios-um-ano.sql). */
export const DIAS_GUARDADOS = 365;

/* A publicação a vem antes de b na lista? (data mais nova primeiro; no mesmo dia, número maior primeiro) */
export const vemAntes = (a, b) => (a.data === b.data ? Number(a.id) > Number(b.id) : a.data > b.data);

/* Separa a resposta do banco (pedida com 1 a mais que o tamanho) em lista e "ainda há mais". */
export const separarParte = (linhas, tamanho) => ({ lista: linhas.slice(0, tamanho), haMais: linhas.length > tamanho });

/* A primeira parte foi lida de novo (chegou publicação nova): troca só ela e mantém as outras partes já abertas. */
export function juntarPrimeira(nova, atual) {
  const ultima = nova.lista[nova.lista.length - 1];
  if (!nova.haMais || !ultima || !atual) return nova;
  const resto = atual.lista.filter((p) => vemAntes(ultima, p));
  return { lista: [...nova.lista, ...resto], haMais: resto.length ? atual.haMais : true };
}

/* Separa o texto em pedaços { t, m }: m = true onde está uma das frases, do mesmo jeito que a busca do banco acha (texto_exato):
   palavras inteiras, na ordem, sem contar maiúsculas, acentos nem pontuação. */
const FORMAS = { a: 'aáàâãäª', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõöº', u: 'uúùûü', c: 'cç', n: 'nñ' };
const semAcento = (s) => String(s || '').replace(/º/g, 'o').replace(/ª/g, 'a').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function marcarFrases(texto, frases) {
  const t = String(texto || '');
  const padroes = frases.map((f) => semAcento(f).split(/[^a-z0-9]+/).filter(Boolean)
    .map((p) => [...p].map((c) => (FORMAS[c] ? `[${FORMAS[c]}]` : c)).join('')).join('[^\\p{L}\\p{N}]+')).filter(Boolean);
  if (!padroes.length) return [{ t, m: false }];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${padroes.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const out = []; let fim = 0;
  for (const x of t.matchAll(re)) { if (x.index > fim) out.push({ t: t.slice(fim, x.index), m: false }); out.push({ t: x[0], m: true }); fim = x.index + x[0].length; }
  if (fim < t.length) out.push({ t: t.slice(fim), m: false });
  return out;
}
