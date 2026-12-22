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
