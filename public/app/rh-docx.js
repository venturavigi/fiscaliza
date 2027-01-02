/* Gera o Documento RH em Word (.docx), editável, com os mesmos blocos e o mesmo cabeçalho e rodapé do PDF.
   Sem biblioteca: o .docx é um zip (aqui sem compressão) com alguns arquivos XML. */
import { partes } from './rh-modelos.js?v=730e0829';
import { IMAGENS } from './rh-pdf.js?v=845ca475';

/* ---------- zip sem compressão ---------- */
const TAB_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TAB_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(arquivos) {
  const enc = new TextEncoder(), partesZip = [], central = [];
  let pos = 0;
  for (const [nome, conteudo] of arquivos) {
    const n = enc.encode(nome), d = typeof conteudo === 'string' ? enc.encode(conteudo) : conteudo, crc = crc32(d);
    const loc = new Uint8Array(30 + n.length), lv = new DataView(loc.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true); lv.setUint32(14, crc, true); lv.setUint32(18, d.length, true); lv.setUint32(22, d.length, true);
    lv.setUint16(26, n.length, true); loc.set(n, 30);
    const cen = new Uint8Array(46 + n.length), cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(14, 0x21, true); cv.setUint32(16, crc, true); cv.setUint32(20, d.length, true); cv.setUint32(24, d.length, true);
    cv.setUint16(28, n.length, true); cv.setUint32(42, pos, true); cen.set(n, 46);
    partesZip.push(loc, d); central.push(cen); pos += loc.length + d.length;
  }
  const tamCentral = central.reduce((s, c) => s + c.length, 0);
  const fim = new Uint8Array(22), fv = new DataView(fim.buffer);
  fv.setUint32(0, 0x06054b50, true); fv.setUint16(8, central.length, true); fv.setUint16(10, central.length, true);
  fv.setUint32(12, tamCentral, true); fv.setUint32(16, pos, true);
  const tudo = [...partesZip, ...central, fim], out = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of tudo) { out.set(p, o); o += p.length; }
  return out;
}

/* ---------- Word ---------- */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TW = 20, EMU = 12700; // 1 pt = 20 twips = 12700 EMU
const LARG = 595.28 - 124; // largura útil em pt (margens de 62 pt, como no PDF)
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

const tamPNG = (b) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength); return { w: v.getUint32(16), h: v.getUint32(20) }; };

function run(texto, { b = false, i = false, u = false, tam = 11 } = {}) {
  const pr = `<w:rPr>${b ? '<w:b/>' : ''}${i ? '<w:i/>' : ''}${u ? '<w:u w:val="single"/>' : ''}<w:sz w:val="${Math.round(tam * 2)}"/><w:szCs w:val="${Math.round(tam * 2)}"/></w:rPr>`;
  return String(texto).split('\n').map((l, k) => `<w:r>${pr}${k ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(l)}</w:t></w:r>`).join('');
}
const runs = (texto, o = {}) => partes(texto).map((p) => run(p.texto, { ...o, b: p.negrito || o.b })).join('');
function par(conteudo, { jc = 'both', antes = 0, depois = 7, linha = 1.55, recuo = false, ind = '', borda = '' } = {}) {
  return `<w:p><w:pPr>${borda}<w:spacing w:before="${Math.round(antes * TW)}" w:after="${Math.round(depois * TW)}" w:line="${Math.round(linha * 240)}" w:lineRule="auto"/>`
    + `${recuo ? '<w:ind w:firstLine="720"/>' : ind}<w:jc w:val="${jc}"/></w:pPr>${conteudo}</w:p>`;
}
function imagem(rid, id, larg, png) {
  const { w, h } = tamPNG(png), cx = Math.round(larg * EMU), cy = Math.round(larg * (h / w) * EMU);
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Imagem ${id}"/>`
    + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="imagem${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function tabela(b) {
  const larg = b.larguras.map((f) => Math.round(f * LARG * TW)), borda = '<w:top w:val="single" w:sz="6" w:color="000000"/><w:left w:val="single" w:sz="6" w:color="000000"/><w:bottom w:val="single" w:sz="6" w:color="000000"/><w:right w:val="single" w:sz="6" w:color="000000"/><w:insideH w:val="single" w:sz="6" w:color="000000"/><w:insideV w:val="single" w:sz="6" w:color="000000"/>';
  const cel = (t, i, cab) => `<w:tc><w:tcPr><w:tcW w:w="${larg[i]}" w:type="dxa"/>${cab ? '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>' : ''}<w:vAlign w:val="center"/></w:tcPr>`
    + par(run(t ?? '', { b: cab, tam: 9.5 }), { jc: cab ? 'center' : 'left', depois: 0, linha: 1.15 }) + '</w:tc>';
  const linha = (l, cab) => `<w:tr>${cab ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${l.map((t, i) => cel(t, i, cab)).join('')}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${larg.reduce((s, x) => s + x, 0)}" w:type="dxa"/><w:tblBorders>${borda}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${larg.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${linha(b.colunas, true)}${b.linhas.map((l) => linha(l, false)).join('')}</w:tbl>`
    + par('', { depois: 4, linha: 1 });
}

function corpo(blocos) {
  const out = [];
  for (const b of blocos) {
    if (b.t === 'espaco') out.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.max(20, Math.round(b.h * TW))}" w:lineRule="exact"/></w:pPr></w:p>`);
    else if (b.t === 'esq') b.linhas.forEach((l, k) => out.push(par(runs(l), { jc: 'left', depois: k === b.linhas.length - 1 ? 7 : 0 })));
    else if (b.t === 'titulo') out.push(par(run(b.texto, { b: true, u: b.sublinhado, tam: b.tamanho || 11.5 }), { jc: b.centro ? 'center' : 'left', antes: 6, depois: 8, linha: 1.15 }));
    else if (b.t === 'p') out.push(par(runs(b.texto, { i: b.italico }), { recuo: b.recuo }));
    else if (b.t === 'direita') out.push(par(runs(b.texto), { jc: 'right' }));
    else if (b.t === 'opcoes') out.push(par(run(b.texto), { jc: 'center' }));
    else if (b.t === 'nota') out.push(par(run(b.texto, { b: true, tam: 8 }), { jc: 'left', linha: 1.2 }));
    else if (b.t === 'assinatura') {
      const lado = Math.round(((LARG - 260) / 2) * TW);
      out.push(par(run(b.texto), { jc: 'center', antes: 18, depois: 6, linha: 1.15, ind: `<w:ind w:left="${lado}" w:right="${lado}"/>`, borda: '<w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="000000"/></w:pBdr>' }));
    } else if (b.t === 'tabela') out.push(tabela(b));
  }
  return out.join('');
}

/* Monta os bytes do .docx. imgs: { topo, rodape } com os PNG (Uint8Array) ou null. */
export function montarDOCX(modelo, blocos, imgs = {}) {
  const { topo = null, rodape = null } = imgs;
  const m = Math.round(62 * TW);
  const arquivos = [];
  const tipos = ['<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>', '<Default Extension="xml" ContentType="application/xml"/>', '<Default Extension="png" ContentType="image/png"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'];
  const rels = ['<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'];
  let secao = '';
  if (topo) {
    const larg = modelo.cabecalho === 'prefeitura' ? 150 : 595.28 - 60, sobra = Math.round(Math.max(0, larg - LARG) / 2 * TW);
    arquivos.push(['word/header1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}>${par(imagem('rIdI', 1, larg, topo), { jc: 'center', depois: 0, linha: 1, ind: sobra ? `<w:ind w:left="-${sobra}" w:right="-${sobra}"/>` : '' })}</w:hdr>`]);
    arquivos.push(['word/_rels/header1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdI" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/cabecalho.png"/></Relationships>']);
    arquivos.push(['word/media/cabecalho.png', topo]);
    tipos.push('<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>');
    rels.push('<Relationship Id="rIdH" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>');
    secao += '<w:headerReference w:type="default" r:id="rIdH"/>';
  }
  if (rodape) {
    arquivos.push(['word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}>${par(imagem('rIdI', 2, 190, rodape), { jc: 'right', depois: 0, linha: 1, ind: '<w:ind w:right="-400"/>' })}</w:ftr>`]);
    arquivos.push(['word/_rels/footer1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdI" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/rodape.png"/></Relationships>']);
    arquivos.push(['word/media/rodape.png', rodape]);
    tipos.push('<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>');
    rels.push('<Relationship Id="rIdF" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>');
    secao += '<w:footerReference w:type="default" r:id="rIdF"/>';
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${corpo(blocos)}`
    + `<w:sectPr>${secao}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${topo ? 1900 : 1000}" w:right="${m}" w:bottom="${rodape ? 1800 : 1000}" w:left="${m}" w:header="560" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(modelo.nome)}</dc:title><dc:creator>Fiscaliza</dc:creator></cp:coreProperties>`;
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${tipos.join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
    ['docProps/core.xml', core],
    ['word/document.xml', doc],
    ['word/styles.xml', estilos],
    ['word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`],
    ...arquivos,
  ]);
}

const bytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/* Gera e baixa o .docx (o nome vem do PDF, trocando a extensão). */
export async function baixarDOCX(modelo, blocos, nome) {
  const img = IMAGENS[modelo.cabecalho] || IMAGENS.saude;
  const docx = montarDOCX(modelo, blocos, { topo: img.topo ? await bytes(img.topo) : null, rodape: img.rodape ? await bytes(img.rodape) : null });
  const url = URL.createObjectURL(new Blob([docx], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const a = document.createElement('a'); a.href = url; a.download = String(nome).replace(/\.pdf$/i, '') + '.docx';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
