/* Uso sem internet: as contas, sem tela nem rede (testadas em tests/offline.test.mjs). Quem usa é o offline.js.
   - consultar: responde, com a cópia guardada no aparelho, os mesmos pedidos que o app faz ao banco (filtros, ordem, limite).
   - aplicarFila: mostra por cima da cópia o que a pessoa mudou sem internet e ainda não foi enviado.
   - camposMudados / conflitos: mandam só o que a pessoa mudou e percebem quando outra pessoa mexeu no mesmo campo.
   - buscarNormas / buscarArquivos / termosDaBusca: a busca da Legislação e dos Arquivos feita no aparelho. */

export const GRAVAVEIS = ['agendamentos', 'retornos']; // o que dá para incluir, mudar e apagar sem internet
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ---------- consultas ---------- */
/* Separa por vírgula sem quebrar o que está entre aspas ou parênteses. */
function separar(t) {
  const out = []; let nivel = 0, aspas = false, atual = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\\' && aspas) { atual += c + (t[++i] ?? ''); continue; }
    if (c === '"') aspas = !aspas;
    if (!aspas && c === '(') nivel++;
    if (!aspas && c === ')') nivel--;
    if (c === ',' && !aspas && !nivel) { out.push(atual); atual = ''; } else atual += c;
  }
  if (atual) out.push(atual);
  return out;
}
const semAspas = (t) => (/^".*"$/.test(t) ? t.slice(1, -1).replace(/\\(.)/g, '$1') : t);
const DATA_HORA = /^\d{4}-\d{2}-\d{2}T/;
function comparar(a, b) {
  if (typeof a === 'number') return a - Number(b);
  if (DATA_HORA.test(a) && DATA_HORA.test(b)) return new Date(a) - new Date(b);
  a = String(a); b = String(b); return a < b ? -1 : a > b ? 1 : 0;
}
function condicao(coluna, expr) {
  if (expr.startsWith('not.')) { // como no banco: "não igual" também deixa de fora o vazio
    const f = condicao(coluna, expr.slice(4)), nulo = /^not\.is\./.test(expr);
    return (r) => (nulo || r[coluna] != null) && !f(r);
  }
  const p = expr.indexOf('.'), op = expr.slice(0, p), v = expr.slice(p + 1);
  if (op === 'is') return (r) => (v === 'null' ? r[coluna] == null : String(r[coluna]) === v);
  if (op === 'in') { const vs = new Set(separar(v.slice(1, -1)).map(semAspas)); return (r) => r[coluna] != null && vs.has(String(r[coluna])); }
  if (op === 'like' || op === 'ilike') { // % ou * no lugar de qualquer texto, _ de uma letra
    const re = new RegExp('^' + v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '[^]*').replace(/_/g, '[^]') + '$', op === 'ilike' ? 'i' : '');
    return (r) => r[coluna] != null && re.test(String(r[coluna]));
  }
  const testes = { eq: (c) => c === 0, neq: (c) => c !== 0, gt: (c) => c > 0, gte: (c) => c >= 0, lt: (c) => c < 0, lte: (c) => c <= 0 };
  if (!testes[op]) throw new Error('Filtro sem suporte fora da internet: ' + op);
  return (r) => r[coluna] != null && testes[op](comparar(r[coluna], v));
}
function grupo(t, junta) {
  const fs = separar(t.replace(/^\(|\)$/g, '')).map((x) => {
    const g = /^(or|and)(\(.*\))$/.exec(x); if (g) return grupo(g[2], g[1]);
    const p = x.indexOf('.'); return condicao(x.slice(0, p), x.slice(p + 1));
  });
  return (r) => (junta === 'or' ? fs.some((f) => f(r)) : fs.every((f) => f(r)));
}
const FORA = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);
export const filtroDe = (params) => {
  const fs = [...params].filter(([k]) => !FORA.has(k)).map(([k, v]) => (k === 'or' || k === 'and' ? grupo(v, k) : condicao(k, v)));
  return (r) => fs.every((f) => f(r));
};
/* params: URLSearchParams do pedido. Devolve { linhas, total } (total antes do limite). */
export function consultar(linhas, params) {
  let out = linhas.filter(filtroDe(params));
  const total = out.length, ordem = params.get('order');
  if (ordem) {
    const cs = ordem.split(',').map((x) => { const [c, ...m] = x.split('.'); const desc = m.includes('desc');
      return { c, desc, nulosAntes: m.includes('nullsfirst') || (desc && !m.includes('nullslast')) }; });
    out = [...out].sort((a, b) => {
      for (const { c, desc, nulosAntes } of cs) {
        const x = a[c], y = b[c];
        if (x == null || y == null) { if (x == null && y == null) continue; return (x == null) === nulosAntes ? -1 : 1; }
        const d = typeof x === 'string' && !/^\d/.test(x) ? x.localeCompare(y, 'pt-BR') : comparar(x, y);
        if (d) return desc ? -d : d;
      }
      return 0;
    });
  }
  const ini = Number(params.get('offset') || 0), lim = params.get('limit');
  out = out.slice(ini, lim == null ? undefined : ini + Number(lim));
  const cols = (params.get('select') || '*').split(',').map((x) => x.trim());
  if (!cols.includes('*')) out = out.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
  return { linhas: out, total };
}

/* ---------- fila do que foi feito sem internet ---------- */
const somaDias = (s, n) => { const [a, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
/* O que o banco calcula sozinho ao gravar (para a tela mostrar igual antes de enviar). */
const PADROES = {
  agendamentos: { participantes: '', observacao: '', endereco: '', equipes: [], extras: {}, cnpj: null, duracao_min: 30 },
  retornos: { endereco: '', observacao: '', extras: {}, cnpj: null, em_contato: false, concluido_em: null, fiscal_id: null, anterior_id: null },
};
export function completar(tabela, r, { diasExtra = 1 } = {}) {
  const x = { ...PADROES[tabela], ...r };
  if (tabela === 'agendamentos' && x.hora && x.hora.length === 5) x.hora += ':00';
  if (tabela === 'retornos' && x.data_vistoria) { x.dias_extra = x.dias_extra ?? diasExtra; x.data_retorno = somaDias(x.data_vistoria, Number(x.dias_retorno) + Number(x.dias_extra)); }
  return x;
}
/* op: { n, tabela, tipo: 'incluir' | 'mudar' | 'apagar', id, dados, base, quem, quando } */
export function aplicarFila(tabela, linhas, fila, cfg) {
  const ops = fila.filter((o) => o.tabela === tabela); if (!ops.length) return linhas;
  const m = new Map(linhas.map((r) => [r.id, r]));
  for (const o of ops) {
    if (o.tipo === 'apagar') m.delete(o.id);
    else if (o.tipo === 'incluir') { if (!m.has(o.id)) m.set(o.id, completar(tabela, { ...o.dados, id: o.id, criado_por: o.quem, criado_em: o.quando, atualizado_por: o.quem, atualizado_em: o.quando }, cfg)); }
    else if (m.has(o.id)) m.set(o.id, completar(tabela, { ...m.get(o.id), ...o.dados, atualizado_por: o.quem, atualizado_em: o.quando }, cfg));
  }
  return [...m.values()];
}
/* "08:00" e "08:00:00" são a mesma hora; a ordem das chaves e a dos itens de uma lista não contam. */
export function igual(a, b) {
  const n = (v) => {
    if (v == null) return null;
    if (Array.isArray(v)) return v.map(n).map((x) => JSON.stringify(x)).sort();
    if (typeof v === 'object') return Object.keys(v).sort().map((k) => [k, n(v[k])]);
    return typeof v === 'string' && /^\d{2}:\d{2}:00$/.test(v) ? v.slice(0, 5) : v;
  };
  return JSON.stringify(n(a)) === JSON.stringify(n(b));
}
/* O formulário manda a ficha inteira: fica só o que mudou, para não desfazer o que outra pessoa mudou em outro campo. */
export const camposMudados = (antes, dados) => Object.fromEntries(Object.entries(dados).filter(([k, v]) => !igual(antes?.[k], v)));
export const partes = (r, campos) => Object.fromEntries(campos.map((k) => [k, r?.[k] ?? null]));
/* Campos que outra pessoa mudou enquanto o aparelho estava sem internet, com valor diferente do que a pessoa escreveu. */
export function conflitos(op, noBanco) {
  if (!op.base) return [];
  if (op.tipo === 'apagar') return Object.keys(op.base).filter((k) => k in noBanco && !igual(op.base[k], noBanco[k]));
  return Object.keys(op.dados).filter((k) => !igual(op.base[k], noBanco[k]) && !igual(op.dados[k], noBanco[k]));
}

/* ---------- buscas ---------- */
const COMUNS = new Set('a o as os um uma uns umas de da do das dos em no na nos nas por para pra com sem e ou que se ao aos à às pelo pela pelos pelas seu sua seus suas ser é são'.split(' ').map(semAcento));
const so = (t) => semAcento(t).split(/[^a-z0-9]+/).filter(Boolean);
/* Radical simples: tira plural e terminações comuns. "alimentos" → "aliment", "sanitárias" → "sanitari". */
export function radical(p) {
  if (p.length < 5 || /\d/.test(p)) return p.length > 3 ? p.replace(/s$/, '') : p;
  // A comparação é pelo começo da palavra: o radical serve para o singular, o plural, o masculino e o feminino.
  const w = p.replace(/(oes|aes|ao)$/, '').replace(/ais$|al$/, 'a').replace(/eis$|el$/, 'e').replace(/ns$|m$/, '').replace(/s$/, '');
  return w.length > 4 ? w.replace(/[aeo]$/, '') : w.length < 4 ? p.replace(/s$/, '') : w;
}
export function termosDaBusca(q, sinonimos) {
  const qn = ' ' + so(q).join(' ') + ' ', out = new Set();
  for (const s of sinonimos) if (s.termos.some((t) => so(t).length && qn.includes(' ' + so(t).join(' ') + ' '))) s.termos.forEach((t) => out.add(t));
  return [...out].sort();
}
/* Cada parte da busca vira uma lista de alternativas (a palavra ou os sinônimos dela); a norma precisa ter todas as partes. */
function expandir(q, sinonimos) {
  let resto = ' ' + so(q).join(' ') + ' '; const alts = [];
  for (const s of sinonimos) {
    let achou = false;
    for (const t of [...s.termos].sort((a, b) => b.length - a.length)) { const w = ' ' + so(t).join(' ') + ' '; if (w.trim() && resto.includes(w)) { achou = true; resto = resto.replaceAll(w, ' '); } }
    if (achou) alts.push(s.termos.map((t) => so(t).filter((w) => !COMUNS.has(w)).map(radical)).filter((x) => x.length));
  }
  for (const w of resto.trim().split(/\s+/)) if (w && !COMUNS.has(w)) alts.push([[radical(w)]]);
  return alts.filter((a) => a.length);
}
/* Palavras do texto com a posição delas no original (para marcar o trecho). */
function palavras(texto) {
  const out = []; const re = /[\p{L}\p{N}]+/gu; let m;
  while ((m = re.exec(texto))) for (const p of so(m[0])) out.push({ p, i: m.index, f: m.index + m[0].length });
  return out;
}
/* Onde aparece uma sequência de radicais (palavras comuns no meio não atrapalham). */
function achar(ps, seq) {
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    if (!ps[i].p.startsWith(seq[0])) continue;
    let k = 1, j = i + 1;
    while (k < seq.length && j < ps.length) { if (ps[j].p.startsWith(seq[k])) { k++; j++; } else if (COMUNS.has(ps[j].p)) j++; else break; }
    if (k === seq.length) out.push([i, j - 1]);
  }
  return out;
}
function trecho(texto, ps, marcas) {
  const ini = Math.max(0, marcas[0][0] - 12), fim = Math.min(ps.length - 1, ini + 40);
  let out = '', pos = ps[ini].i;
  for (const [a, b] of marcas) { if (b > fim || ps[a].i < pos) continue; out += texto.slice(pos, ps[a].i) + '\x01' + texto.slice(ps[a].i, ps[b].f) + '\x02'; pos = ps[b].f; }
  return (ini ? '… ' : '') + out + texto.slice(pos, ps[fim].f) + (fim < ps.length - 1 ? ' …' : '');
}
export function buscarNormas({ q, limite = 60 }, { normas, dispositivos, sinonimos }) {
  const alts = expandir(q, sinonimos); if (!alts.length) return [];
  const frase = so(q).filter((w) => !COMUNS.has(w)).map(radical), out = [];
  const ver = (r, texto, peso) => {
    const limpo = String(texto || '').replace(/~~/g, ''), base = semAcento(limpo);
    if (!alts.every((a) => a.some((seq) => seq.every((w) => base.includes(w))))) return; // descarta logo a maioria
    const ps = palavras(limpo), achados = alts.map((a) => a.flatMap((seq) => achar(ps, seq)));
    if (achados.some((x) => !x.length)) return;
    const marcas = achados.flat().sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    const nota = (Math.min(1, marcas.length / 10) + Math.min(0.5, 5 / Math.max(10, ps.length))) * peso * (r.revogado ? 0.4 : 1) + (achar(ps, frase).length ? 1 : 0);
    out.push({ ...r, trecho: trecho(limpo, ps, marcas), nota });
  };
  for (const d of dispositivos) ver({ norma_id: d.norma_id, dispositivo_id: d.id, ordem: d.ordem, rotulo: d.rotulo, revogado: d.revogado }, d.texto, 1);
  for (const n of normas) ver({ norma_id: n.id, dispositivo_id: null, ordem: -1, rotulo: 'Ementa', revogado: false }, n.ementa, 1.5);
  return out.sort((a, b) => b.nota - a.nota).slice(0, Math.max(1, Math.min(limite, 200)));
}
export function buscarArquivos({ termo, p_aba = 'legislacao', limite = 200 }, arquivos) {
  const ws = semAcento(String(termo || '').trim()).split(/\s+/).filter((w) => w.length >= 2); if (!ws.length) return [];
  return arquivos.filter((a) => a.aba === p_aba).filter((a) => { const b = semAcento((a.texto || '') + ' ' + a.nome + ' ' + (a.titulo || '')); return ws.every((w) => b.includes(w)); })
    .sort((a, b) => (a.criado_em < b.criado_em ? 1 : -1)).slice(0, limite).map((a) => {
      const tx = String(a.texto || '').replace(/\s+/g, ' '), i = semAcento(tx).indexOf(ws[0]);
      return { id: a.id, trecho: i < 0 ? '' : (i > 90 ? '…' : '') + tx.slice(Math.max(0, i - 90), Math.max(0, i - 90) + 240) + '…' };
    });
}
