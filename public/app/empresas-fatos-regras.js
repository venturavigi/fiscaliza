/* Contas dos fatos e curiosidades sobre as empresas de Indaial (sem tela, testadas em tests/empresas.test.mjs).
   Tudo sai da lista da Receita. "Ativa" é a situação cadastral: muita empresa que parou continua ativa lá, então os números são pista, não prova.
   As linhas são as de preparar() (empresas-regras.js); no item, e = estabelecimento: 5 situação, 6 data da situação, 10 abertura, 11 atividade principal. */
import { bonito, ruaDe, numeroDe, chaveNome, semAcento, contar, cnae, SETORES, setorDe, fatos } from './empresas-regras.js?v=76086188';

const est = (r) => r.item[0], valida = (d) => /^(1[89]|20)\d{2}(0[1-9]|1[0-2])([0-2]\d|3[01])$/.test(d || '');
const ano = (d) => Number(d.slice(0, 4)), fechou = (r) => est(r)[5] === '08' && valida(est(r)[6]);
const abriu = (r) => valida(est(r)[10]);
/* O primeiro dia de n meses antes do mês da base ('2026-12', 6 → '20260601'). */
export const mesesAntes = (mes, n) => { const [a, m] = String(mes).split('-').map(Number), t = a * 12 + m - 1 - n; return `${Math.floor(t / 12)}${String((t % 12) + 1).padStart(2, '0')}01`; };
const recentes = (a, b) => est(b)[10].localeCompare(est(a)[10]);
/* Nome para mostrar, sem o CPF ou o número que a Receita põe no nome do MEI. */
export const nomeLimpo = (r) => bonito(String(r.nome).replace(/(^|\s)\d{11}(?=\s|$)/g, ' ').replace(/^\s*[\d.]{8,}\s+/, '')) || r.cnpj;
export const enderecoCurto = (r) => { const n = numeroDe(est(r)), e = [...est(r)]; e[15] = n; return n ? bonito(ruaDe([e])) : ''; };

/* ---------- fiscalização ---------- */
export function fiscalizacao(linhas, mes, retornos = []) {
  const ativas = linhas.filter((r) => r.ativa), alto = ativas.filter((r) => r.risco === 'alto'), seis = mesesAntes(mes, 6), doze = mesesAntes(mes, 12);
  const bairro = (r) => bonito(est(r)[17]), porBairro = new Map(contar(ativas, bairro));
  // Os retornos antigos não têm CNPJ: o nome igual também conta como registrado.
  const cnpjs = new Set(retornos.map((x) => x.cnpj).filter(Boolean)), nomes = new Set(retornos.filter((x) => !x.cnpj).map((x) => chaveNome(x.estabelecimento)).filter(Boolean));
  const tem = (r) => cnpjs.has(r.id) || nomes.has(chaveNome(r.nome)) || nomes.has(chaveNome(r.razao));
  const semRetorno = alto.filter((r) => !tem(r)).sort(recentes);
  return {
    alto: alto.length,
    bairros: contar(alto, bairro).slice(0, 10).map(([nome, n]) => ({ nome, n, total: porBairro.get(nome) })),
    novas: ativas.filter((r) => (r.risco === 'alto' || r.risco === 'medio') && abriu(r) && est(r)[10] >= seis).sort((a, b) => (a.risco === b.risco ? recentes(a, b) : a.risco === 'alto' ? -1 : 1)),
    semRetorno, comRetorno: alto.length - semRetorno.length,
    setores: SETORES.map(([nome]) => { const l = linhas.filter((r) => setorDe(est(r)[11]) === nome), at = l.filter((r) => r.ativa);
      return { nome, n: at.length, abertas: at.filter((r) => abriu(r) && est(r)[10] >= doze).length, fechadas: l.filter((r) => fechou(r) && est(r)[6] >= doze).length, alto: at.filter((r) => r.risco === 'alto').length }; }),
    enderecos: contar(alto, enderecoCurto).filter(([, n]) => n > 1).slice(0, 8).map(([nome, n]) => ({ nome, n, empresas: alto.filter((r) => enderecoCurto(r) === nome).map(nomeLimpo) })),
  };
}

/* ---------- a cidade ---------- */
export function cidade(linhas, mes, codigos) {
  const fim = Number(String(mes).slice(0, 4)), abertas = new Map(), fechadas = new Map(), soma = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const r of linhas) { if (abriu(r)) soma(abertas, ano(est(r)[10])); if (fechou(r)) soma(fechadas, ano(est(r)[6])); }
  const primeiro = Math.max(1970, Math.min(fim, ...abertas.keys())), anos = [];
  for (let a = primeiro; a <= fim; a++) anos.push({ ano: a, abertas: abertas.get(a) || 0, fechadas: fechadas.get(a) || 0 });
  // Quanto duraram: da abertura à baixa, por atividade principal, só com fechamentos bastantes para a média valer.
  const dias = (d) => Date.UTC(d.slice(0, 4), d.slice(4, 6) - 1, d.slice(6, 8)) / 86400000, vidas = new Map(); let total = 0, quantas = 0;
  for (const r of linhas) if (fechou(r) && abriu(r) && est(r)[6] >= est(r)[10]) {
    const v = (dias(est(r)[6]) - dias(est(r)[10])) / 365.25, c = est(r)[11], x = vidas.get(c) || [0, 0]; x[0] += v; x[1]++; vidas.set(c, x); total += v; quantas++;
  }
  const nome = (c) => codigos.cnaes[c] || cnae(c), minimo = Math.max(5, Math.min(30, Math.round(quantas / 200)));
  const medias = [...vidas].filter(([, [, n]]) => n >= minimo).map(([c, [s, n]]) => ({ codigo: cnae(c), nome: nome(c), anos: s / n, n })).sort((a, b) => b.anos - a.anos);
  const metade = Math.min(5, Math.floor(medias.length / 2));
  // Em alta e em queda: as ativas hoje contra as que estavam abertas 5 anos antes.
  const antes = mesesAntes(mes, 60), saldo = new Map();
  for (const r of linhas) {
    const e = est(r), x = saldo.get(e[11]) || { hoje: 0, antes: 0 }; saldo.set(e[11], x);
    if (r.ativa) x.hoje++;
    if (abriu(r) && e[10] < antes && (r.ativa || (valida(e[6]) && e[6] >= antes))) x.antes++;
  }
  const mudancas = [...saldo].map(([c, x]) => ({ codigo: cnae(c), nome: nome(c), ...x, dif: x.hoje - x.antes })).sort((a, b) => b.dif - a.dif);
  const de = (a) => anos.find((x) => x.ano === a) || { ano: a, abertas: 0, fechadas: 0 }, par = (a, b, k) => de(a)[k] + de(b)[k];
  const variacao = (k) => { const base = par(2018, 2019, k); return base ? Math.round((par(2020, 2021, k) / base - 1) * 100) : null; };
  return {
    anos, parcial: fim, mediaAnos: quantas ? total / quantas : 0, quantas, minimo, duram: { mais: medias.slice(0, metade), menos: medias.slice(medias.length - metade).reverse() },
    alta: mudancas.filter((x) => x.dif > 0).slice(0, 6), queda: mudancas.filter((x) => x.dif < 0).slice(-6).reverse(),
    pandemia: { anos: [2018, 2019, 2020, 2021, 2022, 2023].map(de), abertas: par(2020, 2021, 'abertas'), fechadas: par(2020, 2021, 'fechadas'), variaAbertas: variacao('abertas'), variaFechadas: variacao('fechadas'),
      atividades: contar(linhas.filter((r) => abriu(r) && [2020, 2021].includes(ano(est(r)[10]))), (r) => est(r)[11]).slice(0, 5).map(([c, n]) => ({ nome: nome(c), codigo: cnae(c), n })) },
  };
}

/* ---------- curiosidades ---------- */
export const MARCOS = new Set([10, 25, 50, 75, 100]);
const COMUNS = new Set('ltda me mei epp eireli cia da de do das dos em com por para sem the and'.split(' '));
export function curiosidades(linhas, codigos, hoje = new Date()) {
  const ativas = linhas.filter((r) => r.ativa), dia = String(hoje.getMonth() + 1).padStart(2, '0') + String(hoje.getDate()).padStart(2, '0');
  const palavras = new Map(), escrita = new Map();
  for (const r of ativas) for (const p of new Set(String(est(r)[4]).toUpperCase().split(/[^\p{L}]+/u))) {
    const k = semAcento(p); if (k.length < 3 || COMUNS.has(k)) continue;
    palavras.set(k, (palavras.get(k) || 0) + 1); if (!escrita.has(k) || p !== k.toUpperCase()) escrita.set(k, bonito(p));
  }
  const unicas = new Map(); for (const r of ativas) unicas.set(est(r)[11], unicas.has(est(r)[11]) ? null : r);
  return {
    aniversarios: ativas.filter((r) => abriu(r) && est(r)[10].slice(4) === dia && ano(est(r)[10]) < hoje.getFullYear()).map((r) => ({ r, anos: hoje.getFullYear() - ano(est(r)[10]) })).sort((a, b) => MARCOS.has(b.anos) - MARCOS.has(a.anos) || b.anos - a.anos),
    palavras: [...palavras].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 36).map(([k, n]) => ({ nome: escrita.get(k), n })),
    raras: [...unicas].filter(([c, r]) => r && codigos.cnaes[c]).map(([c, r]) => ({ r, nome: codigos.cnaes[c] })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  };
}

/* ---------- você sabia? ---------- */
/* Frases só com totais (nenhum nome de pessoa ou de empresa): também aparecem na Visão Geral. */
export function frases(linhas, meta, codigos) {
  const f = fatos(linhas, meta.mes, codigos), c = cidade(linhas, meta.mes, codigos), k = curiosidades(linhas, codigos), z = fiscalizacao(linhas, meta.mes), n = (x) => Number(x).toLocaleString('pt-BR');
  if (!f.ativas) return [];
  const pc = (x) => Math.round((x / f.ativas) * 100), dec = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), min = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const fechados = c.anos.some((a) => a.fechadas), completos = c.anos.filter((a) => a.ano < c.parcial), melhor = completos.reduce((a, x) => (a && a.abertas >= x.abertas ? a : x), null);
  const setor = [...z.setores].sort((a, b) => b.n - a.n)[0];
  return [
    `Indaial tem ${n(f.ativas)} empresas ativas na Receita Federal.`,
    f.atividades[0] && `A atividade principal mais comum em Indaial é "${min(f.atividades[0].nome)}", com ${n(f.atividades[0].n)} empresas ativas.`,
    f.bairros[0] && `O bairro com mais empresas ativas é ${f.bairros[0].nome}: ${n(f.bairros[0].n)}, ou ${pc(f.bairros[0].n)}% do total da cidade.`,
    f.ruas[0] && `A rua com mais empresas ativas é a ${f.ruas[0].nome}, com ${n(f.ruas[0].n)}.`,
    f.endereco && `Um único endereço de Indaial, ${f.endereco.nome}, tem ${n(f.endereco.n)} empresas ativas registradas.`,
    f.mei && `${pc(f.mei)}% das empresas ativas de Indaial são MEI.`,
    f.risco.alto && `${n(f.risco.alto)} empresas ativas têm pelo menos uma atividade de alto risco sanitário.`,
    f.antiga && `A empresa mais antiga ainda ativa em Indaial abriu em ${est(f.antiga)[10].slice(0, 4)}.`,
    f.abertas && `Nos últimos 12 meses abriram ${n(f.abertas)} empresas que seguem ativas: cerca de ${dec(f.abertas / 12)} por mês.`,
    fechados && c.quantas && `As empresas que já fecharam em Indaial duraram, em média, ${dec(c.mediaAnos)} anos.`,
    fechados && melhor?.abertas && `${melhor.ano} foi o ano em que mais abriram empresas em Indaial: ${n(melhor.abertas)}.`,
    fechados && c.pandemia.variaAbertas != null && c.pandemia.variaAbertas !== 0 && `Na pandemia (2020 e 2021) abriram ${n(c.pandemia.abertas)} empresas em Indaial, ${Math.abs(c.pandemia.variaAbertas)}% a ${c.pandemia.variaAbertas > 0 ? 'mais' : 'menos'} que em 2018 e 2019.`,
    fechados && c.alta[0] && `Em 5 anos, a atividade que mais cresceu foi "${min(c.alta[0].nome)}": ${n(c.alta[0].dif)} empresas a mais.`,
    fechados && c.queda[0] && `Em 5 anos, a atividade que mais encolheu foi "${min(c.queda[0].nome)}": ${n(-c.queda[0].dif)} empresas a menos.`,
    k.palavras[0] && `A palavra mais comum nos nomes das empresas de Indaial é "${k.palavras[0].nome}": aparece em ${n(k.palavras[0].n)}.`,
    k.raras.length > 1 && `${n(k.raras.length)} atividades têm uma única empresa ativa em Indaial.`,
    setor?.n && `Entre os setores que a Vigilância mais acompanha, o maior é ${min(setor.nome)}, com ${n(setor.n)} empresas ativas.`,
  ].filter(Boolean);
}
/* A frase do dia: muda à meia-noite e só repete depois de passar por todas. */
export const doDia = (lista, hoje = new Date(), mais = 0) => (lista.length ? lista[(Math.floor(Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) / 86400000) + mais) % lista.length] : '');
