/* Quanto vale o sobreaviso da escala, pelos recibos da própria pessoa (contas sem tela, testadas em tests/sobreaviso-valor.test.mjs).
   O sobreaviso de um mês é pago no recibo do mês seguinte. O valor da hora sai do último recibo com sobreaviso: valor ÷ referência. */
import { moverMes, horasDe, limparDias } from './sobreaviso-regras.js?v=dc6dec99';

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesPorExtenso = (m) => MESES[Number(m.slice(5, 7)) - 1] + ' de ' + m.slice(0, 4);
const mensal = (s) => !s.tipo || /mensal|normal|folha/i.test(s.tipo);
const reais = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/* Soma das linhas de sobreaviso pagas num ou mais recibos do mesmo mês: { ref, v }, ou null. */
export function sobreavisoPago(recibos) {
  const l = recibos.flatMap((s) => s.items || []).filter((i) => i.v > 0 && /sobre[\s.-]*aviso/.test(semAcento(i.desc)));
  return l.length ? { ref: r2(l.reduce((a, i) => a + (i.ref || 0), 0)), v: r2(l.reduce((a, i) => a + i.v, 0)) } : null;
}
/* Valor de cada unidade no último recibo que tem sobreaviso com referência: { valor, por: 'hora' | 'dia', comp }. */
export function valorUnidade(recibos) {
  const meses = [...new Set(recibos.filter((s) => s.comp).map((s) => s.comp))].sort().reverse();
  const pagos = meses.map((comp) => { const l = recibos.filter((s) => s.comp === comp); return { comp, base: l.find((s) => s.salBase > 0)?.salBase, ...sobreavisoPago(l) }; }).filter((x) => x.ref > 0);
  if (!pagos.length) return null;
  const u = pagos[0], valor = u.v / u.ref;
  // A referência pode vir em horas ou em dias. Uma hora de sobreaviso nunca chega a 0,8% do salário base; um dia passa disso.
  const por = pagos.some((x) => x.ref > 31) ? 'hora' : u.base ? (valor / u.base > 0.008 ? 'dia' : 'hora') : pagos.every((x) => Number.isInteger(x.ref)) ? 'dia' : 'hora';
  return { valor, por, comp: u.comp };
}
/* Dias e horas da pessoa na escala de um mês ("2026-12"), ou null se não há escala guardada dele. */
export function daEscala(escalas, id, mes, feriadosDe = () => []) {
  const ini = mes + '-01', e = (escalas || []).find((x) => x.mes === ini);
  if (!e || !id) return null;
  const dias = limparDias((e.itens || []).filter((i) => i.servidor_id === id).flatMap((i) => i.dias || []), ini);
  return { dias, horas: horasDe(dias, ini, [...(e.feriados || []), ...feriadosDe(ini)]) };
}
const unidades = (x, por) => (por === 'dia' ? x.dias.length : x.horas);
/* O que a pessoa deve receber pela escala de um mês: { dias, horas, valor (ou null), no: mês do recibo, pago (ou null), unidade }. */
export function aReceber({ escalas, id, mes, recibos, feriadosDe }) {
  const x = daEscala(escalas, id, mes, feriadosDe); if (!x) return null;
  const no = moverMes(mes + '-01', 1).slice(0, 7), u = valorUnidade(recibos), doMes = recibos.filter((s) => s.comp === no && mensal(s));
  return { ...x, no, unidade: u, valor: u ? r2(unidades(x, u.por) * u.valor) : null, pago: doMes.length ? sobreavisoPago(doMes) || { ref: 0, v: 0 } : null };
}
/* Aviso do recibo de um mês ("2027-01") quando o que foi pago não bate com a escala do mês anterior; null = bate ou não dá para conferir. */
export function conferirSobreaviso({ escalas, id, comp, recibos, feriadosDe }) {
  const mes = moverMes(comp + '-01', -1).slice(0, 7), x = aReceber({ escalas, id, mes, recibos, feriadosDe });
  if (!x || !x.pago) return null;
  const { pago, unidade: u } = x, quando = mesPorExtenso(mes);
  if (!x.horas && !pago.v) return null;
  const escala = x.horas ? `a sua escala de ${quando} tem ${x.dias.length} ${x.dias.length === 1 ? 'dia' : 'dias'}, ${x.horas} horas` : `você não tem dias na escala de ${quando}`;
  if (!pago.v) return `Sobreaviso: ${escala}, mas este recibo não pagou nada de sobreaviso.${x.valor ? ` Seriam cerca de ${reais(x.valor)}.` : ''}`;
  if (!pago.ref || !u) return x.horas ? null : `Sobreaviso: ${escala}, mas este recibo pagou ${reais(pago.v)}.`;
  const dif = r2(unidades(x, u.por) - pago.ref); if (Math.abs(dif) < 0.5) return null;
  const nome = (n) => num(n) + ' ' + u.por + (n === 1 ? '' : 's');
  return `Sobreaviso: ${escala}, mas este recibo pagou ${nome(pago.ref)} (${reais(pago.v)}). ${dif > 0 ? 'Faltam' : 'Vieram a mais'} ${nome(Math.abs(dif))}, cerca de ${reais(r2(Math.abs(dif) * pago.v / pago.ref))}.`;
}
