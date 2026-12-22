/* Leitura de arquivos no navegador (nada é enviado para fora): PDF (pdf.js), Word .docx, LibreOffice .odt, Word antigo .doc
   (só o texto, por aproximação), planilhas .xlsx e .ods (uma linha por linha da planilha, células separadas por " | "),
   Excel antigo .xls (aproximado), apresentações .pptx, .txt, .csv, .html e .rtf. Também classifica o documento por área e tipo a partir do texto.
   Funções sem tela: testadas em tests/arquivos.test.mjs. */

/* ---------------------------------------------------------------- ZIP (docx e odt são arquivos zip) */
async function inflar(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const r = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(r).arrayBuffer());
}
export async function lerZip(buf) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error('Arquivo zip inválido.');
  const n = v.getUint16(fim + 10, true); let p = v.getUint32(fim + 16, true);
  const arquivos = {};
  const dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true);
    const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const nome = dec.decode(b.subarray(p + 46, p + 46 + ln));
    arquivos[nome] = async () => {
      const ini = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      const dados = b.subarray(ini, ini + tam);
      return metodo === 0 ? dados : inflar(dados);
    };
    p += 46 + ln + le + lc;
  }
  return arquivos;
}
const texto = async (zip, nome) => (zip[nome] ? new TextDecoder().decode(await zip[nome]()) : '');

/* ---------------------------------------------------------------- XML → parágrafos */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ordm: 'º', ordf: 'ª', deg: '°', sect: '§', ndash: '–', mdash: '—',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', middot: '·', bull: '•',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  agrave: 'à', Agrave: 'À', acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', Uuml: 'Ü' };
const desc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m));

/* Página salva (.html): usa o charset da própria página e, se o texto não for UTF-8 válido, lê como Windows-1252
   (páginas antigas do governo, como as portarias do Ministério da Saúde). */
export function textoHtml(buf) {
  const b = new Uint8Array(buf);
  const cab = new TextDecoder('latin1').decode(b.slice(0, 4000));
  const cs = (cab.match(/charset=["']?([\w-]+)/i) || [])[1];
  if (cs && !/utf-?8/i.test(cs)) { try { return new TextDecoder(cs).decode(b); } catch { /* charset desconhecido */ } }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

/* Parágrafos do Word: [{ texto, alinhar }] e tabelas { tabela: [[célula, …], …] } na ordem do documento. */
export function paragrafosDocx(xml) {
  const corpo = xml.replace(/<w:(del|instrText)\b[\s\S]*?<\/w:\1>/g, '');
  const out = [];
  const re = /<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>|<w:p\b[^>]*\/>/g;
  const umP = (p) => {
    const t = (p.match(/<w:t\b[^>]*>[^<]*<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g) || [])
      .map((x) => (x.startsWith('<w:tab') ? ' ' : x.startsWith('<w:br') ? '\n' : desc(x.replace(/<[^>]+>/g, '')))).join('');
    const jc = (p.match(/<w:jc w:val="(\w+)"/) || [])[1];
    return { texto: limpar(t), alinhar: jc === 'right' || jc === 'end' ? 'direita' : jc === 'center' ? 'centro' : '' };
  };
  for (const m of corpo.match(re) || []) {
    if (m.startsWith('<w:tbl')) {
      const linhas = (m.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []).map((tr) => (tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [])
        .map((tc) => (tc.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []).map((p) => umP(p).texto.replace(/\n/g, ' ')).filter(Boolean).join(' ')));
      out.push({ tabela: linhas });
    } else out.push(...quebrar(umP(m)));
  }
  return out;
}
/* Quebras de linha dentro do parágrafo viram parágrafos separados. */
const limpar = (t) => t.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').trim();
const quebrar = (p) => (p.texto.includes('\n') ? p.texto.split('\n').map((texto) => ({ texto, alinhar: p.alinhar })) : [p]);
export function paragrafosOdt(xml) {
  const corpo = (xml.match(/<office:text\b[\s\S]*<\/office:text>/) || [xml])[0];
  const out = [];
  const umP = (p) => limpar(desc(p.replace(/<text:(s|tab)\b[^>]*\/>/g, ' ').replace(/<text:line-break\b[^>]*\/>/g, '\n').replace(/<text:note\b[\s\S]*?<\/text:note>/g, '').replace(/<[^>]+>/g, '')));
  const re = /<table:table\b[\s\S]*?<\/table:table>|<text:(p|h)\b[^>]*\/>|<text:(p|h)\b[\s\S]*?<\/text:\2>/g;
  for (const m of corpo.match(re) || []) {
    if (m.startsWith('<table:table')) {
      const linhas = (m.match(/<table:table-row\b[\s\S]*?<\/table:table-row>/g) || []).map((tr) => (tr.match(/<table:table-cell\b[\s\S]*?<\/table:table-cell>|<table:table-cell\b[^>]*\/>/g) || [])
        .map((tc) => (tc.match(/<text:p\b[\s\S]*?<\/text:p>/g) || []).map((x) => umP(x).replace(/\n/g, ' ')).filter(Boolean).join(' ')));
      out.push({ tabela: linhas });
    } else out.push(...quebrar({ texto: m.endsWith('/>') ? '' : umP(m), alinhar: '' }));
  }
  return out;
}

/* Planilha do Excel (.xlsx): cada linha da planilha vira uma linha de texto, com as células separadas por " | ".
   Antes de cada aba vem "### Nome da aba". */
export function textosCompartilhados(xml) {
  return (String(xml || '').match(/<si\b[\s\S]*?<\/si>/g) || []).map((si) => desc((si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[^<]*<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')));
}
export function linhasPlanilhaXlsx(xml, comp = []) {
  const out = [];
  for (const row of String(xml || '').match(/<row\b[\s\S]*?<\/row>/g) || []) {
    const cel = [];
    for (const c of row.match(/<c\b[^>]*\/>|<c\b[\s\S]*?<\/c>/g) || []) {
      const t = (c.match(/^<c\b[^>]*\bt="(\w+)"/) || [])[1];
      const v = (c.match(/<v>([^<]*)<\/v>/) || [])[1];
      let x = '';
      if (t === 's') x = comp[Number(v)] ?? '';
      else if (t === 'inlineStr') x = desc((c.match(/<t\b[^>]*>[^<]*<\/t>/g) || []).map((y) => y.replace(/<[^>]+>/g, '')).join(''));
      else if (v != null) x = desc(v);
      x = x.replace(/\s+/g, ' ').trim();
      if (x) cel.push(x);
    }
    if (cel.length) out.push(cel.join(' | '));
  }
  return out;
}
async function textoXlsx(zip) {
  const comp = textosCompartilhados(await texto(zip, 'xl/sharedStrings.xml'));
  const nomes = [...(await texto(zip, 'xl/workbook.xml')).matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => desc(m[1]));
  const abas = Object.keys(zip).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (let i = 0; i < abas.length; i++) {
    const ls = linhasPlanilhaXlsx(await texto(zip, abas[i]), comp);
    if (ls.length) out.push((abas.length > 1 ? '### ' + (nomes[i] || 'Aba ' + (i + 1)) + '\n' : '') + ls.join('\n'));
  }
  return out.join('\n');
}
/* Planilha do LibreOffice (.ods). */
export function linhasOds(xml) {
  const out = [];
  for (const tab of String(xml || '').match(/<table:table(?=[\s>])[\s\S]*?<\/table:table>/g) || []) {
    const nome = desc((tab.match(/^<table:table\b[^>]*table:name="([^"]*)"/) || [])[1] || '');
    const ls = [];
    for (const tr of tab.match(/<table:table-row\b[\s\S]*?<\/table:table-row>/g) || []) {
      const cel = (tr.match(/<table:table-cell\b[\s\S]*?<\/table:table-cell>/g) || [])
        .map((tc) => limpar(desc((tc.match(/<text:p\b[\s\S]*?<\/text:p>/g) || []).map((x) => x.replace(/<text:(s|tab)\b[^>]*\/>/g, ' ').replace(/<[^>]+>/g, '')).join(' '))).replace(/\n/g, ' '))
        .filter(Boolean);
      if (cel.length) ls.push(cel.join(' | '));
    }
    if (ls.length) out.push((nome ? '### ' + nome + '\n' : '') + ls.join('\n'));
  }
  return out.join('\n');
}
/* Apresentação do PowerPoint (.pptx): o texto de cada slide. */
async function textoPptx(zip) {
  const slides = Object.keys(zip).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const out = [];
  for (let i = 0; i < slides.length; i++) {
    const ps = ((await texto(zip, slides[i])).match(/<a:p\b[\s\S]*?<\/a:p>/g) || []).map((p) => desc((p.match(/<a:t>[^<]*<\/a:t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join('')).trim()).filter(Boolean);
    if (ps.length) out.push('### Slide ' + (i + 1) + '\n' + ps.join('\n'));
  }
  return out.join('\n');
}

/* Word antigo (.doc, formato binário): junta os trechos de texto legíveis. Aproximado, mas basta para ler e classificar. */
export function textoDoc(buf) {
  const b = new Uint8Array(buf);
  const letra = (c) => (c >= 32 && c < 127) || c >= 160 || c === 9;
  const cp = (c) => (c >= 128 && c < 160 ? '' : String.fromCharCode(c));
  // 1) texto em 16 bits (UTF-16)
  let u = '', run = '';
  for (let i = 0; i + 1 < b.length; i += 2) {
    const c = b[i] | (b[i + 1] << 8);
    if ((c >= 32 && c < 0xd800 && c !== 0xfffd) || c === 13 || c === 9) run += c === 13 ? '\n' : String.fromCharCode(c);
    else { if (run.replace(/\s/g, '').length >= 8 && /[a-zà-ú]{3}/i.test(run)) u += run + '\n'; run = ''; }
  }
  // 2) texto em 8 bits (Windows-1252)
  let a = ''; run = '';
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (letra(c) || c === 13) run += c === 13 ? '\n' : cp(c);
    else { if (run.replace(/\s/g, '').length >= 8 && /[a-zà-ú]{3}\s[a-zà-ú]/i.test(run)) a += run + '\n'; run = ''; }
  }
  const pontos = (s) => (s.match(/[a-zà-ú]{3,}/gi) || []).length - (s.match(/[^\x00-\u024f\s]/g) || []).length * 2;
  const melhor = pontos(u) > pontos(a) ? u : a;
  // Tira nomes de estilos e fontes que o Word guarda junto (ex.: "WW8Num1z0", "Absatz-Standardschriftart", "Times New Roman").
  const lixo = /^[^\p{L}]?(Root Entry|WW8?Num\w*|WW-?\S*|Absatz\S*|Normal|Default Paragraph Font|Times New Roman|Arial|Symbol|Liberation \w+|Wingdings|Calibri|Corpo do texto|Cita[cç][oõ]es|T[ií]tulo do documento|Subt[ií]tulo|Legenda|[ÍI]ndice|Lista|Cabe[cç]alho|Rodap[eé]|Conte[uú]do da tabela|T[ií]tulo da tabela|Caracteres de numera[cç][aã]o|Marcadores|Microsoft \w+.*|SummaryInformation|DocumentSummaryInformation|CompObj|1Table|0Table|Data|WordDocument|Heading \d|Mangal|OpenSymbol|StarSymbol|Tahoma|Lucida Sans\w*|DejaVu \w+|Andale Sans UI|MS Mincho|Courier New)\d*$/iu;
  return melhor.split('\n').map((l) => l.replace(/[\x00-\x08\x0b-\x1f]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1 && !lixo.test(l) && !/^\S+$/.test(l) || /\d/.test(l) && l.length > 3 && !lixo.test(l)).join('\n');
}

export function textoRtf(s) {
  return s.replace(/\\'([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\par[d]?\b/g, '\n').replace(/\{\\\*[^{}]*\}/g, '')
    .replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '').replace(/\n\s+/g, '\n').trim();
}

/* ---------------------------------------------------------------- PDF (pdf.js do jsDelivr, carregado só quando precisa) */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
let pdfjs = null;
export async function abrirPDF(arquivo) {
  pdfjs ??= import(PDFJS + 'pdf.min.mjs').then((lib) => {
    try {
      const src = URL.createObjectURL(new Blob([`import "${PDFJS}pdf.worker.min.mjs";`], { type: 'text/javascript' }));
      lib.GlobalWorkerOptions.workerPort = new Worker(src, { type: 'module' });
    } catch (e) { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; }
    return lib;
  });
  const lib = await pdfjs;
  return lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
}
export async function textoDoPDF(arquivo) {
  const doc = await abrirPDF(arquivo);
  const linhas = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      let r = rows.find((x) => Math.abs(x.y - y) < 2.5); if (!r) { r = { y, itens: [] }; rows.push(r); }
      r.itens.push({ x: it.transform[4], s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) linhas.push(r.itens.sort((a, b) => a.x - b.x).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim());
  }
  return linhas.join('\n');
}

export const extensao = (nome) => String(nome || '').split('.').pop().toLowerCase();

/* Arquivo → { texto, paragrafos (docx/odt), cabecalhoImagem }. Formatos sem texto (imagem, zip…) devolvem texto vazio. */
/* Tira caracteres que o banco não aceita (\u0000, metades de emoji soltas) e os de controle. */
export const limparTexto = (t) => String(t || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ' ').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
export async function lerArquivo(arquivo) {
  const r = await lerArquivoBruto(arquivo);
  return { ...r, texto: limparTexto(r.texto), paragrafos: r.paragrafos?.map((p) => (p.tabela ? { tabela: p.tabela.map((l) => l.map(limparTexto)) } : { ...p, texto: limparTexto(p.texto) })) };
}
async function lerArquivoBruto(arquivo) {
  const ext = extensao(arquivo.name);
  if (ext === 'pdf' || arquivo.type === 'application/pdf') return { texto: await textoDoPDF(arquivo) };
  if (ext === 'docx' || ext === 'odt') {
    const zip = await lerZip(await arquivo.arrayBuffer());
    let paragrafos, cabecalhoImagem = false;
    // O nome pode enganar (um .docx salvo pelo LibreOffice pode ser .odt por dentro): olha o conteúdo.
    if (zip['word/document.xml']) {
      paragrafos = paragrafosDocx(await texto(zip, 'word/document.xml'));
    } else {
      paragrafos = paragrafosOdt(await texto(zip, 'content.xml'));
    }
    // Tem imagem (logotipo do cabeçalho/rodapé)? Então o modelo começa com o cabeçalho da Secretaria de Saúde.
    cabecalhoImagem = Object.keys(zip).some((n) => /^(word\/media|Pictures)\/.+\.(png|jpe?g|gif|emf|wmf|svg)$/i.test(n));
    const t = paragrafos.map((p) => (p.tabela ? p.tabela.map((l) => l.join(' | ')).join('\n') : p.texto)).join('\n');
    return { texto: t, paragrafos, cabecalhoImagem };
  }
  if (['xlsx', 'xlsm', 'ods', 'pptx'].includes(ext)) {
    const zip = await lerZip(await arquivo.arrayBuffer());
    if (zip['xl/workbook.xml']) return { texto: await textoXlsx(zip) };
    if (zip['content.xml']) return { texto: linhasOds(await texto(zip, 'content.xml')) };
    if (zip['ppt/presentation.xml']) return { texto: await textoPptx(zip) };
    return { texto: '' };
  }
  if (ext === 'doc' || ext === 'xls') return { texto: textoDoc(await arquivo.arrayBuffer()) };
  if (ext === 'rtf') return { texto: textoRtf(await arquivo.text()) };
  if (['txt', 'csv', 'md'].includes(ext) || /^text\/plain/.test(arquivo.type)) return { texto: await arquivo.text() };
  if (['html', 'htm'].includes(ext)) return { texto: desc(textoHtml(await arquivo.arrayBuffer()).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ')) };
  return { texto: '' };
}

/* ---------------------------------------------------------------- classificação */
export const AREAS = ['Alimentos', 'Saúde', 'Saúde do Trabalhador', 'Interesse à Saúde', 'Habitação e Saneamento', 'Medicamentos e Produtos', 'Geral'];
export const TIPOS_DOC = ['Lei', 'Lei Complementar', 'Decreto', 'RDC', 'Resolução', 'Portaria', 'Instrução Normativa', 'Norma Regulamentadora', 'Nota Técnica', 'Resumo / colinha', 'Roteiro', 'Modelo', 'Outro'];
const semAc = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PALAVRAS = {
  'Alimentos': ['aliment', 'bebida', 'manipulador', 'cozinha', 'refeic', 'acougue', 'padaria', 'restaurante', 'boas praticas', 'pop', 'rotulagem', 'carne', 'lanche', 'fritura', 'buffet', 'bufe', 'congelad', 'industrializador'],
  'Saúde do Trabalhador': ['trabalhador', 'local de trabalho', 'locais de trabalho', 'empregador', 'ocupacional', 'vestiario', 'nr ', 'norma regulamentadora', 'ppra', 'pcmso', 'epi', 'jornada', 'conforto'],
  'Saúde': ['servico de saude', 'servicos de saude', 'hospital', 'clinica', 'consultorio', 'odontolog', 'laboratorio clinico', 'paciente', 'enfermagem', 'vacina', 'estabelecimento de saude', 'assistencia a saude'],
  'Interesse à Saúde': ['salao de beleza', 'estetica', 'tatuagem', 'academia', 'piscina', 'creche', 'escola', 'instituicao de longa permanencia', 'ilpi', 'hotel', 'lavanderia', 'cemiterio', 'funeraria', 'interesse a saude'],
  'Habitação e Saneamento': ['habitac', 'edificac', 'moradia', 'esgoto', 'agua potavel', 'abastecimento de agua', 'residuo', 'lixo', 'saneamento', 'fossa', 'terreno', 'pocos', 'poco ', 'animais', 'criacao de animais'],
  'Medicamentos e Produtos': ['medicament', 'farmacia', 'drogaria', 'cosmetic', 'saneante', 'correlato', 'produto para saude', 'insumo farmaceutico'],
  'Geral': ['penalidade', 'infracao', 'auto de intimacao', 'auto de infracao', 'processo administrativo', 'codigo sanitario', 'normas gerais de saude', 'fiscalizacao', 'alvara sanitario', 'interdicao'],
};

/* Acha o título do documento (ex.: "RESOLUÇÃO - RDC Nº 216, DE 15 DE SETEMBRO DE 2004"), o tipo e a área mais provável. */
export function classificar(textoDoc, nome = '') {
  const linhas = String(textoDoc || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 80);
  const reTit = /^(lei complementar|lei|decreto[- ]lei|decreto|resolu[cç][aã]o|rdc|portaria|instru[cç][aã]o normativa|nr[ -]?\d+|norma regulamentadora|nota t[eé]cnica|t[ií]tulo:)\b/i;
  let titulo = '';
  for (const l of linhas) if (reTit.test(l) && /\d/.test(l) && l.length < 220) { titulo = l.replace(/^t[ií]tulo:\s*/i, ''); break; }
  if (!titulo) titulo = String(nome).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const base = semAc(titulo + ' ' + nome), pn = semAc(nome);
  let tipo = 'Outro';
  if (/colinha|resumo|enquadramento|roteiro|checklist|modelo|formulario/.test(pn)) {
    tipo = /roteiro|checklist/.test(pn) ? 'Roteiro' : /modelo|formulario/.test(pn) ? 'Modelo' : 'Resumo / colinha';
    titulo = String(nome).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  } else if (/\blei complementar\b/.test(base)) tipo = 'Lei Complementar';
  else if (/\br ?dc\b|resolucao de diretoria colegiada/.test(base)) tipo = 'RDC';
  else if (/\bnr[ -]?\d+|norma regulamentadora/.test(base)) tipo = 'Norma Regulamentadora';
  else if (/\bdecreto\b/.test(base)) tipo = 'Decreto';
  else if (/\blei\b/.test(base)) tipo = 'Lei';
  else if (/\bportaria\b/.test(base)) tipo = 'Portaria';
  else if (/instrucao normativa/.test(base)) tipo = 'Instrução Normativa';
  else if (/\bresolucao\b/.test(base)) tipo = 'Resolução';
  else if (/nota tecnica/.test(base)) tipo = 'Nota Técnica';
  else if (/colinha|resumo|enquadramento/.test(base)) tipo = 'Resumo / colinha';
  else if (/roteiro|checklist|lista de verificacao/.test(base)) tipo = 'Roteiro';
  else if (/modelo|formulario|requerimento/.test(base)) tipo = 'Modelo';
  // Área: conta as palavras no começo do texto (título e ementa valem mais).
  const cabeca = semAc(linhas.slice(0, 25).join(' ') + ' ' + nome), tudo = semAc(String(textoDoc || '').slice(0, 60000));
  let area = 'Geral', melhor = 0;
  for (const [a, ps] of Object.entries(PALAVRAS)) {
    let pts = 0;
    for (const p of ps) { pts += (cabeca.split(p).length - 1) * 6; pts += Math.min(tudo.split(p).length - 1, 25); }
    if (a === 'Geral') pts *= /codigo sanitario|normas gerais de saude|estabelece penalidades/.test(cabeca) ? 3 : 0.7; // "Geral" só ganha quando nada mais se destaca
    if (pts > melhor) { melhor = pts; area = a; }
  }
  return { titulo: titulo.slice(0, 200), tipo, area };
}
export const ehNorma = (tipo) => ['Lei', 'Lei Complementar', 'Decreto', 'RDC', 'Resolução', 'Portaria', 'Instrução Normativa', 'Norma Regulamentadora', 'Nota Técnica'].includes(tipo);
