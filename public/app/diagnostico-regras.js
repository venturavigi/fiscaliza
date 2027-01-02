/* Transparência, aba "Diagnóstico": os maiores problemas das contas do município e o que pode melhorar. Sem tela, testado em tests/diagnostico.test.mjs.
   Tudo segue regras fixas: o problema só aparece quando o número mostra, o nível (grave ou atenção) sai dos limites escritos aqui, e os textos mudam sozinhos com os dados.
   As sugestões são ideias, nunca acusação: diferença ou atraso não quer dizer irregularidade. */
import { INDAIAL } from './siconfi-regras.js?v=65e9034a';

const fmt = (v, d = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: d }), cent = (v) => Math.round(v * 100) / 100;
/* 34478088 → "R$ 34,5 milhões". */
export const extenso = (v) => { const a = Math.abs(v); return a >= 999500 ? `R$ ${fmt(v / 1e6)} ${Math.round(a / 1e5) >= 20 ? 'milhões' : 'milhão'}` : a >= 1000 ? `R$ ${fmt(v / 1e3, 0)} mil` : `R$ ${fmt(v, 0)}`; };
export const milhoes = (v) => fmt(v / 1e6), dataCurta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], pct = (a, b) => (b > 0 ? (a / b) * 100 : null);

/* ---------- o que ler de cada fonte ---------- */
/* Anexo 03 do RREO no fim do ano: o IPTU previsto (já com as mudanças do ano) e o que entrou; null quando ainda não foi entregue. */
export function iptuDoAno(ano, a3) {
  const l = a3.filter((x) => x.cod_conta === 'IPTULiquidoExcetoTransferenciasEFUNDEB'), v = (r) => { const x = l.find((y) => r.test(y.coluna)); return x ? Number(x.valor) : null; }, entrou = v(/^TOTAL/i), previsto = v(/^PREVIS/i);
  return entrou == null || !previsto ? null : { ano, previsto, v: entrou };
}
/* O mesmo, do ano que está correndo, pelas receitas do portal: vai até o último dia em que entrou IPTU. */
export const ehIPTU = (x) => /predial e territorial urbana/i.test(x.desc);
export function iptuDoPortal(receitas, ano) {
  const l = receitas.filter((x) => x.ano === ano && ehIPTU(x)), previsto = cent(l.reduce((s, x) => s + x.previsto, 0)); if (previsto <= 0) return null;
  return { ano, previsto, v: cent(l.reduce((s, x) => s + x.v, 0)), ate: l.map((x) => x.dia).filter(Boolean).sort().at(-1) || l.map((x) => x.ate).filter(Boolean).sort().at(-1) || null };
}
/* Empréstimos novos que o orçamento do ano esperava e os que entraram. */
export const emprestimosNovos = (receitas, ano) => { const l = receitas.filter((x) => x.ano === ano && /^4211|^4212/.test(x.conta)); return l.length ? { ano, previsto: cent(l.reduce((s, x) => s + x.previsto, 0)), v: cent(l.reduce((s, x) => s + x.v, 0)) } : null; };
const gasto = (r, ...nomes) => nomes.reduce((s, n) => s + (r.gastos.find((x) => x.nome === n)?.v || 0), 0);
/* Parcelas e juros ao lado das obras, de um resumo do Siconfi (siconfi-regras.js, `resumir`). */
export const parcelasEObras = (r) => ({ ano: r.ano, bimestre: r.bimestre, parcelas: cent(gasto(r, 'Juros da dívida', 'Pagamento da dívida')), obras: gasto(r, 'Obras e equipamentos') });

/* As cidades da comparação: [código do IBGE, nome]. */
export const CIDADES = [[INDAIAL, 'Indaial'], [4202404, 'Blumenau'], [4202909, 'Brusque'], [4213203, 'Pomerode'], [4208203, 'Itajaí']];
/* Anexo 01 de uma cidade: de cada R$ 100 gastos no ano, quanto foi para parcelas e juros; null quando ainda não foi entregue. */
export function pesoDaDivida(ibge, nome, a1) {
  const v = (cod) => Number(a1.find((x) => x.cod_conta === cod && /^DESPESAS LIQUIDADAS ATÉ O BIMESTRE/i.test(x.coluna))?.valor || 0), total = v('TotalDespesas'), parcelas = cent(v('JurosEEncargosDaDivida') + v('AmortizacaoDaDivida'));
  return total ? { ibge, nome, total, parcelas, pc: (parcelas / total) * 100 } : null;
}

/* ---------- o que não vem de planilha: escrito à mão, com a data e o endereço ---------- */
export const NOTICIA = { data: '2026-12-17', link: 'https://www.nsctotal.com.br/cotidiano/rombo-de-r-37-milhoes-nos-cofres-de-indaial-agrava-crise-e-leva-tce-a-rejeitar-contas-da-prefeitura',
  tribunal: { ano: 2025, texto: 'O Tribunal de Contas recomendou rejeitar as contas de 2025 por causa do rombo.' },
  medidas: [['Menos secretarias e expediente menor', 'R$ 500 mil por mês'], ['Passar a gestão do Hospital Beatriz Ramos', 'R$ 1 milhão por mês'], ['Rever a população no IBGE, para receber mais FPM', 'quase R$ 1 milhão por mês']] };

/* ---------- os problemas ---------- */
/* Em quantos meses um valor fixo por mês zera as contas vencidas, se nada novo atrasar. */
export const mesesParaZerar = (vencido, porMes) => (vencido > 0 && porMes > 0 ? Math.ceil(vencido / porMes) : 0);
export const POR_MES = 1500000;
const ORDEM = ['caixa', 'iptu', 'vencidas', 'emprestimos', 'fila'], problema = (id, grave, resto) => ({ id, nivel: grave ? 'grave' : 'atencao', ...resto });
const meses = (b) => `de janeiro a ${MES[b * 2 - 1]}`;

/* No fim de cada ano: o dinheiro de impostos menos o que já estava assumido. */
function caixa({ caixas = [] }) {
  const a = caixas.at(-1), antes = caixas.slice(0, -1); if (!a || a.saldo >= 0) return null;
  const pior = !antes.length || a.saldo < antes.at(-1).saldo, primeiro = antes[0];
  return problema('caixa', pior, { titulo: 'O dinheiro de impostos não cobre o que já foi assumido', valor: -a.saldo, ano: a.ano,
    texto: `Foi o que faltou no fim de ${a.ano}, depois de descontar as contas já assumidas.${primeiro ? ` Em ${primeiro.ano}, ${primeiro.saldo < 0 ? `faltava ${extenso(-primeiro.saldo)}` : `sobrava ${extenso(primeiro.saldo)}`}.` : ''}${a.ano === NOTICIA.tribunal.ano ? ' ' + NOTICIA.tribunal.texto : ''}`,
    sugestao: 'Só assumir gasto novo quando houver dinheiro em caixa para ele, conferindo mês a mês.', efeito: `O próximo número oficial, do fim de ${a.ano + 1}, sai no começo de ${a.ano + 2}.` });
}
/* O ano que está correndo só é cobrado a partir de novembro: antes disso ainda há parcelas a vencer, e vale o último ano fechado. */
function iptu({ iptu: l = [], hoje }) {
  const ano = Number(hoje.slice(0, 4)), corrente = l.find((x) => x.ano === ano), fechados = l.filter((x) => x.ano < ano).sort((a, b) => a.ano - b.ano), a = corrente && Number(hoje.slice(5, 7)) >= 11 ? corrente : fechados.at(-1);
  if (!a) return null;
  const p = pct(a.v, a.previsto); if (p >= 85) return null;
  const todos = [...fechados, ...(a === corrente ? [corrente] : [])], metade = todos.length > 2 && todos.every((x) => x.v < x.previsto / 2);
  return problema('iptu', p < 60, { titulo: metade ? 'O orçamento conta com um IPTU que nunca entra' : 'O orçamento conta com mais IPTU do que entra', pc: p, ano: a.ano, falta: cent(a.previsto - a.v),
    texto: `Para ${a.ano} a Prefeitura previu ${extenso(a.previsto)} de IPTU, e entraram ${extenso(a.v)}${a === corrente && a.ate ? ` até ${dataCurta(a.ate)}` : ''}.${metade ? ` Todo ano, desde ${todos[0].ano}, entra menos da metade do previsto.` : ''} Os dados não dizem por quê.`,
    sugestao: 'Prever o IPTU pelo que entrou no ano anterior, e só aumentar quando a cobrança melhorar de fato.', efeito: `Tiraria cerca de ${extenso(Math.round((a.previsto - a.v) / 1e6) * 1e6)} de gasto sem dinheiro garantido.` });
}
/* faixas: as da fila de fornecedores (transp_painel), por tempo de atraso. */
function vencidas({ vencido = 0, mais90 = 0, atraso = 0 }) {
  if (!(vencido > 0)) return null;
  const longo = mais90 > 0, m = mesesParaZerar(vencido, POR_MES);
  return problema('vencidas', mais90 >= 1e6, { titulo: longo ? 'Fornecedores esperam meses para receber' : 'Há contas de fornecedores vencidas', valor: longo ? mais90 : vencido,
    texto: `${longo ? `É o que está vencido há mais de 90 dias, de um total de ${extenso(vencido)} já vencidos.` : 'É o que já venceu e ainda não foi pago.'} A conta mais antiga espera há ${atraso.toLocaleString('pt-BR')} ${atraso === 1 ? 'dia' : 'dias'}.`,
    sugestao: 'Fazer um plano com valor fixo por mês para zerar as contas vencidas, começando pelas mais antigas.', efeito: `Com ${extenso(POR_MES)} por mês, levaria ${m} ${m === 1 ? 'mês' : 'meses'}, se nada novo atrasar.` });
}
/* gastos: do ano mais antigo ao mais novo; o último pode estar pela metade (bimestre < 6). */
function emprestimos({ gastos = [], novos }) {
  const a = gastos.at(-1); if (!a || a.parcelas <= a.obras) return null;
  const contrario = [...gastos].reverse().find((x) => x.obras > x.parcelas);
  return problema('emprestimos', false, { titulo: 'As parcelas dos empréstimos já passam das obras', valor: a.parcelas, ano: a.ano,
    texto: `Foi o gasto com parcelas e juros ${a.bimestre < 6 ? meses(a.bimestre) + ' de' : 'em'} ${a.ano}. Obras e equipamentos ficaram com ${extenso(a.obras)}.${contrario ? ` Em ${contrario.ano} era o contrário.` : ''}`,
    sugestao: 'Segurar empréstimo novo até as parcelas caírem, e mostrar antes quanto cada um vai custar por mês.', efeito: novos?.previsto > 0 && novos.v < novos.previsto * 0.85 ? `O orçamento de ${novos.ano} contava com ${extenso(novos.previsto)} em empréstimos novos. Entraram ${extenso(novos.v)}.` : '' });
}
/* fora: resposta de transp_fora_da_ordem(). */
function fila({ fora }) {
  if (!fora?.n || fora.fora / fora.n < 0.1) return null;
  const p = fora.fora / fora.n, cada = Math.round(1 / p);
  return problema('fila', false, { titulo: 'Contas novas são pagas antes das antigas', destaque: cada > 1 && Math.abs(1 / cada - p) < 0.03 ? `1 em cada ${cada}` : `${fmt(p * 100, 0)}%`,
    texto: `Desde ${MES[Number(fora.desde.slice(5, 7)) - 1]}, ${fora.fora.toLocaleString('pt-BR')} de ${fora.n.toLocaleString('pt-BR')} pagamentos foram para contas mais novas, enquanto outra do mesmo órgão, tipo e fonte de dinheiro esperava há pelo menos 30 dias a mais.`,
    sugestao: 'Publicar a fila com o motivo de cada exceção. A lei manda seguir a ordem, mas aceita exceções justificadas.', efeito: 'Uma conta fora da ordem não quer dizer irregularidade.' });
}
/* Os problemas que os números mostram: os graves primeiro e, dentro do nível, sempre na mesma ordem. Fonte que não respondeu fica de fora. */
export const problemas = (d) => [caixa(d), iptu(d), vencidas(d), emprestimos(d), fila(d)].filter(Boolean).sort((a, b) => (a.nivel === 'grave' ? 0 : 1) - (b.nivel === 'grave' ? 0 : 1) || ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));

const lista = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l.at(-1));
/* A frase do alto: [começo, parte em destaque, fim]. sobe: a arrecadação cresceu (null quando não se sabe). */
export function frase(l, sobe) {
  const tem = (id) => l.some((x) => x.id === id), resto = [tem('caixa') && 'o caixa ficou negativo', tem('vencidas') && 'as contas atrasam', tem('emprestimos') && 'as parcelas dos empréstimos já passam do que vai para obras'].filter(Boolean), abre = sobe ? 'A Prefeitura arrecada mais do que no ano passado' : 'A Prefeitura';
  const maiuscula = (t) => t && t[0].toUpperCase() + t.slice(1);
  if (tem('iptu')) return [sobe ? abre + ', mas ' : abre + ' ', 'gasta contando com dinheiro que não chega', resto.length ? `. ${maiuscula(lista(resto))}.` : '.'];
  if (resto.length) return [sobe ? abre + ', mas ' : '', sobe ? lista(resto) : maiuscula(lista(resto)), '.'];
  return [l.length ? 'Nenhum problema grave aparece nos números de hoje.' : 'Nenhum dos problemas que o app acompanha aparece nos números de hoje.', '', ''];
}
