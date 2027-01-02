/* Aba Transparência, contas sem tela (testadas em tests/transparencia.test.mjs): lê o arquivo salvo no Portal da Transparência (PDF, CSV, .xlsx, .xls, .ods, .docx, JSON ou página .html),
   acha a linha dos títulos, reconhece de qual tela ele veio e transforma cada linha num registro. O portal pode mudar a ordem das colunas: vale o nome delas. */
import { qtd } from './regras.js?v=4475add1';
import { lerZip, textosCompartilhados, textoHtml, abrirPDF } from './ler-arquivo.js?v=1936c664';
import { tabelaQualquer, linhasXls, linhasDocx, linhasJson, totalDeRegistros, paginasFaltando, textoDe } from './leitura-portal.js?v=2d85acd0';

export const TIPOS = { ordem: 'Ordem Cronológica para Pagamento', a_pagar: 'Empenhos a Pagar', pagamento: 'Pagamentos' };
/* A Ordem Cronológica só é consultada por categoria: são quatro arquivos por entidade e ano. */
export const CATEGORIAS = ['I - Fornecimento de Bens', 'II - Locações', 'III - Prestação de Serviços', 'IV - Realização de Obras'];
export const FAIXAS = [['vencer', 'Ainda não venceu', 'var(--s1)'], ['ate30', '1 a 30 dias de atraso', '#eab308'], ['ate60', '31 a 60 dias', '#f97316'], ['ate90', '61 a 90 dias', '#ea580c'], ['mais90', 'Mais de 90 dias', '#dc2626'], ['sem', 'Sem vencimento no portal', '#94a3b8']];
/* Semáforo do credor: verde sem atraso, amarelo até 30 dias, vermelho acima disso, cinza quando o portal não diz o vencimento. */
export const semaforo = (r) => (!r.vence_em ? ['nada', 'Sem vencimento'] : !(r.atraso > 0) ? ['baixo', 'Em dia'] : [r.atraso <= 30 ? 'medio' : 'alto', r.atraso + (r.atraso === 1 ? ' dia' : ' dias')]);

const limpo = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, ' ').replace(/\s+/g, ' ').trim();
export const chaveTitulo = (t) => limpo(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/* O portal às vezes publica o nome com as letras trocadas ("CONSTRUÃ‡Ã•ES"). As mesmas trocas de transp_letras no banco (supabase/transparencia-ficha.sql); o teste compara as duas.
   "Ã" seguido de aspas só é letra quebrada no meio de uma palavra, e o "Á", que perde o segundo pedaço no caminho, só é refeito quando o texto tem outra letra quebrada. */
const PARES = 'Ã‡Ç Ã•Õ ÃƒÃ ÃšÚ Ã‰É ÃŠÊ Ã‚Â Ã€À ÃœÜ Ã§ç Ã£ã Ã¡á Ã©é Ã³ó Ãºú Ã¢â Ãªê Ã´ô Ãµõ Ã¼ü Ã\u00adí Ã\u0081Á Ã\u008dÍ Âºº Âªª Â°°'.split(' ').map((x) => [x.slice(0, 2), x[2]]);
export function letras(t) {
  let r = String(t ?? '');
  if (/[ÃÂ]/.test(r)) {
    const antes = r; for (const [a, b] of PARES) r = r.replaceAll(a, b);
    r = r.replace(/Ã“(?=[A-Za-z])/g, 'Ó').replace(/Ã”(?=[A-Za-z])/g, 'Ô').replace(/DÃ\?(?=STRIA)/g, 'DÚ').replace(/Ã\? ?Ã\?O/g, 'ÇÃO').replace(/Ã\? ?(?=OES|ÕES|O )/g, 'Ç');
    if (r !== antes) r = r.replace(/(MUNIC|POL|VE)Ã(?=[CP])/g, '$1Í').replace(/Ã(?=[B-DF-NP-Z])/g, 'Á');
  }
  return !/[a-z]/.test(r) && /[A-Z]/.test(r) && /[à-öø-ý]/.test(r) ? r.toUpperCase() : r; // "SEGURANçA"
}
/* O número do empenho sem a parcela: "1934 - 0 / 2026" (o empenho global) e "1934-3/2026" (um pagamento dele) viram 1934/2026. '' quando não é um empenho. */
export const empenhoBase = (t) => { const m = String(t ?? '').match(/^\s*0*(\d+)\s*(?:-\s*\d+)?\s*\/\s*(\d{4})\s*$/); return m ? `${m[1]}/${m[2]}` : ''; };

/* O nome para comparar o portal com a Receita: sem acento, pontuação, "- MATRIZ" e o tipo da empresa no fim. Igual a transp_nome no banco. */
export const nomeIgual = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/ - (MATRIZ|FILIAL).*$/, '').replace(/[^A-Z0-9]+/g, ' ').trim().replace(/( (LTDA|ME|EPP|EIRELI|MEI|S A|SA))+$/, '');

/* ---------- arquivo → linhas de células ---------- */
export function lerCsv(t) {
  const linhas = []; let l = [], c = '', aspas = false, dobra = false; // dobra: esta célula já teve aspas dobradas, então o arquivo segue a regra
  const s = t.replace(/^\ufeff/, '').replace(/^sep=.\r?\n/i, ''), conta = (x) => s.slice(0, 20000).split(x).length;
  const d = conta(';') > 3 ? ';' : conta('\t') > 3 ? '\t' : ','; // a vírgula também separa os centavos: só vale quando não há outro separador
  const acaba = (i) => i >= s.length || s[i] === d || s[i] === '\n' || s[i] === '\r';
  for (let i = 0; i < s.length; i++) {
    const x = s[i];
    // O portal não dobra as aspas que estão dentro do texto (cano de 1/2" pol.): elas só fecham a célula quando a célula acaba ali.
    if (aspas) { if (x !== '"') c += x; else if (s[i + 1] === '"') { c += '"'; i++; if (acaba(i + 1) && !dobra) aspas = false; dobra = true; } else if (acaba(i + 1)) aspas = false; else c += '"'; }
    else if (x === '"' && !c.trim()) { aspas = true; dobra = false; c = ''; }
    else if (x === d) { l.push(limpo(c)); c = ''; }
    else if (x === '\n') { l.push(limpo(c)); linhas.push(l); l = []; c = ''; }
    else c += x;
  }
  if (c || l.length) { l.push(limpo(c)); linhas.push(l); }
  return linhas;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const desc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m));
const coluna = (r) => [...r.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export function linhasXlsx(xml, comp = []) {
  return (String(xml).match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || []).map((row) => {
    const l = [];
    for (const c of row.match(/<c\b[^>]*\/>|<c\b[\s\S]*?<\/c>/g) || []) {
      const [, ref] = c.match(/^<c\b[^>]*\br="([A-Z]+)\d+"/) || [], t = (c.match(/^<c\b[^>]*\bt="(\w+)"/) || [])[1], v = (c.match(/<v[^>]*>([^<]*)<\/v>/) || [])[1];
      const x = t === 's' ? comp[Number(v)] : t === 'inlineStr' ? desc((c.match(/<t\b[^>]*>[^<]*<\/t>/g) || []).map((y) => y.replace(/<[^>]+>/g, '')).join('')) : t || v == null ? desc(v || '') : Number(v);
      l[ref ? coluna(ref) : l.length] = typeof x === 'number' ? x : limpo(x);
    }
    return Array.from(l, (x) => x ?? '');
  });
}
export function linhasOds(xml) {
  return (String(xml).match(/<table:table-row\b[\s\S]*?<\/table:table-row>/g) || []).map((tr) => {
    const l = [];
    for (const c of tr.match(/<table:(covered-)?table-cell\b[^>]*\/>|<table:(covered-)?table-cell\b[\s\S]*?<\/table:(covered-)?table-cell>/g) || []) {
      const cab = c.match(/^<[^>]*>/)[0], vezes = Math.min(200, Number((cab.match(/columns-repeated="(\d+)"/) || [])[1] || 1));
      const data = (cab.match(/office:date-value="([^"]+)"/) || [])[1], num = (cab.match(/office:value="([^"]+)"/) || [])[1];
      const x = data || (num != null ? Number(num) : limpo(desc(c.replace(/<\/text:p>/g, ' ').replace(/<[^>]+>/g, ''))));
      for (let i = 0; i < vezes; i++) l.push(x);
    }
    return l;
  });
}
export const linhasHtml = (t) => (t.match(/<tr\b[\s\S]*?<\/tr>/gi) || []).map((tr) => (tr.match(/<t[dh]\b[\s\S]*?<\/t[dh]>/gi) || []).map((c) => limpo(desc(c.replace(/<[^>]+>/g, ' ')))));

/* O PDF que a impressora do portal gera. Cada página repete o filtro usado e os títulos; o nome do credor ocupa várias linhas da mesma coluna; no fim vêm as somas.
   Cada pedaço de texto vai para a coluna em que está. Devolve a tabela com `meta`: o filtro (entidade, categoria, ano) e as somas do próprio portal, para conferir a leitura. */
const DINHEIRO = /^-?[\d.]+,\d{2}$/;
export function tabelaDoPdf(paginas) {
  const linhas = [], meta = {}; let col = null, reg = null, vinculo = '', somas = null, filtro = '', altura = 0; const TOTAL = /Total\s*(?:de\s*)?Registros/i;
  for (const itens of paginas) {
    const porY = [];
    for (const i of itens) { if (!i.s.trim() || i.y < 20) continue; const l = porY.find((x) => Math.abs(x.y - i.y) < 2); if (l) l.i.push(i); else porY.push({ y: i.y, i: [i] }); }
    porY.sort((a, b) => b.y - a.y);
    let fimTitulo = Infinity, dentro = false, noVinculo = false, topo = '';
    const semTitulo = !!col && !porY.some((l) => l.i.length > 3 && l.i.some((x) => x.s.trim() === 'Credor')); // a última página pode trazer só as somas, sem repetir os títulos
    for (const { y, i } of porY) {
      i.sort((a, b) => a.x - b.x); const t = limpo(i.map((x) => x.s).join(' ')), v = t.match(/^Vínculo: ?\S+ - Descrição: ?(.+)/i);
      altura ||= v || i.some((x) => x.s.trim() === 'Credor') ? y : 0; if (semTitulo && !dentro && y <= altura + 1) { dentro = true; fimTitulo = Infinity; reg = somas && !Object.keys(somas).length ? null : reg; }
      if (v) { vinculo = v[1]; dentro = noVinculo = true; continue; }
      if (i.some((x) => x.s.trim() === 'Credor') && i.length > 3) { // a linha dos títulos; "Data / de / Vencimento" continua nas duas de baixo
        col = i.map((x) => ({ x: x.x, meio: x.x + x.w / 2, t: x.s.trim() })); fimTitulo = y - 22; dentro = true; noVinculo = false; if (somas && Object.keys(somas).length) somas = null; continue;
      }
      if (TOTAL.test(t)) { reg = null; noVinculo = false; continue; }
      if (noVinculo && !/^(Soma: ?)+$/.test(t)) { vinculo += ' ' + t; continue; } // descrição comprida, em duas linhas
      if (!dentro) { topo += ' ' + t; continue; }
      if (!col) continue;
      const de = (x) => { let k = 0; col.forEach((c, j) => { if (c.x <= x.x + 1.5) k = j; }); return k; };
      if (y > fimTitulo && !semTitulo && !/^(Soma: ?)+$/.test(t)) { for (const x of i) { const c = col[de(x)]; c.t += ' ' + x.s.trim(); } continue; }
      if (/^(Soma: ?)+$/.test(t)) { somas = {}; reg = null; continue; }
      const perto = (x) => { const m = x.x + x.w / 2; let k = -1; col.forEach((c, j) => { if (/pag|valor|saldo|empenhado|liquidado/i.test(c.t) && !/data|ordem/i.test(c.t) && (k < 0 || Math.abs(c.meio - m) < Math.abs(col[k].meio - m))) k = j; }); return k < 0 ? de(x) : k; };
      if (somas) { if (!/^\d+$/.test(i[0].s.trim())) { for (const x of i) if (DINHEIRO.test(x.s.trim())) somas[col[perto(x)].t] = dinheiro(x.s.trim()); meta.somas = somas; continue; } somas = null; }
      const posicao = /^posi/i.test(col[0].t), novo = posicao ? /^\d+$/.test(i[0].s.trim()) && de(i[0]) === 0 : i.some((x) => DINHEIRO.test(x.s.trim()));
      if (novo) { reg = col.map(() => ''); reg.vinculo = vinculo; linhas.push(reg); }
      if (reg) for (const x of i) { const k = DINHEIRO.test(x.s.trim()) ? perto(x) : de(x); reg[k] = limpo(reg[k] + ' ' + x.s); }
    }
    filtro ||= (topo.match(/\b(?:Entidade|Ano|Data|Categoria) Igual .*/) || [''])[0];
  }
  if (!col) throw new Error('Não achei a tabela neste PDF. Ele precisa ser o que o portal gera no botão da impressora, embaixo da consulta.');
  const tudo = textoDe(paginas), registros = totalDeRegistros(tudo); if (registros != null) meta.registros = registros; meta.falta = paginasFaltando(tudo, paginas.length);
  for (const p of filtro.split(' / ')) { const [, k, v] = p.match(/^(\S.*?) Igual (.+)$/) || []; if (k) meta[chaveTitulo(k)] = limpo(v); }
  return Object.assign([[...col.map((c) => c.t), 'Vínculo'], ...linhas.map((l) => [...l, l.vinculo])], { meta });
}

/* Olha o conteúdo, não só o nome: portais costumam salvar uma página ou um CSV com a extensão .xls. */
export async function lerTabela(arquivo) {
  const buf = await arquivo.arrayBuffer(), b = new Uint8Array(buf), txt = (z, n) => (z[n] ? z[n]().then((x) => new TextDecoder().decode(x)) : '');
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44) {
    const doc = await abrirPDF(arquivo), paginas = [];
    for (let p = 1; p <= doc.numPages; p++) paginas.push((await (await doc.getPage(p)).getTextContent()).items.map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str })));
    doc.destroy?.();
    if (!paginas.some((p) => p.some((i) => i.s.trim()))) throw new Error('Este PDF é uma imagem, sem texto para ler. Salve o arquivo pelo botão da impressora do portal.');
    // A Ordem Cronológica tem leitura própria, conferida pelas somas; o PDF das outras consultas vira uma tabela comum.
    let ordem = null; try { ordem = tabelaDoPdf(paginas); } catch (e) { /* não tem a coluna Credor */ }
    return ordem && (/Ordem Cronol[óo]gica/i.test(textoDe(paginas.slice(0, 1))) || tipoDasColunas(acharColunas(ordem[0])) === 'ordem') ? ordem : tabelaQualquer(paginas);
  }
  if (b[0] === 0xd0 && b[1] === 0xcf) return linhasXls(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const z = await lerZip(buf);
    if (z['content.xml']) return linhasOds(await txt(z, 'content.xml'));
    if (z['word/document.xml']) { const l = linhasDocx(await txt(z, 'word/document.xml')); if (l.length) return l; throw new Error('Não achei uma tabela neste documento do Word.'); }
    const comp = textosCompartilhados(await txt(z, 'xl/sharedStrings.xml')), abas = Object.keys(z).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((x, y) => x.length - y.length || (x < y ? -1 : 1)), l = [];
    for (const a of abas) for (const x of linhasXlsx(await txt(z, a), comp)) l.push(x);
    if (l.length) return l;
    throw new Error('Não achei uma planilha neste arquivo.');
  }
  const t = textoHtml(buf);
  if (/^\ufeff?\s*[[{]/.test(t)) return linhasJson(t);
  return /<tr\b/i.test(t) ? linhasHtml(t) : lerCsv(t);
}

/* ---------- colunas ---------- */
/* Os nomes que as telas do portal usam. A ordem importa: o primeiro que achar uma coluna livre fica com ela. */
const CAMPOS = {
  cnpj: [/cnpj|cpf/], novo_vencimento: [/novo vencimento/], vence_em: [/vencimento/], pago_em: [/data (de |do )?pagamento/], liquidado_em: [/data (de |da )?liquidacao/],
  a_pagar: [/a pagar$/, /^pagar$/, /^saldo/], pago: [/valor pago/, /total pago/, /^pago$/], valor: [/valor liquid/, /^liquidado$/, /total liquidado/, /valor (do )?empenho/, /^empenhado$/, /^valor$/],
  liquidacao: [/^(n |numero )?(da )?liquidacao$/], empenho: [/^(n o |n |no |numero )?(do )?empenho$/], credor: [/^credor$/, /^credor (nome|razao)/, /fornecedor|favorecido|razao social/], descricao: [/^descricao|^historico|^objeto/],
  vinculo: [/^vinculo/], entidade: [/^entidade$/], data: [/^data$/, /^emissao$/],
};
export function acharColunas(titulos) {
  const nomes = titulos.map(chaveTitulo), usadas = new Set(), c = {};
  for (const [campo, regras] of Object.entries(CAMPOS)) for (const r of regras) {
    const i = nomes.findIndex((n, k) => n && !usadas.has(k) && r.test(n));
    if (i >= 0) { c[campo] = i; usadas.add(i); break; }
  }
  return c;
}
/* De qual tela veio, pelas colunas. Vazio quando não é nenhuma das três. */
export function tipoDasColunas(c) {
  if (c.credor == null) return '';
  if (c.a_pagar != null) return c.liquidado_em != null || c.pago_em != null || c.liquidacao != null ? 'ordem' : 'a_pagar';
  return c.pago != null && (c.pago_em != null || c.data != null) ? 'pagamento' : '';
}

/* ---------- valores ---------- */
export function dinheiro(v) {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  let s = String(v ?? '').replace(/R\$|\s/g, ''); if (!/\d/.test(s)) return null;
  const neg = /^-|^\(.*\)$|-$/.test(s); s = s.replace(/[()-]/g, '');
  if (s.includes(',') && s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); else s = s.replace(/,/g, '');
  const x = Number(s); return Number.isFinite(x) ? (neg ? -1 : 1) * Math.round(x * 100) / 100 : null;
}
export function dia(v) {
  let a, m, d;
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(v)) { const x = Number(v); if (x < 36000 || x > 73000) return null; return new Date(Date.UTC(1899, 11, 30) + Math.floor(x) * 864e5).toISOString().slice(0, 10); } // data do Excel
  const s = String(v ?? '');
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/), iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (br) [, d, m, a] = br; else if (iso) [, a, m, d] = iso; else return null;
  a = Number(a) < 100 ? 2000 + Number(a) : Number(a);
  const x = new Date(Date.UTC(a, m - 1, d)); return a > 1999 && a < 2100 && x.getUTCMonth() === m - 1 && x.getUTCDate() === Number(d) ? x.toISOString().slice(0, 10) : null;
}
/* CNPJ só com 14 posições (vale o novo, com letras). CPF não é guardado. */
export const soCnpj = (v) => { const s = String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^[0-9A-Z]{12}\d{2}$/.test(s) ? s : /^\d{13}$/.test(s) && typeof v === 'number' ? '0' + s : null; };

/* "10342 - 0 / 2025" → "10342/2025"; o subempenho só aparece quando não é zero: "498-1/2026". */
const numeroEmpenho = (v) => { const m = limpo(v).match(/^(\d+) ?- ?(\d+) ?\/ ?(\d{4})$/); return m ? m[1] + (Number(m[2]) ? '-' + m[2] : '') + '/' + m[3] : limpo(v); };
/* As linhas do arquivo → { tipo, itens, ignoradas, entidade, ano, total }. Linhas de total, títulos repetidos e linhas sem credor ficam de fora. */
export function interpretar(linhas) {
  let meta = linhas.meta || {};
  let cab = -1, c = {}, tipo = '';
  for (let i = 0; i < Math.min(linhas.length, 40) && !tipo; i++) { c = acharColunas(linhas[i]); tipo = tipoDasColunas(c); cab = i; }
  if (!tipo) throw new Error('Não reconheci as colunas deste arquivo. Ele precisa vir de uma destas telas do portal: ' + Object.values(TIPOS).join(', ') + '.');
  // Na planilha, o filtro usado no portal vem acima dos títulos: "Entidade Igual … / Categoria Igual … / Ano Igual …".
  if (!linhas.meta) for (const p of linhas.slice(0, cab).flat().map(limpo).join(' / ').split(' / ')) { const [, k, v] = p.match(/^(Entidade|Categoria|Ano)(?: Igual|:) ?(.+)$/i) || []; if (k) meta = { ...meta, [chaveTitulo(k)]: v }; }
  const itens = [], entidades = {}, anos = {}; let ignoradas = 0;
  for (const l of linhas.slice(cab + 1)) {
    if (!l.some((x) => x !== '' && x != null)) continue;
    const v = (k) => (c[k] == null ? '' : l[c[k]] ?? '');
    // "12.345.678/0001-90 - EMPRESA" na mesma coluna: separa o documento do nome.
    let nome = letras(limpo(v('credor'))); const doc = nome.match(/(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|[\d*]{3}\.[\d*]{3}\.[\d*]{3}-[\d*]{2})/);
    if (doc) nome = nome.replace(doc[0], '').replace(/^[\s\-–:|()]+|[\s\-–:|()]+$/g, '');
    nome = nome.replace(/^\d{1,8} - /, '');
    const x = { empenho: numeroEmpenho(v('empenho')), vinculo: limpo(v('vinculo')).slice(0, 120), liquidacao: limpo(v('liquidacao')), descricao: letras(limpo(v('descricao'))).replace(/\b\d{3}\.?\d{3}\.?\d{3}-\d{2}\b/g, '(CPF)').slice(0, 200), cnpj: soCnpj(v('cnpj')) || (doc && soCnpj(doc[0])) || null, credor: nome.slice(0, 160),
      liquidado_em: dia(v('liquidado_em')), vence_em: dia(v('novo_vencimento')) || dia(v('vence_em')), pago_em: dia(v('pago_em')), valor: dinheiro(v('valor')), pago: dinheiro(v('pago')), a_pagar: dinheiro(v('a_pagar')) };
    if (tipo === 'pagamento') { x.pago_em ||= dia(v('data')); x.valor ??= x.pago; }
    const certo = nome && !/^(sub)?tota(l|is)( (geral|do|da|de|dos|das|por)\b.*)?:?$|^credor$/i.test(nome) && (tipo === 'pagamento' ? x.pago != null && x.pago_em : x.a_pagar != null || x.pago != null);
    if (!certo) { ignoradas++; continue; }
    for (const k of Object.keys(x)) if (x[k] === '' || x[k] == null) delete x[k];
    itens.push({ n: itens.length + 1, ...x });
    const e = limpo(v('entidade')); if (e) entidades[e] = (entidades[e] || 0) + 1;
    const a = tipo === 'pagamento' ? x.pago_em.slice(0, 4) : (`${x.liquidacao} ${x.empenho}`.match(/\/(20\d{2})\b/) || [])[1]; if (a) anos[a] = (anos[a] || 0) + 1;
  }
  if (!itens.length) throw new Error('O arquivo tem as colunas certas, mas nenhuma linha com credor e valor.');
  const mais = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k]) => k), soma = (k) => itens.reduce((s, i) => s + Math.round((i[k] || 0) * 100), 0) / 100;
  // O PDF traz as somas do portal: se a leitura não bater com elas, nada é aceito.
  if (meta.registros != null && meta.registros !== itens.length + ignoradas) throw new Error(`O portal diz que o arquivo tem ${meta.registros} linhas e o app leu ${itens.length + ignoradas}. Nada foi salvo; avise o suporte.`);
  if (meta.falta) throw new Error(`Este PDF tem ${qtd(meta.falta.tem, 'página', 'páginas')}, mas o portal diz que são ${meta.falta.total}. Gere de novo no portal e espere terminar de baixar.`);
  // Sem o total de registros, o PDF só vale se estiver com todas as páginas ("Pág 3 / 3") e as somas do fim baterem.
  if (meta.registros == null && linhas.meta && !(meta.falta === false && meta.somas)) throw new Error('Não achei os totais no fim deste PDF, então não dá para conferir se ele está completo. No portal, clique na impressora e escolha XLSX ou CSV, e envie esse arquivo.');
  for (const [t, s] of Object.entries(meta.somas || {})) { const k = Object.entries(acharColunas([t])).map(([x]) => x)[0], campo = c[k] != null && limpo(linhas[cab][c[k]]) === t ? k : null; if (campo && Math.abs(soma(campo) - s) > 0.009) throw new Error(`A soma da coluna "${t}" não bate com a do portal (${reais(soma(campo))} no app, ${reais(s)} no portal). Nada foi salvo; avise o suporte.`); }
  const categoria = CATEGORIAS.find((x) => chaveTitulo(x) === chaveTitulo(meta.categoria)) || '';
  return { tipo, itens, ignoradas, categoria, conferido: !!linhas.meta && !!meta.somas, entidades: meta.entidade ? [meta.entidade] : mais(entidades), anos: tipo !== 'pagamento' && /^\d{4}$/.test(meta.ano) ? [Number(meta.ano)] : mais(anos).map(Number), soma: tipo === 'pagamento' ? soma('pago') : soma('a_pagar'), semVencimento: tipo === 'pagamento' ? 0 : itens.filter((i) => i.a_pagar > 0 && !i.vence_em).length, semCnpj: itens.filter((i) => !i.cnpj).length };
}

/* ---------- o que a tela escreve ---------- */
export const reais = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const curto = (v) => { const n = Number(v || 0), f = (x, d) => x.toLocaleString('pt-BR', { maximumFractionDigits: d }); return 'R$ ' + (Math.abs(n) >= 1e6 ? f(n / 1e6, 1) + ' mi' : Math.abs(n) >= 1e3 ? f(n / 1e3, 0) + ' mil' : f(n, 0)); };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (m) => MESES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(2, 4);
/* Os 12 meses do ano, com zero nos que não têm pagamento e o mesmo mês do ano anterior ao lado. */
export const mesesDoAno = (ano, meses, antes) => MESES.map((nome, i) => { const m = String(i + 1).padStart(2, '0'), x = meses.find((y) => y.mes === `${ano}-${m}`), a = antes.find((y) => y.mes === `${ano - 1}-${m}`); return { mes: `${ano}-${m}`, nome, v: Number(x?.v || 0), n: x?.n || 0, credores: x?.credores || 0, prazo: x?.prazo ?? null, antes: Number(a?.v || 0) }; });
/* Vencimentos em até `max` colunas: os meses mais antigos se juntam numa só. */
export function vencimentos(lista, max = 14) {
  if (lista.length <= max) return lista.map((x) => ({ ...x, v: Number(x.v), nome: mesCurto(x.mes) }));
  const velhos = lista.slice(0, lista.length - max + 1), resto = lista.slice(lista.length - max + 1);
  return [{ mes: velhos.at(-1).mes, nome: 'até ' + mesCurto(velhos.at(-1).mes), v: velhos.reduce((s, x) => s + Number(x.v), 0), n: velhos.reduce((s, x) => s + x.n, 0) }, ...vencimentos(resto, max)];
}
