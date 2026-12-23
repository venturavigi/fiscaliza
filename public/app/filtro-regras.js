/* A busca de cada aba da Transparência e das janelas dela, sem tela: o que a pessoa digitou contra o texto de uma linha. Testado em tests/filtro.test.mjs. */
const POUCO = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'para', 'com']);
const limpo = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' '), semPontos = (t) => t.replace(/[^a-z0-9]+/g, ' ').trim(), juntos = (t) => t.replace(/[.\/-]/g, '');
/* "carro elétrico" → as duas palavras, em qualquer ordem; entre aspas, a frase como está. Vazio: não há o que procurar. */
export function palavras(busca) {
  const l = [...limpo(busca).matchAll(/["“]([^"”]+)["”]?|(\S+)/g)].map((x) => ({ t: (x[1] || x[2]).trim(), frase: !!x[1] })).filter((x) => semPontos(x.t) && x.t !== 'r$'), uteis = l.filter((x) => x.frase || !POUCO.has(x.t));
  return [...new Set((uteis.length ? uteis : l).map((x) => x.t))];
}
/* Todas as palavras precisam estar no texto. Acento, maiúscula e pontuação não contam; número vale com ou sem pontos, traço e barra (CNPJ, valor, data, contrato). */
export function casaTexto(texto, ps) {
  if (!ps.length) return true;
  const t = limpo(texto); let s, j;
  return ps.every((p) => t.includes(p) || (semPontos(p) !== p && (s ??= semPontos(t)).includes(semPontos(p))) || (/^\d[\d.,\/-]*$/.test(p) && juntos(p).length > 2 && (j ??= juntos(t)).includes(juntos(p))));
}
/* A soma do que foi achado: a coluna de dinheiro que forma a soma da fonte inteira; -1 quando nenhuma forma. */
export function colunaDaSoma(colunas, linhas, soma) {
  return soma == null ? -1 : colunas.findIndex((c, i) => c.tipo === 'dinheiro' && Math.abs(linhas.reduce((s, l) => s + Number(l[i] || 0), 0) - Number(soma)) < 0.02);
}
