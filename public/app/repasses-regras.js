/* Repasses da União e do Estado, sem tela. Fontes do Tesouro Nacional (Siconfi), sem chave:
   - Matriz de Saldos Contábeis (MSC), que o município entrega todo mês: cada repasse com o código da receita, o ente que mandou e a fonte do gasto;
   - Anexo 03 do RREO: os principais repasses mês a mês.
   Os valores da MSC são líquidos: já sem a parte de ICMS, IPVA, FPM, ITR e IPI que vai para o Fundeb. Assim nada é contado duas vezes, e as somas batem com o RREO. */
import { INDAIAL } from './siconfi-regras.js?v=65e9034a';
const centavos = (v) => Math.round(v * 100) / 100;
export const PRIMEIRO_ANO = 2022; // antes disso os códigos das receitas eram outros
export const enderecoMSC = (ano, mes) => `https://apidatalake.tesouro.gov.br/ords/siconfi/tt/msc_orcamentaria?id_ente=${INDAIAL}&an_referencia=${ano}&me_referencia=${mes}&co_tipo_matriz=MSCC&classe_conta=6&id_tv=ending_balance`;

/* Começo do código da receita → quem mandou e o nome na tela. Vale o primeiro que servir. 171154 é a CIDE, que o RREO conta como repasse do Estado desde 2025 e, antes, como da União.
   Royalties (1712) e "outros" ficam juntos: até 2025 a Prefeitura não usava o código dos royalties, e separados pareceriam ter sumido ou surgido do nada. */
const CODIGOS = [['171151', 'uniao', 'FPM'], ['171152', 'uniao', 'ITR (imposto rural)'], ['171154', 'estado', 'CIDE (combustíveis)'], ['1712', 'uniao', 'Royalties e outros repasses'],
  ['1713501', 'uniao', 'SUS: Atenção Primária'], ['1713502', 'uniao', 'SUS: Atenção Especializada'], ['1713503', 'uniao', 'SUS: Vigilância em Saúde'], ['1713504', 'uniao', 'SUS: Assistência Farmacêutica'], ['1713', 'uniao', 'SUS: gestão e outros'],
  ['1714', 'uniao', 'Educação: salário-educação, merenda e transporte'], ['1715', 'uniao', 'Fundeb: complemento da União'], ['1716', 'uniao', 'Assistência Social'], ['1717', 'uniao', 'Convênios'], ['171', 'uniao', 'Royalties e outros repasses'], ['241', 'uniao', 'Para obras e equipamentos'],
  ['172150', 'estado', 'ICMS'], ['172151', 'estado', 'IPVA'], ['172152', 'estado', 'IPI de exportação'], ['1723', 'estado', 'SUS: repasses do Estado'], ['172450', 'estado', 'Convênios da Saúde'], ['1724', 'estado', 'Outros convênios'], ['172951', 'estado', 'Assistência Social'], ['172', 'estado', 'Outros repasses'],
  ['242', 'estado', 'Para obras e equipamentos'], ['175', 'fundeb', 'Fundeb'], ['17', 'outros', 'Empresas, pessoas e outros'], ['24', 'outros', 'Empresas, pessoas e outros']];
const EMENDAS = { 3110: 'Emendas de deputados federais e senadores', 3120: 'Emendas de bancada federal', 3210: 'Emendas de deputados estaduais', 3220: 'Emendas de bancada estadual' };
/* Fonte do dinheiro de um gasto. O primeiro número é o exercício (1 = do ano, 2 = guardado de anos anteriores). */
export const FONTES_GASTO = [['municipio', 'Dinheiro do município'], ['uniao', 'SUS, da União'], ['estado', 'SUS, do Estado'], ['outras', 'Emendas, convênios e outras']];
const fonteDo = (f) => { const n = Number(String(f || '').slice(1)); return n >= 500 && n <= 502 ? 'municipio' : n >= 600 && n <= 605 ? 'uniao' : n >= 621 && n <= 622 ? 'estado' : 'outras'; };
export const VIGILANCIAS = { 304: 'Vigilância Sanitária', 305: 'Vigilância Epidemiológica' };

/* Resumo de um mês da MSC (o acumulado do ano até aquele mês); null quando ela ainda não foi entregue. */
export function resumirMSC(ano, mes, linhas) {
  if (!linhas.some((l) => l.natureza_receita)) return null;
  const r = { ano, mes, uniao: {}, estado: {}, fundeb: {}, outros: {}, emendas: {}, proprio: 0, emprestimos: 0, entreOrgaos: 0, fundebRetido: 0, gasto: {} };
  for (const l of linhas) {
    const conta = String(l.conta_contabil), v = Number(l.valor) * (l.natureza_conta === 'D' ? -1 : 1), cod = String(l.natureza_receita || '');
    if (/^621[23]/.test(conta)) { // receita realizada e as deduções dela
      let [, quem, nome] = CODIGOS.find(([c]) => cod.startsWith(c)) || [];
      if (!quem) { r[/^[78]/.test(cod) ? 'entreOrgaos' : cod.startsWith('21') ? 'emprestimos' : 'proprio'] += v; continue; }
      if (cod.startsWith('171154') && ano < 2025) quem = 'uniao';
      r[quem][nome] = (r[quem][nome] || 0) + v; if (conta.startsWith('62131')) r.fundebRetido -= v;
      const e = EMENDAS[l.complemento_fonte]; if (e) r.emendas[e] = (r.emendas[e] || 0) + v;
    } else if (VIGILANCIAS[l.subfuncao] && /^622130[347]/.test(conta)) { const g = r.gasto[l.subfuncao] ||= {}, f = fonteDo(l.fonte_recursos); g[f] = (g[f] || 0) + v; } // despesa liquidada: a pagar e paga
  }
  for (const k of ['uniao', 'estado', 'fundeb', 'outros', 'emendas']) r[k] = Object.entries(r[k]).map(([nome, v]) => ({ nome, v: centavos(v) })).filter((x) => x.v).sort((a, b) => b.v - a.v);
  for (const g of Object.values(r.gasto)) for (const f in g) g[f] = centavos(g[f]);
  for (const k of ['proprio', 'emprestimos', 'entreOrgaos', 'fundebRetido']) r[k] = centavos(r[k]);
  return r;
}
export const soma = (l) => centavos(l.reduce((s, x) => s + x.v, 0));
export const doSUS = (l) => l.filter((x) => /^SUS|Saúde$/.test(x.nome));

/* ---------- mês a mês ---------- */
export const MENSAIS = [['RREO3CotaParteDoICMS', 'ICMS', 'Estado'], ['RREO3CotaParteDoIPVA', 'IPVA', 'Estado'], ['RREO3CotaParteDoFPM', 'FPM', 'União'], ['RREO3TransferenciasDoFUNDEB', 'Fundeb', 'Fundeb'], ['RREO3OutrasTransferenciasCorrentes', 'SUS, educação, convênios e outros', 'União e Estado']];
/* Junta os anexos 03 (o de agora e o de um ano antes, 12 meses cada): { '2026-10': { ICMS: 1, ... } }. São valores cheios, antes do desconto do Fundeb. */
export function mesesDosRepasses(anexos) {
  const m = {};
  for (const { ano, bimestre, linhas } of anexos) for (const [cod, nome] of MENSAIS) for (const l of linhas) {
    const k = l.cod_conta === cod && l.coluna.match(/^<MR(?:-(\d+))?>$/); if (!k) continue;
    const mes = new Date(Date.UTC(ano, bimestre * 2 - 1 - Number(k[1] || 0), 1)).toISOString().slice(0, 7); (m[mes] ||= {})[nome] = Number(l.valor);
  }
  return m;
}
/* Cada repasse nos 3 meses mais novos contra os mesmos 3 meses do ano anterior: { nome, quem, v, antes, pc }. */
export function tresMeses(m) {
  const meses = Object.keys(m).sort().slice(-3), antes = meses.map((x) => Number(x.slice(0, 4)) - 1 + x.slice(4)); if (meses.length < 3 || antes.some((x) => !m[x])) return [];
  const s = (l, nome) => centavos(l.reduce((t, x) => t + (m[x][nome] || 0), 0));
  return MENSAIS.map(([, nome, quem]) => { const v = s(meses, nome), a = s(antes, nome); return { nome, quem, v, antes: a, pc: a > 0 ? Math.round((v / a - 1) * 1000) / 10 : null }; }).filter((x) => x.v || x.antes);
}
export const QUEDA = -5; // em %, a partir daqui a tela avisa

/* ---------- emendas, convênios e programas federais (TransfereGov, por functions/transferegov) ---------- */
export const TIPOS_EMENDA = { especial: 'Emenda direta para a Prefeitura', saude: 'Emenda para a Saúde', convenio: 'Convênio', programa: 'Programa federal' };
const PEQUENAS = new Set(['a', 'ao', 'as', 'aos', 'à', 'às', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'na', 'nas', 'no', 'nos', 'o', 'os', 'ou', 'para', 'por', 'com', 'sem']), SIGLAS = /^(mac|sus|ubs|sc|br|ltda)$/i;
/* "GILSON MARQUES" → "Gilson Marques"; "COM. ESPORTE" → "Comissão Esporte". O mesmo autor aparece escrito de jeitos diferentes. */
export const nomeBonito = (s) => String(s || '').replace(/^COM\. /i, 'COMISSÃO ').toLowerCase().replace(/[\p{L}]+/gu, (p, i) => (SIGLAS.test(p) ? p.toUpperCase() : i && PEQUENAS.has(p) ? p : p[0].toUpperCase() + p.slice(1)));
const TEXTO_CORRIDO = (s) => { const t = String(s || '').replace(/[\s.]+$/, ''); return t === t.toUpperCase() ? (t[0] || '') + t.slice(1).toLowerCase().replace(/\(mac\)/, '(MAC)') : t; };
export const autorIgual = (s) => nomeBonito(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* → { id, tipo, ano, autor, para, quem, v, recebido, quando, estado }. estado: recebido, parte, espera, impedida, encerrado ou previsto (programa: o site não diz quanto já foi pago). */
export function arrumarEmendas(l, pagamentos = {}, hoje = '') {
  return l.map((x) => {
    const pagos = x.tipo === 'especial' ? pagamentos[x.id] : x.pagos, recebido = pagos ? soma(pagos) : x.recebido ?? null, fechado = /presta[cç][aã]o de contas|cancel|rescind|anulad|conclu/i.test(x.situacao) || (x.fim && x.fim < hoje);
    const estado = x.tipo === 'programa' ? 'previsto' : recebido != null && recebido >= x.v - 1 ? 'recebido' : /imped|rejeit|cancel|rescind|anulad/i.test(x.situacao) ? 'impedida' : fechado ? 'encerrado' : recebido == null ? 'conferindo' : recebido > 0 ? 'parte' : 'espera';
    return { id: x.tipo + x.id, tipo: x.tipo, ano: x.ano, autor: nomeBonito(x.autor), para: x.tipo === 'programa' ? nomeBonito(x.orgao) : TEXTO_CORRIDO(x.para), orgao: nomeBonito(x.orgao), quem: nomeBonito(x.quem), daqui: /^(munic|fundo munic|funda[cç][aã]o (munic|indaial))/i.test(x.quem), v: x.v, recebido, quando: pagos?.map((p) => p.em).sort().at(-1) || '', fim: x.fim || '', estado, pagos: pagos || [] };
  }).sort((a, b) => b.ano - a.ano || b.quando.localeCompare(a.quando) || b.v - a.v);
}
export const ESTADOS = { recebido: 'Recebido', parte: 'Recebido em parte', espera: 'Ainda não recebido', impedida: 'Impedida ou cancelada', encerrado: 'Encerrado', previsto: 'Previsto', conferindo: 'Sem informação de pagamento' };
/* O que ainda pode chegar: só do que está valendo. */
export const aChegar = (x) => (x.estado === 'espera' || x.estado === 'parte' ? centavos(x.v - (x.recebido || 0)) : 0);
/* Quanto cada autor já mandou de verdade, do maior para o menor. */
export function porAutor(l) {
  const m = new Map(); for (const x of l) { if (!x.autor || !(x.recebido > 0)) continue; const k = autorIgual(x.autor), a = m.get(k) || { nome: x.autor, chave: k, v: 0, n: 0 }; a.v = centavos(a.v + x.recebido); a.n++; m.set(k, a); }
  return [...m.values()].sort((a, b) => b.v - a.v);
}
