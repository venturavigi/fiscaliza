/* Transparência: contas da "Conferência" (Diário Oficial × portal × PNCP), do "Caminho do dinheiro", dos impostos e das obras. Sem tela, testado em tests/conferencia.test.mjs.
   Uma diferença não quer dizer irregularidade: pode ser aditivo, errata ou erro de leitura. Por isso o app só pede para conferir. */
import { nomeIgual, chaveTitulo } from './transparencia-regras.js?v=3';
import { colunaDe } from './anos-regras.js?v=1';
const cent = (v) => Math.round(v * 100) / 100, dias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/* ---------- nomes ---------- */
/* O portal às vezes publica o nome com as letras trocadas ("CONSTRUÃ‡Ã•ES") e com o CPF do dono no fim. */
const CP = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ', byte = (c) => { const n = c.charCodeAt(0), i = CP.indexOf(c); return i >= 0 ? 128 + i : n < 256 ? n : -1; };
export function consertar(s) {
  let t = String(s ?? ''), achou = false;
  if (/[ÃÂ]/.test(t)) {
    t = t.replace(/([ÃÂ])([^\x00-\x7f])/g, (m, a, b) => { const x = byte(b); if (x < 128 || x > 191) return m; achou = true; return String.fromCharCode(((a === 'Ã' ? 3 : 2) << 6) | (x & 63)); }).replace(/Ã\?/g, () => { achou = true; return 'Ç'; });
    if (achou) t = t.replace(/Ã(?=[B-DF-NP-Z])/g, 'Á'); // a letra "Á" perde o segundo pedaço no caminho
  }
  if (!/[a-z]/.test(t)) t = t.toUpperCase(); // "INCORPORAçõES"
  return t.replace(/\s+\d{11}$/, '').trim();
}
export const chaveNome = (s) => nomeIgual(consertar(s).replace(/ - (MATRIZ|FILIAL).*$/i, ''));
/* O mesmo nome, também quando uma fonte corta ou erra um pedaço dele. */
export function mesmoNome(a, b) {
  const x = chaveNome(a), y = chaveNome(b); if (!x || !y) return false; if (x === y) return true;
  const [menor, maior] = x.length < y.length ? [x, y] : [y, x]; if (menor.length >= 8 && maior.startsWith(menor)) return true;
  const p = menor.split(' ').filter((w) => w.length > 2), q = new Set(maior.split(' ')); return p.length >= 2 && p.filter((w) => q.has(w)).length / p.length >= 0.7;
}
const palavras = (s) => new Set(nomeIgual(s).split(' ').filter((w) => w.length > 4 && !/^(CONTRAT|EMPRESA|ESPECIALI|OBJETO|PRESENTE|CONSTITUI|EXECUCAO|INDAIAL|MUNICIP|PRESTACAO|SERVICO|AQUISICAO|REALIZACAO|PROCESSO)/.test(w)));
/* Quanto do texto mais curto aparece no outro, de 0 a 1; null quando é curto demais para comparar. */
export function textoParecido(a, b) { const x = palavras(a), y = palavras(b), [m, g] = x.size < y.size ? [x, y] : [y, x]; return m.size < 3 ? null : [...m].filter((w) => g.has(w) || [...g].some((z) => z.slice(0, 5) === w.slice(0, 5))).length / m.size; }

/* ---------- conferência dos contratos ---------- */
export const SITUACOES = {
  diferente: ['Diferente', 'alto', 'As duas fontes têm este contrato, com alguma informação diferente.'], faltou: ['Não apareceu no portal', 'alto', 'Saiu no Diário há mais de 30 dias e não está na lista de contratos do portal.'],
  aguardando: ['Só no Diário, aguardando o portal', 'medio', 'Já conta nas telas de contratos. Será comparado quando o portal for buscado de novo.'], portal: ['Só no portal', 'nada', 'Está no portal e o app não achou a publicação no Diário.'],
  confirmado: ['Confirmado', 'baixo', 'O que deu para comparar é igual nas duas fontes.'],
};
export const ESPERA = 30, FOLGA_DATA = 15;
const numero = (t) => { const m = String(t ?? '').match(/(\d{1,6})\s*\/\s*(\d{4}|\d{2})(?!\d)/); return m ? `${Number(m[1])}/${m[2].slice(-2)}` : ''; };
/* diario: publicações lidas (contratos-regras.js) · portal: linhas da planilha (contratosDaPlanilha) · pncp: contratos do PNCP ou [] · portalEm: o dia em que o portal foi buscado.
   → { itens: [{ situacao, numero, empresa, diario, portal, pncp, comparou: [campo], difere: [{ campo, diario, portal, dif }] }], contas, atas, antes, desde } */
export function conferirContratos({ diario, portal, pncp = [], hoje, portalEm }) {
  const pubs = new Map(); let atas = 0;
  for (const x of [...diario].sort((a, b) => (a.data < b.data ? 1 : -1))) {
    if (x.licitacao) continue; if (x.tipo !== 'Contrato' || !numero(x.numero)) { if (/registro/i.test(x.tipo) || /ATA DE REGISTRO/i.test(x.titulo || '')) atas++; continue; }
    const k = numero(x.numero), l = pubs.get(k) || [], y = l.find((z) => !x.empresa || !z.empresa || mesmoNome(z.empresa, x.empresa));
    if (y) { y.outras.push(x); for (const c of ['empresa', 'cnpj', 'objeto', 'valor', 'assinado']) if (!y[c] && x[c]) y[c] = x[c]; } else pubs.set(k, [...l, { ...x, outras: [] }]); // errata: vale a mais nova, completada pela anterior
  }
  const base = portal.filter((x) => x.tipo === 'Contrato' && !x.adit), porNumero = new Map(), usados = new Set(), itens = [], desde = diario.reduce((m, x) => (!m || x.data < m ? x.data : m), '') || hoje;
  for (const x of base) { const k = numero(x.numero); (porNumero.get(k) || porNumero.set(k, []).get(k)).push(x); }
  const achaPncp = (k, empresa) => pncp.find((x) => numero(x.numero) === k && mesmoNome(x.empresa, empresa));
  for (const [k, l] of pubs) for (const x of l) {
    const cand = (porNumero.get(k) || []).filter((y) => !usados.has(y)), y = cand.find((z) => mesmoNome(z.empresa, x.empresa)) || (cand.length === 1 ? cand[0] : cand.find((z) => !x.empresa || (textoParecido(z.objeto, x.objeto) ?? 0) >= 0.5)), aditivos = y ? portal.filter((z) => z.adit && numero(z.numero) === k && mesmoNome(z.empresa, y.empresa)) : [];
    if (!y) { const d = dias(hoje, x.data), buscou = portalEm && dias(portalEm, x.data) >= ESPERA; itens.push({ id: 'd' + x.id, situacao: d >= ESPERA && buscou ? 'faltou' : 'aguardando', numero: x.numero, empresa: consertar(x.empresa), diario: x, portal: null, pncp: achaPncp(k, x.empresa) || null, aditivos, comparou: [], difere: [], dias: d }); continue; }
    usados.add(y); const p = achaPncp(k, y.empresa) || null, comparou = [], difere = [], ver = (campo, igual, a, b, extra) => { comparou.push(campo); if (!igual) difere.push({ campo, diario: a, portal: b, ...extra }); };
    if (x.empresa) ver('Empresa', mesmoNome(x.empresa, y.empresa), x.empresa, consertar(y.empresa));
    if (x.valor && y.valor) ver('Valor', Math.abs(x.valor - y.valor) < 0.01, x.valor, y.valor, { dinheiro: true, dif: cent(y.valor - x.valor) });
    if (p?.valor && y.valor) ver('Valor no PNCP', Math.abs(p.valor - y.valor) < 0.01, p.valor, y.valor, { dinheiro: true, dif: cent(y.valor - p.valor), fonte: 'PNCP' });
    if (x.assinado && y.data && !y.semData) ver('Data', Math.abs(dias(x.assinado, y.data)) <= FOLGA_DATA, x.assinado, y.data, { data: true, dif: dias(y.data, x.assinado) });
    const s = textoParecido(x.objeto, y.objeto); if (s != null) ver('Objeto', s >= 0.25, x.objeto, y.objeto);
    itens.push({ id: 'd' + x.id, situacao: difere.length ? 'diferente' : 'confirmado', soNumero: !comparou.length, numero: x.numero, empresa: consertar(y.empresa || x.empresa), diario: x, portal: y, pncp: p, aditivos, comparou, difere });
  }
  let antes = 0; for (const y of base) if (!usados.has(y)) { if (y.data < desde) { antes++; continue; } itens.push({ id: y.id, situacao: 'portal', numero: y.numero, empresa: consertar(y.empresa), diario: null, portal: y, pncp: achaPncp(numero(y.numero), y.empresa) || null, aditivos: portal.filter((z) => z.adit && numero(z.numero) === numero(y.numero) && mesmoNome(z.empresa, y.empresa)), comparou: [], difere: [] }); }
  const contas = Object.fromEntries(Object.keys(SITUACOES).map((k) => [k, itens.filter((x) => x.situacao === k).length])), ordem = Object.keys(SITUACOES), quando = (x) => x.diario?.data || x.portal?.data || '';
  return { itens: itens.sort((a, b) => ordem.indexOf(a.situacao) - ordem.indexOf(b.situacao) || (quando(a) < quando(b) ? 1 : -1)), contas, atas, antes, desde };
}

/* ---------- caminho do dinheiro ---------- */
const MODOS = [['Pregão', /PREGAO/], ['Concorrência', /CONCORRENCIA/], ['Tomada de Preços', /TOMADA/], ['Dispensa', /DISPENSA/], ['Inexigibilidade', /INEXIGIBILIDADE/], ['Chamamento', /CHAMAMENTO|CREDENCIAMENTO/], ['Leilão', /LEILAO/]];
export const modoDe = (s) => MODOS.find(([, r]) => r.test(nomeIgual(s)))?.[0] || '';
const orgaoDe = (entidade) => { const k = nomeIgual(entidade); return /SAUDE/.test(k) ? 'Saúde' : /CULTURA/.test(k) ? 'Fundação de Cultura' : /ASSISTENCIA SOCIAL/.test(k) ? 'Assistência Social' : ''; };
/* As posições das colunas dos empenhos que o banco precisa (transp_caminho). null quando a planilha não tem a licitação. */
export function colunasDoCaminho(colunas) {
  const c = Object.fromEntries(Object.entries({ entidade: /^entidade/, credor: /^credor/, historico: /^historico|objeto/, licitacao: /^licitacao n/, licitacao_ano: /^licitacao ano/, modalidade: /^licitacao modalidade/, data: /^emissao|^data/, empenhado: /empenhado/, liquidado: /liquidado/, pago: /valor pago|^pago/ }).map(([k, r]) => [k, colunaDe(colunas, r)]));
  return Object.values(c).some((i) => i < 0) ? null : c;
}
/* licitacoes: de diario-transp-regras.js · grupos: do banco, com `tabelaAno` · contratos: linhas da planilha do portal.
   → [{ chave, titulo, licitacao, empresas: [{ nome, homologado, contratos, empenhado, liquidado, pago, limite, passou, ligacao }], … }], do maior empenhado para o menor. */
export function caminhos({ licitacoes, grupos, contratos }) {
  const m = new Map(), chave = (org, modo, num) => `${org}|${modo}|${num}`, novo = (k, o) => m.get(k) || m.set(k, { chave: k, licitacao: null, org: '', modo: '', num: '', titulo: '', empresas: new Map(), ...o }).get(k);
  for (const l of licitacoes) { const modo = modoDe(l.mod), n = numero(l.num); if (!modo || !n) continue; novo(chave(l.org, modo, n), { org: l.org, modo, num: n, titulo: `${modo} ${l.num}`, licitacao: l }); }
  const empresa = (c, nome) => { for (const [k, e] of c.empresas) if (k === chaveNome(nome)) return e; for (const e of c.empresas.values()) if (mesmoNome(e.nome, nome)) return e; const e = { nome: consertar(nome), homologado: 0, contratos: [], empenhado: 0, liquidado: 0, pago: 0, n: 0, de: '', ate: '', credores: new Set(), entidades: new Set() }; c.empresas.set(chaveNome(nome), e); return e; };
  for (const c of m.values()) for (const v of c.licitacao.venc) if (v.n) empresa(c, v.n).homologado = cent(empresa(c, v.n).homologado + (v.v || 0));
  const base = contratos.filter((x) => x.tipo === 'Contrato' && !x.adit), citados = (num, credor) => base.filter((x) => numero(x.numero) === num && mesmoNome(x.empresa, credor));
  for (const g of grupos) {
    const modo = modoDe(g.modalidade), n = g.num && /^\d+$/.test(g.num) ? `${Number(g.num)}/${String(g.ano || '').slice(-2)}` : '', org = orgaoDe(g.entidade), ct = numero(g.contrato); let c;
    if (n && modo) { c = m.get(chave(org, modo, n)); if (!c && org) { const geral = m.get(chave('', modo, n)); if (geral?.licitacao?.venc.some((v) => mesmoNome(v.n, g.credor))) c = geral; } // a Saúde também compra pelas licitações do Município
      c ||= novo(chave(org, modo, n), { org, modo, num: n, titulo: `${modo} ${n.split('/')[0]}/20${n.split('/')[1]}` }); }
    else if (ct) c = novo(`contrato|${ct}|${chaveNome(g.credor)}`, { org, titulo: `Contrato ${ct.split('/')[0]}/20${ct.split('/')[1]}`, semLicitacao: true });
    else continue;
    const e = empresa(c, g.credor); for (const k of ['empenhado', 'liquidado', 'pago', 'n']) e[k] = cent(e[k] + Number(g[k] || 0)); e.credores.add(g.credor); e.entidades.add(g.entidade); if (!e.de || g.de < e.de) e.de = g.de; if (g.ate > e.ate) e.ate = g.ate;
    if (ct) for (const x of citados(ct, g.credor)) if (!e.contratos.some((y) => y.id === x.id)) e.contratos.push({ ...x, ligacao: 'certa' });
  }
  const presos = new Set([...m.values()].flatMap((c) => [...c.empresas.values()].flatMap((e) => e.contratos.map((x) => x.id))));
  for (const c of m.values()) { const fim = c.licitacao?.passos.filter((p) => p.fase === 'resultado').at(-1)?.d; if (!fim) continue;
    for (const e of c.empresas.values()) if (!e.contratos.length) for (const x of base) { if (presos.has(x.id) || !mesmoNome(x.empresa, e.nome) || x.semData) continue; const igual = e.homologado > 0 && Math.abs((x.valor || 0) - e.homologado) < 0.01, perto = dias(x.data, fim); if (perto < -15 || perto > 180) continue; if (igual || textoParecido(x.objeto, c.licitacao.obj) >= 0.5) { e.contratos.push({ ...x, ligacao: igual ? 'certa' : 'possível' }); presos.add(x.id); } } }
  return [...m.values()].map((c) => { const empresas = [...c.empresas.values()].map((e) => {
      const aditivos = e.contratos.flatMap((x) => contratos.filter((y) => y.adit && numero(y.numero) === numero(x.numero) && mesmoNome(y.empresa, x.empresa))), certos = cent(e.contratos.filter((x) => x.ligacao === 'certa').reduce((s, x) => s + (x.valor || 0), 0)), limite = Math.max(e.homologado, certos), dePara = limite === e.homologado && e.homologado ? 'licitação' : 'contrato';
      return { ...e, credores: [...e.credores], entidades: [...e.entidades], aditivos, limite, dePara, passou: limite > 0 && e.pago > limite * 1.005 ? cent(e.pago - limite) : 0 }; }).sort((a, b) => b.empenhado - a.empenhado || b.homologado - a.homologado), soma = (k) => cent(empresas.reduce((s, e) => s + e[k], 0));
    return { ...c, empresas, homologado: soma('homologado'), empenhado: soma('empenhado'), liquidado: soma('liquidado'), pago: soma('pago'), contratado: cent(empresas.reduce((s, e) => s + e.contratos.reduce((z, x) => z + (x.valor || 0), 0), 0)), objeto: c.licitacao?.obj || empresas.flatMap((e) => e.contratos)[0]?.objeto || '', passou: empresas.some((e) => e.passou) };
  }).filter((c) => c.empresas.length).sort((a, b) => b.empenhado - a.empenhado || b.homologado - a.homologado);
}

/* ---------- impostos e receitas ---------- */
const TRIBUTOS = [['IPTU', /PREDIAL E TERRITORIAL/], ['ISS', /ISSQN|SERVICOS DE QUALQUER NATUREZA/], ['ITBI', /TRANSMISSAO INTER/], ['Imposto de renda retido', /IMPOSTO SOBRE A RENDA/], ['Taxa de lixo', /LIMPEZA PUBLICA|RESIDUOS SOLIDOS/], ['Taxa da Vigilância Sanitária', /VIGILANCIA SANITARIA/], ['Taxa ambiental', /FISCALIZACAO AMBIENTAL/], ['Taxa dos Bombeiros', /BOMBEIROS/], ['Contribuição de melhoria', /CONTRIBUICAO DE MELHORIA/], ['Outras taxas de fiscalização', /INSPECAO, CONTROLE|INSPECAO CONTROLE/], ['Outras taxas de serviços', /TAXAS? PEL[AO] PRESTACAO/]];
export const tributo = (descricao) => { const k = String(descricao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); return TRIBUTOS.find(([, r]) => r.test(k))?.[0] || 'Outros'; };
export const parteDoTributo = (descricao) => { const k = chaveTitulo(descricao); return /divida ativa/.test(k) ? 'Dívida ativa' : /multas? e juros/.test(k) ? 'Multa e juros' : 'Em dia'; };
/* linhas: [[descrição, 'AAAA-MM' ou 'AAAA-MM-DD', linhas, valor]] → por tributo: { nome, v, n, meses: { 'MM': v }, partes, descricoes }. ate: 'MM-DD', com linhas por dia. */
export function porTributo(linhas, ate = '') {
  const g = new Map(); for (const [d, quando, n, v] of linhas) { if (ate && String(quando).slice(5) > ate) continue; const nome = tributo(d), x = g.get(nome) || { nome, v: 0, n: 0, meses: {}, partes: {}, descricoes: new Set() }, m = String(quando).slice(5, 7), p = parteDoTributo(d); x.v = cent(x.v + Number(v)); x.n += Number(n); x.meses[m] = cent((x.meses[m] || 0) + Number(v)); x.partes[p] = cent((x.partes[p] || 0) + Number(v)); x.descricoes.add(d); g.set(nome, x); }
  return [...g.values()].map((x) => ({ ...x, descricoes: [...x.descricoes] })).sort((a, b) => b.v - a.v);
}
/* Quanto do previsto já devia ter entrado: pelo ritmo do ano anterior (o que tinha entrado até este dia ÷ o ano inteiro) ou, sem ele, pelos dias do ano. */
export function ritmo({ previsto, entrou, antesAte = 0, antesAno = 0, ate }) {
  const parte = antesAno > 0 ? antesAte / antesAno : Math.min(1, (dias(`2025-${ate}`, '2025-01-01') + 1) / 365), esperado = cent(previsto * parte), pc = esperado > 0 ? (entrou / esperado) * 100 : null;
  return { esperado, pc, situacao: pc == null ? '' : pc < 95 ? 'abaixo' : pc > 105 ? 'acima' : 'dentro' };
}
const GRUPOS = { 11: 'Impostos e taxas', 12: 'Contribuições', 13: 'Rendimentos e aluguéis', 15: 'Indústria', 16: 'Serviços', 17: 'Repasses da União, do Estado e outros', 19: 'Outras receitas', 21: 'Empréstimos', 22: 'Venda de bens', 24: 'Repasses para obras e equipamentos' };
/* O tipo da receita, pelo código da conta. As contas que começam com 9 são descontos (Fundeb, devoluções) e entram no mesmo tipo, diminuindo. */
export const grupoDaReceita = (conta) => { const c = String(conta ?? '').replace(/\D/g, ''); return GRUPOS[c.slice(1, 3)] || (/^.[78]/.test(c) ? 'Entre órgãos da própria Prefeitura' : 'Outras receitas'); };

/* ---------- obras ---------- */
export function situacaoDaObra(o, hoje) {
  if (/indevido/i.test(o.situacao)) return 'engano'; if (/conclu/i.test(o.situacao) || o.pc >= 100) return 'pronta'; if (/paralisa|suspens/i.test(o.situacao)) return 'parada';
  return o.fim && o.fim < hoje ? 'atrasada' : /aguardando/i.test(o.situacao) ? 'espera' : 'andando';
}
export const OBRAS = { atrasada: ['Prazo vencido', 'alto'], parada: ['Parada', 'alto'], andando: ['Em andamento', 'baixo'], espera: ['Aguardando começar', 'medio'], pronta: ['Pronta', 'nada'], engano: ['Cadastro indevido', 'nada'] };
/* Uma linha com as colunas procuradas pelo título: lerLinhas(tabela, { nome: /^credor/, … }) → [{ nome, … }]. Dinheiro escrito como texto vira número. */
export function lerLinhas(t, campos) {
  const c = Object.entries(campos).map(([k, r]) => [k, colunaDe(t.colunas, r)]);
  return t.linhas.map((l, i) => { const o = { _i: i, _t: t, _l: l }; for (const [k, j] of c) { const v = j < 0 ? null : l[j]; o[k] = typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v) ? Number(v) : v; } return o; });
}
export const somar = (l, k) => cent(l.reduce((s, x) => s + (Number(x[k]) || 0), 0));
/* → [{ nome, v, n, linhas }], do maior para o menor. */
export function juntar(l, de, valor) { const g = new Map(); for (const x of l) { const nome = de(x) || 'Não informado', y = g.get(nome) || { nome, v: 0, n: 0, linhas: [] }; y.v = cent(y.v + (valor ? Number(x[valor]) || 0 : 1)); y.n++; y.linhas.push(x); g.set(nome, y); } return [...g.values()].sort((a, b) => b.v - a.v); }
