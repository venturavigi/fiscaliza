/* Transparência, a busca em todos os arquivos, sem tela: o que a pessoa digitou vira expressões que o banco procura em cada linha. Testado em tests/visa.test.mjs. */
const LETRAS = { a: 'aáàâãä', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõö', u: 'uúùûü', c: 'cç' }, POUCO = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'para', 'com', 'r$']);
const literal = (t) => t.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'), semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/* Com ou sem acento, maiúsculas ou minúsculas. */
const texto = (t) => literal(semAcento(t).toLowerCase()).replace(/[aeiouc]/g, (x) => `[${LETRAS[x]}${LETRAS[x].toUpperCase()}]`).replace(/\s+/g, '\\s+');
export function expressao(p) {
  let m;
  if ((m = p.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return `(${m[3]}-${m[2]}-${m[1]}|${m[1]}/${m[2]}/${m[3]})`; // a data é guardada como 2026-03-16
  if ((m = p.match(/^0*(\d+)(?:-\d+)?\/(\d{4})$/))) return `(^|[^0-9])0*${m[1]}\\s*(-\\s*\\d+)?\\s*/\\s*${m[2]}`; // 427/2026, no portal "427 - 0 / 2026"
  if (/^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(p)) return p.replace(/\D/g, '').split('').join('[./-]?'); // CNPJ
  if ((m = p.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/)) && /[.,]/.test(p)) { // dinheiro: guardado como 118560.5
    const cents = (m[2] || '').padEnd(2, '0').replace(/0+$/, ''); return `((^|[^0-9.])${m[1].replace(/\./g, '')}${cents ? `\\.${cents}0*` : '(\\.0+)?'}([^0-9.]|$)|${literal(p)})`;
  }
  return texto(p);
}
/* "carro elétrico" → as duas palavras, em qualquer ordem; entre aspas, a frase como está. Vazio quando não há o que procurar. */
export function termos(busca) {
  const l = [...String(busca || '').matchAll(/["“]([^"”]+)["”]?|(\S+)/g)].map((x) => (x[1] ? { t: x[1].trim(), frase: true } : { t: x[2].replace(/^[,;:]+|[,;:]+$/g, '') })).filter((x) => x.t), uteis = l.filter((x) => x.frase || !POUCO.has(x.t.toLowerCase()));
  if (uteis.map((x) => x.t).join('').length < 3) return [];
  return [...new Set(uteis.map((x) => (x.frase ? texto(x.t) : expressao(x.t))))];
}
