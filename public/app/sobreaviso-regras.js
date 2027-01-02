/* Contas da escala de sobreaviso, sem tela (testadas em tests/sobreaviso.test.mjs). mes = "2026-12-01". */
const partes = (mes) => mes.split('-').map(Number);
export const inicioMes = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
export const moverMes = (mes, passo) => { const [a, m] = partes(mes); return inicioMes(new Date(a, m - 1 + passo, 1)); };
export const diasNoMes = (mes) => { const [a, m] = partes(mes); return new Date(a, m, 0).getDate(); };
export const diaSemana = (mes, dia) => { const [a, m] = partes(mes); return new Date(a, m - 1, dia).getDay(); };
export const fimDeSemana = (mes, dia) => [0, 6].includes(diaSemana(mes, dia));
/* Dia útil: 18h às 6h (12 horas). Sábado, domingo e feriado: 24 horas. */
export const horasDia = (mes, dia, feriados = []) => (fimDeSemana(mes, dia) || feriados.includes(dia) ? 24 : 12);
export const horasDe = (dias, mes, feriados) => (dias || []).reduce((s, d) => s + horasDia(mes, Number(d), feriados), 0);
export const limparDias = (dias, mes) => [...new Set((dias || []).map(Number))].filter((d) => d >= 1 && d <= diasNoMes(mes)).sort((a, b) => a - b);
/* Dias em texto, juntando os seguidos: [1,2,3,8] → "1 a 3, 8". */
export function diasEmTexto(dias) {
  const l = [...new Set((dias || []).map(Number))].sort((a, b) => a - b), r = [];
  for (let i = 0; i < l.length; i++) {
    let j = i; while (l[j + 1] === l[j] + 1) j++;
    if (j - i >= 2) { r.push(l[i] + ' a ' + l[j]); i = j; } else r.push(String(l[i]));
  }
  return r.join(', ');
}
export const escalados = (itens, dia) => (itens || []).filter((i) => (i.dias || []).map(Number).includes(dia));
/* Marca ou desmarca de um dia até outro (arrastar), partindo dos dias que havia no começo do arrasto. */
export function pintar(dias, de, ate, marcar) {
  const s = new Set(dias); const [a, b] = de < ate ? [de, ate] : [ate, de];
  for (let d = a; d <= b; d++) if (marcar) s.add(d); else s.delete(d);
  return [...s].sort((x, y) => x - y);
}
/* A pessoa está de sobreaviso agora? Diz quando termina: { dia: "2026-12-23", hora: 6 | 24 }, ou null.
   escalas = [{ mes, itens, feriados }] do mês anterior, deste e do próximo. Dias seguidos contam como um sobreaviso só, até o último.
   Dia útil termina às 6h do dia seguinte; sábado, domingo e feriado, às 24h. Antes das 6h vale também o que começou ontem. */
export function sobreavisoAgora(escalas, id, agora = new Date(), feriadosDe = () => []) {
  const mais = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const no = (d) => {
    const mes = inicioMes(d), e = (escalas || []).find((x) => x.mes === mes), dia = d.getDate();
    if (!escalados(e?.itens, dia).some((i) => i.servidor_id === id)) return 0;
    return horasDia(mes, dia, [...(e.feriados || []), ...feriadosDe(mes)]);
  };
  const fim = (d, hora) => ({ dia: inicioMes(d).slice(0, 8) + String(d.getDate()).padStart(2, '0'), hora });
  if (!no(agora)) return agora.getHours() < 6 && no(mais(agora, -1)) === 12 ? fim(agora, 6) : null;
  let d = agora; while (no(mais(d, 1))) d = mais(d, 1);
  return no(d) === 24 ? fim(d, 24) : fim(mais(d, 1), 6);
}
/* Muda a linha de um fiscal para outra posição da tabela (arrastar); as outras andam uma casa. */
export function moverLinha(linhas, de, para) {
  const l = [...linhas], [x] = l.splice(de, 1);
  l.splice(Math.max(0, Math.min(para, l.length)), 0, x);
  return l;
}
/* Os fiscais na ordem guardada na escala (itens); quem ainda não estava nela vai para o fim, na ordem em que veio. */
export function naOrdem(linhas, itens) {
  const lugar = new Map((itens || []).map((i, n) => [i.servidor_id, n])), de = (x) => lugar.get(x.servidor_id) ?? Infinity;
  return linhas.map((x, n) => [x, n]).sort(([a, i], [b, j]) => (de(a) === de(b) ? i - j : de(a) - de(b))).map(([x]) => x);
}
/* O nome numa linha só: abrevia os nomes do meio, um por vez a partir do último, até caber; depois tira "de", "da", "dos"
   e, por fim, as abreviações. O primeiro e o último nome ficam sempre inteiros. cabe(texto) diz se o texto cabe. */
export function nomeQueCabe(nome, cabe) {
  const inteiro = String(nome || '').trim().replace(/\s+/g, ' '), p = inteiro.split(' ');
  if (p.length < 3 || cabe(inteiro)) return inteiro;
  const liga = (x) => /^(d[aeo]s?|e)$/i.test(x), meio = (i) => i > 0 && i < p.length - 1;
  for (let i = p.length - 2; i > 0; i--) {
    if (liga(p[i]) || p[i].length < 3) continue;
    p[i] = p[i][0].toUpperCase() + '.';
    if (cabe(p.join(' '))) return p.join(' ');
  }
  const semLiga = p.filter((x, i) => !meio(i) || !liga(x)).join(' ');
  return cabe(semLiga) ? semLiga : p[0] + ' ' + p.at(-1);
}
