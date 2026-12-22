/* Feriados: contas sem tela (testadas em tests/feriados.test.mjs).
   Os nacionais são calculados aqui mesmo, sem depender de outro site. Carnaval e Corpus Christi não são feriados nacionais
   por lei (são pontos facultativos): entram pelo arquivo da Prefeitura ou à mão. */
const dois = (n) => String(n).padStart(2, '0');
const isoDe = (a, m, d) => `${a}-${dois(m)}-${dois(d)}`;

/* Domingo de Páscoa (calendário gregoriano) → [mês, dia]. */
export function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const s = h + l - 7 * m + 114;
  return [Math.floor(s / 31), (s % 31) + 1];
}
export function nacionaisDoAno(ano) {
  const [pm, pd] = pascoa(ano), sexta = new Date(ano, pm - 1, pd - 2);
  const l = [
    [1, 1, 'Confraternização Universal'], [sexta.getMonth() + 1, sexta.getDate(), 'Sexta-feira Santa'], [4, 21, 'Tiradentes'],
    [5, 1, 'Dia do Trabalho'], [9, 7, 'Independência do Brasil'], [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'],
    [11, 15, 'Proclamação da República'], [12, 25, 'Natal'],
  ];
  if (ano >= 2024) l.push([11, 20, 'Dia da Consciência Negra']); // Lei 14.759/2023
  return l.map(([m, d, nome]) => ({ dia: isoDe(ano, m, d), nome })).sort((a, b) => a.dia.localeCompare(b.dia));
}

/* Junta os nacionais com o que está no banco (feriados_excecoes): nacional tirado fica com ativo = false. */
export function juntarFeriados(nacionais, banco) {
  const porDia = new Map((banco || []).map((x) => [x.dia, x]));
  const datas = new Set(nacionais.map((x) => x.dia));
  return [
    ...nacionais.map((x) => ({ ...x, ativo: porDia.get(x.dia)?.ativo ?? true, manual: false, tipo: 'nacional' })),
    ...(banco || []).filter((x) => !datas.has(x.dia) && (x.manual || !x.ativo)).map((x) => ({ dia: x.dia, nome: x.nome, ativo: x.ativo, manual: true, tipo: x.tipo === 'facultativo' ? 'facultativo' : 'feriado' })),
  ].sort((a, b) => a.dia.localeCompare(b.dia));
}

/* Confere o que veio do arquivo com o que já está no calendário. */
export function conferirFeriados(achados, atuais) {
  const porDia = new Map(atuais.map((x) => [x.dia, x])), r = { novos: [], jaEstavam: [], tirados: [] };
  for (const f of achados) {
    const a = porDia.get(f.dia);
    if (!a) r.novos.push(f); else if (a.ativo) r.jaEstavam.push({ ...f, atual: a }); else r.tirados.push({ ...f, atual: a });
  }
  return r;
}

/* ---------------------------------------------------------------- leitura do arquivo da Prefeitura (texto → datas) */
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const chao = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const mesDe = (t) => MESES.findIndex((m) => m === chao(t) || m.slice(0, 3) === chao(t).replace('.', '')) + 1;
const M = '(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)';
const DIA = '\\d{1,2}(?:\\s?[ºª°]|o\\b)?';
const RE_DATA = new RegExp(`(?<![\\d./-])(${DIA}(?:\\s*(?:,|e|a|à|até)\\s*(?:dia\\s+)?${DIA})*)(?:\\s+de\\s+|\\s*[/-]\\s*|\\s+)${M}(?![a-zç])\\.?(?:\\s*(?:de|/|-|,)?\\s*((?:19|20)\\d{2}))?`
  + `|(?<![\\d./-])(\\d{1,2})[/.-](\\d{1,2})(?:[/.-](\\d{4}|\\d{2}))?(?![\\d/])`, 'gi');
const SEMANA = /\(?\s*(?<![a-zà-ú])(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:\s*-?\s*feira)?(?![a-zà-ú])(?!\s*-?\s*(?:feira\s+)?(?:santa|da paix|de cinzas))\s*\)?|\(?\s*(?<![a-zà-ú])(?:s[áa]bado|domingo)(?![a-zà-ú])(?!\s+de\s+)\s*\)?/gi;
const APARAR = /^[\s\-–—:;,.|)•*]+|[\s\-–—:;,.|(•*]+$/g;

function diasDoGrupo(t) {
  const dias = []; let ant = null;
  for (const m of t.matchAll(/(,|\be\b|\ba\b|à|até)?\s*(?:dia\s+)?(\d{1,2})/gi)) {
    const n = Number(m[2]);
    if (ant && /^(a|à|até)$/i.test(m[1] || '')) for (let i = ant + 1; i < n; i++) dias.push(i);
    dias.push(n); ant = n;
  }
  return dias;
}
function limparNome(t) {
  let s = String(t).replace(/\s+/g, ' ').replace(SEMANA, ' ')
    .replace(/\(?\s*(?:considerad[oa]s?\s+)?(?:feriados?|pontos?\s+facultativos?|facultativos?)(?:\s+(?:nacional|nacionais|municipal|municipais|estadual|estaduais|religiosos?|c[ií]vic[oa]s?))*(?![a-zà-ú])(?!\s+(?:de|do|da)\s)\s*\)?/gi, ' | ')
    .replace(/^(\s*[|\-–—:;,.()]*\s*)(?:em (?:comemora[çc][ãa]o|homenagem)\s+(?:ao?|à)\s+)/i, '$1');
  s = s.split('|').map((p) => p.replace(APARAR, '').replace(/^(?:e|n?o? ?dia)$/i, '').trim()).filter((p) => /[a-zà-ú]{3}/i.test(p))[0] || '';
  s = s.replace(/^(?:e|a|ou)\s*(?=[,;:–—-])/i, '').replace(APARAR, '');
  if (s.includes('(') && !s.includes(')')) s = s.replace(/\s*\([^)]*$/, '');
  return s.replace(APARAR, '').replace(/^./, (c) => c.toUpperCase()).slice(0, 120);
}
/* Ano a que o documento se refere: "exercício de 2027", "ano de 2027"; senão o ano mais recente que aparece; senão o atual. */
export function anoDoArquivo(texto, atual = new Date().getFullYear()) {
  const t = chao(texto), perto = (a) => a >= atual - 1 && a <= atual + 5;
  const dito = [...t.matchAll(/(?:exercicio|ano|calendario|feriados)(?:\s+(?:civil|letivo|oficial|municipal|municipais|e pontos facultativos|de|do|em|para o|ano|exercicio))*\s+(20\d{2})/g)].map((m) => Number(m[1])).filter(perto);
  if (dito.length) return dito[0];
  const anos = [...t.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1])).filter(perto);
  return anos.length ? Math.max(...anos) : atual;
}
/* Texto do arquivo → [{ dia, nome, tipo }], em ordem e sem repetir dia. */
export function lerFeriados(texto, atual) {
  const ano = anoDoArquivo(texto, atual), achados = new Map();
  const linhas = [];
  for (const crua of String(texto).split(/\r?\n/)) {
    const l = crua.replace(/\s+/g, ' ').trim(); if (!l) { linhas.push(''); continue; }
    linhas.push(l);
  }
  let secao = 'feriado', aberto = null;
  const fechar = () => {
    if (!aberto) return;
    const { quais, antes, depois } = aberto; aberto = null;
    const nome = limparNome(depois) || limparNome(antes); if (!nome) return;
    const tudo = chao(antes + ' ' + depois);
    const tipo = /facultativ/.test(tudo) ? 'facultativo' : /feriado/.test(tudo) ? 'feriado' : secao;
    for (const [mes, d] of quais) {
      const dt = new Date(ano, mes - 1, d); if (!d || dt.getMonth() !== mes - 1) continue;
      const dia = isoDe(ano, mes, d), ja = achados.get(dia);
      if (!ja || (ja.tipo === 'facultativo' && tipo === 'feriado')) achados.set(dia, { dia, nome, tipo });
    }
  };
  for (const l of linhas) {
    const datas = [...l.matchAll(RE_DATA)].filter((m) => {
      const a = m[3] || m[6]; if (a && (a.length === 2 ? 2000 + Number(a) : Number(a)) !== ano) return false;
      if (m[5] && (Number(m[5]) > 12 || Number(m[5]) < 1)) return false;
      const antes = chao(l.slice(0, m.index));
      // data de lei ou decreto ("Lei nº 10, de 2 de maio"), e a data da assinatura ("Indaial, 10 de dezembro de 2026")
      return !/(?:lei|decreto|portaria|resolucao|complementar|medida provisoria)[^;|]{0,40}\d[\d./-]*,?\s*(?:de|em)?\s*$/.test(antes) && !/^indaial(?:\s*[/(-]\s*sc\)?)?,?\s*(?:em\s*)?$/.test(antes);
    });
    if (!datas.length) {
      const c = chao(l).replace(/^(?:[ivxlc]+|[a-z]|\d{1,2})\s*[-–—.)]\s*/, '');
      if (!l || /^(art\b|art\.|§|paragrafo|prefeitura|registre|publique|gabinete)/.test(c)) fechar();
      if (/facultativ/.test(c) && !/feriado/.test(c)) { if (/:$|^[^a-z]*(dos |os )?pontos? facultativos?/.test(c)) { if (!aberto || aberto.depois) { fechar(); secao = 'facultativo'; continue; } } }
      else if (/^[^a-z]*(dos |os |sao )?feriados?\b/.test(c) && !/facultativ/.test(c) && c.length < 80 && (!aberto || limparNome(aberto.depois))) { fechar(); secao = 'feriado'; continue; }
      if (aberto && l && !/;\s*$/.test(aberto.depois) && aberto.depois.length < 160) aberto.depois += ' ' + l;
      continue;
    }
    let pos = 0, junto = [], inicio = '';
    datas.forEach((m, i) => {
      const antes = i === 0 ? l.slice(0, m.index).replace(/^\s*(?:[ivxlc]+|[a-z]|\d{1,2})\s*[-–—.)]\s*/i, '') : '';
      fechar();
      const c = chao(antes); if (/facultativ/.test(c) && /:/.test(antes)) secao = 'facultativo'; else if (/feriado/.test(c) && /:/.test(antes)) secao = 'feriado';
      pos = m.index + m[0].length;
      const fim = i + 1 < datas.length ? datas[i + 1].index : l.length;
      const mes = m[2] ? mesDe(m[2]) : Number(m[5]), depois = l.slice(pos, fim);
      junto.push(...(m[1] ? diasDoGrupo(m[1]) : [Number(m[4])]).map((d) => [mes, d]));
      if (i + 1 < datas.length && /^[\s,]*(?:e|a)?\s*$/i.test(depois.replace(SEMANA, ' '))) { inicio = inicio || antes; return; } // "08/02 e 09/02": o nome vem depois da última
      aberto = { quais: junto, antes: inicio || antes, depois }; junto = []; inicio = '';
    });
  }
  fechar();
  return [...achados.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}
