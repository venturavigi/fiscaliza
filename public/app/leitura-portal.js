/* Leitura dos outros formatos que o Portal da Transparência gera, sem tela (testada em tests/leitura-portal.test.mjs): o PDF de qualquer consulta, o Excel antigo (.xls), o Word (.docx) e o JSON.
   Tudo vira linhas de células, a mesma forma do CSV. O PDF da Ordem Cronológica tem leitura própria, em transparencia-regras.js. */
import { qtd } from './regras.js?v=4475add1';
const limpo = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g, ' ').replace(/\s+/g, ' ').trim();
const VALOR = /^(R\$ ?)?-?[\d.]*\d(,\d+)?%?$|^\d{1,2}\/\d{1,2}\/\d{2,4}$/, NUM = /^(R\$ ?)?-?[\d.]*\d(,\d+)?%?$/;
/* O portal escreve "Total de Registros" no fim. O texto inteiro, linha por linha: vale também quando o número saiu em outra altura ou a página do fim não repete os títulos. */
export const totalDeRegistros = (texto) => { const m = [...texto.matchAll(/Total\s*(?:de\s*)?Registros\s*:?\s*([\d.]+)/gi)].at(-1); return m ? Number(m[1].replace(/\./g, '')) : null; };
/* "Pág 3 / 181" na última página. → faltam páginas? */
export const paginasFaltando = (texto, n) => { const m = [...texto.matchAll(/P[áa]g(?:ina)?\.?:?\s*(\d+)\s*(?:\/|de)\s*(\d+)/gi)].at(-1); return m ? Number(m[2]) > n && { tem: n, total: Number(m[2]) } : null; };
export const emLinhas = (itens) => { const l = []; for (const i of itens) { if (!i.s.trim()) continue; const x = l.find((y) => Math.abs(y.y - i.y) < 2); if (x) x.i.push(i); else l.push({ y: i.y, i: [i] }); } for (const x of l) x.i.sort((a, b) => a.x - b.x); return l.sort((a, b) => b.y - a.y); };
export const textoDe = (paginas) => paginas.map((p) => emLinhas(p).map((l) => limpo(l.i.map((x) => x.s).join(' '))).join('\n')).join('\n');

/* Uma tabela qualquer em PDF. paginas: [[{ x, y, w, s }]]. Os títulos se repetem em cada página; a célula comprida continua nas linhas de baixo. Se o PDF diz quantos registros tem e a leitura não chega nesse número, dá erro. */
export function tabelaQualquer(paginas) {
  const erro = (t) => new Error(t + ' No portal, clique na impressora e escolha XLSX ou CSV, e envie esse arquivo.'), pags = paginas.map((p) => emLinhas(p).filter((l) => l.y >= 20)), falta = paginasFaltando(textoDe(paginas), paginas.length);
  if (falta) throw erro(`Este PDF tem ${qtd(falta.tem, 'página', 'páginas')}, mas o portal diz que são ${falta.total}.`);
  const texto = (l) => limpo(l.i.map((x) => x.s).join(' ')), juntar = (l) => { const r = []; for (const x of l.i) { const u = r.at(-1); if (u && x.x - (u.x + u.w) < 2.3) { u.s += ' ' + x.s; u.w = x.x + x.w - u.x; } else r.push({ ...x }); } return r; };
  const titulo = (l) => { const c = juntar(l); return c.length > 2 && !/ Igual |P[áa]g\b|^Soma|Total de/i.test(texto(l)) && !c.some((x) => VALOR.test(x.s.trim()) || /:\s*\S/.test(x.s)); };
  const primeira = pags[0] || [], h = primeira.findIndex(titulo); if (h < 0) throw erro('Não achei uma tabela neste PDF.');
  const chave = texto(primeira[h]), acima = primeira.slice(0, h).map((l) => [texto(l)]);
  // Os títulos podem ocupar várias linhas: seguem enquanto o espaço entre elas é o mesmo e não aparece um valor.
  let n = 1; const espaco = primeira[h + 1] ? primeira[h].y - primeira[h + 1].y : 0;
  while (primeira[h + n + 1] && !primeira[h + n].i.some((x) => VALOR.test(x.s.trim())) && primeira[h + n - 1].y - primeira[h + n].y <= espaco * 1.1 && primeira[h + n].y - primeira[h + n + 1].y > 0 && primeira[h + n].i.length <= primeira[h].i.length && primeira.slice(h + n + 1).some((l) => l.i.some((x) => VALOR.test(x.s.trim()))) && (primeira[h + n].y - primeira[h + n + 1].y > espaco * 1.1 || !primeira[h + n + 1].i.some((x) => VALOR.test(x.s.trim())))) n++;
  // "Valor" e "Total" lado a lado são um título só, a não ser que os dados comecem embaixo do segundo: aí são duas colunas.
  const dados = pags.flatMap((p) => p.filter((l) => l.y < primeira[h].y && l.i.some((x) => VALOR.test(x.s.trim())))), temDados = (x) => dados.filter((l) => l.i.some((y) => Math.abs(y.x - x.x) < (NUM.test(y.s.trim()) ? 5 : 1.5))).length >= Math.max(1, dados.length * 0.1);
  const col = []; for (const x of primeira[h].i) { const u = col.at(-1); if (u && x.x - u.f < 2.3 && !temDados(x)) { u.t += ' ' + x.s.trim(); u.f = x.x + x.w; } else col.push({ x: x.x, f: x.x + x.w, t: x.s.trim() }); }
  const de = (x) => { let k = 0; col.forEach((c, j) => { if (c.x <= x.x + 1.5) k = j; }); return k; };
  for (const l of primeira.slice(h + 1, h + n)) for (const x of l.i) { const c = col[de(x)]; c.t += ' ' + x.s.trim(); c.f = Math.max(c.f, x.x + x.w); }
  const perto = (x) => { const d = (c) => Math.min(Math.abs(c.x - x.x), Math.abs((c.x + c.f) / 2 - (x.x + x.w / 2)), Math.abs(c.f - (x.x + x.w))); return col.reduce((m, c, j) => (d(c) < d(col[m]) ? j : m), 0); };
  // As linhas de dados, sem o alto da página, os títulos repetidos, os grupos ("Vínculo: 1 - Descrição: …") e as somas.
  const linhas = []; let somando = false;
  for (const [p, ls] of pags.entries()) {
    const t = ls.findIndex((l) => texto(l) === chave), ini = t >= 0 ? t + n : ls.findIndex((l) => l.y <= primeira[h].y + 1); let antes = null, novoGrupo = true; if (ini < 0) continue;
    for (const l of ls.slice(ini)) {
      const s = texto(l); if (/^(Soma:? ?)+$/i.test(s)) { somando = true; continue; }
      if (/Total\s*(de\s*)?Registros/i.test(s) || /^(sub)?total\b/i.test(s) || /^\S[^:]{1,30}: ?.* - Descrição:/i.test(s) || s === chave) { novoGrupo = true; continue; }
      if (somando && l.i.every((x) => NUM.test(x.s.trim()))) { novoGrupo = true; continue; } somando = false;
      const cel = col.map(() => ''); for (const x of l.i) { const k = NUM.test(x.s.trim()) && /,\d/.test(x.s) ? perto(x) : de(x); cel[k] = limpo(cel[k] + ' ' + x.s); }
      linhas.push({ cel, vao: novoGrupo || antes == null ? Infinity : antes - l.y, p }); antes = l.y; novoGrupo = false;
    }
  }
  if (!linhas.length) throw erro('O PDF tem os títulos, mas nenhuma linha com dados.');
  const vaos = linhas.map((l) => l.vao).filter((v) => v < Infinity), menor = vaos.length ? Math.min(...vaos) : 0, cheias = (l) => l.cel.filter(Boolean).length, registros = totalDeRegistros(textoDe(paginas));
  const montar = (novo) => { const r = []; for (const l of linhas) if (!r.length || novo(l)) r.push([...l.cel]); else l.cel.forEach((v, k) => { if (v) r.at(-1)[k] = limpo(r.at(-1)[k] + ' ' + v); }); return r; };
  // Três jeitos de separar os registros: o espaço maior entre eles, a primeira coluna preenchida, ou uma linha para cada. Vale o que dá o total que o portal escreveu.
  const jeitos = [montar((l) => l.vao > menor * 1.2), montar((l) => l.cel[0] && cheias(l) >= Math.max(2, col.length / 2)), montar(() => true)], media = (f) => { const l = linhas.filter(f); return l.length ? l.reduce((s, x) => s + cheias(x), 0) / l.length : 0; };
  const certo = registros != null ? jeitos.find((r) => r.length === registros) : media((l) => l.vao <= menor * 1.2) < media((l) => l.vao > menor * 1.2) * 0.7 ? jeitos[0] : jeitos[2];
  if (!certo) throw erro(`O portal diz que este PDF tem ${qtd(registros, 'linha', 'linhas')} e o app não conseguiu separar todas.`);
  return Object.assign([...acima, col.map((c) => c.t), ...certo], { pdf: { conferido: registros != null } });
}

/* ---------- Excel antigo (.xls, BIFF8) ---------- */
export function linhasXls(buf) {
  const d = new DataView(buf), u16 = (p) => d.getUint16(p, true), u32 = (p) => d.getUint32(p, true), S = 1 << u16(30), pos = (s) => (s + 1) * S, FIM = 0xfffffffa, fat = [], blocos = [];
  for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < FIM) blocos.push(s); }
  for (let s = u32(68), k = 0; s < FIM && k < 1e4; k++) { for (let i = 0; i < S / 4 - 1; i++) { const x = u32(pos(s) + i * 4); if (x < FIM) blocos.push(x); } s = u32(pos(s) + S - 4); }
  for (const s of blocos) for (let i = 0; i < S / 4; i++) fat.push(u32(pos(s) + i * 4));
  const cadeia = (s, tab, tam, ler) => { const p = []; for (let k = 0; s < FIM && k <= tab.length; k++) { p.push(ler(s)); s = tab[s] ?? FIM; } const r = new Uint8Array(p.length * tam); p.forEach((x, i) => r.set(x, i * tam)); return r; };
  const setor = (s) => new Uint8Array(buf, pos(s), Math.min(S, Math.max(0, buf.byteLength - pos(s)))), dir = cadeia(u32(48), fat, S, setor), dv = new DataView(dir.buffer), ent = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) ent.push({ nome: new TextDecoder('utf-16le').decode(dir.subarray(p, p + Math.max(0, dv.getUint16(p + 64, true) - 2))), ini: dv.getUint32(p + 116, true), tam: dv.getUint32(p + 120, true) });
  const wb = ent.find((e) => /^(workbook|book)$/i.test(e.nome)); if (!wb) throw new Error('Não achei uma planilha neste arquivo.');
  let b;
  if (wb.tam >= u32(56)) b = cadeia(wb.ini, fat, S, setor); else { const mini = cadeia(ent[0].ini, fat, S, setor), mf = cadeia(u32(60), fat, S, setor), mv = new DataView(mf.buffer), t = []; for (let i = 0; i + 4 <= mf.length; i += 4) t.push(mv.getUint32(i, true)); b = cadeia(wb.ini, t, 64, (s) => mini.subarray(s * 64, s * 64 + 64)); }
  b = b.subarray(0, wb.tam); const v = new DataView(b.buffer, b.byteOffset, b.length), h = (p) => v.getUint16(p, true), w = (p) => v.getUint32(p, true), abas = [], sst = []; let aba = null;
  const letras = (p, n, dois) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dois ? h(p + i * 2) : b[p + i]); return s; };
  const rk = (x) => { let n; if (x & 2) n = x >> 2; else { const t = new DataView(new ArrayBuffer(8)); t.setUint32(4, x & 0xfffffffc, true); n = t.getFloat64(0, true); } return x & 1 ? n / 100 : n; }, por = (p, x) => { if (aba) (aba[h(p)] ??= [])[h(p + 2)] = x; };
  // A lista de textos continua em outros blocos; no meio de um texto, o bloco novo começa dizendo de novo se são 1 ou 2 bytes por letra.
  const lerSST = (partes) => { let i = 0, p = partes[0][0] + 8, fim = partes[0][1]; const total = w(partes[0][0] + 4), virar = () => { while (p >= fim && i + 1 < partes.length) { i++; [p, fim] = partes[i]; } }, pular = (n) => { while (n > 0) { virar(); const k = Math.min(n, fim - p); if (k <= 0) return; p += k; n -= k; } };
    while (sst.length < total) { virar(); if (p + 3 > fim) break; let n = h(p), f = b[p + 2]; p += 3; const rico = f & 8 ? h(p) : 0; if (f & 8) p += 2; const ext = f & 4 ? w(p) : 0; if (f & 4) p += 4; let s = '';
      while (n > 0) { if (p >= fim) { if (i + 1 >= partes.length) break; i++; [p, fim] = partes[i]; f = b[p++]; } const t = f & 1 ? 2 : 1, k = Math.min(n, Math.floor((fim - p) / t)); if (!k) break; s += letras(p, k, f & 1); p += k * t; n -= k; }
      sst.push(limpo(s)); pular(rico * 4 + ext); } };
  let formula = null;
  for (let p = 0; p + 4 <= b.length;) {
    const op = h(p), n = h(p + 2), q = p + 4; p = q + n; if (p > b.length) break;
    if (op === 0x809) { if (h(q) < 0x600) throw new Error('Este Excel é de uma versão muito antiga. Abra no Excel, use "Salvar como", escolha .xlsx e envie de novo.'); if (h(q + 2) === 0x10) abas.push((aba = [])); else aba = null; }
    else if (op === 0x2f) throw new Error('Esta planilha tem senha. Salve sem senha e envie de novo.');
    else if (op === 0xfc) { const partes = [[q, q + n]]; while (p + 4 <= b.length && h(p) === 0x3c) { partes.push([p + 4, p + 4 + h(p + 2)]); p += 4 + h(p + 2); } lerSST(partes); }
    else if (op === 0xfd) por(q, sst[w(q + 6)] ?? ''); else if (op === 0x203) por(q, v.getFloat64(q + 6, true)); else if (op === 0x27e) por(q, rk(v.getInt32(q + 6, true)));
    else if (op === 0xbd) { for (let k = 0; k < (n - 6) / 6; k++) if (aba) (aba[h(q)] ??= [])[h(q + 2) + k] = rk(v.getInt32(q + 6 + k * 6, true)); }
    else if (op === 0x204) por(q, limpo(letras(q + 9, h(q + 6), b[q + 8] & 1))); else if (op === 6) { if (h(q + 12) === 0xffff) formula = q; else por(q, v.getFloat64(q + 6, true)); }
    else if (op === 0x207 && formula != null) { por(formula, limpo(letras(q + 3, h(q), b[q + 2] & 1))); formula = null; }
  }
  const l = abas.flatMap((a) => Array.from(a, (x) => Array.from(x || [], (y) => y ?? ''))); if (!l.some((x) => x.length)) throw new Error('Não achei uma planilha neste arquivo.'); return l;
}

/* ---------- Word e JSON ---------- */
const DESC = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const linhasDocx = (xml) => (String(xml).match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []).map((tr) => (tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || []).map((c) => limpo(c.replace(/<\/w:p>/g, ' ').replace(/<[^>]+>/g, '').replace(/&(\w+);/g, (m, e) => DESC[e] ?? m))));
export function linhasJson(t) {
  let o; try { o = JSON.parse(t.replace(/^\ufeff/, '')); } catch (e) { throw new Error('Este arquivo JSON está incompleto ou com erro. Gere de novo no portal.'); }
  const achar = (x) => { if (Array.isArray(x)) return x.length && x.every((y) => y && typeof y === 'object') ? x : null; let m = null; if (x && typeof x === 'object') for (const y of Object.values(x)) { const r = achar(y); if (r && (!m || r.length > m.length)) m = r; } return m; };
  const l = achar(o); if (!l) throw new Error('Não achei uma tabela neste arquivo JSON.'); if (Array.isArray(l[0])) return l;
  const cs = [...new Set(l.flatMap((x) => Object.keys(x)))]; return [cs.map((c) => limpo(c.replace(/_/g, ' '))), ...l.map((x) => cs.map((c) => (x[c] == null || typeof x[c] === 'object' ? '' : x[c])))];
}
