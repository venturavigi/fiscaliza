/* Contas do município no Siconfi (Tesouro Nacional), sem tela: o que pedir e como resumir o Relatório Resumido da Execução Orçamentária (RREO).
   Anexo 01: receita e despesa. Anexo 02: despesa por área. O app pede direto do navegador e não guarda nada no banco. */
const BASE = 'https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo';
export const INDAIAL = 4207502;
export const endereco = (ano, bimestre, anexo) => `${BASE}?an_exercicio=${ano}&nr_periodo=${bimestre}&co_tipo_demonstrativo=RREO&no_anexo=${encodeURIComponent('RREO-Anexo ' + anexo)}&co_esfera=M&id_ente=${INDAIAL}`;
/* Último bimestre que já terminou no dia informado: { ano, bimestre }. O município tem 30 dias para entregar, então pode ainda não estar lá. */
export const ultimoBimestre = (iso) => { const ano = Number(iso.slice(0, 4)), b = Math.floor((Number(iso.slice(5, 7)) - 1) / 2); return b ? { ano, bimestre: b } : { ano: ano - 1, bimestre: 6 }; };
export const ateMes = (bimestre) => ['fev', 'abr', 'jun', 'ago', 'out', 'dez'][bimestre - 1];

export const FONTES = [['ReceitaTributaria', 'Impostos e taxas'], ['TransferenciasCorrentes', 'Repasses da União, do Estado e outros'], ['ReceitaDeContribuicoes', 'Contribuições'], ['ReceitaPatrimonial', 'Rendimentos e aluguéis'], ['ReceitaAgropecuaria', 'Agropecuária'], ['ReceitaIndustrial', 'Industrial'],
  ['ReceitaDeServicos', 'Serviços'], ['OutrasReceitasCorrentes', 'Multas, restituições e outras'], ['ReceitasDeCapital', 'Empréstimos, convênios e venda de bens'], ['ReceitasIntraOrcamentarias', 'Entre órgãos do próprio município']];
export const GASTOS = [['PessoalEEncargosSociais', 'Pessoal e encargos'], ['OutrasDespesasCorrentes', 'Manutenção, serviços e materiais'], ['Investimentos', 'Obras e equipamentos'], ['InversoesFinanceiras', 'Compra de bens já existentes'], ['JurosEEncargosDaDivida', 'Juros da dívida'], ['AmortizacaoDaDivida', 'Pagamento da dívida'],
  ['DespesasIntraOrcamentarias', 'Entre órgãos do próprio município']];
const FUNCOES = new Set(['Legislativa', 'Judiciária', 'Essencial à Justiça', 'Administração', 'Defesa Nacional', 'Segurança Pública', 'Relações Exteriores', 'Assistência Social', 'Previdência Social', 'Saúde', 'Trabalho', 'Educação', 'Cultura', 'Direitos da Cidadania', 'Urbanismo', 'Habitação', 'Saneamento',
  'Gestão Ambiental', 'Ciência e Tecnologia', 'Agricultura', 'Organização Agrária', 'Indústria', 'Comércio e Serviços', 'Comunicações', 'Energia', 'Transporte', 'Desporto e Lazer', 'Encargos Especiais']);
const REALIZADA = /^Até o Bimestre/i, LIQUIDADA = /^DESPESAS LIQUIDADAS ATÉ O BIMESTRE/i, PAGA = /^DESPESAS PAGAS ATÉ O BIMESTRE/i, centavos = (v) => Math.round(v * 100) / 100;

/* Resumo de um ano a partir das linhas dos dois anexos; null quando o relatório ainda não foi entregue. */
export function resumir(ano, bimestre, a1, a2) {
  const v = (conta, coluna) => { const x = a1.find((l) => l.cod_conta === conta && coluna.test(l.coluna)); return x ? Number(x.valor) : 0; };
  const receita = v('TotalReceitas', REALIZADA), despesa = v('TotalDespesas', LIQUIDADA);
  if (!receita && !despesa) return null;
  const lista = (de, coluna) => de.map(([c, nome]) => ({ nome, v: v(c, coluna) })).filter((x) => x.v);
  const areas = {}, saude = {}; let geral = 0;
  for (const intra of [false, true]) { // as duas tabelas do anexo: despesas em geral e as entre órgãos do próprio município
    let area = '';
    for (const l of a2) {
      if (!LIQUIDADA.test(l.coluna) || /Intra$/.test(l.cod_conta) !== intra) continue;
      const nome = l.conta.trim(), n = Number(l.valor);
      if (/^TOTAL/i.test(nome)) { area = ''; if (!intra) geral = n; } else if (/^DESPESAS \(/i.test(nome)) area = '';
      else if (FUNCOES.has(nome)) { area = nome; areas[nome] = centavos((areas[nome] || 0) + n); }
      else if (area === 'Saúde') { const s = nome.replace(/^FU\d+ - /, ''); saude[s] = centavos((saude[s] || 0) + n); }
    }
  }
  const soma = (o) => Object.values(o).reduce((s, x) => s + x, 0), ordenar = (o) => Object.entries(o).map(([nome, n]) => ({ nome, v: n })).sort((a, b) => b.v - a.v), bate = (a, b) => Math.abs(a - b) < 1;
  return { ano, bimestre, receita, despesa, prevista: v('TotalReceitas', /^PREVISÃO ATUALIZADA/i), autorizada: v('TotalDespesas', /^DOTAÇÃO ATUALIZADA/i), pago: v('TotalDespesas', PAGA), fontes: lista(FONTES, REALIZADA), gastos: lista(GASTOS, LIQUIDADA),
    // só mostra a divisão quando ela soma o total do próprio relatório
    areas: bate(soma(areas), despesa) && bate(geral, despesa) ? ordenar(areas) : [], saude: bate(soma(saude), areas['Saúde'] || 0) ? ordenar(saude) : [], vigilancia: saude['Vigilância Sanitária'] ?? null };
}
/* Quanto mudou, em %, de `antes` para `agora`; null quando não há com o que comparar. */
export const mudou = (agora, antes) => (antes > 0 ? Math.round((agora / antes - 1) * 1000) / 10 : null);
export const mudouTexto = (p) => (p == null ? '' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%');
