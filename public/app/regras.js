/* Contas das abas que não dependem da tela (testadas em tests/vigilancia.test.mjs). */

/* "1 arquivo", "3 arquivos": o número com a palavra certa, sem "(s)". */
export const qtd = (n, um, varios) => `${Number(n || 0).toLocaleString('pt-BR')} ${Number(n) === 1 ? um : varios}`;
const dia = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const difDias = (a, b) => Math.round((dia(a) - dia(b)) / 86400000);

/* Situação do retorno: junta as colunas Status e Dias em atraso da planilha numa só. */
export function situacao(r, hoje) {
  if (r.concluido_em) return { atraso: false, feito: true, texto: 'Concluído em ' + r.concluido_em.slice(8, 10) + '/' + r.concluido_em.slice(5, 7) };
  const d = difDias(hoje, r.data_retorno);
  if (d > 0 && r.em_contato) return { atraso: true, contato: true, dias: d, texto: 'Em contato · atrasado há ' + d + (d === 1 ? ' dia' : ' dias') };
  if (d > 0) return { atraso: true, dias: d, texto: 'Atrasado há ' + d + (d === 1 ? ' dia' : ' dias') };
  if (d === 0) return { atraso: false, dias: 0, texto: 'Retorno hoje' };
  return { atraso: false, dias: d, texto: 'Faltam ' + -d + (d === -1 ? ' dia' : ' dias') };
}
/* Ordem da lista: atrasados primeiro (o mais atrasado no topo), depois pela data de retorno; concluídos no fim. */
export function ordenarRetornos(lista, hoje) {
  return lista.slice().sort((a, b) => {
    const sa = situacao(a, hoje), sb = situacao(b, hoje);
    if (sa.feito !== sb.feito) return sa.feito ? 1 : -1;
    if (sa.feito) return String(b.concluido_em).localeCompare(String(a.concluido_em));
    return String(a.data_retorno).localeCompare(String(b.data_retorno));
  });
}

/* Linhas copiadas da planilha (Ctrl+C no Google Planilhas = separadas por tabulação) ou um CSV. */
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
/* Data que não existe no calendário (31/02) volta vazia: o banco recusaria a importação inteira. */
const existe = (y, m, d) => { const x = new Date(Date.UTC(+y, m - 1, +d)); return y.length === 4 && +y >= 1900 && x.getUTCMonth() === m - 1 && x.getUTCDate() === +d ? `${y}-${m}-${d}` : ''; };
export function lerData(t) {
  const s = String(t || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return existe(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (!m) return '';
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return existe(y, m[2].padStart(2, '0'), m[1].padStart(2, '0'));
}
function dividirLinha(l, sep) {
  if (sep === '\t') return l.split('\t');
  const out = []; let cur = '', aspas = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') { if (aspas && l[i + 1] === '"') { cur += '"'; i++; } else aspas = !aspas; }
    else if (c === sep && !aspas) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur); return out;
}
export function lerPlanilha(texto, diasExtra = 1) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!linhas.length) return { itens: [], ignoradas: 0, motivos: [] };
  const sep = linhas[0].includes('\t') ? '\t' : (linhas[0].split(';').length > linhas[0].split(',').length ? ';' : ',');
  let cols = { est: 0, end: 1, vis: 2, dias: 3, ret: 4, obs: 7 };
  let inicio = 0;
  const cab = dividirLinha(linhas[0], sep).map(norm);
  if (cab.some((c) => c.includes('estabelecimento'))) {
    inicio = 1;
    const ach = (f) => cab.findIndex(f);
    cols = {
      est: ach((c) => c.includes('estabelecimento')),
      end: ach((c) => c.includes('endereco')),
      vis: ach((c) => c.includes('vistoria')),
      dias: ach((c) => c.includes('dias para') || c === 'dias' || c.includes('prazo')),
      ret: ach((c) => c.includes('data retorno') || c === 'retorno'),
      obs: ach((c) => c.includes('obs')),
    };
    if (cols.obs < 0) cols.obs = cab.length > 7 ? 7 : -1;
  }
  const itens = [], motivos = []; // motivos: o que falta em cada linha que ficou de fora
  for (const l of linhas.slice(inicio)) {
    const c = dividirLinha(l, sep).map((x) => x.trim());
    const est = c[cols.est] || '', vis = lerData(c[cols.vis]);
    let dias = parseInt(String(c[cols.dias] || '').replace(/\D/g, ''), 10);
    const ret = cols.ret >= 0 ? lerData(c[cols.ret]) : '';
    if (!Number.isFinite(dias) && vis && ret) dias = difDias(ret, vis) - diasExtra;
    const falta = !est ? 'sem estabelecimento' : !vis ? (c[cols.vis] ? `a data "${c[cols.vis].slice(0, 20)}" não existe` : 'sem a data da vistoria')
      : vis < VISTORIA_MIN ? `a data "${c[cols.vis].slice(0, 20)}" é antiga demais: confira o ano`
      : !Number.isFinite(dias) ? 'sem os dias para retorno' : dias < 0 || dias > 3650 ? 'os dias para retorno precisam ser de 0 a 3650' : '';
    if (falta) { motivos.push((est.slice(0, 60) || 'Linha ' + (linhas.indexOf(l) + 1)) + ': ' + falta); continue; }
    itens.push({ estabelecimento: est.slice(0, 200), endereco: (c[cols.end] || '').slice(0, 300), data_vistoria: vis, dias_retorno: dias,
      observacao: (cols.obs >= 0 ? c[cols.obs] || '' : '').slice(0, 2000) });
  }
  return { itens, ignoradas: motivos.length, motivos };
}

/* Trecho da busca: o banco marca as palavras achadas com \x01 e \x02. Vira HTML seguro com <mark>. */
export function trechoHTML(t) {
  const esc = String(t || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return esc.replace(/\x01/g, '<mark>').replace(/\x02/g, '</mark>');
}

/* Usuário sugerido: primeiro nome + "." + a primeira letra de cada sobrenome (Marcos Luiz Vieira → marcos.lv).
   Sem acento; "da", "de", "do", "dos", "das" e "e" não contam. */
const LIGA = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'di', 'du', 'del']);
export function sugerirUsuario(nome, usados = []) {
  const partes = norm(nome).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  const resto = partes.slice(1).filter((p) => !LIGA.has(p)).map((p) => p[0]).join('');
  const base = (partes[0] + (resto ? '.' + resto : '')).slice(0, 36);
  const ja = new Set(usados.map((u) => String(u || '').toLowerCase()));
  if (!ja.has(base)) return base;
  for (let i = 2; ; i++) if (!ja.has(base + i)) return base + i;
}

/* Senha nova: devolve o motivo da recusa, ou '' quando serve. quem: { usuario, nome, email } da própria pessoa. */
const so = (t) => norm(t).replace(/[^a-z0-9]/g, '');
export function senhaRuim(senha, quem = {}) {
  const s = String(senha || ''), n = so(s);
  if (s.length < 8) return 'Use pelo menos 8 caracteres.';
  if (/^(.)\1+$/.test(s) || '01234567890123456789'.includes(s) || '98765432109876543210'.includes(s) || /^(senha|fiscaliza|indaial|vigilancia|sanitaria|prefeitura|qwerty|abcdefgh?)\d*$/.test(n)) {
    return 'Essa senha é fácil de adivinhar. Escolha outra, diferente da senha padrão.';
  }
  const partes = [so(quem.usuario), so(String(quem.email || '').split('@')[0]), ...norm(quem.nome || '').split(/[^a-z0-9]+/), ...norm(quem.usuario || '').split(/[^a-z0-9]+/)].filter((p) => p.length >= 4);
  if (partes.some((p) => n.includes(p))) return 'A senha não pode ter o seu nome nem o seu usuário: são os primeiros que alguém tenta.';
  return '';
}

/* Cada nível cuida de quem está abaixo dele (muda o nível, reseta a senha, desativa); o Administrador cuida de todos. A mesma regra está no banco (supabase/seguranca.sql). */
const ORDEM_NIVEIS = ['pendente', 'fiscal', 'administrativo', 'coordenacao', 'administrador'];
export const cuidaDe = (meu, alvo) => meu === 'administrador' || (ORDEM_NIVEIS.indexOf(meu) >= 2 && ORDEM_NIVEIS.indexOf(alvo) < ORDEM_NIVEIS.indexOf(meu));
export const podeFazerBackup = (nivel) => ORDEM_NIVEIS.indexOf(nivel) >= 2;

/* Endereço → link do Google Maps (abre a busca do lugar; não precisa de chave). */
/* Endereço para o mapa: sem cidade escrita, procura em Indaial (SC). */
export const comCidade = (endereco) => {
  const e = String(endereco || '').trim();
  if (!e) return '';
  return /indaial|blumenau|timb[oó]|pomerode|ascurra|rodeio|apiúna|apiuna|gaspar|benedito novo|\bsc\b|santa catarina/i.test(e) ? e : e + ', Indaial - SC';
};
export const linkMapa = (endereco) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(comCidade(endereco));

/* ---------- mensagens de erro em português ---------- */
export const SEM_CONEXAO = 'Sem conexão com o servidor. Confira a internet e tente de novo.';
export const sessaoVencida = (e) => /^PGRST30[13]$/.test(e?.code || '') || /JWT (expired|is expired)|invalid JWT|token (is |has )?expired|Auth session missing|refresh token/i.test(String(e?.message || e || ''));
/* O que o navegador, o banco e o login respondem em inglês. Texto que já está em português volta igual. */
const ERROS = [
  [/Failed to fetch|NetworkError|Load failed|network|ERR_INTERNET|Failed to send a request/i, SEM_CONEXAO],
  [/JWT|Auth session missing|refresh token/i, 'A sua sessão venceu. Entre de novo para continuar.'],
  [/duplicate key|unique constraint/i, 'Já existe um registro igual.'],
  [/check constraint|violates check|value too long|violates not-null/i, 'Algum campo está vazio ou grande demais.'],
  [/statement timeout|timed? ?out|canceling statement/i, 'O servidor demorou demais para responder. Tente de novo.'],
  [/JSON object requested|0 rows/i, 'Este registro não existe mais. Alguém pode ter apagado.'],
  [/violates foreign key/i, 'Este registro está ligado a outro que não existe mais. Atualize a tela e tente de novo.'],
  [/invalid input syntax|out of range/i, 'Algum campo tem um valor que não vale. Confira e tente de novo.'],
  [/rate limit|too many requests/i, 'Muitas tentativas. Espere alguns minutos e tente de novo.'],
  [/exceeded the maximum allowed size|payload too large/i, 'O arquivo é grande demais.'],
];
export function traduzirErro(e) {
  const m = String(e?.message || e || '');
  if (!m) return 'Algo deu errado. Tente de novo.';
  const [, pt] = ERROS.find(([re]) => re.test(m)) || []; if (pt) return pt;
  if (/detalhe:/.test(m) || !/\b(the|not|could|cannot|can't|failed|invalid|error|unexpected|undefined|missing|does|must|schema|relation)\b/i.test(m)) return m;
  return 'Não deu certo. Tente de novo e, se continuar, avise o Administrador. (detalhe: ' + m.slice(0, 160) + ')';
}

/* ---------- datas digitadas ---------- */
const br = (s) => s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
/* txt é o que está no campo; lida, a data dele em 2026-12-16 ou vazio quando não existe. Devolve o motivo ou ''. */
export function dataEstranha(txt, lida, min, max) {
  if (!txt) return '';
  if (!lida) return 'Esta data não existe. Use dd/mm/aaaa.';
  if (min && lida < min) return 'Confira a data: aqui ela precisa ser de ' + br(min) + ' em diante.';
  if (max && lida > max) return 'Confira a data: aqui ela pode ser no máximo ' + br(max) + '.';
  return '';
}
/* Vistoria: de 2000 até um ano à frente. */
export const VISTORIA_MIN = '2000-01-01';
