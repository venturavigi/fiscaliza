/* "Buscar no portal": o que está guardado de cada consulta, ano por ano. Sem tela, testado. */
import { nomeIgual, CATEGORIAS } from './transparencia-regras.js?v=1bb4eb46';
import { GUIA, SEM_ANO } from './consultas-regras.js?v=f61e8db6';

const ENTIDADES = [['Município', /^MUNICIPIO DE INDAIAL/], ['Fundo de Saúde', /FUNDO MUNICIPAL DE SAUDE/]], NOMES = ['bens', 'locações', 'serviços', 'obras'], DIAS = 31;
/* → { anos: [2026, …], grupos: [{ grupo, linhas: [{ id, nome, anos: [célula ou null] } ou { id, nome, unica: { c } }] }], emDia, total, ultima }.
   Célula: { em, linhas, velho, tabela? }. Velho: passou de 31 dias; um ano fechado só fica velho se foi buscado antes de terminar. */
export function guardadoPorAno({ envios, tabelas, hoje }) {
  const atual = Number(hoje.slice(0, 4)), ordem = envios.filter((e) => e.tipo === 'ordem');
  const anos = [...new Set([...Array.from({ length: 5 }, (_, i) => atual - i), ...ordem.map((e) => Number(e.ano)), ...tabelas.filter((t) => !SEM_ANO.has(t.consulta)).map((t) => Number(t.ano))])].sort((a, b) => b - a);
  const idade = (em) => Math.round((Date.parse(hoje) - Date.parse(String(em).slice(0, 10))) / 864e5);
  const celula = (l, ano, tabela) => { const x = l.sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1))[0]; return x ? { em: x.criado_em, linhas: x.linhas, velho: ano && ano < atual ? Number(String(x.criado_em).slice(0, 4)) <= ano && idade(x.criado_em) > DIAS : idade(x.criado_em) > DIAS, ...(tabela ? { tabela: x } : {}) } : null; };
  const pagamentos = ENTIDADES.flatMap(([ent, r]) => CATEGORIAS.map((c, i) => ({ id: ent + c, nome: `Pagamentos de ${NOMES[i]}, ${ent}`, anos: anos.map((a) => celula(ordem.filter((e) => Number(e.ano) === a && e.categoria === c && r.test(nomeIgual(e.entidade))), a)) })));
  // Com mais de uma entidade guardada, vale a de todas.
  const melhor = (l) => { const t = l.filter((x) => /TODAS/.test(nomeIgual(x.entidade))); return t.length ? t : l; };
  const grupos = [{ grupo: 'Contas a pagar', linhas: pagamentos }, ...GUIA.map((g) => ({ grupo: g.grupo, linhas: g.itens.filter((x) => x.so !== 'link' && (x.slug !== 'agentes-publicos-terceirizados' || tabelas.some((t) => t.consulta === x.slug))).map((x) => {
    const l = tabelas.filter((t) => t.consulta === x.slug); return SEM_ANO.has(x.slug) ? { id: x.slug, nome: x.nome, unica: { c: celula(melhor(l), null, true) } } : { id: x.slug, nome: x.nome, anos: anos.map((a) => celula(melhor(l.filter((t) => Number(t.ano) === a)), a, true)) }; }) }))].filter((g) => g.linhas.length);
  const doAno = grupos.flatMap((g) => g.linhas).map((l) => (l.unica ? l.unica.c : l.anos[anos.indexOf(atual)]));
  return { anos, grupos, total: doAno.length, emDia: doAno.filter((c) => c && !c.velho).length, ultima: [...envios, ...tabelas].map((x) => x.criado_em).sort().at(-1) || '' };
}
