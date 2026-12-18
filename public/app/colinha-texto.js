/* Texto das colinhas: o editor (contenteditable) vira uma lista de linhas com pedaços formatados, guardada no banco em jsonb.
   Linha: { t: 'p' | 'h', a?: 'c' (centralizada), p: [{ x: texto, b?: 1 (negrito), i?: 1 (itálico), u?: 1 (sublinhado), c?: '#rrggbb' }] }.
   Só isso é guardado: o que vem colado do Word ou de um site perde o resto (fontes, fundos, scripts). Sem dependência do navegador
   além dos nós do DOM (testado com nós simulados em tests/colinha.test.mjs). */

export const CORES = [
  { nome: 'Preto', cor: '' },
  { nome: 'Vermelho', cor: '#d00000' },
  { nome: 'Azul', cor: '#000080' },
  { nome: 'Roxo', cor: '#6b0094' },
  { nome: 'Laranja', cor: '#e65100' },
  { nome: 'Verde', cor: '#1b7a1b' },
];

const NOMES = { black: '#000000', red: '#ff0000', blue: '#0000ff', navy: '#000080', green: '#008000', purple: '#800080', orange: '#ffa500', maroon: '#800000', gray: '#808080', grey: '#808080', white: '#ffffff' };
/* Cor em #rrggbb; preto, quase preto ou cor inválida viram '' (cor normal do texto). */
export function normalizarCor(c) {
  let s = String(c || '').trim().toLowerCase();
  if (!s || s === 'inherit' || s === 'initial' || s === 'currentcolor' || s.includes('windowtext') || s === 'auto') return '';
  if (NOMES[s]) s = NOMES[s];
  let r, g, b;
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) [r, g, b] = m[1].split('').map((h) => parseInt(h + h, 16));
  else if ((m = s.match(/^#([0-9a-f]{6})$/))) [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  else if ((m = s.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/))) [r, g, b] = [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)));
  else return '';
  if (r + g + b < 90) return ''; // preto ou quase
  if (r > 235 && g > 235 && b > 235) return ''; // branco (sumiria no papel)
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}

const BLOCOS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TR', 'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'CENTER', 'DL', 'DT', 'DD']);
const IGNORAR = new Set(['STYLE', 'SCRIPT', 'HEAD', 'META', 'LINK', 'TITLE', 'XML', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'IMG', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME', 'OBJECT']);
const estilo = (el) => {
  const o = {};
  for (const d of String(el.getAttribute?.('style') || '').split(';')) {
    const i = d.indexOf(':'); if (i < 0) continue;
    o[d.slice(0, i).trim().toLowerCase()] = d.slice(i + 1).trim().toLowerCase().replace(/\s*!important$/, '');
  }
  return o;
};

/* Lê o conteúdo de um nó (o editor, ou o corpo de um HTML colado) e devolve as linhas. */
export function lerDOM(raiz) {
  const linhas = [];
  let atual = null;
  const nova = (t = 'p', a) => { atual = { t, p: [] }; if (a) atual.a = a; linhas.push(atual); return atual; };
  const fechar = () => { atual = null; };
  const texto = (x, f) => {
    if (!x) return;
    if (!atual) { if (!x.trim()) return; nova(); } // espaço entre blocos do HTML não vira linha
    const p = { x };
    if (f.b) p.b = 1; if (f.i) p.i = 1; if (f.u) p.u = 1; if (f.c) p.c = f.c;
    atual.p.push(p);
  };
  const andar = (no, f, bloco) => {
    if (no.nodeType === 3) { texto(String(no.nodeValue || '').replace(/[\s\u00a0]+/g, ' '), f); return; }
    if (no.nodeType !== 1 && no.nodeType !== 11 && no.nodeType !== 9) return;
    const tag = String(no.nodeName || '').toUpperCase().replace(/^.*:/, ''); // tags do Word como o:p ficam só "P"
    if (IGNORAR.has(tag)) return;
    if (tag === 'P' && /:/.test(no.nodeName || '')) return; // <o:p> do Word: vazio
    if (tag === 'BR') { if (!atual) nova(bloco.t, bloco.a); nova(bloco.t, bloco.a); return; }
    const st = no.nodeType === 1 ? estilo(no) : {};
    const g = { ...f };
    if (tag === 'B' || tag === 'STRONG' || /^H[1-6]$/.test(tag) || tag === 'TH') g.b = true;
    if (st['font-weight']) g.b = st['font-weight'] === 'bold' || st['font-weight'] === 'bolder' || Number(st['font-weight']) >= 600;
    if (tag === 'I' || tag === 'EM') g.i = true;
    if (st['font-style']) g.i = /italic|oblique/.test(st['font-style']);
    if (tag === 'U' || tag === 'INS') g.u = true;
    if (/underline/.test(st['text-decoration'] || st['text-decoration-line'] || '')) g.u = true;
    const cor = tag === 'FONT' ? no.getAttribute?.('color') : null;
    if (cor != null) g.c = normalizarCor(cor);
    if (st.color != null) g.c = normalizarCor(st.color);
    if (st['mso-hide'] === 'all' || st.display === 'none') return;
    if (BLOCOS.has(tag)) {
      const alinhar = st['text-align'] || String(no.getAttribute?.('align') || '').toLowerCase();
      const b = { t: /^H[1-6]$/.test(tag) ? 'h' : bloco.t, a: tag === 'CENTER' || alinhar === 'center' ? 'c' : alinhar ? undefined : bloco.a };
      fechar();
      const filhos = [...(no.childNodes || [])];
      const temBloco = filhos.some((c) => c.nodeType === 1 && BLOCOS.has(String(c.nodeName).toUpperCase()));
      if (!temBloco) nova(b.t, b.a);
      // <br> no fim do bloco (o editor põe um em linha vazia) não cria outra linha.
      let fim = filhos.length;
      while (fim > 0 && filhos[fim - 1].nodeType === 3 && !String(filhos[fim - 1].nodeValue || '').trim()) fim--;
      if (fim > 0 && String(filhos[fim - 1].nodeName).toUpperCase() === 'BR') filhos.splice(fim - 1, 1);
      for (const c of filhos) andar(c, g, b);
      fechar(); return;
    }
    for (const c of [...(no.childNodes || [])]) andar(c, g, bloco);
  };
  andar(raiz, {}, { t: 'p' });
  return limpar(linhas);
}

/* Junta pedaços iguais, tira espaços nas pontas e linhas vazias repetidas (no máximo uma em branco seguida, nenhuma no começo ou no fim). */
export function limpar(linhas) {
  const out = [];
  for (const l of linhas || []) {
    const p = [];
    for (const x of l.p || []) {
      const t = String(x.x || '').replace(/[\t\r\n]+/g, ' ');
      if (!t) continue;
      const u = p[p.length - 1];
      if (u && !!u.b === !!x.b && !!u.i === !!x.i && !!u.u === !!x.u && (u.c || '') === (x.c || '')) u.x += t;
      else { const n = { x: t }; if (x.b) n.b = 1; if (x.i) n.i = 1; if (x.u) n.u = 1; if (x.c) n.c = x.c; p.push(n); }
    }
    if (p.length) { p[0].x = p[0].x.replace(/^ +/, ''); p[p.length - 1].x = p[p.length - 1].x.replace(/ +$/, ''); }
    const cheia = p.filter((x) => x.x);
    const linha = { t: l.t === 'h' ? 'h' : 'p', p: cheia };
    if (l.a === 'c') linha.a = 'c';
    const vazia = !cheia.some((x) => x.x.trim());
    if (vazia) { if (out.length && out[out.length - 1].p.length) out.push({ t: 'p', p: [] }); continue; }
    out.push(linha);
  }
  while (out.length && !out[out.length - 1].p.length) out.pop();
  return out;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const corSegura = (c) => (/^#[0-9a-f]{6}$/.test(c || '') ? c : '');
/* Linhas → HTML para o editor (tudo escapado; só as tags que o próprio app escreve). */
export function paraHTML(linhas) {
  if (!linhas?.length) return '<p><br></p>';
  return linhas.map((l) => {
    const tag = l.t === 'h' ? 'h3' : 'p';
    const dentro = (l.p || []).map((x) => {
      let s = esc(x.x);
      if (x.u) s = '<u>' + s + '</u>';
      if (x.i) s = '<i>' + s + '</i>';
      if (x.b) s = '<b>' + s + '</b>';
      if (corSegura(x.c)) s = `<span style="color:${x.c}">${s}</span>`;
      return s;
    }).join('');
    return `<${tag}${l.a === 'c' ? ' style="text-align:center"' : ''}>${dentro || '<br>'}</${tag}>`;
  }).join('');
}

/* Texto simples (para busca e para conferir se mudou). */
export const textoPuro = (linhas) => (linhas || []).map((l) => (l.p || []).map((x) => x.x).join('')).join('\n');
export const iguais = (a, b) => JSON.stringify(limpar(a)) === JSON.stringify(limpar(b));
