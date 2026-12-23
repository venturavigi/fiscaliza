/* Desenho do recibo: lê da página do PDF os textos (com posição e tamanho), as linhas, os quadros e as imagens, e monta a mesma
   página em SVG dentro do app. O que foi lido fica no banco (recibos.leitura) e o PDF não precisa ser aberto de novo.
   Página: { w, h, t: [[x, y, tamanho, largura, texto, estilo, giro]], l: [[caminho, preenchimento, traço, espessura]], i: [[matriz, imagem]] }
   estilo: 1 = negrito, 2 = itálico, 4 = serifa, 8 = largura fixa. O y já vem de cima para baixo. */
(function () {
  'use strict';
  const n1 = (v) => Math.round(v * 10) / 10;
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const hex = (c) => (typeof c[0] === 'string' ? (/^#[0-9a-f]{6}$/i.test(c[0]) ? c[0] : '#000000') : '#' + [0, 1, 2].map((k) => Math.max(0, Math.min(255, Math.round(c[k] || 0))).toString(16).padStart(2, '0')).join(''));
  const MAX_LINHAS = 4000, MAX_IMAGEM = 420;

  // Uma imagem do PDF (logo, brasão) em data URL, reduzida.
  async function imagem(img) {
    if (!img || !img.width || !img.height) return '';
    const k = Math.min(1, MAX_IMAGEM / Math.max(img.width, img.height)), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    let fonte = img.bitmap;
    if (!fonte && img.data) {
      const px = img.width * img.height, d = img.data, o = new Uint8ClampedArray(px * 4);
      if (d.length === px * 4) o.set(d);
      else if (d.length === px * 3) for (let p = 0; p < px; p++) { o[p * 4] = d[p * 3]; o[p * 4 + 1] = d[p * 3 + 1]; o[p * 4 + 2] = d[p * 3 + 2]; o[p * 4 + 3] = 255; }
      else { const lin = (img.width + 7) >> 3; for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const b = (d[y * lin + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0, p = (y * img.width + x) * 4; o[p] = o[p + 1] = o[p + 2] = b; o[p + 3] = 255; } }
      fonte = await createImageBitmap(new ImageData(o, img.width, img.height));
    }
    if (!fonte) return '';
    g.drawImage(fonte, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.85);
  }
  const objeto = (page, id) => new Promise((ok) => { const t = setTimeout(() => ok(null), 4000); try { (String(id).startsWith('g_') ? page.commonObjs : page.objs).get(id, (o) => { clearTimeout(t); ok(o); }); } catch (e) { clearTimeout(t); ok(null); } });

  async function lerPagina(lib, page, tc) {
    const { OPS } = lib, vp = page.getViewport({ scale: 1 }), base = vp.transform, ops = await page.getOperatorList();
    const pag = { w: n1(vp.width), h: n1(vp.height), t: [], l: [], i: [] };
    let g = { m: base, f: '#000000', s: '#000000', lw: 1 }, d = '';
    const pilha = [], pt = (x, y) => { const m = g.m; return n1(m[0] * x + m[2] * y + m[4]) + ' ' + n1(m[1] * x + m[3] * y + m[5]); };
    const pinta = (enche, risca) => { if (d && pag.l.length < MAX_LINHAS) pag.l.push([d, enche ? g.f : '', risca ? g.s : '', risca ? Math.max(0.3, n1(g.lw * Math.hypot(g.m[0], g.m[1]))) : 0]); d = ''; };
    for (let k = 0; k < ops.fnArray.length; k++) {
      const a = ops.argsArray[k];
      switch (ops.fnArray[k]) {
        case OPS.save: pilha.push({ ...g }); break;
        case OPS.restore: case OPS.paintFormXObjectEnd: g = pilha.pop() || g; break;
        case OPS.paintFormXObjectBegin: pilha.push({ ...g }); if (a[0]) g.m = mul(g.m, a[0]); break;
        case OPS.transform: g.m = mul(g.m, a); break;
        case OPS.setLineWidth: g.lw = a[0]; break;
        case OPS.setFillRGBColor: g.f = hex(a); break;
        case OPS.setStrokeRGBColor: g.s = hex(a); break;
        case OPS.constructPath: {
          const c = a[1]; let j = 0;
          for (const op of a[0]) {
            if (op === OPS.rectangle) { const [x, y, w, h] = [c[j++], c[j++], c[j++], c[j++]]; d += `M${pt(x, y)}L${pt(x + w, y)}L${pt(x + w, y + h)}L${pt(x, y + h)}Z`; }
            else if (op === OPS.moveTo) d += 'M' + pt(c[j++], c[j++]);
            else if (op === OPS.lineTo) d += 'L' + pt(c[j++], c[j++]);
            else if (op === OPS.curveTo) d += `C${pt(c[j++], c[j++])} ${pt(c[j++], c[j++])} ${pt(c[j++], c[j++])}`;
            else if (op === OPS.curveTo2 || op === OPS.curveTo3) d += `Q${pt(c[j++], c[j++])} ${pt(c[j++], c[j++])}`;
            else if (op === OPS.closePath) d += 'Z';
          }
          break;
        }
        case OPS.closePath: d += 'Z'; break;
        case OPS.fill: case OPS.eoFill: pinta(true, false); break;
        case OPS.stroke: pinta(false, true); break;
        case OPS.closeStroke: d += 'Z'; pinta(false, true); break;
        case OPS.fillStroke: case OPS.eoFillStroke: pinta(true, true); break;
        case OPS.closeFillStroke: case OPS.closeEOFillStroke: d += 'Z'; pinta(true, true); break;
        case OPS.endPath: d = ''; break;
        case OPS.paintImageXObject: case OPS.paintInlineImageXObject: {
          if (pag.i.length > 5) break;
          const src = await imagem(typeof a[0] === 'string' ? await objeto(page, a[0]) : a[0]).catch(() => '');
          if (src && src.length < 200000) pag.i.push([mul(g.m, [1, 0, 0, -1, 0, 1]).map((v) => Math.round(v * 100) / 100), src]); // a imagem do PDF é um quadrado 1 × 1 de cabeça para baixo
          break;
        }
        default:
      }
    }
    const fontes = new Map();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      if (!fontes.has(it.fontName)) {
        let nome = ''; try { nome = page.commonObjs.get(it.fontName)?.name || ''; } catch (e) { /* fonte ainda não carregada */ }
        const fam = tc.styles?.[it.fontName]?.fontFamily || '';
        fontes.set(it.fontName, (/bold|black|heavy/i.test(nome) ? 1 : 0) | (/italic|oblique/i.test(nome) ? 2 : 0) | (/^serif|times/i.test(fam + ' ' + nome) && !/sans/i.test(fam) ? 4 : 0) | (/mono|courier/i.test(fam + nome) ? 8 : 0));
      }
      const m = mul(base, it.transform), giro = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI);
      pag.t.push([n1(m[4]), n1(m[5]), n1(Math.hypot(m[2], m[3])), n1(it.width || 0), it.str, fontes.get(it.fontName), ...(giro ? [giro] : [])]);
    }
    return pag;
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const cor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : 'none');
  const escura = (c) => c !== 'none' && (parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11) < 110;
  /* A página lida, em SVG. Texto em cima de um quadro escuro sai em branco. */
  function paginaSVG(p) {
    const w = num(p.w), h = num(p.h), escuros = [];
    const linhas = (p.l || []).map(([d, f, s, lw]) => {
      if (!/^[MLCQZ\d\s.,-]*$/.test(d || '')) return '';
      const fill = cor(f);
      if (escura(fill)) { const c = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [], xs = c.filter((_, k) => k % 2 === 0), ys = c.filter((_, k) => k % 2); escuros.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]); }
      return `<path d="${d}" fill="${fill}" stroke="${cor(s)}" stroke-width="${num(lw)}"/>`;
    }).join('');
    const imgs = (p.i || []).map(([m, src]) => (/^data:image\/(webp|png|jpeg);base64,[a-z0-9+/=]+$/i.test(src || '') ? `<image href="${src}" width="1" height="1" preserveAspectRatio="none" transform="matrix(${m.map(num).join(' ')})"/>` : '')).join('');
    const textos = (p.t || []).map(([x, y, t, larg, s, e, giro]) => {
      const claro = escuros.some((q) => x + 1 >= q[0] && x + 1 <= q[2] && y - t / 3 >= q[1] && y - t / 3 <= q[3]);
      const fam = e & 8 ? 'Courier New,monospace' : e & 4 ? 'Times New Roman,serif' : 'Arial,Helvetica,sans-serif';
      return `<text x="${num(x)}" y="${num(y)}" font-size="${num(t)}" font-family="${fam}"${e & 1 ? ' font-weight="700"' : ''}${e & 2 ? ' font-style="italic"' : ''}${num(larg) > 0 && String(s).length > 1 ? ` textLength="${num(larg)}" lengthAdjust="spacingAndGlyphs"` : ''}${claro ? ' fill="#ffffff"' : ''}${giro ? ` transform="rotate(${num(giro)} ${num(x)} ${num(y)})"` : ''}>${esc(s)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Recibo de pagamento" fill="#000000"><rect width="${w}" height="${h}" fill="#ffffff"/>${linhas}${imgs}${textos}</svg>`;
  }
  const API = { lerPagina, paginaSVG };
  if (typeof window !== 'undefined') window.CA_RECIBO = API;
  if (typeof module !== 'undefined') module.exports = API;
})();
