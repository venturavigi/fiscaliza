/* Transparência, "Vigilância Sanitária", sem tela: o que entrou, o orçamento, as compras e de onde saiu o dinheiro. Testado em tests/visa.test.mjs.
   Só a Sanitária: a Epidemiológica e o valor único que a União manda para toda a Vigilância em Saúde ficam de fora. */
import { chaveTitulo } from './transparencia-regras.js?v=1bb4eb46';
import { lerLinhas, somar } from './conferencia-regras.js?v=d1e4545e';
import { grupoDoGasto } from './visao-regras.js?v=c72371fd';

const cent = (v) => Math.round(v * 100) / 100;
/* ---------- o que entrou ---------- */
export const TAXA = 'Vigilância Sanitária - Municipal'; // o nome que o portal dá ao dinheiro da taxa
export const ehTaxa = (vinculo) => /^vigilancia sanitaria/.test(chaveTitulo(vinculo)), ehSUS = (vinculo) => /pf visa sus/.test(chaveTitulo(vinculo));
const tipoDaEntrada = (desc, vinculo) => { const d = chaveTitulo(desc); return ehSUS(vinculo) ? 'Repasse do SUS' : /deposito|remuneracao/.test(d) ? 'Rendimento do banco' : /divida ativa/.test(d) ? 'Taxas atrasadas (dívida ativa)' : /multas? e juros|multas/.test(d) ? 'Multas e juros' : 'Taxa do ano'; };
/* → { v, previsto, linhas, grupos: [{ nome, v, linhas }] }. A devolução (conta que começa com 9) já vem negativa e desconta do grupo dela. */
export function entradas(tabelas) {
  const l = tabelas.flatMap((t) => lerLinhas(t, { conta: /^conta$/, desc: /^descricao da conta/, vinculo: /^descricao do vinculo/, previsto: /^orcado/, v: /^valor no periodo/ })).filter((x) => ehTaxa(x.vinculo) || ehSUS(x.vinculo)), g = new Map();
  for (const x of l) { const nome = tipoDaEntrada(x.desc, x.vinculo), y = g.get(nome) || { nome, linhas: [] }; y.linhas.push(x); g.set(nome, y); }
  return { v: somar(l, 'v'), previsto: somar(l, 'previsto'), linhas: l, grupos: [...g.values()].map((x) => ({ ...x, v: somar(x.linhas, 'v') })).filter((x) => x.v).sort((a, b) => b.v - a.v) };
}
/* ---------- o orçamento: a ação da folha e a das compras ---------- */
export function orcamento(tabelas) {
  const l = tabelas.flatMap((t) => lerLinhas(t, { acao: /^descricao da acao/, orcado: /^valor orcado/, empenhado: /^valor empenhado ate/, liquidado: /^valor liquidado ate/, pago: /^valor pago ate/ })).filter((x) => /vigilancia sanitaria/.test(chaveTitulo(x.acao)));
  const parte = (nome, ls) => ({ nome, linhas: ls, ...Object.fromEntries(['orcado', 'empenhado', 'liquidado', 'pago'].map((k) => [k, somar(ls, k)])), falta: cent(somar(ls, 'liquidado') - somar(ls, 'pago')) }), folha = (x) => /folha|\brh\b/.test(chaveTitulo(x.acao));
  return { salarios: parte('Salários', l.filter(folha)), compras: parte('Compras e serviços', l.filter((x) => !folha(x))), total: parte('Total', l) };
}
/* ---------- as compras, uma por uma ---------- */
/* t: a tabela de empenhos; achadas: [[linha, de onde vem o dinheiro]], de transp_vigilancia. O empenho anulado (tudo zero) não entra. */
export function compras(t, achadas) {
  const l = lerLinhas({ ...t, linhas: achadas.map((x) => x[0]) }, { credor: /^credor/, empenho: /^empenho$/, data: /^emissao/, despesa: /^descricao despesa/, historico: /^historico/, empenhado: /empenhado/, liquidado: /liquidado/, pago: /valor pago|^pago/ });
  return l.map((x, i) => ({ ...x, empenhado: Number(x.empenhado) || 0, liquidado: Number(x.liquidado) || 0, pago: Number(x.pago) || 0, falta: cent(Math.max(0, (Number(x.liquidado) || 0) - (Number(x.pago) || 0))), tipo: grupoDoGasto(x.despesa), dinheiro: dinheiroDe(achadas[i][1]) }))
    .filter((x) => x.empenhado || x.liquidado || x.pago).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}
export const dinheiroDe = (vinculo) => (!vinculo ? '' : [vinculo.split(' e ').some(ehTaxa) && 'Taxa', vinculo.split(' e ').some(ehSUS) && 'SUS'].filter(Boolean).join(' e '));
/* ---------- com que dinheiro foi pago (Siconfi, matriz mensal) ---------- */
/* A fonte 501 é onde a taxa entra, mas ela junta outras receitas da Prefeitura: o relatório não separa a taxa. */
export const FONTES = [['comum', 'Conta onde a taxa entra, com outras receitas da Prefeitura'], ['impostos', 'Impostos da Prefeitura'], ['sus', 'SUS'], ['outras', 'Outras']];
const fonteDo = (f) => { const x = Number(String(f || '').slice(1)); return x === 501 ? 'comum' : x === 500 || x === 502 ? 'impostos' : x >= 600 && x <= 622 ? 'sus' : 'outras'; };
const PESSOAL = /^(31|339[01](08|46|49))/; // salários e encargos, e os benefícios: plano de saúde, alimentação e transporte
/* → { ano, mes, salarios: { comum, impostos, … }, compras: { … }, guardado, comum } ou null se o mês não foi entregue. guardado: o que saiu de sobras de anos anteriores;
   comum: tudo o que a Prefeitura recebeu no ano na fonte 501. */
export function resumirVisa(ano, mes, linhas) {
  if (!linhas.some((l) => l.natureza_receita)) return null;
  const r = { ano, mes, salarios: {}, compras: {}, guardado: 0, comum: 0 };
  for (const l of linhas) {
    const conta = String(l.conta_contabil), v = Number(l.valor) * (l.natureza_conta === 'D' ? -1 : 1), fonte = String(l.fonte_recursos || '');
    if (/^621[23]/.test(conta) && fonteDo(fonte) === 'comum') r.comum = cent(r.comum + v);
    if (String(l.subfuncao) !== '304' || !/^622130[347]/.test(conta)) continue; // despesa liquidada: a pagar e paga
    const g = PESSOAL.test(String(l.natureza_despesa)) ? r.salarios : r.compras, f = fonteDo(fonte); g[f] = cent((g[f] || 0) + v); if (fonte[0] === '2') r.guardado = cent(r.guardado + v);
  }
  return Object.keys(r.salarios).length || Object.keys(r.compras).length ? r : null;
}
