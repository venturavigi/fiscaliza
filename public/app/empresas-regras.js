/* Empresas de Indaial na base aberta do CNPJ (Receita Federal): contas sem tela, usadas pela busca (empresas-busca.js, em segundo plano)
   e pela aba (empresas.js). Testadas em tests/empresas.test.mjs. */

export const MUNICIPIO = '8147'; // Indaial na tabela de municípios da Receita (não é o código do IBGE)
const MARCA = ';"SC";"' + MUNICIPIO + '";';
const DEZ = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
export const FASE1 = DEZ.map((i) => `Estabelecimentos${i}.zip`);
export const FASE2 = [...DEZ.map((i) => `Empresas${i}.zip`), 'Simples.zip', ...DEZ.map((i) => `Socios${i}.zip`)];
export const CODIGOS = { cnaes: 'Cnaes.zip', motivos: 'Motivos.zip', naturezas: 'Naturezas.zip', qualificacoes: 'Qualificacoes.zip', paises: 'Paises.zip' };
export const TODOS_ARQUIVOS = [...FASE1, ...FASE2, ...Object.values(CODIGOS)];

/* Uma linha do CSV da Receita: "a";"b";"c" (aspas dentro do texto vêm dobradas). */
export function lerLinha(l) {
  const out = []; let i = 0;
  while (i < l.length) {
    if (l[i] === '"') {
      let v = '', j = i + 1;
      for (;;) {
        const k = l.indexOf('"', j);
        if (k < 0) { v += l.slice(j); j = l.length; break; }
        if (l[k + 1] === '"') { v += l.slice(j, k + 1); j = k + 2; continue; }
        v += l.slice(j, k); j = k + 1; break;
      }
      out.push(v.replace(/\0/g, '').replace(/\s+/g, ' ').trim());
      const p = l.indexOf(';', j); if (p < 0) break; i = p + 1;
    } else {
      const p = l.indexOf(';', i), f = p < 0 ? l.length : p;
      out.push(l.slice(i, f).trim()); if (p < 0) break; i = p + 1;
    }
  }
  return JSON.parse(JSON.stringify(out)); // cópias próprias: um pedaço de texto cortado (slice) segura na memória o texto de 2 MB de onde saiu, e a busca lê 27 GB
}

/* Estabelecimentos de Indaial num pedaço de texto com linhas inteiras. */
export function linhasDeIndaial(t) {
  const out = []; let p = 0;
  for (;;) {
    const i = t.indexOf(MARCA, p); if (i < 0) return out;
    const a = t.lastIndexOf('\n', i) + 1, z = t.indexOf('\n', i), fim = z < 0 ? t.length : z;
    const c = lerLinha(t.slice(a, fim).replace(/\r$/, ''));
    if (c.length >= 30 && c[19] === 'SC' && c[20] === MUNICIPIO) out.push(c);
    p = fim;
  }
}
/* Linhas de Empresas, Simples e Sócios cuja raiz do CNPJ (1ª coluna) está na lista. */
export function linhasDasRaizes(t, raizes) {
  const out = []; let a = 0;
  while (a < t.length) {
    let z = t.indexOf('\n', a); if (z < 0) z = t.length;
    if (t[a] === '"' && raizes.has(t.slice(a + 1, a + 9))) out.push(lerLinha(t.slice(a, z).replace(/\r$/, '')));
    a = z + 1;
  }
  return out;
}

/* Onde estão os dados comprimidos dentro do zip (um arquivo só por zip): começo pelo cabeçalho local, tamanho pelo índice no fim. */
export function inicioDoZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 30 || v.getUint32(0, true) !== 0x04034b50 || v.getUint16(8, true) !== 8) throw new Error('A Receita devolveu um arquivo que não é um zip.');
  return 30 + v.getUint16(26, true) + v.getUint16(28, true);
}
export function comprimidoDoZip(fim) {
  const v = new DataView(fim.buffer, fim.byteOffset, fim.byteLength);
  for (let i = fim.length - 46; i >= 0; i--) if (v.getUint32(i, true) === 0x02014b50) return v.getUint32(i + 20, true);
  throw new Error('Não deu para ler o índice do arquivo da Receita.');
}

/* Junta tudo num formato curto: cada empresa é [estabelecimento, empresa, simples, sócios]; os códigos ficam uma vez só, com o nome. */
export function montarBase({ mes, estabelecimentos, empresas, simples, socios, codigos }) {
  const emp = new Map(empresas.map((c) => [c[0], c.slice(1)])), sim = new Map(simples.map((c) => [c[0], c.slice(1)])), soc = new Map();
  for (const c of socios) { if (!soc.has(c[0])) soc.set(c[0], []); soc.get(c[0]).push(c.slice(1)); }
  const itens = estabelecimentos.map((c) => [[...c.slice(0, 19), ...c.slice(21, 30)], emp.get(c[0]) || [], sim.get(c[0]) || [], soc.get(c[0]) || []]);
  return soUsados({ formato: 1, mes, codigos, itens });
}
function soUsados(base) {
  const u = { cnaes: new Set(), motivos: new Set(), naturezas: new Set(), qualificacoes: new Set(), paises: new Set() };
  for (const [e, m, , s] of base.itens) {
    u.cnaes.add(e[11]); for (const c of e[12].split(',')) u.cnaes.add(c.trim());
    u.motivos.add(e[7]); u.paises.add(e[9]); u.naturezas.add(m[1]); u.qualificacoes.add(m[2]);
    for (const x of s) { u.qualificacoes.add(x[3]); u.qualificacoes.add(x[8]); u.paises.add(x[5]); }
  }
  const codigos = {};
  for (const k in u) codigos[k] = Object.fromEntries(Object.entries(base.codigos[k] || {}).filter(([c]) => u[k].has(c)));
  return { ...base, codigos };
}
const ATIVA = '02';
export const soAtivas = (base) => soUsados({ ...base, itens: base.itens.filter(([e]) => e[5] === ATIVA) });
export const contaAtivas = (base) => base.itens.reduce((n, [e]) => n + (e[5] === ATIVA ? 1 : 0), 0);

/* ---------- Da base curta para a tela ---------- */
export const SITUACOES = { '01': 'Nula', '02': 'Ativa', '03': 'Suspensa', '04': 'Inapta', '08': 'Baixada' };
const PORTES = { '00': 'Não informado', '01': 'Microempresa (ME)', '03': 'Empresa de Pequeno Porte (EPP)', '05': 'Demais' };
const TIPO_SOCIO = { 1: 'Pessoa jurídica', 2: 'Pessoa física', 3: 'Estrangeiro' };
const IDADES = { 1: '0 a 12 anos', 2: '13 a 20 anos', 3: '21 a 30 anos', 4: '31 a 40 anos', 5: '41 a 50 anos', 6: '51 a 60 anos', 7: '61 a 70 anos', 8: '71 a 80 anos', 9: 'mais de 80 anos' };
export const data = (s) => (/^\d{8}$/.test(s || '') && !/^0+$/.test(s) ? s.slice(6, 8) + '/' + s.slice(4, 6) + '/' + s.slice(0, 4) : '');
export const mesBR = (m) => String(m || '').split('-').reverse().join('/');
export const cnpj = (c) => (c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c);
export const cnae = (c) => (/^\d{7}$/.test(c) ? `${c.slice(0, 4)}-${c[4]}/${c.slice(5)}` : c);
const fone = (d, n) => (n ? (d ? `(${d.replace(/^0/, '')}) ` : '') + (n.length > 4 ? n.slice(0, -4) + '-' + n.slice(-4) : n) : '');
const cep = (c) => (/^\d{8}$/.test(c || '') ? c.slice(0, 5) + '-' + c.slice(5) : c || '');
const reais = (v) => { const n = Number(String(v || '').replace(/\./g, '').replace(',', '.')); return v && Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ') : ''; };
const simNao = (v) => (v === 'S' ? 'Sim' : v === 'N' ? 'Não' : '');
export const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const numeroCnpj = (e) => e[0] + e[1] + e[2];
export const nomeDe = ([e, m]) => e[4] || m[0] || cnpj(numeroCnpj(e));
export const ruaDe = ([e]) => [[e[13], e[14]].filter(Boolean).join(' '), e[15]].filter(Boolean).join(', ');
/* O que a lista mostra e o texto em que a busca procura (nome, CNPJ com e sem pontos, endereço, atividades, sócios, telefone e e-mail). */
export function resumo(item, codigos, risco = {}) {
  const [e, m, , s] = item, n = numeroCnpj(e), at = codigos.cnaes[e[11]] || '';
  return { item, id: n, cnpj: cnpj(n), nome: nomeDe(item), razao: m[0] || '', atividade: at, endereco: ruaDe(item), bairro: e[17], situacao: SITUACOES[e[5]] || e[5], ativa: e[5] === ATIVA, risco: riscoDaEmpresa(item, risco),
    texto: semAcento(['', e[4], m[0], n, cnpj(n), ruaDe(item), e[16], e[17], e[18], cep(e[18]), e[11], cnae(e[11]), at, ...e[12].split(',').map((c) => codigos.cnaes[c.trim()] || ''),
      e[20], fone(e[19], e[20]), e[22], e[25], ...s.map((x) => x[1])].join(' ')) };
}
export const preparar = (base, risco = {}) => base.itens.map((i) => resumo(i, base.codigos, risco)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
export function procurar(lista, busca, situacao = '') {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean).map((p) => (/^\d+$/.test(p) ? ' ' + p : p)); // número só no começo da palavra: "11" não acha todo CNAE 5611…
  return lista.filter((r) => (!situacao || (situacao === 'ativas' ? r.ativa : !r.ativa)) && palavras.every((p) => r.texto.includes(p)));
}

/* ---------- por que esta empresa apareceu ---------- */
/* O texto em pedaços [trecho, achado], para pôr em negrito o que combina com a busca (sem contar acentos nem maiúsculas). */
export function realce(texto, busca) {
  const t = String(texto || ''), onde = []; let limpo = '';
  for (let i = 0; i < t.length; i++) for (const c of semAcento(t[i])) { limpo += c; onde.push(i); }
  const marca = new Array(t.length).fill(false);
  for (const p of semAcento(busca).split(/\s+/).filter(Boolean)) {
    const so = /^\d+$/.test(p); // número só no começo da palavra, como na busca
    for (let i = limpo.indexOf(p); i >= 0; i = limpo.indexOf(p, i + 1)) if (!so || !i || limpo[i - 1] === ' ') for (let k = onde[i]; k <= onde[i + p.length - 1]; k++) marca[k] = true;
  }
  const out = [];
  for (let i = 0; i < t.length; i++) { const u = out[out.length - 1]; if (u && u[1] === marca[i]) u[0] += t[i]; else out.push([t[i], marca[i]]); }
  return out;
}
/* Quando a palavra não está no nome, no CNPJ nem no endereço (que já aparecem), diz em que outro dado ela foi achada: [rótulo, texto] ou null. */
export function porque(r, busca, codigos) {
  const tem = (t, p) => realce(t, p).some(([, sim]) => sim), falta = semAcento(busca).split(/\s+/).filter(Boolean).find((p) => ![r.nome, r.cnpj, r.id, bonito(r.endereco)].some((t) => tem(t, p)));
  if (!falta) return null;
  const [e, , , s] = r.item, outras = String(e[12] || '').split(',').map((c) => codigos.cnaes[c.trim()] || '').filter(Boolean);
  return [['Razão social', r.razao], ['Atividade', r.atividade], ['Bairro', bonito(r.bairro)], ...s.map((x) => ['Sócio', bonito(x[1])]), ...outras.map((t) => ['Atividade', t]), ['E-mail', String(e[25] || '').toLowerCase()], ['Telefone', [fone(e[19], e[20]), fone(e[21], e[22])].filter(Boolean).join(' ')]]
    .find(([, t]) => t && tem(t, falta)) || null;
}

/* ---------- endereço numa linha só ---------- */
/* A Receita escreve tudo em maiúsculas: "RUA DAS FLORES" vira "Rua das Flores". Siglas e números romanos ficam como estão. */
const MINUSCULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'no', 'na', 'com', 'para']);
const SIGLAS = /^(br|sc|cd|sa|s\/a|mei|epp|me|i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xv|xx|cep|ltda\.?)$/i;
export const bonito = (t) => String(t || '').trim().replace(/\s+/g, ' ').split(' ').map((p, i) => {
  const m = p.toLowerCase();
  if (/^ltda\.?$/.test(m)) return 'Ltda';
  if (SIGLAS.test(p) || /^(br|sc)-\d/i.test(p)) return p.toUpperCase();
  if (i && MINUSCULAS.has(m)) return m;
  return m.replace(/(^|[-(".'/&])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/(\p{L})'S\b/gu, "$1's");
}).join(' ');
export const numeroDe = (e) => { const x = String(e[15] || '').trim().replace(/^0+(?=\d)/, ''); return /^(0|s\/?n\.?º?|sem n.*)$/i.test(x) ? '' : x; };
/* Rua, número - Bairro, Indaial - SC, CEP: do jeito que o Google Maps acha. O complemento (sala, fundos) só entra quando é para ler, porque atrapalha o mapa. */
export function enderecoDe([e], comComplemento = false) {
  const tipo = /^outros$/i.test(e[13]) ? '' : e[13] || '', rua = e[14] || '';
  if (!rua) return '';
  const nome = bonito(tipo && !semAcento(rua).startsWith(semAcento(tipo) + ' ') ? tipo + ' ' + rua : rua), n = numeroDe(e), bairro = bonito(e[17]);
  return `${nome}${n ? ', ' + n : ''}${comComplemento ? (n ? '' : ', s/n') + (e[16] ? ', ' + bonito(e[16]) : '') : ''}${bairro ? ' - ' + bairro : ''}, Indaial - SC${cep(e[18]) ? ', ' + cep(e[18]) : ''}`;
}

/* ---------- grau de risco ---------- */
/* Lê a tabela de grau de risco (o texto do arquivo da aba Arquivos): código CNAE → { nivel, opcoes: [{ nivel, texto }] }.
   A linha sem código logo abaixo de uma atividade é outra condição da mesma atividade ("produto final artesanal", "não artesanal"):
   quando os níveis mudam conforme a condição, a atividade é "depende". */
export const NIVEIS_RISCO = ['alto', 'medio', 'depende', 'baixo'];
export const NOME_RISCO = { alto: 'Alto', medio: 'Médio', depende: 'Depende', baixo: 'Baixo', '': 'Não consta' };
const nivelDaCelula = (c) => { const m = semAcento(c).trim().match(/^(?:[iv]+\s*[-–.]\s*)?(?:risco )?(alto|medio|baixo|depende)\b/); return m && c.length < 40 ? m[1] : ''; };
export function lerRisco(texto) {
  const r = {}; let atual = '';
  for (const l of String(texto || '').split('\n')) {
    const cs = l.split(/\s*\|\s*|\t/).map((c) => c.trim()).filter(Boolean), k = cs.findLastIndex((c) => nivelDaCelula(c));
    const m = (cs[0] || '').match(/^(\d{4})[-.\s]?(\d)[/\-.\s]?(\d{2})$/);
    if (m) atual = m[1] + m[2] + m[3];
    if (k < 1) { if (!m) atual = ''; continue; }
    if (!atual) continue;
    (r[atual] ||= { nivel: '', opcoes: [] }).opcoes.push({ nivel: nivelDaCelula(cs[k]), texto: cs.slice(m ? 1 : 0, k).join(' ') });
  }
  for (const x of Object.values(r)) x.nivel = new Set(x.opcoes.map((o) => o.nivel)).size > 1 ? 'depende' : x.opcoes[0].nivel;
  return r;
}
export const cnaesDe = (e) => [...new Set([e[11], ...String(e[12] || '').split(',').map((c) => c.trim())].filter(Boolean))];
/* O nível mais importante entre todas as atividades: alto, médio, depende, baixo; '' quando nenhuma está na tabela. */
export function riscoDaEmpresa([e], risco) {
  const ns = new Set(cnaesDe(e).map((c) => risco[c]?.nivel));
  return NIVEIS_RISCO.find((n) => ns.has(n)) || '';
}
export const atividadesDe = ([e], codigos, risco) => cnaesDe(e).map((c, i) => ({ principal: !i && c === e[11], codigo: cnae(c), nome: codigos.cnaes[c] || '', nivel: risco[c]?.nivel || '', opcoes: risco[c]?.opcoes || [] }));

/* Setores que a Vigilância mais acompanha, pela atividade principal (começo do código CNAE). */
export const SETORES = [['Restaurantes e lanchonetes', /^56[12]/], ['Mercados e alimentos', /^47(1[12]|2)/], ['Salões e estética', /^9602/], ['Clínicas e consultórios', /^86/], ['Farmácias', /^4771/]];
export const setorDe = (c) => SETORES.find(([, re]) => re.test(c))?.[0] || '';

/* ---------- busca fina: cada condição procura só num campo ---------- */
const numeros = (t) => String(t || '').replace(/\D/g, '');
const lista = (o) => Object.values(o);
export const dinheiro = (v) => Number(String(v || '').replace(/[^\d,]/g, '').replace(',', '.')) || 0;
/* [id, nome na tela, valor(r, codigos), como compara ('texto', 'numero', 'comeca', 'digitos', 'igual', 'minimo')], opções da lista */
export const CAMPOS_FINOS = [
  ['numero', 'Número do endereço', ({ item: [e] }) => numeroDe(e) || 's/n', 'numero'],
  ['cep', 'CEP', ({ item: [e] }) => e[18], 'comeca'],
  ['rua', 'Rua', ({ item: [e] }) => e[13] + ' ' + e[14], 'texto'],
  ['bairro', 'Bairro', ({ item: [e] }) => e[17], 'texto'],
  ['complemento', 'Complemento (sala, fundos…)', ({ item: [e] }) => e[16], 'texto'],
  ['fantasia', 'Nome fantasia', ({ item: [e] }) => e[4], 'texto'],
  ['razao', 'Razão social', ({ item: [, m] }) => m[0], 'texto'],
  ['cnpj', 'CNPJ', ({ id }) => id, 'comeca'],
  ['risco', 'Grau de risco', (r) => NOME_RISCO[r.risco], 'igual', () => [...NIVEIS_RISCO, ''].map((n) => NOME_RISCO[n])],
  ['atividade', 'Atividade principal', ({ item: [e] }, c) => cnae(e[11]) + ' ' + e[11] + ' ' + (c.cnaes[e[11]] || ''), 'texto'],
  ['qualquer', 'Qualquer atividade (principal ou secundária)', ({ item: [e] }, c) => cnaesDe(e).map((x) => cnae(x) + ' ' + x + ' ' + (c.cnaes[x] || '')), 'texto'],
  ['setor', 'Setor', ({ item: [e] }) => setorDe(e[11]), 'igual', () => SETORES.map(([n]) => n)],
  ['socio', 'Nome do sócio', ({ item: [, , , q] }) => q.map((x) => x[1]), 'texto'],
  ['telefone', 'Telefone', ({ item: [e] }) => [e[19] + e[20], e[21] + e[22]], 'digitos'],
  ['email', 'E-mail', ({ item: [e] }) => e[25], 'texto'],
  ['abertura', 'Data de abertura (dia, mês ou ano)', ({ item: [e] }) => data(e[10]), 'texto'],
  ['situacao', 'Situação cadastral', (r) => r.situacao, 'igual', () => lista(SITUACOES)],
  ['desde', 'Data da situação', ({ item: [e] }) => data(e[6]), 'texto'],
  ['porte', 'Porte', ({ item: [, m] }) => PORTES[m[4]] || m[4], 'igual', () => lista(PORTES)],
  ['natureza', 'Natureza jurídica', ({ item: [, m] }, c) => c.naturezas[m[1]] || m[1], 'texto'],
  ['capital', 'Capital social a partir de (R$)', ({ item: [, m] }) => m[3], 'minimo'],
  ['simples', 'Optante pelo Simples', ({ item: [, , s] }) => (s[0] === 'S' ? 'Sim' : 'Não'), 'igual', () => ['Sim', 'Não']],
  ['mei', 'MEI', ({ item: [, , s] }) => (s[3] === 'S' ? 'Sim' : 'Não'), 'igual', () => ['Sim', 'Não']],
  ['tipo', 'Matriz ou filial', ({ item: [e] }) => (e[3] === '2' ? 'Filial' : 'Matriz'), 'igual', () => ['Matriz', 'Filial']],
].map(([id, nome, valor, modo, opcoes]) => ({ id, nome, valor, modo, opcoes: opcoes?.() }));
const COMPARA = {
  texto: (v, b) => semAcento(b).split(/\s+/).filter(Boolean).every((p) => semAcento(v).includes(p)),
  numero: (v, b) => semAcento(v).replace(/\s/g, '') === (semAcento(b).replace(/\s/g, '').replace(/^0+(?=\d)/, '').replace(/^sn$/, 's/n')),
  comeca: (v, b) => String(v).toUpperCase().startsWith(b.replace(/[^0-9a-z]/gi, '').toUpperCase()),
  digitos: (v, b) => v.includes(numeros(b)),
  igual: (v, b) => v === b,
  minimo: (v, b) => dinheiro(v) >= dinheiro(b),
};
/* condicoes: [{ campo, valor }]; todas precisam valer, e a que está vazia não conta. */
export function procurarFino(linhas, condicoes, codigos) {
  const cs = condicoes.filter((c) => String(c.valor || '').trim()).map((c) => ({ f: CAMPOS_FINOS.find((x) => x.id === c.campo), v: String(c.valor).trim() })).filter((c) => c.f);
  if (!cs.length) return linhas;
  return linhas.filter((r) => cs.every(({ f, v }) => [].concat(f.valor(r, codigos)).some((x) => COMPARA[f.modo](String(x || ''), v))));
}

/* ---------- colunas da tabela: ordem e filtro no título ---------- */
/* tipo do filtro: texto e comeca (como na busca fina), datas ({ de, ate } em AAAA-MM-DD), niveis (lista dos marcados) e situacao (a mesma escolha do alto da aba). */
export const COLUNAS = [
  { id: 'nome', nome: 'Empresa', tipo: 'texto', ordens: ['De A a Z', 'De Z a A'], chave: (r) => r.nome, filtro: (r) => r.nome + ' ' + r.razao },
  { id: 'cnpj', nome: 'CNPJ', tipo: 'comeca', ordens: ['Menor primeiro', 'Maior primeiro'], chave: (r) => r.id, filtro: (r) => r.id },
  { id: 'atividade', nome: 'Atividade principal', tipo: 'texto', ordens: ['De A a Z', 'De Z a A'], chave: (r) => r.atividade, filtro: ({ item: [e], atividade }) => cnae(e[11]) + ' ' + e[11] + ' ' + atividade },
  { id: 'endereco', nome: 'Endereço', tipo: 'texto', ordens: ['De A a Z', 'De Z a A'], chave: (r) => r.endereco, filtro: (r) => r.endereco + ' ' + r.bairro },
  { id: 'inicio', nome: 'Data início', tipo: 'datas', ordens: ['Mais antiga primeiro', 'Mais nova primeiro'], chave: ({ item: [e] }) => (data(e[10]) ? e[10] : '') },
  { id: 'risco', nome: 'Grau de risco', tipo: 'niveis', ordens: ['Maior risco primeiro', 'Menor risco primeiro'], chave: (r) => (r.risco ? String(NIVEIS_RISCO.indexOf(r.risco)) : '') },
  { id: 'situacao', nome: 'Situação', tipo: 'situacao', ordens: ['De A a Z', 'De Z a A'], chave: (r) => r.situacao },
];
export const ORDEM_PADRAO = { coluna: 'inicio', desce: true };
const coluna = (id) => COLUNAS.find((c) => c.id === id);
export const temFiltro = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? !!(v.de || v.ate) : !!String(v || '').trim());
/* filtros: { idDaColuna: valor }; todos precisam valer, e o que está vazio não conta. */
export function filtrarColunas(linhas, filtros) {
  const fs = Object.entries(filtros).filter(([, v]) => temFiltro(v)).map(([id, v]) => {
    const c = coluna(id);
    if (c.tipo === 'niveis') return (r) => v.includes(r.risco);
    if (c.tipo === 'datas') { const de = (v.de || '').replace(/-/g, ''), ate = (v.ate || '').replace(/-/g, ''); return (r) => { const d = c.chave(r); return !!d && (!de || d >= de) && (!ate || d <= ate); }; }
    return (r) => COMPARA[c.tipo](c.filtro(r), String(v).trim());
  });
  return fs.length ? linhas.filter((r) => fs.every((f) => f(r))) : linhas;
}
/* Quem não tem o dado fica sempre no fim; empate segue a ordem do nome, em que a lista já vem. */
const ALFABETO = new Intl.Collator('pt-BR');
export function ordenar(linhas, { coluna: id, desce }) {
  const { chave } = coluna(id), s = desce ? -1 : 1;
  return linhas.map((r) => [chave(r), r]).sort(([a], [b]) => (!a || !b ? !a - !b : s * ALFABETO.compare(a, b))).map(([, r]) => r);
}

/* ---------- sugestões na Agenda e nos Retornos ---------- */
const PESO = (r) => (r.ativa ? 0 : 1);
/* Até 8 empresas para o que está sendo digitado (nome, CNPJ, rua…), as ativas primeiro. Com comPrefixo, "Vistoria padaria" procura
   também só "padaria" e devolve o "Vistoria " para ficar na frente do nome escolhido. */
export function sugerir(linhas, texto, comPrefixo = false, max = 8) {
  const t = String(texto || '').trimStart(), palavras = t.split(/\s+/).filter(Boolean);
  const cn = t.replace(/[.\-/\s]/g, '').toUpperCase();
  if (/^\d{5}[0-9A-Z]{0,9}$/.test(cn)) { const l = linhas.filter((r) => r.id.startsWith(cn)); if (l.length) return { prefixo: '', itens: l.sort((a, b) => PESO(a) - PESO(b)).slice(0, max) }; }
  for (let i = 0; i < (comPrefixo ? palavras.length : 1); i++) {
    const p = palavras.slice(i).join(' '); if (p.length < 3) break;
    const b = semAcento(p), ordem = (r) => PESO(r) * 10 + (semAcento(r.nome).startsWith(b) || semAcento(r.razao).startsWith(b) ? 0 : semAcento(r.nome + ' ' + r.razao).includes(b) ? 1 : 2);
    const l = procurar(linhas, p);
    if (l.length) return { prefixo: palavras.slice(0, i).map((x) => x + ' ').join(''), itens: l.map((r) => [ordem(r), r]).sort((x, y) => x[0] - y[0]).slice(0, max).map((x) => x[1]) };
  }
  return { prefixo: '', itens: [] };
}
/* Nome sem pontuação, sem Ltda/ME/MEI… e sem o CPF que vem no nome do MEI. */
export const chaveNome = (t) => semAcento(t).replace(/[^a-z0-9 ]/g, ' ').replace(/\b(ltda|me|mei|epp|eireli|s a|sa|cia|e|de|da|do|das|dos)\b/g, ' ').replace(/\b\d{11}\b/g, ' ').replace(/\s+/g, ' ').trim();
/* As empresas que podem ser a de um retorno antigo, sem CNPJ: nome igual; senão, as que têm todas as palavras do nome. O número da rua desempata. */
export function candidatas(linhas, nome, endereco = '') {
  const k = chaveNome(nome); if (!k) return [];
  const palavras = k.split(' '), nums = (String(endereco).match(/\d[\d.]*/g) || []).map((x) => numeros(x));
  const nota = (r) => (nums.includes(numeroDe(r.item[0])) ? 0 : 2) + PESO(r);
  const ordenar = (l) => l.sort((a, b) => nota(a) - nota(b)).slice(0, 30);
  const iguais = linhas.filter((r) => chaveNome(r.nome) === k || chaveNome(r.razao) === k);
  return ordenar(iguais.length ? iguais : linhas.filter((r) => { const t = ' ' + chaveNome(r.nome) + ' ' + chaveNome(r.razao); return palavras.every((p) => t.includes(' ' + p)); }));
}
/* Os campos extras (criados em Manutenção) que a empresa sabe preencher, pelo nome do campo. */
export function extrasDaEmpresa(r, campos, atuais = {}) {
  const [e, m] = r.item, v = { ...atuais };
  const regras = [[/cnpj/, r.cnpj], [/razao/, bonito(m[0])], [/fantasia/, bonito(e[4])], [/telefone|fone|celular/, fone(e[19], e[20])], [/e-?mail/, e[25].toLowerCase()], [/risco/, r.risco ? NOME_RISCO[r.risco] : ''],
    [/cnae|atividade/, [cnae(e[11]), r.atividade].filter(Boolean).join(' ')], [/bairro/, bonito(e[17])], [/\bcep\b/, cep(e[18])]];
  for (const c of campos) { if (c.tipo && c.tipo !== 'texto') continue; const x = regras.find(([re]) => re.test(semAcento(c.rotulo))); if (x?.[1]) v[c.id] = x[1].slice(0, 300); }
  return v;
}

/* ---------- fatos sobre as empresas (as ativas) ---------- */
export const contar = (l, f) => { const m = new Map(); for (const r of l) { const k = f(r); if (k) m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
export function fatos(linhas, mes, codigos) {
  const at = linhas.filter((r) => r.ativa), valido = (d) => /^[12]\d{7}$/.test(d || '');
  const maior = (l, f) => l.reduce((a, r) => (a && f(a) >= f(r) ? a : r), null);
  const capital = (r) => dinheiro(r.item[1][3]), matrizes = at.filter((r) => r.item[0][3] !== '2'), comData = at.filter((r) => valido(r.item[0][10]));
  const umAno = `${Number(String(mes).slice(0, 4)) - 1}${String(mes).slice(5, 7)}00`, nAt = (r) => cnaesDe(r.item[0]).length;
  const porRaiz = contar(at, (r) => r.item[0][0])[0], porEndereco = contar(at, (r) => (numeroDe(r.item[0]) ? bonito(ruaDe([Object.assign([...r.item[0]], { 15: numeroDe(r.item[0]) })])) : ''))[0];
  const porAno = contar(comData, (r) => r.item[0][10].slice(0, 4));
  return {
    ativas: at.length,
    atividades: contar(at, (r) => r.item[0][11]).slice(0, 10).map(([c, n]) => ({ codigo: cnae(c), nome: codigos.cnaes[c] || cnae(c), n })),
    bairros: contar(at, (r) => bonito(r.item[0][17])).slice(0, 10).map(([nome, n]) => ({ nome, n })),
    ruas: contar(at, (r) => bonito(ruaDe([Object.assign([...r.item[0]], { 15: '' })]))).slice(0, 1).map(([nome, n]) => ({ nome, n })),
    capitais: [...matrizes].sort((a, b) => capital(b) - capital(a)).slice(0, 10).filter((r) => capital(r) > 0).map((r) => ({ r, valor: reais(r.item[1][3]) })),
    antiga: comData.reduce((a, r) => (a && a.item[0][10] <= r.item[0][10] ? a : r), null), nova: maior(comData, (r) => r.item[0][10]),
    abertas: comData.filter((r) => r.item[0][10] >= umAno).length,
    fechadas: linhas.filter((r) => r.item[0][5] === '08' && valido(r.item[0][6]) && r.item[0][6] >= umAno).length,
    ano: porAno[0] ? { ano: porAno[0][0], n: porAno[0][1] } : null,
    mei: at.filter((r) => r.item[2][3] === 'S').length, simples: at.filter((r) => r.item[2][0] === 'S').length,
    filiais: porRaiz?.[1] > 1 ? { r: at.find((r) => r.item[0][0] === porRaiz[0] && r.item[0][3] !== '2') || at.find((r) => r.item[0][0] === porRaiz[0]), n: porRaiz[1] } : null,
    endereco: porEndereco?.[1] > 1 ? { nome: porEndereco[0], n: porEndereco[1] } : null,
    maisAtividades: at.length ? (() => { const r = maior(at, nAt); return { r, n: nAt(r) }; })() : null,
    maisSocios: at.length ? (() => { const r = maior(at, (x) => x.item[3].length); return r.item[3].length > 1 ? { r, n: r.item[3].length } : null; })() : null,
    risco: Object.fromEntries([...NIVEIS_RISCO, ''].map((n) => [n, at.filter((r) => r.risco === n).length])),
  };
}

/* Todas as informações de uma empresa, em grupos de [rótulo, valor] (só o que está preenchido). */
export function ficha([e, m, s, q], codigos) {
  const cod = (t, c) => (c && codigos[t]?.[c]) || c || '', at = (c) => [cnae(c), codigos.cnaes[c]].filter(Boolean).join(' ');
  const grupos = [
    ['Empresa', [['Razão social', m[0]], ['Nome fantasia', e[4]], ['CNPJ', cnpj(numeroCnpj(e))], ['Matriz ou filial', { 1: 'Matriz', 2: 'Filial' }[e[3]]],
      ['Abertura', data(e[10])], ['Natureza jurídica', cod('naturezas', m[1])], ['Porte', PORTES[m[4]] || m[4]], ['Capital social', reais(m[3])],
      ['Qualificação do responsável', cod('qualificacoes', m[2])], ['Ente federativo responsável', m[5]]]],
    ['Situação', [['Situação cadastral', SITUACOES[e[5]] || e[5]], ['Desde', data(e[6])], ['Motivo', Number(e[7]) ? cod('motivos', e[7]) : ''],
      ['Situação especial', e[26]], ['Data da situação especial', data(e[27])]]],
    ['Atividades', [['Principal', at(e[11])], ['Secundárias', e[12].split(',').map((c) => c.trim()).filter(Boolean).map(at).join('\n')]]],
    ['Endereço e contato', [['Endereço', enderecoDe([e], true)], ['Cidade no exterior', e[8]], ['País', cod('paises', e[9])],
      ['Telefone', fone(e[19], e[20])], ['Telefone 2', fone(e[21], e[22])], ['Fax', fone(e[23], e[24])], ['E-mail', e[25].toLowerCase()]]],
    ['Simples Nacional e MEI', [['Optante pelo Simples', simNao(s[0])], ['Entrada no Simples', data(s[1])], ['Saída do Simples', data(s[2])],
      ['MEI', simNao(s[3])], ['Entrada no MEI', data(s[4])], ['Saída do MEI', data(s[5])]]],
    ['Sócios', q.map((x) => [x[1] || 'Sócio', [TIPO_SOCIO[x[0]], cod('qualificacoes', x[3]), x[2] && (x[0] === '1' ? 'CNPJ ' + cnpj(x[2]) : 'CPF ' + x[2]), data(x[4]) && 'desde ' + data(x[4]), IDADES[x[9]],
      x[5] && 'país: ' + cod('paises', x[5]), x[7] && `representante: ${x[7]}${Number(x[8]) ? ' (' + cod('qualificacoes', x[8]) + ')' : ''}`].filter(Boolean).join(' · ')])],
  ];
  return grupos.map(([g, l]) => [g, l.filter(([, v]) => v)]).filter(([, l]) => l.length);
}

/* O arquivo .txt, em pedaços (Blob aceita a lista): uma ficha por empresa, legível no Bloco de Notas. */
export function emTexto(base) {
  const L = '\r\n', out = ['\ufeffEmpresas de Indaial/SC: base aberta do CNPJ da Receita Federal, ' + mesBR(base.mes) + L + base.itens.length.toLocaleString('pt-BR') + ' empresas' + L];
  for (const i of [...base.itens].sort((a, b) => nomeDe(a).localeCompare(nomeDe(b), 'pt-BR')))
    out.push(L + '='.repeat(70) + L + nomeDe(i) + L + ficha(i, base.codigos).map(([g, l]) => L + g.toUpperCase() + L + l.map(([r, v]) => `  ${r}: ${v.replace(/\n/g, '; ')}`).join(L) + L).join(''));
  return out;
}

export const tamanho = (b) => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB');

/* ---------- O .txt do andamento da busca ----------
   Um bloco por arquivo da Receita já terminado: "#ARQUIVO nome", as linhas de Indaial como vieram e "#FIM nome tamanho linhas".
   Bloco sem o #FIM certo não vale: a busca lê esse arquivo da Receita de novo. */
const INICIO = 'FISCALIZA EMPRESAS DE INDAIAL', N = '\r\n';
export const inicioDoAndamento = (mes) => `${INICIO} | dados da Receita Federal de ${mes}${N}Andamento da busca. Não altere: para continuar ou inserir no app, abra em Empresas, "Escolher arquivo .txt".${N}`;
export const blocoDoAndamento = (nome, tamanho, linhas) => `#ARQUIVO ${nome}${N}` + linhas.map((c) => c.map((x) => '"' + x.replace(/"/g, '""') + '"').join(';') + N).join('') + `#FIM ${nome} ${tamanho} ${linhas.length}${N}`;
export function lerAndamento(texto) {
  const t = texto.replace(/^\ufeff/, ''), mes = t.startsWith(INICIO) && (/^[^\r\n]* (\d{4}-\d{2})\r?\n/.exec(t) || [])[1];
  if (!mes) return null;
  const arquivos = {}; let nome = '', linhas = [];
  for (const bruta of t.split('\n')) {
    const l = bruta.replace(/\r$/, '');
    if (l.startsWith('#ARQUIVO ')) { nome = l.slice(9); linhas = []; }
    else if (l.startsWith('#FIM ')) {
      const [, n, tam, qtd] = l.split(' ');
      if (n === nome && TODOS_ARQUIVOS.includes(n) && Number(qtd) === linhas.length && Number(tam) > 0) arquivos[n] = { tamanho: Number(tam), linhas };
      nome = '';
    } else if (nome && l) linhas.push(lerLinha(l));
  }
  // Empresas, Simples e Sócios foram filtrados pela lista de estabelecimentos: só valem se ela estiver inteira.
  if (!FASE1.every((n) => arquivos[n])) for (const n of FASE2) delete arquivos[n];
  return { mes, arquivos, completo: TODOS_ARQUIVOS.every((n) => arquivos[n]) };
}
export function textoDoAndamento({ mes, arquivos }) {
  return inicioDoAndamento(mes) + TODOS_ARQUIVOS.filter((n) => arquivos[n]).map((n) => blocoDoAndamento(n, arquivos[n].tamanho, arquivos[n].linhas)).join('');
}
export function baseDoAndamento({ mes, arquivos }) {
  const junta = (p) => TODOS_ARQUIVOS.filter((n) => n.startsWith(p)).flatMap((n) => arquivos[n].linhas);
  const codigos = Object.fromEntries(Object.entries(CODIGOS).map(([k, n]) => [k, Object.fromEntries(arquivos[n].linhas)]));
  return montarBase({ mes, estabelecimentos: junta('Estabelecimentos'), empresas: junta('Empresas'), simples: junta('Simples'), socios: junta('Socios'), codigos });
}

/* O .txt para ler (emTexto) leva no fim os mesmos dados compactados, para o app poder ler o arquivo de volta. */
export const MARCA_DADOS = 'DADOS PARA O FISCALIZA LER (não altere): ';
/* Confere a base que veio de um arquivo antes de mostrar ou salvar. */
export function conferirBase(b) {
  const textos = (l, max) => Array.isArray(l) && l.length <= max && l.every((x) => typeof x === 'string');
  const certa = b?.formato === 1 && /^\d{4}-\d{2}$/.test(b.mes) && Array.isArray(b.itens) && b.itens.length > 0
    && Object.keys(CODIGOS).every((k) => b.codigos?.[k] && Object.values(b.codigos[k]).every((x) => typeof x === 'string'))
    && b.itens.every((i) => Array.isArray(i) && textos(i[0], 28) && i[0].length === 28 && textos(i[1], 6) && textos(i[2], 6) && Array.isArray(i[3]) && i[3].every((s) => textos(s, 10)));
  if (!certa) throw new Error('Os dados deste arquivo estão incompletos ou foram alterados.');
  return b;
}
