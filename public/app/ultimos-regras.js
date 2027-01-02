/* Transparência: os últimos lançamentos de todos os tipos em uma lista só, para a Visão geral. Sem tela, testado em tests/ultimos.test.mjs.
   Só entra o que tem o dia: compras, contratos do portal e receitas que não são imposto ou taxa saem no portal sem a data do lançamento. */
import { colunaDe } from './anos-regras.js?v=d36f419f';

/* Cada consulta do portal que traz o dia: o tipo que aparece na lista e as colunas (nome: quem recebeu ou pagou). */
export const COM_DIA = {
  'empenho-emitido': { tipo: 'Empenho', data: /^emissao|^data/, entidade: /^entidade/, nome: /^credor/, oque: /^historico|objeto/, reserva: /^descricao despesa/, v: /empenhado/ },
  'tributos-arrecadados': { tipo: 'Imposto ou taxa', data: /^data/, entidade: /^entidade/, oque: /^descricao da conta/, v: /valor arrecadado/, juntar: true },
  obras: { tipo: 'Obra', data: /^data cadastro/, entidade: /^entidade/, nome: /^nome empresa/, oque: /^descricao/, v: /^valor total/ },
  'transf-terceiros-convenios-com-repasse': { tipo: 'Repasse a entidade', data: /^data celebracao/, entidade: /^entidade$/, nome: /^entidade beneficiada/, oque: /^objeto/, v: /^valores total/ },
  convenios: { tipo: 'Convênio', data: /^data$/, oque: /^documento/ },
  'termos-de-fomento-colaboracao': { tipo: 'Parceria', data: /^data$/, oque: /^documento/ },
};
const DIARIO = { contrato: 'Contrato', licitacao: 'Licitação', orcamento: 'Mudança no orçamento', pessoal: 'Pessoal' };
/* As planilhas de onde pedir: a mais nova de cada consulta e, em janeiro e fevereiro, também a do ano anterior. */
export function tabelasComDia(tabelas, hoje) {
  const ano = Number(hoje.slice(0, 4)), l = [];
  for (const [slug, c] of Object.entries(COM_DIA)) { const ts = tabelas.filter((t) => t.consulta === slug && colunaDe(t.colunas, c.data) >= 0), novo = Math.max(...ts.map((t) => t.ano)); l.push(...ts.filter((t) => t.ano === novo || (hoje.slice(5, 7) <= '02' && t.ano === ano - 1))); }
  return l;
}
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)), PREFEITURA = 'MUNICIPIO DE INDAIAL';
/* r: a resposta de transp_ultimos; tabelas: as de `tabelasComDia`. → [{ d, tipo, nome, oque, v, entidade, ... }], do mais novo para o mais antigo.
   No mesmo dia, os tipos se alternam, cada um pelo maior valor: senão a lista começaria só com os empenhos. */
export function juntarUltimos(r, tabelas, hoje) {
  const l = [], desde = r?.desde || '', cabe = (d) => d && d >= desde && d <= hoje;
  for (const { tabela, linhas } of r?.tabelas || []) {
    const t = tabelas.find((x) => x.id === tabela), c = t && COM_DIA[t.consulta]; if (!c) continue;
    const i = Object.fromEntries(['data', 'entidade', 'nome', 'oque', 'reserva', 'v'].map((k) => [k, c[k] ? colunaDe(t.colunas, c[k]) : -1])), de = (x, k) => (i[k] < 0 ? null : x[i[k]]), juntos = new Map();
    for (const x of linhas) {
      const y = { d: de(x, 'data'), tipo: c.tipo, nome: de(x, 'nome') || '', oque: de(x, 'oque') || de(x, 'reserva') || '', v: num(de(x, 'v')), entidade: de(x, 'entidade') || '', slug: t.consulta, ano: t.ano, linha: x, tabela: t };
      if (!c.juntar) { l.push(y); continue; }
      const k = [y.d, y.oque, y.entidade].join('|'), z = juntos.get(k); if (z) z.v = Math.round((z.v + (y.v || 0)) * 100) / 100; else { juntos.set(k, y); l.push(y); } // o portal parte o mesmo imposto do dia por destino
    }
  }
  for (const x of r?.fila || []) {
    const y = { nome: x.credor || '', oque: x.descricao || [String(x.categoria || '').replace(/^[IVX]+ - /, ''), x.vinculo && `com dinheiro de: ${x.vinculo}`].filter(Boolean).join(', '), entidade: x.entidade || '', fila: x };
    if (cabe(x.pago_em)) l.push({ ...y, d: x.pago_em, tipo: 'Pagamento', v: num(x.pago) });
    if (cabe(x.liquidado_em)) l.push({ ...y, d: x.liquidado_em, tipo: 'Conta a pagar', v: num(x.valor) });
  }
  for (const x of r?.diario || []) { const e = x.dados || {}; l.push({ d: x.d, tipo: DIARIO[e.t] || 'Diário Oficial', nome: e.empresa || '', oque: [x.titulo, e.obj].filter(Boolean).join('. '), v: num(e.v), entidade: PREFEITURA, diario: x }); }
  const vez = new Map(), tipos = [...new Set(l.map((x) => x.tipo))];
  l.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0) || Math.abs(b.v || 0) - Math.abs(a.v || 0));
  for (const x of l) { const k = x.d + x.tipo; x.vez = (vez.get(k) || 0) + 1; vez.set(k, x.vez); }
  return l.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0) || a.vez - b.vez || tipos.indexOf(a.tipo) - tipos.indexOf(b.tipo));
}
