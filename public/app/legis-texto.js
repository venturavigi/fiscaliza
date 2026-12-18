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
    const m = s.match(/N[º°o.]?\s*([\d.]+(?:[-/][\dA-Z]+)?)/i);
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
    const s = semRisco(linhas[i]).trim();
    if (!r.ementa && VERBOS.test(s)) r.ementa = s.replace(/\s*\((Vide|Regulamento|Mensagem)[^)]*\)/gi, '').slice(0, 4000);
    if (/^\(?\s*Revogad[ao]\s+pel[ao]/i.test(s) && i < ini + 6) r.revogada = true;
  }
  if (!r.ementa && iTitulo >= 0 && linhas[ini] && !RE.artigo.test(semRisco(linhas[ini]))) r.ementa = semRisco(linhas[ini]).slice(0, 4000);
  return r;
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
