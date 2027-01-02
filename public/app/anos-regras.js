/* Comparação entre os anos na aba Transparência: contas sobre as somas que o banco devolve. Sem tela, testado. */
import { nomeIgual, chaveTitulo } from './transparencia-regras.js?v=6abe74c9';
/* A posição da primeira coluna com o título procurado, ou -1. */
export const colunaDe = (colunas, r) => colunas.findIndex((c) => r.test(chaveTitulo(c.t)));
const EMPRESA = /\b(LTDA|EIRELI|EPP|MEI|ME|SA|S A|CIA|ASSOCIACAO|ASSOC|COOPERATIVA|COOP|FUNDACAO|INSTITUTO|COMERCIO|SERVICOS|INDUSTRIA|CONSTRUTORA|ENGENHARIA|DISTRIBUIDORA|TRANSPORTES|HOSPITAL|CLINICA|LABORATORIO|TECNOLOGIA|SOCIEDADE|CONSORCIO|TURISMO|MATERIAIS|PRODUTOS|SOLUCOES|EMPREENDIMENTOS)\b/;
const PUBLICO = /\b(MUNICIPIO|PREFEITURA|FUNDO (MUNICIPAL|NACIONAL|ESTADUAL|DE)|INSS|SEGURIDADE SOCIAL|SEGURO SOCIAL|TESOURO|SECRETARIA|RECEITA FEDERAL|MINISTERIO|TRIBUNAL|CAIXA ECONOMICA|BANCO|INDAPREV|FOLHA|SERVIDORES)\b/;
/* O nome parece de empresa ou entidade privada? O portal não diz em todas as consultas: é uma estimativa pelo nome. */
export const pareceEmpresa = (nome) => { const k = nomeIgual(nome), s = k.replace(/[^A-Z0-9]+/g, ' '); return !PUBLICO.test(s) && EMPRESA.test(String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ')); };
/* Até que dia do ano comparar: o ano que ainda corre só vai até o dia em que foi buscado, e os outros são cortados no mesmo dia. → 'MM-DD' ou null. */
export const cortarEm = (tabelas, ano) => { const t = tabelas.find((x) => x.ano === ano), em = String(t?.criado_em || ''); return em.slice(0, 4) === String(ano) ? em.slice(5, 10) : null; };
/* porAno: { 2026: [[nome, outro, linhas, valor, …]] } → [{ chave, nome, anos: { 2026: { v, n } } }], juntando o mesmo nome escrito de jeitos diferentes. */
export function juntarAnos(porAno, serve = () => true) {
  const m = new Map();
  for (const [ano, l] of Object.entries(porAno)) for (const x of l) {
    const nome = String(x[0] ?? '').trim(); if (!nome || !serve(nome, x)) continue;
    const chave = nomeIgual(nome) || nome, g = m.get(chave) || { chave, nome, anos: {} }, a = (g.anos[ano] ||= { v: 0, n: 0 }); a.v = Math.round((a.v + Number(x[3] || 0)) * 100) / 100; a.n += Number(x[2] || 0); m.set(chave, g);
  }
  return [...m.values()];
}
/* O ano escolhido contra outro. pct é null quando não havia nada antes: é nova, e não "cresceu 100%". */
export function compararAnos(itens, ano, antes) {
  const l = itens.map((x) => { const v = x.anos[ano]?.v || 0, a = x.anos[antes]?.v || 0; return { ...x, v, antes: a, dif: Math.round((v - a) * 100) / 100, pct: a > 0 ? Math.round(((v - a) / a) * 1000) / 10 : null }; }).filter((x) => x.v || x.antes), soma = (k) => Math.round(l.reduce((s, x) => s + x[k], 0) * 100) / 100;
  return { total: soma('v'), totalAntes: soma('antes'), subiram: l.filter((x) => x.antes > 0 && x.dif > 0).sort((a, b) => b.dif - a.dif), cairam: l.filter((x) => x.antes > 0 && x.dif < 0).sort((a, b) => a.dif - b.dif), novas: l.filter((x) => x.antes <= 0 && x.v > 0).sort((a, b) => b.v - a.v), todas: [...l].sort((a, b) => b.v - a.v) };
}
export const variacao = (v, antes) => (antes > 0 ? Math.round(((v - antes) / antes) * 1000) / 10 : null);
export const pctBR = (p) => (p == null ? '' : `${p > 0 ? '+' : ''}${p.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
/* Os contratos que tiveram aditivo ou apostila, com o tipo e o valor que o portal escreve. O portal não diz se o valor é a diferença ou o novo total: por isso nada é somado. */
export function contratosMexidos(lista) {
  const m = new Map(), chave = (x) => `${x.numero}|${nomeIgual(x.empresa)}`;
  for (const x of lista) if (x.tipo === 'Contrato' && x.numero && !m.has(chave(x))) m.set(chave(x), { ...x, mudancas: [] });
  for (const x of lista) if (x.tipo === 'Aditivo' && x.adit) m.get(chave(x))?.mudancas.push({ tipo: x.mudou || 'Aditivo', numero: x.adit, valor: x.valor });
  return [...m.values()].filter((x) => x.mudancas.length).map((x) => ({ ...x, preco: x.mudancas.some((y) => /equil[ií]brio|reajuste/i.test(y.tipo)) })).sort((a, b) => b.preco - a.preco || b.mudancas.length - a.mudancas.length || (b.valor || 0) - (a.valor || 0));
}
/* As listas de documentos do portal (colunas Grupo?, Documento, Data ou Ano, Link, Resumo?). Link só do próprio portal ou de outro endereço seguro. */
export function documentosDe(t, linhas) {
  const c = Object.fromEntries(['grupo', 'documento', 'data', 'ano', 'link', 'resumo'].map((k) => [k, colunaDe(t.colunas, new RegExp('^' + k))])), v = (l, k) => (c[k] < 0 ? '' : l[c[k]] ?? '');
  return linhas.map((l) => ({ consulta: t.consulta, grupo: String(v(l, 'grupo') || ''), nome: String(v(l, 'documento') || ''), data: String(v(l, 'data') || v(l, 'ano') || ''), link: /^https:\/\//.test(v(l, 'link')) ? v(l, 'link') : '', resumo: String(v(l, 'resumo') || '') })).filter((x) => x.nome);
}
