/* Depósitos do Fundo Nacional de Saúde para Indaial, sem tela (chegam por supabase/functions/fns).
   Contas: vale o valor cheio, sem tirar os descontos (empréstimo e outros), porque é assim que a Prefeitura registra. O depósito cancelado pelo Ministério aparece na lista e não entra em soma nenhuma. */
const centavos = (v) => Math.round(v * 100) / 100, semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/* Área na tela → os nomes da mesma área no balancete da Prefeitura (repasses-regras.js). A Prefeitura guarda o piso da enfermagem e os outros repasses de gestão junto da Atenção Primária: separados, pareceriam errados. */
export const AREAS = [
  ['Atenção Especializada (hospital, exames e SAMU)', ['SUS: Atenção Especializada']],
  ['Atenção Primária, piso da enfermagem e gestão', ['SUS: Atenção Primária', 'SUS: gestão e outros']],
  ['Vigilância em Saúde', ['SUS: Vigilância em Saúde']],
  ['Assistência Farmacêutica', ['SUS: Assistência Farmacêutica']],
];
export const OBRAS = 'Obras e equipamentos';
const areaDe = (x) => { const a = semAcento(x.area).toUpperCase(); return /^estrutura/i.test(x.bloco) ? OBRAS : /ESPECIALIZADA|MEDIA E ALTA/.test(a) ? AREAS[0][0] : /VIGILANCIA/.test(a) ? AREAS[2][0] : /FARMACEUTICA/.test(a) ? AREAS[3][0] : AREAS[1][0]; };
/* Os nomes do Ministério são longos e em maiúsculas. Os mais comuns ganham um nome curto; o resto fica em letras normais. */
const NOMES = [[/VIGILANCIA SANITARIA/, 'Ações de Vigilância Sanitária'], [/AGENTES DE COMBATE/, 'Agentes de combate às endemias'], [/DST\/AIDS/, 'Prevenção de DST, aids e hepatites'], [/VIGILANCIA EM SAUDE - DESPESAS DIVERSAS/, 'Vigilância em Saúde: despesas diversas'], [/PISO SALARIAL|PAG\w* D\w+ PISO|COMPLEMENTAR AOS ESTADOS, DF E MUNICIPIOS/, 'Piso da enfermagem'], [/PROCEDIMENTOS NO MAC/, 'Atendimentos de média e alta complexidade'], [/^CBAF/, 'Compra de remédios básicos']];
const SIGLAS = /^(faec|samu|sus|aps|esf|emulti|mac|pnaisp|cbaf|covid|ubs|df|eap|upa|caps|acs)$/i;
export function nomeDoPrograma(s) {
  const t = String(s || '').trim(), n = semAcento(t).toUpperCase(), c = NOMES.find(([r]) => r.test(n)); if (c) return c[1];
  const l = t.replace(/^INCENTIVO FINANCEIRO DA APS - /i, 'Atenção Primária: ').toLowerCase().replace(/\batencao\b/g, 'atenção').replace(/\bsaude\b/g, 'saúde').replace(/\bpromocao\b/g, 'promoção').replace(/\batenção a saúde\b/g, 'atenção à saúde').replace(/[\p{L}]+/gu, (p) => (SIGLAS.test(p) ? p.toUpperCase() : p)); return l ? l[0].toUpperCase() + l.slice(1) : 'Sem nome';
}
export const ehVisa = (x) => /VIGILANCIA SANITARIA/.test(semAcento(x.programa).toUpperCase());
/* Do mais novo para o mais antigo. */
export const arrumarDepositos = (l) => l.map((x) => ({ ...x, nome: nomeDoPrograma(x.programa), grupo: areaDe(x), visa: ehVisa(x), vale: !x.cancelado })).sort((a, b) => b.em.localeCompare(a.em) || b.v - a.v);
export const somaDe = (l) => centavos(l.reduce((s, x) => s + (x.vale ? x.v : 0), 0));
/* O depósito mais novo cujo valor é igual ao que falta: quase sempre é o que ainda não foi registrado. */
export const depositoIgual = (l, dif) => (dif > 0.02 ? l.find((x) => x.vale && Math.abs(x.v - dif) < 0.02) || null : null);
/* O que o Ministério mandou até o fim do mês do balancete contra o que a Prefeitura registrou. repasses: { mes, uniao: [{ nome, v }] } de resumirMSC, do mesmo ano dos depósitos. */
export function comparar(l, repasses) {
  const ate = String(repasses.mes).padStart(2, '0'), no = l.filter((x) => x.em.slice(5, 7) <= ate);
  return AREAS.map(([nome, contas]) => {
    const linhas = no.filter((x) => x.grupo === nome), mandou = somaDe(linhas), registros = repasses.uniao.filter((x) => contas.includes(x.nome)), registrou = centavos(registros.reduce((s, x) => s + x.v, 0)), dif = centavos(mandou - registrou);
    return { nome, linhas, registros, mandou, registrou, dif, bate: Math.abs(dif) < 0.02, igual: depositoIgual(linhas, dif) };
  }).filter((x) => x.mandou || x.registrou);
}
/* Parcelas mensais ("03/12 em 2026") que já deviam ter chegado e não aparecem. Só conta quando o repasse é mensal. */
export function parcelas(l, ano) {
  const m = new Set(l.filter((x) => x.vale).map((x) => /^(\d{2})\/12 em (\d{4})$/.exec(x.parcela)).filter((x) => x && Number(x[2]) === ano).map((x) => Number(x[1])));
  return { vieram: m.size, faltam: m.size ? [...Array(Math.max(...m))].map((_, i) => i + 1).filter((x) => !m.has(x)) : [] };
}
