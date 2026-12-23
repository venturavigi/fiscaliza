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

/* ---------- limites da lei, dívida e arrecadação mês a mês ---------- */
export const enderecoGestao = (ano, quadrimestre, anexo) => `${BASE.replace(/rreo$/, 'rgf')}?an_exercicio=${ano}&in_periodicidade=Q&nr_periodo=${quadrimestre}&co_tipo_demonstrativo=RGF&no_anexo=${encodeURIComponent('RGF-Anexo ' + anexo)}&co_esfera=M&co_poder=E&id_ente=${INDAIAL}`;
export const ultimoQuadrimestre = (iso) => { const ano = Number(iso.slice(0, 4)), q = Math.floor((Number(iso.slice(5, 7)) - 1) / 4); return q ? { ano, quadrimestre: q } : { ano: ano - 1, quadrimestre: 3 }; };
const conta = (l, cod, coluna) => { const x = l.find((i) => i.cod_conta === cod && coluna.test(i.coluna)); return x ? Number(x.valor) : null; };
/* Anexo 14 do RREO (mínimos de Saúde e Educação) e anexos 01 e 02 do RGF (pessoal e dívida). `minimo`: precisa ficar acima; senão, abaixo. */
export function limites(a14, g1, g2) {
  const l = [], minimo = (cod, nome) => { const pc = conta(a14, cod, /^% Aplicado/), lim = conta(a14, cod, /^% Mínimo/); if (pc != null && lim) l.push({ nome, pc, limite: lim, minimo: true, valor: conta(a14, cod, /^Valor Apurado/) }); };
  minimo('AplicacaoTotalDasDespesasComAcoesEServicosPublicosDeSaude', 'Saúde'); minimo('MinimoAnualDasReceitasDeImpostosNaManutencaoEDesenvolvimentoDoEnsinoDemonstrativoSimplificado', 'Educação');
  const pessoal = conta(g1, 'DespesaComPessoalTotal', /^% sobre/), teto = conta(g1, 'PercentualLimiteMaximo', /./); if (pessoal != null && teto) l.push({ nome: 'Pessoal', pc: pessoal, limite: teto, valor: conta(g1, 'DespesaComPessoalTotal', /^Valor/) });
  const ultima = [...g2].filter((x) => x.cod_conta === 'PercentualDaDCLSobreARCL' && /^Até o/.test(x.coluna)).map((x) => x.coluna).sort().at(-1), c = ultima && new RegExp('^' + ultima + '$');
  if (c) l.push({ nome: 'Dívida', pc: conta(g2, 'PercentualDaDCLSobreARCL', c), limite: 120, valor: conta(g2, 'DividaConsolidadaLiquida', c) });
  return l;
}
const IMPOSTOS = [['RREO3CotaParteDoICMS', 'ICMS (Estado)'], ['ISSLiquidoExcetoTransferenciasEFUNDEB', 'ISS'], ['RREO3CotaParteDoFPM', 'FPM (União)'], ['RREO3TransferenciasDoFUNDEB', 'FUNDEB'], ['IPTULiquidoExcetoTransferenciasEFUNDEB', 'IPTU'], ['RREO3CotaParteDoIPVA', 'IPVA (Estado)'], ['ITBILiquidoExcetoTransferenciasEFUNDEB', 'ITBI'], ['IRRFLiquidoExcetoTransferenciasEFUNDEB', 'Imposto de Renda retido'],
  ['OutrasReceitasTributarias', 'Taxas e outros tributos'], ['RREO3OutrasTransferenciasCorrentes', 'Outros repasses (SUS e outros)']];
/* Anexo 03: as receitas correntes dos 12 meses que terminam no fim do bimestre. */
export function mesAMes(a3, ano, bimestre) {
  const valor = (cod, k) => Number(a3.find((x) => x.cod_conta === cod && x.coluna === (k ? `<MR-${k}>` : '<MR>'))?.valor || 0), nome = (k) => { const d = new Date(Date.UTC(ano, bimestre * 2 - 1 - k, 1)); return d.toISOString().slice(0, 7); };
  const meses = []; for (let k = 11; k >= 0; k--) meses.push({ mes: nome(k), v: valor('ReceitasCorrentesLiquidasExcetoTransferenciasEFUNDEB', k) });
  return meses.some((m) => m.v) ? { meses, impostos: IMPOSTOS.map(([c, t]) => ({ nome: t, v: centavos(meses.reduce((s, _, k) => s + valor(c, k), 0)) })).filter((x) => x.v).sort((a, b) => b.v - a.v) } : null;
}

/* ---------- a dívida além das contas a pagar (RGF, anexos 02 e 05) ---------- */
const CAIXA = [['DisponibilidadeDeCaixaBruta', 'Dinheiro em caixa', 1], ['RestosAPagarLiquidadosENaoPagosDeExerciciosAnteriores', 'Contas de anos anteriores, já entregues', -1], ['RestosAPagarLiquidadosENaoPagosDoExercicio', 'Contas do ano, já entregues', -1], ['RestosAPagarEmpenhadosENaoLiquidadosDeExerciciosAnteriores', 'Reservado em anos anteriores, não entregue', -1], ['DemaisObrigacoesFinanceiras', 'Outras obrigações', -1], ['RestosAPagarEmpenhadosENaoLiquidadosDoExercicio', 'Reservado no ano, não entregue', -1]];
/* Anexo 02: empréstimos e aposentadorias futuras sem dinheiro garantido, no fim do quadrimestre mais novo do relatório; null quando ainda não foi entregue. */
export function dividaLonga(ano, g2) {
  const ultima = g2.filter((x) => x.cod_conta === 'DividaConsolidada' && /^Até o/.test(x.coluna)).map((x) => x.coluna).sort().at(-1); if (!ultima) return null;
  const v = (cod) => { const x = g2.find((l) => l.cod_conta === cod && l.coluna === ultima); return x ? Number(x.valor) : null; };
  return { ano, quadrimestre: Number(ultima.match(/\d/)?.[0]) || 3, divida: v('DividaConsolidada'), previdencia: v('RGF2DividaConsolidadaPrevidenciariaPassivoAtuarial') };
}
/* Anexo 05 (só no fim do ano): o dinheiro de impostos em caixa menos o que já estava comprometido. Negativo: faltou. null sem relatório ou antes de 2022, quando ele não separava os impostos. */
export function caixaDosImpostos(ano, g5) {
  const l = g5.filter((x) => /^recursos não vinculados de impostos$/i.test(x.conta.trim())), v = (cod) => Number(l.find((x) => x.cod_conta === cod)?.valor || 0), fim = l.find((x) => x.cod_conta === 'DisponibilidadeDeCaixaLiquidaAposRP');
  return fim ? { ano, saldo: Number(fim.valor), partes: CAIXA.map(([cod, nome, s]) => [nome, s * v(cod)]).filter((x) => x[1]) } : null;
}
