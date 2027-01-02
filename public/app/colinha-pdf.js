/* PDF de uma colinha (A4, Helvetica, como o modelo da equipe): título centralizado em negrito, as linhas com negrito, itálico,
   sublinhado, cores e títulos de seção, e o rodapé com a data da última mudança e o número da página.
   Usa o pdf-lib (public/vendor/pdf-lib.min.js), carregado só quando alguém gera o PDF. */

let carregando = null;
function pdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (!carregando) carregando = new Promise((ok, falha) => {
    const s = document.createElement('script'); s.src = '/vendor/pdf-lib.min.js?v=0f9a5cad';
    s.onload = () => ok(window.PDFLib); s.onerror = () => { carregando = null; falha(new Error('Não consegui carregar o gerador de PDF.')); };
    document.head.appendChild(s);
  });
  return carregando;
}

/* Troca o que a fonte do PDF não tem (símbolos raros) por algo parecido ou por "?"; emojis saem do texto. */
const TROCAS = { '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2212': '-', '\u2264': '<=', '\u2265': '>=', '\u2192': '->', '\u2190': '<-', '\u00a0': ' ', '\t': ' ', '\u2022': '\u2022', '\u25cf': '\u2022', '\u25aa': '\u2022', '\uf0b7': '\u2022', '\uf0a7': '\u2022' };
// eslint-disable-next-line no-misleading-character-class -- cada pedaço do emoji conta sozinho
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/u;
export function seguro(fonte, cache = new Map()) {
  return (t) => {
    let out = '';
    for (const ch of String(t)) {
      const c = TROCAS[ch] ?? ch;
      if (!cache.has(c)) { let ok = true; try { fonte.encodeText(c); } catch { ok = false; } cache.set(c, ok); }
      out += cache.get(c) ? c : EMOJI.test(c) ? '' : '?';
    }
    return out;
  };
}

const hexRgb = (rgb, c) => (/^#[0-9a-f]{6}$/.test(c || '') ? rgb(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)) : rgb(0, 0, 0));

export async function gerarColinhaPDF({ titulo, categoria, linhas, atualizado }) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(titulo || 'Colinha'); doc.setSubject(categoria || ''); doc.setCreator('Fiscaliza'); doc.setProducer('Fiscaliza');
  const F = {
    n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold),
    i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
  };
  const limpa = seguro(F.n, new Map());
  const W = 595.28, H = 841.89, ME = 48, MD = 48, TOPO = 46, BASE = 46, LARG = W - ME - MD;
  const TAM = 11, TAM_H = 12.5, TAM_T = 13;
  const paginas = [];
  let pag, y;
  const novaPagina = () => { pag = doc.addPage([W, H]); paginas.push(pag); y = H - TOPO; };
  const precisa = (h) => { if (y - h < BASE) novaPagina(); };
  const fonte = (x) => (x.b ? (x.i ? F.bi : F.b) : x.i ? F.i : F.n);

  /* Escreve uma linha formatada, quebrando nas palavras. Pedaços colados (sem espaço) ficam juntos. */
  const escrever = (partes, { tam, centro, negrito }) => {
    const palavras = []; let colar = false;
    for (const x0 of partes) {
      const x = negrito ? { ...x0, b: 1 } : x0;
      const f = fonte(x), cor = hexRgb(rgb, x.c);
      for (const w of limpa(x.x).split(/( +)/)) {
        if (!w) continue;
        if (/^ +$/.test(w)) { colar = false; continue; }
        const seg = { w, f, cor, u: !!x.u, lw: f.widthOfTextAtSize(w, tam) };
        if (colar && palavras.length) { const u = palavras[palavras.length - 1]; u.seg.push(seg); u.lw += seg.lw; }
        else palavras.push({ seg: [seg], lw: seg.lw });
        colar = true;
      }
    }
    const esp = F.n.widthOfTextAtSize(' ', tam), linhas = []; let atual = [], larg = 0;
    for (const p of palavras) {
      // Palavra maior que a linha inteira: quebra no meio.
      if (p.lw > LARG && p.seg.length === 1) {
        const s = p.seg[0]; let pedaco = '';
        for (const ch of s.w) {
          if (s.f.widthOfTextAtSize(pedaco + ch, tam) > LARG && pedaco) {
            if (atual.length) { linhas.push(atual); atual = []; larg = 0; }
            linhas.push([{ seg: [{ ...s, w: pedaco, lw: s.f.widthOfTextAtSize(pedaco, tam) }], lw: s.f.widthOfTextAtSize(pedaco, tam) }]); pedaco = '';
          }
          pedaco += ch;
        }
        p.seg = [{ ...s, w: pedaco, lw: s.f.widthOfTextAtSize(pedaco, tam) }]; p.lw = p.seg[0].lw;
      }
      if (atual.length && larg + esp + p.lw > LARG) { linhas.push(atual); atual = []; larg = 0; }
      larg += (atual.length ? esp : 0) + p.lw; atual.push(p);
    }
    if (atual.length) linhas.push(atual);
    const lh = tam * 1.3;
    if (!linhas.length) { precisa(lh); y -= lh; return; }
    for (const l of linhas) {
      precisa(lh); y -= lh;
      const soma = l.reduce((s, p) => s + p.lw, 0) + esp * (l.length - 1);
      let x = centro ? ME + (LARG - soma) / 2 : ME;
      for (const p of l) {
        for (const g of p.seg) {
          pag.drawText(g.w, { x, y: y + tam * 0.25, size: tam, font: g.f, color: g.cor });
          if (g.u) pag.drawLine({ start: { x, y: y + tam * 0.25 - 1.5 }, end: { x: x + g.lw, y: y + tam * 0.25 - 1.5 }, thickness: 0.6, color: g.cor });
          x += g.lw;
        }
        x += esp;
      }
    }
  };

  novaPagina();
  // O título vai no alto, a não ser que o texto já comece com ele (como no arquivo colado do Word).
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const primeira = (linhas || []).find((l) => (l.p || []).some((x) => x.x.trim()));
  const repete = primeira && norm((primeira.p || []).map((x) => x.x).join('')) === norm(titulo);
  if (titulo && !repete) { escrever([{ x: titulo }], { tam: TAM_T, centro: true, negrito: true }); y -= 10; }
  for (const l of linhas || []) {
    if (l.t === 'h') { if (y < H - TOPO - 30) y -= 6; precisa(TAM_H * 1.3 * 2); escrever(l.p, { tam: TAM_H, centro: l.a === 'c', negrito: true }); y -= 2; }
    else escrever(l.p, { tam: TAM, centro: l.a === 'c' });
  }

  // Rodapé: data da versão e página.
  const cinza = rgb(0.45, 0.45, 0.45), tr = 8;
  const esq = limpa([categoria, atualizado ? 'atualizada em ' + atualizado : ''].filter(Boolean).join(' · '));
  paginas.forEach((p, i) => {
    if (esq) p.drawText(esq, { x: ME, y: 24, size: tr, font: F.n, color: cinza });
    const n = `${i + 1}/${paginas.length}`;
    p.drawText(n, { x: W - MD - F.n.widthOfTextAtSize(n, tr), y: 24, size: tr, font: F.n, color: cinza });
  });
  return doc.save();
}

export async function baixarColinhaPDF(dados, nome) {
  const pdf = await gerarColinhaPDF(dados);
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* Nome do arquivo: "Colinha - Legislação de alimentos.pdf" sem caracteres que o Windows recusa. */
export const nomeArquivo = (titulo) => ('Colinha - ' + (String(titulo || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'sem título')).slice(0, 120) + '.pdf';
