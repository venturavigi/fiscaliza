/* Gera o PDF de um Documento RH (A4) a partir dos blocos do modelo, com o cabeçalho e o rodapé dos modelos oficiais.
   Usa o pdf-lib (public/vendor/pdf-lib.min.js, licença MIT), carregado só quando alguém gera um documento. */
import { partes } from './rh-modelos.js?v=730e0829';
import { seguro } from './colinha-pdf.js?v=daab2b5f';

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
const bytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

export const IMAGENS = {
  saude: { topo: '/rh/cabecalho-saude.png', rodape: '/rh/rodape-saude.png' },
  prefeitura: { topo: '/rh/cabecalho-prefeitura.png' },
  nenhum: {},
};

/* Palavra mais larga que o espaço (um link, por exemplo) vira pedaços que cabem. */
function picar(w, f, tam, larg) {
  if (f.widthOfTextAtSize(w, tam) <= larg) return [w];
  const out = []; let p = '';
  for (const ch of w) { if (p && f.widthOfTextAtSize(p + ch, tam) > larg) { out.push(p); p = ''; } p += ch; }
  return [...out, p];
}

export async function gerarPDF(modelo, blocosOriginais) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(modelo.nome); doc.setCreator('Fiscaliza'); doc.setProducer('Fiscaliza');
  const F = {
    n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold),
    i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
  };
  // O que a fonte do PDF não tem (emojis, letras de outros alfabetos) sai antes de escrever; senão o PDF inteiro falhava.
  const limpa = seguro(F.n), limpo = (v) => (typeof v === 'string' ? limpa(v.replace(/\s+/g, ' ')) : Array.isArray(v) ? v.map(limpo) : v);
  const blocos = blocosOriginais.map((b) => ({ ...b, texto: limpo(b.texto), linhas: limpo(b.linhas), colunas: limpo(b.colunas) }));
  const W = 595.28, H = 841.89, ME = 62, MD = 62, LARG = W - ME - MD, preto = rgb(0, 0, 0);
  const img = IMAGENS[modelo.cabecalho] || IMAGENS.saude; // "nenhum": sem imagens
  const topo = img.topo ? await doc.embedPng(await bytes(img.topo)) : null;
  const rodape = img.rodape ? await doc.embedPng(await bytes(img.rodape)) : null;
  let pag, y;
  const novaPagina = () => {
    pag = doc.addPage([W, H]); y = H - 34;
    if (topo) {
      const larg = modelo.cabecalho === 'prefeitura' ? 150 : W - 60, alt = topo.height * (larg / topo.width);
      pag.drawImage(topo, { x: (W - larg) / 2, y: y - alt, width: larg, height: alt }); y -= alt + 24;
    }
    if (rodape) { const larg = 190, alt = rodape.height * (larg / rodape.width); pag.drawImage(rodape, { x: W - MD - larg + 20, y: 26, width: larg, height: alt }); }
  };
  const fimUtil = () => (rodape ? 90 : 50);
  const precisa = (h) => { if (y - h < fimUtil()) novaPagina(); };
  const fonte = (negrito, italico) => (negrito ? (italico ? F.bi : F.b) : italico ? F.i : F.n);

  /* Quebra um texto com partes em negrito em linhas de palavras, e escreve justificado (a última linha fica à esquerda). */
  const paragrafo = (texto, { tam = 11, italico = false, recuo = false, alinhar = 'justo' } = {}) => {
    // Cada palavra pode ter pedaços em negrito e normal colados (ex.: "**Ana**," fica "Ana," sem espaço antes da vírgula).
    const palavras = []; let colar = false;
    for (const p of partes(texto)) {
      const f = fonte(p.negrito, italico);
      for (const w of p.texto.split(/(\s+)/)) {
        if (!w) continue;
        if (/^\s+$/.test(w)) { colar = false; continue; }
        for (const w2 of picar(w, f, tam, LARG - 36)) {
          const lw = f.widthOfTextAtSize(w2, tam), u = palavras[palavras.length - 1];
          if (colar && u && u.lw + lw <= LARG - 36) { u.seg.push({ w: w2, f, lw }); u.lw += lw; }
          else palavras.push({ seg: [{ w: w2, f, lw }], lw });
          colar = true;
        }
      }
    }
    const esp = F.n.widthOfTextAtSize(' ', tam), linhas = []; let atual = [], larg = recuo ? 36 : 0;
    for (const p of palavras) {
      if (atual.length && larg + esp + p.lw > LARG) { linhas.push(atual); atual = []; larg = 0; }
      larg += (atual.length ? esp : 0) + p.lw; atual.push(p);
    }
    if (atual.length) linhas.push(atual);
    const lh = tam * 1.55;
    linhas.forEach((l, i) => {
      precisa(lh);
      const ini = i === 0 && recuo ? 36 : 0, soma = l.reduce((s, p) => s + p.lw, 0);
      const ultima = i === linhas.length - 1;
      const gap = alinhar === 'justo' && !ultima && l.length > 1 ? (LARG - ini - soma) / (l.length - 1) : esp;
      let x = ME + ini;
      if (alinhar === 'centro') x = ME + (LARG - soma - esp * (l.length - 1)) / 2;
      if (alinhar === 'direita') x = ME + LARG - soma - esp * (l.length - 1);
      y -= lh;
      for (const p of l) { for (const g of p.seg) { pag.drawText(g.w, { x, y: y + 3, size: tam, font: g.f, color: preto }); x += g.lw; } x += gap; }
    });
    y -= tam * 0.6;
  };

  const tabela = (b) => {
    const tam = 9.5, larguras = b.larguras.map((f) => f * LARG), pad = 4;
    const quebrar = (t, w, f) => {
      const out = []; let l = '';
      for (const p of String(t || '').split(/\s+/).filter(Boolean).flatMap((x) => picar(x, f, tam, w - pad * 2))) {
        const t2 = l ? l + ' ' + p : p;
        if (f.widthOfTextAtSize(t2, tam) > w - pad * 2 && l) { out.push(l); l = p; } else l = t2;
      }
      out.push(l); return out;
    };
    const linha = (celulas, cab) => {
      const f = cab ? F.b : F.n, partesCel = celulas.map((c, i) => quebrar(c, larguras[i], f));
      const alt = Math.max(cab ? 24 : 22, Math.max(...partesCel.map((p) => p.length)) * tam * 1.3 + pad * 2);
      precisa(alt);
      let x = ME;
      partesCel.forEach((ls, i) => {
        pag.drawRectangle({ x, y: y - alt, width: larguras[i], height: alt, borderColor: preto, borderWidth: 0.7, color: cab ? rgb(0.85, 0.85, 0.85) : undefined });
        ls.forEach((t, j) => {
          const tw = f.widthOfTextAtSize(t, tam);
          pag.drawText(t, { x: cab ? x + (larguras[i] - tw) / 2 : x + pad, y: y - pad - tam - j * tam * 1.3 + (cab ? -((alt - pad * 2 - ls.length * tam * 1.3) / 2) : 0), size: tam, font: f, color: preto });
        });
        x += larguras[i];
      });
      y -= alt;
    };
    linha(b.colunas, true);
    for (const l of b.linhas) linha(l, false);
    y -= 10;
  };

  novaPagina();
  for (const b of blocos) {
    if (b.t === 'espaco') { y -= b.h; continue; }
    if (b.t === 'esq') { for (const l of b.linhas) paragrafo(l, { alinhar: 'esq' }); y -= 4; continue; }
    if (b.t === 'titulo') {
      const tam = b.tamanho || 11.5, f = F.b, tw = f.widthOfTextAtSize(b.texto, tam);
      if (tw > LARG) { paragrafo('**' + b.texto.replace(/\*/g, '\\*') + '**', { tam, alinhar: b.centro ? 'centro' : 'esq' }); continue; }
      precisa(tam * 2); y -= tam * 1.6;
      const x = b.centro ? (W - tw) / 2 : ME;
      pag.drawText(b.texto, { x, y, size: tam, font: f, color: preto });
      if (b.sublinhado) pag.drawLine({ start: { x, y: y - 2 }, end: { x: x + tw, y: y - 2 }, thickness: 0.8, color: preto });
      y -= 8; continue;
    }
    if (b.t === 'p') { paragrafo(b.texto, { italico: b.italico, recuo: b.recuo }); continue; }
    if (b.t === 'direita') { paragrafo(b.texto, { alinhar: 'direita' }); continue; }
    if (b.t === 'opcoes') { paragrafo(b.texto, { alinhar: 'centro' }); continue; }
    if (b.t === 'nota') { paragrafo('**' + b.texto + '**', { tam: 8, alinhar: 'esq' }); continue; }
    if (b.t === 'assinatura') {
      precisa(30); const larg = 260, x = (W - larg) / 2;
      pag.drawLine({ start: { x, y }, end: { x: x + larg, y }, thickness: 0.7, color: preto });
      const tw = F.n.widthOfTextAtSize(b.texto, 11); y -= 14;
      pag.drawText(b.texto, { x: (W - tw) / 2, y, size: 11, font: F.n, color: preto }); y -= 6; continue;
    }
    if (b.t === 'tabela') tabela(b);
  }
  return doc.save();
}

/* Gera e baixa o PDF com um nome de arquivo legível. */
export async function baixarPDF(modelo, blocos, nome) {
  const pdf = await gerarPDF(modelo, blocos);
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return pdf;
}
