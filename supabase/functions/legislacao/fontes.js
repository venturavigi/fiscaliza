/* Leitores das fontes oficiais usadas pela coleta. Só transformam o que a fonte devolve em listas simples;
   quem baixa e grava é o index.ts. Funções puras, testadas em tests/vigilancia.test.mjs.
   - Senado (Dados Abertos): lista JSON de leis e decretos federais do ano, com ementa.
   - ALESC (leis.alesc.sc.gov.br): exportação CSV da pesquisa, ordenada pelas mais recentes.
   - Anvisa (anvisalegis.datalegis.net): página "Extrato DOU Anvisa" com os atos do dia.
   - Diário Oficial de SC (portal.doe.sea.sc.gov.br): busca de publicações (JSON) e lista de edições (JSON). */
import { decodificar, htmlParaLinhas } from './legis-texto.js';

export const DOE = 'https://portal.doe.sea.sc.gov.br';

/* "15/12/2026" → "2026-12-15". */
export function dataBR(s) {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/* ---------- Senado ---------- */
const SENADO_TIPO = { 'LEI-n': 'Lei', 'LCP-n': 'Lei Complementar', 'DEC-n': 'Decreto', 'MPV-n': 'Medida Provisória', 'DLG-n': 'Decreto Legislativo' };
const URN_TIPO = { Lei: 'lei', 'Lei Complementar': 'lei.complementar', Decreto: 'decreto', 'Medida Provisória': 'medida.provisoria', 'Decreto Legislativo': 'decreto.legislativo' };

/* Endereço do texto no Planalto (padrão das leis e decretos desde 2007). */
export function enderecoPlanalto(tipo, numero, ano) {
  if (!numero || !ano || ano < 2007) return null;
  const ini = 2007 + Math.floor((ano - 2007) / 4) * 4; // mandatos: 2007-2010, ..., 2023-2026, 2027-2030
  const pasta = { Lei: ['lei', 'L'], 'Lei Complementar': ['lei', 'Lcp'], Decreto: ['decreto', 'D'] }[tipo];
  if (!pasta) return null;
  const n = String(numero).replace(/\D/g, '');
  if (tipo === 'Lei Complementar') return `https://www.planalto.gov.br/ccivil_03/leis/lcp/Lcp${n}.htm`;
  return `https://www.planalto.gov.br/ccivil_03/_ato${ini}-${ini + 3}/${ano}/${pasta[0]}/${pasta[1]}${n}.htm`;
}

/* JSON de /dadosabertos/legislacao/lista → [{ tipo, numero, ano, data, ementa, url, planalto }]. */
export function lerSenado(json) {
  let docs = json?.ListaDocumento?.documentos?.documento || [];
  if (!Array.isArray(docs)) docs = [docs];
  return docs.map((d) => {
    const tipo = SENADO_TIPO[d.tipo] || d.descricao || 'Lei';
    const data = dataBR(d.dataassinatura);
    const ano = Number(d.anoassinatura) || (data ? Number(data.slice(0, 4)) : null);
    const numero = String(d.numero || '').replace(/^0+/, '');
    const urn = URN_TIPO[tipo] && data && numero ? `urn:lex:br:federal:${URN_TIPO[tipo]}:${data};${numero}` : null;
    return {
      tipo, numero, ano, data, ementa: String(d.ementa || '').trim(),
      url: urn ? 'https://normas.leg.br/?urn=' + urn : `https://legis.senado.leg.br/dadosabertos/legislacao/${d.id}`,
      planalto: enderecoPlanalto(tipo, numero, ano),
    };
  }).filter((x) => x.numero);
}

/* ---------- ALESC (CSV separado por ponto e vírgula, com aspas) ---------- */
export function lerCSV(texto, sep = ';') {
  const linhas = []; let campo = '', linha = [], aspas = false;
  const t = String(texto || '').replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

/* CSV da ALESC → [{ tipo, numero, ano, data, ementa, url }], na ordem do arquivo. */
export function lerAlesc(csv) {
  const [cab, ...resto] = lerCSV(csv);
  if (!cab) return [];
  const col = (nome) => cab.findIndex((c) => c.trim().toLowerCase().startsWith(nome));
  const iNome = col('lei'), iTipo = col('tipo'), iData = col('data'), iEmenta = col('ementa'), iUrl = col('url');
  return resto.filter((l) => l[iUrl]?.startsWith('http')).map((l) => {
    const nome = l[iNome] || '', data = dataBR(l[iData]);
    const numero = ((nome.match(/n[º°o.]*\s*([\d.]+)/i) || [])[1] || '').replace(/\./g, '');
    return { tipo: (l[iTipo] || 'Lei').trim(), numero, ano: data ? Number(data.slice(0, 4)) : null, data, ementa: (l[iEmenta] || '').replace(/\s+/g, ' ').trim(), url: l[iUrl].trim(), nome: nome.trim() };
  });
}

/* ---------- Anvisa: Extrato DOU ---------- */
const ANVISA_TIPOS = /Resolu[çc][ãa]o da Diretoria Colegiada|\bRDC\b|Instru[çc][ãa]o Normativa|\bIN\b|Portaria/i;
export function lerAnvisa(htmlTxt, base = 'https://anvisalegis.datalegis.net/') {
  const out = []; const vistos = new Set();
  const re = /<a\b[^>]*href\s*=\s*["']([^"']*detalharAtosArvore[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(htmlTxt))) {
    const url = new URL(decodificar(m[1]), base).toString();
    if (vistos.has(url)) continue; vistos.add(url);
    const texto = htmlParaLinhas(m[2]).join(' ').replace(/\s+/g, ' ').trim()
      .replace(/^(VIGENTE|REVOGAD[OA]|RETIFICADORES|ALTERADOR(ES)?)\s*/i, '');
    const t = texto.match(/^(.*?)\s*n[º°o]\s*([\d.]+)\s*,\s*de\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*(.*)$/i);
    if (!t) continue;
    const tipoLongo = t[1].replace(/\s*-\s*/g, ' - ').trim();
    if (!ANVISA_TIPOS.test(tipoLongo)) continue; // "Resolução - RE" (registros, autorizações) fica de fora
    const tipo = /Diretoria Colegiada|RDC/i.test(tipoLongo) ? 'RDC' : /Instru/i.test(tipoLongo) ? 'Instrução Normativa' : 'Portaria';
    const data = dataBR(t[3]);
    out.push({ tipo, numero: t[2].replace(/\./g, ''), ano: data ? Number(data.slice(0, 4)) : null, data, ementa: t[4].trim(), url });
  }
  return out;
}

/* ---------- Diário Oficial de SC ---------- */
/* Corpo da busca de publicações (mesmo formato que o portal usa). */
export const doeBusca = (termo, de, ate, from = 0, size = 50) => ({
  busca: termo, dtIni: de, dtFim: ate, tipoBusca: 2, pagination: { from, size }, resumo: false, aCdAssunto: [], aCdCategoria: [],
});

/* Resposta de /apis/busca-materia → linhas da tabela doe_publicacoes (sem o texto completo). */
export function lerDoe(json, termo) {
  return (json?.materias || []).filter((m) => m && m.id && !m.cancelada).map((m) => ({
    id: Number(m.id), cd_jornal: Number(m.cdJornal) || null, edicao: String(m.nrJornal || ''), data: String(m.publicacao || '').slice(0, 10),
    categoria: String(m.categoria || ''), assunto: String(m.assunto || ''), resumo: String(m.resumo || '').replace(/[ \t]+/g, ' ').trim().slice(0, 20000),
    preview_url: m.preview && String(m.preview).startsWith(DOE + '/') ? m.preview : null,
    extrato_url: `${DOE}/#/portal/edicao/${m.cdJornal}/materia/${m.id}`,
    termos: termo ? [termo] : [],
  }));
}

/* Lista de edições (/apis/jornal/) → { cdJornal: endereço do PDF }. */
export function pdfsDoe(json) {
  const out = {};
  for (const j of json?.records?.data || []) if (j.cdJornal && j.dsArquivo) out[j.cdJornal] = DOE + '/repositorio' + j.dsArquivo;
  return out;
}

/* HTML da publicação (…_final.html) → texto com parágrafos. */
export function textoDoe(htmlTxt) {
  const corpo = String(htmlTxt || '').replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '');
  return htmlParaLinhas(corpo).join('\n').slice(0, 200000);
}

/* Ruas de Indaial devolvidas pelo Overpass (OpenStreetMap): nomes sem repetição, em ordem alfabética. */
export function ruasOverpass(j) {
  const vistos = new Map();
  for (const el of j.elements || []) {
    const nome = String(el.tags?.name || '').replace(/\s+/g, ' ').trim();
    if (nome.length < 2 || nome.length > 160) continue;
    const chave = nome.toLowerCase();
    if (!vistos.has(chave)) vistos.set(chave, { logradouro: nome, bairro: String(el.tags?.['addr:suburb'] || '').slice(0, 80), cidade: 'Indaial' });
  }
  return [...vistos.values()].sort((a, b) => a.logradouro.localeCompare(b.logradouro, 'pt-BR'));
}
