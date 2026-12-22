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
const cnae = (c) => (/^\d{7}$/.test(c) ? `${c.slice(0, 4)}-${c[4]}/${c.slice(5)}` : c);
const fone = (d, n) => (n ? (d ? `(${d.replace(/^0/, '')}) ` : '') + (n.length > 4 ? n.slice(0, -4) + '-' + n.slice(-4) : n) : '');
const cep = (c) => (/^\d{8}$/.test(c || '') ? c.slice(0, 5) + '-' + c.slice(5) : c || '');
const reais = (v) => { const n = Number(String(v || '').replace(/\./g, '').replace(',', '.')); return v && Number.isFinite(n) ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ') : ''; };
const simNao = (v) => (v === 'S' ? 'Sim' : v === 'N' ? 'Não' : '');
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const numeroCnpj = (e) => e[0] + e[1] + e[2];
export const nomeDe = ([e, m]) => e[4] || m[0] || cnpj(numeroCnpj(e));
export const ruaDe = ([e]) => [[e[13], e[14]].filter(Boolean).join(' '), e[15]].filter(Boolean).join(', ');
/* O que a lista mostra e o texto em que a busca procura (nome, CNPJ com e sem pontos, endereço, atividades, sócios, telefone e e-mail). */
export function resumo(item, codigos) {
  const [e, m, , s] = item, n = numeroCnpj(e), at = codigos.cnaes[e[11]] || '';
  return { item, id: n, cnpj: cnpj(n), nome: nomeDe(item), razao: m[0] || '', atividade: at, endereco: ruaDe(item), bairro: e[17], situacao: SITUACOES[e[5]] || e[5], ativa: e[5] === ATIVA,
    texto: semAcento(['', e[4], m[0], n, cnpj(n), ruaDe(item), e[16], e[17], e[18], cep(e[18]), e[11], cnae(e[11]), at, ...e[12].split(',').map((c) => codigos.cnaes[c.trim()] || ''),
      e[20], fone(e[19], e[20]), e[22], e[25], ...s.map((x) => x[1])].join(' ')) };
}
export const preparar = (base) => base.itens.map((i) => resumo(i, base.codigos)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
export function procurar(lista, busca, situacao = '') {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean).map((p) => (/^\d+$/.test(p) ? ' ' + p : p)); // número só no começo da palavra: "11" não acha todo CNAE 5611…
  return lista.filter((r) => (!situacao || (situacao === 'ativas' ? r.ativa : !r.ativa)) && palavras.every((p) => r.texto.includes(p)));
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
    ['Endereço e contato', [['Endereço', ruaDe([e])], ['Complemento', e[16]], ['Bairro', e[17]], ['CEP', cep(e[18])], ['Cidade no exterior', e[8]], ['País', cod('paises', e[9])],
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
