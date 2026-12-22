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
/* A pessoa está de sobreaviso agora? escalas = [{ mes, itens, feriados }] deste mês e do anterior. Vale o dia inteiro em que está
   escalada; antes das 6h, vale também o plantão de 12 horas (18h às 6h) que começou ontem. Devolve { horas } ou { ate6: true }, ou null. */
export function sobreavisoAgora(escalas, id, agora = new Date(), feriadosDe = () => []) {
  const no = (d) => {
    const mes = inicioMes(d), e = (escalas || []).find((x) => x.mes === mes), dia = d.getDate();
    if (!escalados(e?.itens, dia).some((i) => i.servidor_id === id)) return 0;
    return horasDia(mes, dia, [...(e.feriados || []), ...feriadosDe(mes)]);
  };
  const horas = no(agora);
  if (horas) return { horas };
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1);
  return agora.getHours() < 6 && no(ontem) === 12 ? { ate6: true } : null;
}
