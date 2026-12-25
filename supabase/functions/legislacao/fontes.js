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
  const t = String(texto || '').replace(/^\uFEFF/, '');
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

/* ---------- Diário Oficial dos Municípios de SC (DOM/SC) ---------- */
export const DOM = 'https://diariomunicipal.sc.gov.br';
export const DOM_TEXTO = 'https://static.dom.sc.gov.br';
export const DOM_INDAIAL = 118; // código da entidade "Prefeitura Municipal de Indaial" no DOM/SC

/* Endereço do RSS da pesquisa (10 publicações por página, das mais novas para as mais antigas). */
export const domRss = (pagina = 1, entidade = DOM_INDAIAL) =>
  `${DOM}/?r=site/portal&q=cod_entidade%3A${entidade}&id=&categoria=&dataInicial=&dataFinal=&excluiTermos=&codigoEntidade=${entidade}&view=rss` +
  (pagina > 1 ? `&AtoASolrDocument_page=${pagina}` : '');
/* Página pública do ato e texto extraído (HTML) do ato. */
export const domAtoUrl = (id) => `${DOM}/atos/${id}`;
export const domTextoUrl = (id) => `${DOM_TEXTO}/?r=ato/getHtml&id=${id}`;

const MESES_RSS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const tag = (item, nome) => {
  const m = item.match(new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`, 'i'));
  return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim() : '';
};
const limpo = (s) => decodificar(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/[ \t\r\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();

/* RSS da pesquisa do DOM/SC → linhas da tabela dom_publicacoes (sem o texto completo). */
export function lerDomRss(xml) {
  const out = []; const vistos = new Set();
  for (const m of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const it = m[1];
    const id = Number((tag(it, 'link').match(/id:(\d+)/) || tag(it, 'guid').match(/id:(\d+)/) || [])[1]);
    if (!id || vistos.has(id)) continue; vistos.add(id);
    const d = tag(it, 'pubDate').match(/(\d{1,2}) (\w{3}) (\d{4})/);
    if (!d || !MESES_RSS[d[2]]) continue;
    const enc = it.match(/<enclosure\b[^>]*\burl="([^"]+)"/i);
    const pdf = enc ? decodificar(enc[1]) : null;
    const autor = limpo(tag(it, 'author')).replace(/<@>|"/g, '').trim();
    out.push({
      id, titulo: limpo(tag(it, 'title')).slice(0, 500), categoria: limpo(tag(it, 'category')).slice(0, 200),
      entidade: (autor.split(' - ').slice(1).join(' - ') || autor).slice(0, 200),
      data: `${d[3]}-${MESES_RSS[d[2]]}-${d[1].padStart(2, '0')}`,
      resumo: limpo(tag(it, 'description')).slice(0, 20000),
      pdf_url: pdf && /^https:\/\/(www\.)?diariomunicipal\.sc\.gov\.br\//.test(pdf) ? pdf : null,
    });
  }
  return out;
}

/* Texto extraído do ato (?r=ato/getHtml) → texto com parágrafos. */
export function textoDom(htmlTxt) {
  const corpo = String(htmlTxt || '').replace(/<head\b[\s\S]*?<\/head>/i, '').replace(/<\/?(html|body)\b[^>]*>/gi, '');
  return htmlParaLinhas(corpo).join('\n').slice(0, 200000);
}

/* Palavras dos alertas que aparecem no texto (sem acento e sem diferença de maiúsculas). */
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function termosAchados(texto, termos) {
  const t = semAcento(texto).replace(/\s+/g, ' ');
  return [...new Set(termos.filter((x) => x && x.trim().length >= 3 && t.includes(semAcento(x.trim()).replace(/\s+/g, ' '))))];
}

/* Pesquisa por entidade num dia (a mesma página do "Município de Indaial" no site, ?r=pesquisa/municipio&id=170):
   10 publicações por página, com o tipo (categoria) e o começo do texto. */
export const DOM_MUNICIPIO_INDAIAL = 170;
export const domEntidadeUrl = (entidade, data, pagina = 1) =>
  `${DOM}/?r=pesquisa/entidade&id=${entidade}&data=${data}` + (pagina > 1 ? `&AtoASolrDocument_page=${pagina}` : '');
const domOficial = (u) => /^https:\/\/(www\.)?diariomunicipal\.sc\.gov\.br\//.test(u);
export function lerDomEntidade(htmlTxt) {
  const s = String(htmlTxt || '');
  const tot = s.match(/Fo(?:ram|i) encontrad[ao]s? (\d+) publica/);
  const itens = []; const vistos = new Set();
  const partes = s.split(/<h4><a href="\/atos\//).slice(1);
  for (const p of partes) {
    const id = Number((p.match(/^(\d+)"/) || [])[1]);
    if (!id || vistos.has(id)) continue; vistos.add(id);
    const titulo = limpo((p.match(/^\d+">([\s\S]*?)<\/a>/) || [])[1]);
    const meta = limpo((p.match(/<span class="quiet">([\s\S]*?)<br\s*\/?>\s*<\/span>/) || [])[1]);
    const d = meta.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!d) continue;
    const campos = meta.split(' - ').slice(2).map((x) => x.trim());
    if (/^Autopublica/i.test(campos[0] || '')) campos.shift();
    let orig = decodificar((p.match(/<a href="([^"]+)">\[Abrir\/Salvar Original\]/) || [])[1] || '');
    if (orig.startsWith('/')) orig = DOM + orig;
    const corpo = (p.match(/<p>([\s\S]*?)(?:<p\/>|<\/p>|$)/) || [])[1] || '';
    itens.push({
      id, titulo: titulo.slice(0, 500), categoria: (campos[0] || 'Outras publicações').slice(0, 200),
      entidade: campos.slice(1).join(' - ').slice(0, 200), data: `${d[3]}-${d[2]}-${d[1]}`,
      resumo: limpo(corpo).slice(0, 20000), original_url: orig && domOficial(orig) ? orig : null,
    });
  }
  return { total: tot ? Number(tot[1]) : itens.length, itens };
}

/* Texto dos arquivos originais dos atos (Word .docx, LibreOffice .odt, Word antigo .doc). */
const xmlTexto = (s) => decodificar(s.replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ');
export function textoXmlWord(xml) {
  return String(xml || '').replace(/<w:tab\/>/g, ' ').replace(/<w:br\/>/g, '\n').split(/<\/w:p>/)
    .map(xmlTexto).map((l) => l.trim()).filter(Boolean).join('\n');
}
export function textoXmlOdt(xml) {
  const corpo = String(xml || '').replace(/^[\s\S]*?<office:body>/, '');
  return corpo.replace(/<text:tab\/>/g, ' ').replace(/<text:line-break\/>/g, '\n').replace(/<text:s(?: text:c="\d+")?\/>/g, ' ')
    .split(/<\/text:(?:p|h)>/).map(xmlTexto).map((l) => l.trim()).filter(Boolean).join('\n');
}
/* Word antigo (.doc): sem ler a estrutura do arquivo, guarda os trechos que parecem texto em português. */
function trechosDoc(texto) {
  const out = [];
  for (const t of texto.split(/[^\t\n\r -~\u00a0-\u00fe\u2013\u2014\u2018\u2019\u201c\u201d\u2022]+/)) {
    const l = t.replace(/\r/g, '\n');
    if (l.trim().length < 20 || !/[a-zà-ú]{3,} [a-zà-ú]{2,} [a-zà-ú]{2,}/i.test(l)) continue;
    const comuns = (l.match(/[A-Za-zÀ-ú0-9\s.,;:()ºª°§/"“”'‘’%$*–—-]/g) || []).length;
    if (comuns / l.length >= 0.93) out.push(l);
  }
  return out.join('\n');
}
export function textoDoc(bytes) {
  const a = trechosDoc(new TextDecoder('utf-16le').decode(bytes));
  const b = trechosDoc(new TextDecoder('windows-1252').decode(bytes));
  return (a.length > b.length ? a : b).split('\n').filter((l) => !/Microsoft|Times New Roman|^Normal$/.test(l)).join('\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* RTF (as portarias do RH vêm como .doc, mas por dentro são RTF): só o texto, sem fontes, estilos, cores nem imagens. */
const RTF_PULA = new Set(['fonttbl', 'colortbl', 'stylesheet', 'listtable', 'listoverridetable', 'info', 'pict', 'object', 'themedata', 'datastore', 'generator', 'fldinst', 'rsidtbl', 'xmlnstbl', 'latentstyles', 'pgdsctbl', 'nonshppict']);
const RTF_QUEBRA = new Set(['par', 'line', 'row', 'sect', 'page']);
const RTF_SINAL = { tab: ' ', cell: ' ', emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•' };
export function textoRtf(bytes) {
  const latim = new TextDecoder('windows-1252');
  const s = latim.decode(bytes);
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
  let out = '', g = { pula: false, uc: 1 }, falta = 0, m; const pilha = [];
  const poe = (t) => { if (falta > 0) { const n = Math.min(falta, t.length); falta -= n; t = t.slice(n); } if (!g.pula) out += t; };
  while ((m = re.exec(s))) {
    const [, cmd, num, hex, simb, chave, texto] = m;
    if (chave === '{') { pilha.push(g); g = { ...g }; falta = 0; }
    else if (chave === '}') { g = pilha.pop() || g; falta = 0; }
    else if (cmd === 'bin') re.lastIndex += Math.max(0, Number(num) || 0);
    else if (cmd === 'uc') g.uc = Number(num) || 0;
    else if (cmd === 'u') { if (!g.pula) out += String.fromCharCode((Number(num) + 65536) % 65536); falta = g.uc; } // depois vêm g.uc letras para programas antigos
    else if (RTF_PULA.has(cmd)) g.pula = true;
    else if (RTF_QUEBRA.has(cmd)) { if (!g.pula) out += '\n'; }
    else if (RTF_SINAL[cmd]) { if (!g.pula) out += RTF_SINAL[cmd]; }
    else if (hex) poe(latim.decode(new Uint8Array([parseInt(hex, 16)])));
    else if (simb === '*') g.pula = true;
    else if (simb === '~') poe(' ');
    else if (simb === '_') poe('-');
    else if (simb && '\\{}'.includes(simb)) poe(simb);
    else if (texto) poe(texto);
  }
  return out.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}
/* Arquivo de texto puro (os editais de trânsito do DETRAN vêm em .txt). Volta '' se não for texto. */
export function textoPuro(bytes) {
  if (bytes.slice(0, 4000).some((b) => b < 9 || (b > 13 && b < 32 && b !== 27))) return '';
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { t = new TextDecoder('windows-1252').decode(bytes); }
  if (/^\s*<(!doctype|html|\?xml)/i.test(t)) return '';
  return t.replace(/\r\n?|\f/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
/* Linhas tiradas do PDF (pdf.js): junta a linha que continua a frase de cima. */
export function textoLinhasPdf(paginas) {
  const linhas = paginas.join('\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = [];
  for (const l of linhas) {
    const ant = out[out.length - 1];
    if (ant && /^[a-zà-ú(]/.test(l) && !/[.:;!?]$/.test(ant)) out[out.length - 1] = ant + ' ' + l;
    else out.push(l);
  }
  return out.join('\n');
}

/* ---------------------------------------------------------------- vigência */
/* Endereços do texto oficial no Planalto onde dá para conferir se a lei ou o decreto federal está em vigor. */
export function enderecosVigencia(n) {
  const out = [];
  if (n.url && /planalto\.gov\.br/i.test(n.url)) out.push(n.url);
  const num = String(n.numero || '').replace(/\D/g, '');
  if (n.esfera !== 'federal' || !num) return out;
  const ano = Number(n.ano) || 0;
  const P = 'https://www.planalto.gov.br/ccivil_03/';
  if (n.tipo === 'Lei Complementar') out.push(`${P}leis/lcp/lcp${num}.htm`, `${P}leis/lcp/Lcp${num}.htm`);
  if (n.tipo === 'Decreto-Lei') out.push(`${P}decreto-lei/del${num.padStart(4, '0')}.htm`, `${P}decreto-lei/Del${num.padStart(4, '0')}.htm`);
  if (n.tipo === 'Lei' || n.tipo === 'Decreto') {
    const p = enderecoPlanalto(n.tipo, n.numero, ano);
    if (p) out.push(p);
    const [pasta, ini] = n.tipo === 'Lei' ? ['leis', 'l'] : ['decreto', 'd'];
    if (ano && ano < 2000) out.push(`${P}${pasta}/${ini}${num}.htm`, `${P}${pasta}/${ini}${num}compilado.htm`);
    else if (ano >= 2000 && ano < 2007) out.push(`${P}${pasta}/${ano}/${ini}${num}.htm`, `${P}${pasta}/${ano}/${ini.toUpperCase()}${num}.htm`);
    else if (!ano) out.push(`${P}${pasta}/${ini}${num}.htm`);
  }
  return [...new Set(out)];
}

const TIPO_CITADO = {
  RDC: '(?:rdc|resolucao(?: da diretoria colegiada)?(?:\\s*-?\\s*rdc)?)', Resolução: '(?:resolucao(?:\\s*-?\\s*(?:re|rdc))?|re)', Lei: 'lei(?! complementar)',
  'Lei Complementar': 'lei complementar', Decreto: 'decreto(?:\\s*estadual|\\s*federal|\\s*municipal)?(?!-lei)', 'Decreto-Lei': 'decreto-lei', Portaria: 'portaria(?:\\s*[a-z/]{2,12})?',
  'Instrução Normativa': '(?:instrucao normativa|in)', 'Norma Regulamentadora': '(?:nr|norma regulamentadora)',
};
/* O texto de um dispositivo revoga a norma n? 'total' (a norma toda), 'parcial' (artigos dela) ou null.
   Só vale a forma ativa ("revoga", "fica revogada", "revogam-se"); "(Revogado pela …)" fala do próprio dispositivo. */
export function revogacaoCitada(texto, n) {
  const t = semAcento(String(texto || '').replace(/~~/g, '')).replace(/\s+/g, ' ');
  if (!/revog/.test(t)) return null;
  const num = String(n.numero || '').replace(/\D/g, '').replace(/^0+/, '');
  if (!num) return null;
  const tipo = TIPO_CITADO[n.tipo] || semAcento(n.tipo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(revoga(?:m|-se)?\\b|revogam-se|ficam?\\s+revogad[oa]s?)([^]{0,400}?)\\b${tipo}\\s*(?:n[o.º°]*\\s*)?0*${num.split('').join('\\.?')}(?![\\d])([^]{0,60})`, 'g');
  let m, achou = null;
  while ((m = re.exec(t))) {
    const antes = m[2], depois = m[3];
    if (/\brevogad[oa]s?\s+pel[oa]/.test(antes)) continue;
    const ano = depois.match(/^[^;.]{0,40}?\b(19\d{2}|20\d{2})\b/);
    if (ano && n.ano && Number(ano[1]) !== Number(n.ano)) continue;
    const parcial = /(^|[^a-z])(arts?|artigos?|incisos?|paragrafos?|alineas?|itens?|anexos?|dispositivos?|capitulos?)([^a-z]|$)|§/.test(antes.split(';').pop() || '');
    if (!parcial) return 'total';
    achou = 'parcial';
  }
  return achou;
}
