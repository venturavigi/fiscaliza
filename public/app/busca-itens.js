/* Busca de vários itens dentro de um documento (aba Arquivos): cada linha do que a pessoa colou é um item.
   Item com código CNAE (ex.: "4721.1/02.00 - PADARIA E CONFEITARIA") acha as linhas com o mesmo código, escrito com
   ou sem pontos, traço e barra (4721-1/02, 4721102, 4721.1/02.00), e as linhas com a descrição inteira.
   Linha sem código no começo continua a descrição do item de cima (quando ele tem código); senão é um item de palavras:
   acha as linhas com todas as palavras, sem ligar para acento nem maiúsculas. Funções sem tela: tests/arquivos.test.mjs. */

export const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const soLetras = (t) => normal(t).replace(/[^a-z0-9]+/g, ' ').trim();
const RE_COD = /^\s*(\d{4})[.\-\s]?(\d)\s*[\/\-.\s]?\s*(\d{2})(?:\s*[.\-\s]?\s*(\d{2}))?(?!\d)\s*[-–—:]?\s*(.*)$/;

/* Texto colado → itens { rotulo, codigo, descricao, palavras }. */
export function itensDaBusca(texto) {
  const itens = [];
  for (const bruta of String(texto || '').split(/\r?\n/)) {
    const l = bruta.replace(/\s+/g, ' ').trim();
    if (!l) continue;
    const m = l.match(RE_COD);
    if (m) { itens.push({ rotulo: l, codigo: m.slice(1, 5), descricao: m[5].trim(), palavras: [] }); continue; }
    const ant = itens[itens.length - 1];
    if (ant?.codigo && /^[A-ZÀ-Ú0-9 ,.;()\/-]+$/.test(l) && l === l.toUpperCase()) { ant.rotulo += ' ' + l; ant.descricao = (ant.descricao + ' ' + l).trim(); continue; }
    const palavras = soLetras(l).split(' ').filter((w) => w.length >= 2);
    if (palavras.length) itens.push({ rotulo: l, codigo: null, descricao: '', palavras });
  }
  return itens;
}

/* Expressão que acha o código no meio de uma linha. */
export function reCodigo([a, b, c, d]) {
  const sep = '\\s*[.\\-\\/\\s]?\\s*';
  return new RegExp(`(?<!\\d)${a}${sep}${b}${sep}${c}(?:${sep}${d || '\\d{2}'})?(?!\\d)`);
}

/* Linhas do documento → para cada item, as linhas achadas { n (0 = primeira), linha }. */
export function buscarItens(linhas, itens) {
  const prontos = linhas.map((l) => ({ l, n: soLetras(l) }));
  return itens.map((it) => {
    let teste;
    if (it.codigo) {
      const re = reCodigo(it.codigo), d = soLetras(it.descricao);
      teste = (p) => re.test(p.l) || (d.length >= 12 && (' ' + p.n + ' ').includes(' ' + d + ' '));
    } else teste = (p) => it.palavras.every((w) => p.n.includes(w));
    const achados = [];
    prontos.forEach((p, i) => { if (p.l.trim() && teste(p)) achados.push({ n: i, linha: p.l }); });
    return { item: it, achados };
  });
}

/* Trechos de uma linha para destacar: [{ t, marca }]. */
export function destacar(linha, item) {
  const s = String(linha);
  let ini = -1, fim = -1;
  if (item.codigo) { const m = s.match(reCodigo(item.codigo)); if (m) { ini = m.index; fim = m.index + m[0].length; } }
  if (ini < 0) {
    const alvo = item.codigo ? item.descricao : item.palavras[0] || '';
    const ns = normal(s), na = normal(alvo).replace(/\s+/g, ' ').trim();
    const k = na ? ns.indexOf(na) : -1;
    if (k >= 0) { ini = k; fim = k + na.length; }
  }
  return ini < 0 ? [{ t: s, marca: false }] : [{ t: s.slice(0, ini), marca: false }, { t: s.slice(ini, fim), marca: true }, { t: s.slice(fim), marca: false }].filter((x) => x.t);
}

/* Nível de risco de cada linha: acha a coluna de risco pelo cabeçalho ("Risco", "Nível de risco", "Grau de risco"…)
   e lê o valor dela; sem cabeçalho de risco, olha se a linha tem "alto" ou "médio" como palavra.
   Devolve uma função n → 'alto' | 'medio' | ''. Vale "médio" com ou sem acento, maiúsculas ou minúsculas. */
const celulas = (l) => (l.includes(' | ') ? l.split(' | ') : l.includes(';') ? l.split(';') : l.includes('\t') ? l.split('\t') : [l]);
const nivelDe = (t) => { const n = soLetras(t); return /(^| )(muito )?alto( |$)/.test(n) ? 'alto' : /(^| )medio( |$)/.test(n) ? 'medio' : ''; };
export function riscoDasLinhas(linhas) {
  const coluna = new Array(linhas.length).fill(-1);
  let atual = -1;
  linhas.forEach((l, i) => {
    if (String(l).startsWith('### ')) { atual = -1; return; } // outra aba da planilha
    const cs = celulas(String(l));
    const k = cs.findIndex((c) => c.length < 40 && /risco/.test(soLetras(c)) && !nivelDe(c));
    if (cs.length > 1 && k >= 0) atual = k;
    coluna[i] = atual;
  });
  return (n) => {
    const l = String(linhas[n] ?? '');
    if (coluna[n] >= 0) { const cs = celulas(l); return cs.length > coluna[n] ? nivelDe(cs[coluna[n]]) : ''; }
    return nivelDe(l);
  };
}

/* Código CNAE da linha (7 números da subclasse) ou ''. Aceita a célula que é só o código, com ou sem pontuação
   (5620-1/01, 5620101, 4721.1/02.00), e o código pontuado no meio do texto. */
const RE_CEL_COD = /^\s*(\d{4})[.\-\s]?(\d)\s*[\/\-.\s]?\s*(\d{2})(?:\s*[.\-\s]\s*\d{2})?\s*$/;
const RE_COD_TEXTO = /(?<![\d.\-\/])(\d{4})\s?[.\-]\s?(\d)\s?[\/\-]\s?(\d{2})(?:\.\d{2})?(?![\d\/\-])/;
export function cnaeDaLinha(linha) {
  const l = String(linha || '');
  for (const c of celulas(l)) { const m = c.match(RE_CEL_COD); if (m) return m[1] + m[2] + m[3]; }
  const m = l.match(RE_COD_TEXTO);
  return m ? m[1] + m[2] + m[3] : '';
}
/* Página da atividade no site do IBGE (Concla). */
export const linkIBGE = (cnae) => `https://concla.ibge.gov.br/busca-online-cnae.html?subclasse=${cnae}&tipo=cnae&versao=9&view=subclasse`;

/* Sugestões enquanto a pessoa escreve um item (a partir de 3 letras): pedaços do próprio documento que contêm o que foi escrito.
   Em planilha (células separadas por " | ", ";" ou tabulação) sugere a célula achada, com o código CNAE da linha na frente
   quando ele está em outra célula. Sem repetir; até "max" sugestões. Devolve [{ texto, n }] (n = linha do documento). */
const RE_SO_COD = /^\s*\d{4}[.\-\s]?\d\s*[\/\-.\s]?\s*\d{2}(?:\s*[.\-\s]?\s*\d{2})?\s*$/;
export function sugestoesDoItem(linhas, escrito, max = 8) {
  const alvo = soLetras(escrito);
  if (alvo.replace(/\s/g, '').length < 3) return [];
  const digitos = /^\d[\d\s]*$/.test(alvo) ? alvo.replace(/\s/g, '') : '';
  const vistos = new Set(), out = [];
  for (let n = 0; n < linhas.length && out.length < max; n++) {
    const l = String(linhas[n] || '');
    if (!l.trim() || l.startsWith('### ')) continue;
    const cs = celulas(l).map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const acha = (c) => (digitos ? c.replace(/\D/g, '').includes(digitos) : soLetras(c).includes(alvo));
    const k = cs.findIndex(acha);
    if (k < 0) continue;
    let texto = cs[k];
    const cod = cs.find((c, i) => i !== k && RE_SO_COD.test(c));
    if (cod && !RE_SO_COD.test(texto)) texto = cod + ' - ' + texto;
    else if (RE_SO_COD.test(texto)) { const desc = cs.find((c, i) => i !== k && c.length > 6 && /[a-zà-ú]{3}/i.test(c) && !nivelDe(c)); if (desc) texto += ' - ' + desc; }
    if (texto.length > 160) {
      const i = Math.max(0, normal(texto).indexOf(normal(escrito).trim()) - 40);
      texto = (i ? '…' : '') + texto.slice(i, i + 150).trim() + '…';
    }
    const chave = soLetras(texto);
    if (vistos.has(chave) || chave === alvo) continue;
    vistos.add(chave); out.push({ texto, n });
  }
  return out;
}
