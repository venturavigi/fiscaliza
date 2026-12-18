/* Leitura do texto de uma norma: transforma a página (HTML do Planalto, por exemplo), um texto colado ou o texto
   de um PDF em partes (títulos, capítulos, seções, artigos, itens de anexo), marca o que está revogado (riscado)
   e acha as alterações citadas no próprio texto ("Redação dada pela Lei nº ...", "Revogado pelo Decreto nº ...").
   Mesmo arquivo usado na função do servidor (supabase/functions/legislacao/legis-texto.js): mantenha os dois iguais. */

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', deg: '°', sect: '§', ndash: '–', mdash: '—',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', middot: '·', bull: '•',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  agrave: 'à', Agrave: 'À', acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', Uuml: 'Ü' };
export function decodificar(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
}

/* HTML → linhas de texto. O que está dentro de <strike>, <s> ou <del> fica entre ~~ e ~~. */
export function htmlParaLinhas(h) {
  let s = String(h || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|head|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
  s = s.replace(/<(strike|s|del)\b[^>]*>/gi, '\u0001').replace(/<\/(strike|s|del)\s*>/gi, '\u0002');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(p|div|h[1-6]|li|tr|table|blockquote|center|section|article)\b[^>]*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = decodificar(s).replace(/\u00a0/g, ' ');
  const linhas = [];
  let dentro = 0; // o riscado pode atravessar várias linhas
  for (const bruta of s.split('\n')) {
    let out = dentro > 0 ? '~~' : '';
    for (const c of bruta) {
      if (c === '\u0001') { if (dentro++ === 0) out += '~~'; }
      else if (c === '\u0002') { if (dentro > 0 && --dentro === 0) out += '~~'; }
      else out += c;
    }
    if (dentro > 0) out += '~~';
    const l = out.replace(/[ \t\r\f\v]+/g, ' ').replace(/~~(\s*)~~/g, '$1').trim();
    if (l && l.replace(/~/g, '').trim()) linhas.push(l);
  }
  return linhas;
}

/* Texto simples (colado ou de PDF) → linhas. */
export function textoParaLinhas(t) {
  return String(t || '').replace(/\r/g, '').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
}

const semRisco = (l) => l.replace(/~~/g, '');
const RE = {
  titulo: /^T[ÍI]TULO\s+[IVXLCDM]+\b/i,
  capitulo: /^CAP[ÍI]TULO\s+[IVXLCDM]+\b|^CAP[ÍI]TULO\s+(ÚNICO|UNICO)\b/i,
  secao: /^(SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\s+([IVXLCDM]+|ÚNICA|UNICA)\b/i,
  anexo: /^ANEXO\b/i,
  artigo: /^Art\.?\s*(\d+[º°o]?(?:-[A-Z])?)/i,
  item: /^(\d{1,3}(?:\.\d{1,3}){1,5})\.?\s+\S/,
};
const MAIUSC = (l) => l.length < 160 && l === l.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(l);

/* Linhas → dispositivos { ordem, tipo, rotulo, texto, revogado }. */
export function dividirDispositivos(linhas) {
  const out = [];
  let atual = { tipo: 'preambulo', rotulo: '', linhas: [] };
  const fecha = () => {
    if (!atual.linhas.length && atual.tipo === 'preambulo') return;
    const texto = atual.linhas.join('\n');
    const limpo = texto.replace(/\([^)]*\)/g, '').replace(/^\s*(~~)?\s*Art\.?\s*\S+\s*/i, '').trim();
    const riscado = texto.replace(/~~[\s\S]*?~~/g, '').replace(/\([^)]*\)/g, '').replace(/[\s.,;:–-]/g, '');
    const revogado = atual.tipo === 'artigo' && (riscado.length === 0 || /^\(?\s*(~~)?\s*Revogad[oa]/i.test(limpo) || /^\(\s*Revogad[oa]/i.test(texto.replace(/^\s*(~~)?\s*Art\.?\s*\S+\s*/i, '').trim()));
    out.push({ ordem: out.length + 1, tipo: atual.tipo, rotulo: atual.rotulo.slice(0, 120), texto, revogado });
  };
  for (const l of linhas) {
    const s = semRisco(l).trim();
    let m;
    const novo = (tipo, rotulo) => { fecha(); atual = { tipo, rotulo, linhas: [l] }; };
    if (RE.titulo.test(s)) novo('titulo', s.slice(0, 120));
    else if (RE.capitulo.test(s)) novo('capitulo', s.slice(0, 120));
    else if (RE.secao.test(s)) novo('secao', s.slice(0, 120));
    else if (RE.anexo.test(s) && s.length < 160) novo('anexo', s.slice(0, 120));
    else if ((m = s.match(RE.artigo))) novo('artigo', 'Art. ' + m[1].replace(/[°o]$/, 'º'));
    else if ((m = s.match(RE.item)) && atual.tipo !== 'preambulo') novo('artigo', 'Item ' + m[1]);
    else if (['titulo', 'capitulo', 'secao'].includes(atual.tipo) && atual.linhas.length < 3 && MAIUSC(s)) atual.linhas.push(l); // nome do capítulo
    else if (['titulo', 'capitulo', 'secao', 'anexo'].includes(atual.tipo) && atual.linhas.length >= 1 && !MAIUSC(s)) {
      fecha(); atual = { tipo: 'texto', rotulo: '', linhas: [l] };
    } else atual.linhas.push(l);
  }
  fecha();
  return out;
}

const MESES = { janeiro: 1, fevereiro: 2, marco: 3, março: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 };
const TIPOS = [
  ['Lei Complementar', /^LEI\s+COMPLEMENTAR/i], ['Decreto-Lei', /^DECRETO[-\s]LEI/i], ['Lei', /^LEI\b/i], ['Decreto', /^DECRETO\b/i],
  ['RDC', /^(RDC|RESOLU[ÇC][ÃA]O\s*-\s*RDC|RESOLU[ÇC][ÃA]O\s+DA\s+DIRETORIA\s+COLEGIADA)/i], ['Resolução', /^RESOLU[ÇC][ÃA]O\b/i],
  ['Instrução Normativa', /^INSTRU[ÇC][ÃA]O\s+NORMATIVA/i], ['Portaria', /^PORTARIA\b/i], ['Medida Provisória', /^MEDIDA\s+PROVIS/i],
];
const VERBOS = /^(Disp[õo]e|Institui|Altera|Aprova|Estabelece|Regulamenta|Define|Cria|Fixa|Determina|Proíbe|Proibe|Autoriza|Atualiza|Revoga|Inclui|Acrescenta)\b/i;

/* Tipo, número, data, ementa e se a norma inteira foi revogada. */
export function metadados(linhas) {
  const r = { tipo: '', numero: '', ano: null, data: null, ementa: '', revogada: false };
  let iTitulo = -1;
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const s = semRisco(linhas[i]).trim();
    const t = TIPOS.find(([, re]) => re.test(s));
    if (!t) continue;
    const m = s.match(/N[º°o]?\.?\s*(\d[\d.]*(?:[-/][\dA-Z]+)?)/i);
    if (!m) continue;
    r.tipo = t[0]; r.numero = m[1].replace(/\.$/, ''); iTitulo = i;
    const d = s.match(/DE\s+(\d{1,2})\s*[º°o]?\s+DE\s+([A-ZÇa-zç]+)\s+DE\s+(\d{4})/i);
    if (d) {
      const mes = MESES[d[2].toLowerCase()];
      r.ano = Number(d[3]);
      if (mes) r.data = `${d[3]}-${String(mes).padStart(2, '0')}-${String(d[1]).padStart(2, '0')}`;
    } else { const a = s.match(/(?:DE|\/)\s*(\d{4})\b/); if (a) r.ano = Number(a[1]); }
    break;
  }
  const ini = iTitulo + 1;
  for (let i = ini; i < Math.min(linhas.length, ini + 12); i++) {
    const s = semRisco(linhas[i]).trim().replace(/^ementa:\s*/i, '');
    if (!r.ementa && VERBOS.test(s)) r.ementa = ementaDesde(linhas, i);
    if (/^\(?\s*Revogad[ao]\s+pel[ao]/i.test(s) && i < ini + 6) { r.revogada = true; r.revogadaPor = (s.match(/Revogad[ao]\s+pel[ao]\s+([^)]{4,160})/i) || [])[1]?.trim() || ''; }
  }
  if (!r.ementa && iTitulo >= 0 && linhas[ini]) {
    const s = semRisco(linhas[ini]).trim();
    if (s && !RE.artigo.test(s) && !NAO_EMENTA.test(s)) r.ementa = ementaDesde(linhas, ini);
  }
  r.resumo = r.ementa || resumoSemEmenta(linhas, iTitulo);
  return r;
}

/* Norma sem ementa (algumas resoluções, portarias e as NR): o resumo é o subtítulo em maiúsculas logo abaixo do título
   (NR 24: "Condições sanitárias e de conforto nos locais de trabalho.") ou, se não houver, o que o Art. 1º determina. */
const NR = /\b(NR[ -]?\d+|NORMA REGULAMENTADORA)\b/i;
const frase = (s) => { s = s.replace(/\s+/g, ' ').trim().replace(/[:;,]$/, ''); return s ? s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : ''; };
function resumoSemEmenta(linhas, iTitulo) {
  let ini = iTitulo + 1;
  if (iTitulo < 0) { const k = linhas.slice(0, 15).findIndex((l) => NR.test(semRisco(l))); if (k < 0) return ''; ini = k + 1; }
  for (let i = ini; i < Math.min(linhas.length, ini + 4); i++) {
    const s = semRisco(linhas[i]).trim();
    if (NR.test(s) && s.length < 80) continue; // o título repetido
    if (MAIUSC(s) && s.length > 15 && !/^(SUM[ÁA]RIO|ANEXO|MINIST[ÉE]RIO|AG[ÊE]NCIA|GABINETE)/.test(s) && !RE.artigo.test(s) && !TIPOS.some(([, re]) => re.test(s)))
      return frase(s.toLowerCase());
    break;
  }
  for (let i = ini; i < Math.min(linhas.length, ini + 80); i++) {
    const m = semRisco(linhas[i]).trim().match(/^Art\.?\s*1\s*[º°o]?\.?\s*[-–]?\s*(.*)$/i);
    if (!m) continue;
    const partes = [m[1]];
    for (let j = i + 1; j < Math.min(linhas.length, i + 10) && !/[.;:]$/.test(partes[partes.length - 1]); j++) {
      const s = semRisco(linhas[j]).trim();
      if (!s || RE.artigo.test(s) || /^(§|Par[áa]grafo|[IVXL]+\s*[-–])/.test(s)) break;
      partes.push(s);
    }
    const t = partes.join(' ').replace(/(\w)-\s+(\w)/g, (x, a, b) => (/[a-zà-ú]/.test(b) ? a + b : x));
    return frase(t.length > 600 ? t.slice(0, 600).replace(/\s\S*$/, '') + '…' : t);
  }
  return '';
}

/* A ementa (o resumo no começo da norma) costuma ocupar várias linhas: junta da primeira até a linha que termina em ponto,
   pulando avisos no meio ("Mensagem de veto", "Vide") e tirando endereços de sites colados no texto. */
const NAO_EMENTA = /^(\(|considerando|o\s+|a\s+(diretoria|presidente|governador)|mensagem de veto|vide\b|art\.?\s*\d|cap[ií]tulo|decreta|resolve|fa[çc]o saber)/i;
const FIM_EMENTA = /^(\(?(publicad|republicad|revogad|vide\b|regulamento\b)|o\s+(presidente|governador|prefeit|ministro|diretor|secret)|a\s+(diretoria|presidente|c[âa]mara)|[A-ZÀ-Ú][A-ZÀ-Ú ]{5,},\s|art\.?\s*\d|cap[ií]tulo\b|t[ií]tulo\b|considerando|decreta|resolve|fa[çc]o saber)/i;
function ementaDesde(linhas, i0) {
  const partes = [];
  for (let i = i0; i < Math.min(linhas.length, i0 + 12); i++) {
    const s = semRisco(linhas[i]).trim().replace(/^ementa:\s*/i, '');
    if (!s) { if (partes.length) break; continue; }
    if (i > i0 && FIM_EMENTA.test(s)) break;
    if (/^(mensagem de veto|vers[ãa]o para impress[ãa]o|enviar por e-?mail)$/i.test(s)) continue;
    partes.push(s);
    if (/[.;]$/.test(s) && !/\b(n[º°o]|art|inc|al|nº)\.$/i.test(s)) break;
  }
  return partes.join(' ').replace(/\s*\(https?:[^)]*\)/gi, '').replace(/\s*\((Vide|Regulamento|Mensagem)[^)]*\)/gi, '')
    .replace(/(\w)-\s+(\w)/g, (m, a, b) => (/[a-zà-ú]/.test(b) ? a + b : m)).replace(/\s+/g, ' ').trim().slice(0, 4000);
}

/* Alterações citadas no texto → eventos da linha do tempo, um por ato que alterou. */
export function eventosDoTexto(dispositivos) {
  const porAto = new Map();
  const re = /\(\s*(Reda[çc][ãa]o\s+dada|Inclu[íi]d[oa]|Acrescid[oa]|Acrescentad[oa]|Revogad[oa]|Renumerad[oa])\s+(?:pel[oa]s?|por)\s+([^()]{4,200}?)\s*\)/gi;
  for (const d of dispositivos) {
    const txt = semRisco(d.texto);
    let m;
    while ((m = re.exec(txt))) {
      const verbo = m[1].toLowerCase();
      const tipo = verbo.startsWith('revog') ? 'revoga_parcial' : verbo.startsWith('reda') || verbo.startsWith('renum') ? 'altera' : 'inclui';
      const ato = m[2].replace(/\s+/g, ' ').replace(/[.;,]$/, '').trim();
      const chave = tipo + '|' + ato.toLowerCase();
      if (!porAto.has(chave)) {
        const ano = (ato.match(/\b(1[89]\d{2}|2[01]\d{2})\b/) || [])[1];
        porAto.set(chave, { tipo, ato: ato.slice(0, 300), ano: ano ? Number(ano) : null, lista: [] });
      }
      const ev = porAto.get(chave);
      if (d.rotulo && !ev.lista.includes(d.rotulo)) ev.lista.push(d.rotulo);
    }
  }
  return [...porAto.values()]
    .map((e) => ({ tipo: e.tipo, ato: e.ato, ano: e.ano, dispositivos: e.lista.join(', ').slice(0, 2000) }))
    .sort((a, b) => (a.ano || 0) - (b.ano || 0));
}

/* Tudo junto: página ou texto → { meta, dispositivos, eventos, hash }. */
export function lerNorma(conteudo, { html = false } = {}) {
  const linhas = html ? htmlParaLinhas(conteudo) : textoParaLinhas(conteudo);
  const meta = metadados(linhas);
  const dispositivos = dividirDispositivos(linhas);
  const eventos = eventosDoTexto(dispositivos);
  return { meta, dispositivos, eventos, hash: resumo(dispositivos.map((d) => d.texto).join('\n')) };
}

/* Impressão digital do texto, para saber se mudou desde a última conferência. */
export function resumo(t) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 + c, 2246822519) >>> 0; }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + t.length.toString(16);
}
