// Função do servidor (Supabase Edge Function "legislacao"): baixa normas das páginas oficiais e confere as novas.
// Ações (corpo JSON):
//   { acao: "importar", url, esfera }  → baixa a página, separa os artigos, acha alterações/revogações e guarda.
//   { acao: "atualizar", id }          → confere se o texto da norma mudou na fonte e atualiza.
//   { acao: "vigencia", ids }          → botão "Conferir se estão em vigor" (qualquer conta liberada): até 6 normas por pedido.
//   { acao: "coletar" }                → confere as fontes cadastradas e guarda só as normas sanitárias novas
//                                        (e as publicações novas do Diário Oficial de SC com as palavras da fonte, ex.: Indaial,
//                                        e as de Indaial no Diário Oficial dos Municípios, DOM/SC).
//   { acao: "doe_buscar", termo, de, ate } → procura no Diário Oficial de SC e guarda o que achar.
//   { acao: "doe_texto", id }          → baixa o texto inteiro de uma publicação do Diário Oficial de SC.
//   { acao: "doe_edicoes", data }      → edições do Diário Oficial de SC de um dia (com o PDF), de 03/10/2011 até hoje.
//   { acao: "dom_texto", id }          → baixa o texto inteiro de um ato do Diário Oficial dos Municípios (DOM/SC).
//   { acao: "dom_coletar" }            → botão Buscar (qualquer conta liberada): confere dia a dia as publicações de Indaial no DOM/SC.
//   { acao: "diarios_historico" }      → só o agendamento, de madrugada: traz aos poucos o último ano dos dois Diários.
//   { acao: "testar" }                 → diz se o servidor consegue abrir cada fonte.
//   { acao: "conta_criar", nome, usuario, nivel, equipe_id } → cria a conta com a senha padrão (Coordenação, Administrativo, Administrador).
//   { acao: "conta_senha", id } → volta a senha da pessoa para a padrão (mesmos níveis); ela troca no próximo acesso.
//   { acao: "enderecos_carregar" } → guarda as ruas de Indaial (OpenStreetMap) para sugerir endereços.
//   { acao: "inmet_alertas" } → avisos meteorológicos do INMET ativos para Indaial (hoje e próximos dias).
// Quem chama: um usuário logado (pelo app) ou o agendamento do banco (cabeçalho x-coleta-segredo = segredo COLETA_SEGREDO).
// Só baixa de endereços oficiais (*.gov.br, *.leg.br e o AnvisaLegis da Anvisa). Nada dos recibos passa por aqui.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { lerNorma } from './legis-texto.js';
import { lerSenado, lerAlesc, lerAnvisa, lerDoe, pdfsDoe, textoDoe, doeBusca, DOE, ruasOverpass, textoDom, domTextoUrl, termosAchados,
  lerDomEntidade, domEntidadeUrl, textoXmlWord, textoXmlOdt, textoDoc, textoRtf, textoPuro, textoLinhasPdf, enderecosVigencia, revogacaoCitada } from './fontes.js';
import { unzipSync, strFromU8 } from 'npm:fflate@0.8.2';
import { getDocumentProxy } from 'npm:unpdf@1.9.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-coleta-segredo',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const URL_SB = Deno.env.get('SUPABASE_URL')!;
// Chave de servidor: só para a coleta automática (sem usuário). Ações de um usuário usam o login dele e as regras do banco.
const CHAVE_SERVIDOR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const admin = CHAVE_SERVIDOR ? createClient(URL_SB, CHAVE_SERVIDOR, { auth: { persistSession: false } }) : null;
// deno-lint-ignore no-explicit-any
type DB = any;

const HOSTS_OK = /(^|\.)(gov\.br|leg\.br)$|^anvisalegis\.datalegis\.net$/i;
const RELEVANTE = /sanit[aá]ri|vigil[aâ]ncia|anvisa|aliment|sa[uú]de|medicament|cosm[eé]tic|saneante|higien|zoonose|[aá]gua para consumo|agrot[oó]xic|farm[aá]cia|hospital|resíduos de servi/i;

function urlPermitida(u: string) {
  try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && HOSTS_OK.test(x.hostname); } catch { return false; }
}

const UA = 'Mozilla/5.0 (compatible; leitor-de-normas)';
/* Pedido a um site oficial, com limite de tempo. */
async function pedir(url: string, init: RequestInit = {}, segundos = 25) {
  if (!urlPermitida(url)) throw new Error('Só dá para baixar de sites oficiais (gov.br ou leg.br).');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), segundos * 1000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': UA, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`A página respondeu com erro ${r.status}.`);
    if (!urlPermitida(r.url)) throw new Error('A página redirecionou para um site que não é oficial.');
    return r;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('O site demorou demais para responder.');
    throw e;
  } finally { clearTimeout(t); }
}
async function pedirJSON(url: string, init: RequestInit = {}) {
  const r = await pedir(url, { ...init, headers: { Accept: 'application/json', ...(init.headers || {}) } });
  return await r.json();
}

async function baixar(url: string, segundos = 25) {
  const r = await pedir(url, {}, segundos);
  {
    const tipo = r.headers.get('content-type') || '';
    if (/pdf/i.test(tipo)) throw new Error('Este endereço é um PDF. Baixe o arquivo e use a opção "Arquivo PDF".');
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 8_000_000) throw new Error('Página grande demais.');
    let cs = (tipo.match(/charset=([\w-]+)/i) || [])[1];
    if (!cs) { const cab = new TextDecoder('latin1').decode(buf.slice(0, 4000)); cs = (cab.match(/charset=["']?([\w-]+)/i) || [])[1]; }
    let dec: TextDecoder; try { dec = new TextDecoder(cs || 'utf-8'); } catch { dec = new TextDecoder('utf-8'); }
    return { html: dec.decode(buf), url: r.url };
  }
}

type Perfil = { id: string; nivel: string; ativo: boolean; modo?: boolean };
async function quemChama(req: Request): Promise<{ perfil: Perfil | null; robo: boolean; db: DB | null; motivo: string }> {
  // Agendamento do banco: o segredo vem no cabeçalho e é conferido com o COLETA_SEGREDO ou com o guardado no Vault do banco
  // (supabase/coleta-agendada.sql; a função coleta_segredo_confere só roda com a chave do servidor).
  const enviado = req.headers.get('x-coleta-segredo') || '';
  if (enviado.length >= 20) {
    const segredo = Deno.env.get('COLETA_SEGREDO');
    if (segredo && enviado === segredo) return { perfil: null, robo: true, db: admin, motivo: '' };
    if (admin) {
      const { data: ok } = await admin.rpc('coleta_segredo_confere', { s: enviado });
      if (ok === true) return { perfil: null, robo: true, db: admin, motivo: '' };
    }
  }
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const chave = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!token || !chave) return { perfil: null, robo: false, db: null, motivo: 'sem login' };
  const db = createClient(URL_SB, chave, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } });
  const { data, error } = await db.auth.getUser(token);
  if (!data?.user) return { perfil: null, robo: false, db: null, motivo: 'login não reconhecido (' + (error?.message || 'sem usuário') + ')' };
  const { data: p, error: e2 } = await db.from('perfis').select('id,nivel,ativo').eq('id', data.user.id).maybeSingle();
  if (!p) return { perfil: null, robo: false, db, motivo: 'perfil não encontrado (' + (e2?.message || 'vazio') + ')' };
  // O nível que vale agora é o do banco (supabase/modo-administrador.sql).
  // Se ele não responder, ou se falta criar a senha ou a segunda etapa da entrada, vale 'pendente' (sem acesso).
  const { data: nivel } = await db.rpc('meu_nivel');
  return { perfil: { ...p, nivel: nivel || 'pendente', modo: !!nivel && p.ativo && nivel !== p.nivel } as Perfil, robo: false, db, motivo: '' };
}
const liberado = (p: Perfil | null) => !!p && p.ativo && p.nivel !== 'pendente';
const veTudo = (p: Perfil | null) => liberado(p) && ['administrativo', 'coordenacao', 'administrador'].includes(p!.nivel);

const titulo = (m: { tipo: string; numero: string; ano: number | null }) => `${m.tipo}${m.numero ? ' nº ' + m.numero : ''}${m.ano ? ', de ' + m.ano : ''}`;

async function gravarTexto(db: DB, id: string, lido: ReturnType<typeof lerNorma>, autor: string | null) {
  await db.from('norma_dispositivos').delete().eq('norma_id', id);
  for (let i = 0; i < lido.dispositivos.length; i += 400) {
    const { error } = await db.from('norma_dispositivos').insert(lido.dispositivos.slice(i, i + 400).map((d) => ({ norma_id: id, ...d })));
    if (error) throw error;
  }
  const { data: ja } = await db.from('norma_eventos').select('tipo,ato').eq('norma_id', id);
  const tem = new Set((ja || []).map((e: { tipo: string; ato: string }) => e.tipo + '|' + String(e.ato).toLowerCase()));
  const novos = lido.eventos.filter((e) => !tem.has(e.tipo + '|' + e.ato.toLowerCase()));
  if (novos.length) await db.from('norma_eventos').insert(novos.map((e) => ({ norma_id: id, ...e, criado_por: autor, atualizado_por: autor })));
  return novos.length;
}

async function importar(db: DB, url: string, esfera: string, autor: string | null, fonte = 'endereço importado', exigirRelevante = false) {
  const { data: existe } = await db.from('normas').select('id,tipo,numero,ano').eq('url', url).maybeSingle();
  if (existe) return { id: existe.id, nova: false, titulo: titulo(existe) };
  const pagina = await baixar(url);
  const lido = lerNorma(pagina.html, { html: true });
  const artigos = lido.dispositivos.filter((d) => d.tipo === 'artigo').length;
  if (!lido.meta.tipo || artigos === 0) throw new Error('Não encontrei uma norma com artigos nesta página. Confira se é a página do texto da norma.');
  if (exigirRelevante && !RELEVANTE.test(lido.meta.ementa + ' ' + lido.dispositivos.slice(0, 15).map((d) => d.texto).join(' '))) return null;
  const { data: n, error } = await db.from('normas').insert({
    tipo: lido.meta.tipo, numero: lido.meta.numero, ano: lido.meta.ano, data: lido.meta.data, esfera: ['federal', 'sc', 'municipal'].includes(esfera) ? esfera : 'federal',
    ementa: lido.meta.ementa, situacao: lido.meta.revogada ? 'revogada' : 'vigente', url, fonte, texto_hash: lido.hash, texto_conferido_em: new Date().toISOString(),
    criado_por: autor, atualizado_por: autor,
  }).select('id').single();
  if (error) throw error;
  await gravarTexto(db, n.id, lido, autor);
  return { id: n.id, nova: true, titulo: titulo(lido.meta) };
}

async function atualizar(db: DB, id: string, autor: string | null) {
  const { data: n } = await db.from('normas').select('*').eq('id', id).maybeSingle();
  if (!n?.url) throw new Error('Esta norma não tem endereço de origem.');
  const pagina = await baixar(n.url);
  const lido = lerNorma(pagina.html, { html: true });
  const agora = new Date().toISOString();
  if (!lido.dispositivos.some((d) => d.tipo === 'artigo')) throw new Error('A página de origem não tem mais o texto da norma.');
  if (lido.hash === n.texto_hash) { await db.from('normas').update({ texto_conferido_em: agora, atualizado_por: autor }).eq('id', id); return { mudou: false }; }
  await gravarTexto(db, id, lido, autor);
  await db.from('normas').update({ texto_hash: lido.hash, texto_conferido_em: agora, atualizado_por: autor, ...(lido.meta.revogada ? { situacao: 'revogada' } : {}) }).eq('id', id);
  await db.from('norma_eventos').insert({ norma_id: id, tipo: 'texto_atualizado', data: agora.slice(0, 10), ano: Number(agora.slice(0, 4)), ato: 'Texto conferido na fonte oficial', criado_por: autor, atualizado_por: autor });
  await db.from('informes').insert({ texto: `Norma atualizada: ${titulo(n)}. O texto mudou na fonte oficial: confira a linha do tempo na aba Legislação.` });
  return { mudou: true };
}

type NormaV = { id: string; tipo: string; numero: string; ano: number | null; data: string | null; esfera: string; situacao: string; url: string | null; vigencia: string | null; vigencia_nota: string; vigencia_em: string | null };
/* Botão "Conferir se estão em vigor" (qualquer pessoa liberada): para cada norma, procura nas normas guardadas um artigo que a
   revogue e, nas leis e decretos federais, lê o texto oficial do Planalto ("Revogada pela…" e as alterações citadas).
   Quem grava é a chave do servidor (só os campos de vigência, a situação e os acontecimentos achados). Até 6 normas por pedido. */
async function conferirVigencia(db: DB, ids: string[], autor: string | null) {
  const w = admin ?? db;
  const { data: normas, error } = await w.from('normas').select('id,tipo,numero,ano,data,esfera,situacao,url,vigencia,vigencia_nota,vigencia_em').in('id', ids.slice(0, 6));
  if (error) throw new Error(/vigencia/.test(error.message) ? 'Falta rodar o arquivo supabase/vigencia.sql no banco.' : error.message);
  const { data: todas } = await w.from('normas').select('id,tipo,numero,ano,data').limit(5000);
  const porId = new Map((todas || []).map((n: NormaV) => [n.id, n]));
  const { data: revs } = await w.from('norma_dispositivos').select('norma_id,rotulo,texto').ilike('texto', '%revog%').limit(20000);
  const agora = new Date().toISOString();
  const out: { id: string; vigencia: string; nota: string; fonte: string | null }[] = [];
  await Promise.all(((normas || []) as NormaV[]).map(async (n) => {
    if (n.vigencia && n.vigencia_em && Date.now() - Date.parse(n.vigencia_em) < 10 * 60000) { out.push({ id: n.id, vigencia: n.vigencia, nota: n.vigencia_nota, fonte: null }); return; }
    let vig = 'conferir', nota = '', fonte: string | null = null, revogadora: NormaV | null = null;
    const notas: string[] = [];
    // 1. Outra norma guardada que revoga esta (no todo ou em parte).
    for (const d of (revs || []) as { norma_id: string; rotulo: string; texto: string }[]) {
      if (d.norma_id === n.id) continue;
      const r = revogacaoCitada(d.texto, n);
      if (!r) continue;
      const quem = porId.get(d.norma_id) as NormaV | undefined;
      const nome = quem ? titulo(quem) : 'outra norma guardada';
      if (r === 'total') { vig = 'revogada'; revogadora = quem || null; nota = `Revogada pela ${nome}${d.rotulo ? ' (' + d.rotulo + ')' : ''}, que está na Legislação.`; break; }
      vig = 'alterada'; notas.push(`Partes revogadas pela ${nome}${d.rotulo ? ' (' + d.rotulo + ')' : ''}.`);
    }
    // 2. Texto oficial no Planalto (leis e decretos federais).
    let eventos: ReturnType<typeof lerNorma>['eventos'] = [];
    if (vig !== 'revogada') {
      const num = String(n.numero || '').replace(/\D/g, '');
      for (const u of enderecosVigencia(n)) {
        try {
          const pg = await baixar(u, 15);
          const lido = lerNorma(pg.html, { html: true });
          if (!lido.dispositivos.some((d) => d.tipo === 'artigo') || String(lido.meta.numero || '').replace(/\D/g, '') !== num) continue;
          fonte = pg.url;
          if (lido.meta.revogada) { vig = 'revogada'; nota = 'Revogada' + (lido.meta.revogadaPor ? ' pela ' + lido.meta.revogadaPor : '') + ', segundo o texto oficial do Planalto.'; }
          else {
            eventos = lido.eventos;
            if (eventos.length) { vig = 'alterada'; notas.unshift(`Em vigor, com ${eventos.length} alteração(ões) no texto oficial do Planalto.`); }
            else if (vig === 'conferir') { vig = 'vigente'; notas.unshift('Em vigor, segundo o texto oficial do Planalto.'); }
          }
          break;
        } catch (_) { /* tenta o próximo endereço */ }
      }
    }
    if (vig !== 'revogada') nota = notas.join(' ');
    if (vig === 'conferir') nota = n.situacao === 'revogada' ? 'Marcada como revogada na Legislação.' : 'Nenhuma norma guardada revoga esta e não há texto oficial que o app consiga ler sozinho: confira no site do órgão (Anvisa, ALESC ou Prefeitura).';
    if (vig === 'conferir' && n.situacao === 'revogada') vig = 'revogada';
    // Grava: a situação só muda para "revogada" ou "alterada", nunca volta a "em vigor" sozinha.
    const situacao = vig === 'revogada' ? 'revogada' : vig === 'alterada' && n.situacao === 'vigente' ? 'alterada' : n.situacao;
    await w.from('normas').update({ vigencia: vig, vigencia_nota: nota.slice(0, 1000), vigencia_fonte: fonte, vigencia_em: agora, situacao, atualizado_por: autor }).eq('id', n.id);
    const { data: ja } = await w.from('norma_eventos').select('tipo,ato').eq('norma_id', n.id);
    const tem = new Set((ja || []).map((e: { tipo: string; ato: string }) => e.tipo + '|' + String(e.ato).toLowerCase()));
    const novos: Record<string, unknown>[] = eventos.filter((e) => !tem.has(e.tipo + '|' + e.ato.toLowerCase())).map((e) => ({ norma_id: n.id, ...e }));
    if (vig === 'revogada' && ![...tem].some((t) => t.startsWith('revoga|'))) {
      const ato = revogadora ? titulo(revogadora) : nota.replace(/^Revogada( pela)?\s*/, '').replace(/[,.].*$/, '') || 'Revogação conferida';
      novos.push({ norma_id: n.id, tipo: 'revoga', ato: ato.slice(0, 300), norma_relacionada_id: revogadora?.id || null, data: revogadora?.data || null, ano: revogadora?.ano || null,
        descricao: 'Achado pelo botão "Conferir se estão em vigor".', ato_url: fonte });
    }
    if (novos.length) await w.from('norma_eventos').insert(novos.map((e) => ({ ...e, criado_por: autor, atualizado_por: autor })));
    out.push({ id: n.id, vigencia: vig, nota, fonte });
  }));
  return { normas: out };
}

function linksDaPagina(htmlTxt: string, base: string, filtro: string) {
  const out = new Set<string>();
  const re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  let filtroRe: RegExp | null = null; try { filtroRe = filtro ? new RegExp(filtro, 'i') : null; } catch { filtroRe = null; }
  while ((m = re.exec(htmlTxt))) {
    try {
      const u = new URL(m[1], base).toString();
      if (!urlPermitida(u) || /\.(pdf|doc|docx|zip|jpg|png)$/i.test(u)) continue;
      if (filtroRe ? !filtroRe.test(u) : !/\.html?$/i.test(new URL(u).pathname)) continue;
      out.add(u);
    } catch { /* link quebrado */ }
  }
  return [...out];
}


/* Dia de hoje no horário de Brasília. */
const hojeBR = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const somaDias = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const chaveNorma = (t: string, n: string, a: number | null) => `${String(t).toLowerCase()}|${String(n).replace(/\D/g, '')}|${a ?? ''}`;

type Item = { tipo: string; numero: string; ano: number | null; data: string | null; ementa: string; url: string; planalto?: string | null };
type Conhecidas = { urls: Set<string>; chaves: Set<string> };

async function conhecidas(db: DB): Promise<Conhecidas> {
  const urls = new Set<string>(), chaves = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data } = await db.from('normas').select('url,tipo,numero,ano').range(de, de + 999);
    for (const n of data || []) { if (n.url) urls.add(n.url); if (n.numero) chaves.add(chaveNorma(n.tipo, n.numero, n.ano)); }
    if (!data || data.length < 1000) break;
  }
  return { urls, chaves };
}

/* Guarda uma norma achada numa fonte: tenta o texto completo; se não der, guarda só a ementa e o endereço. */
async function guardarItem(db: DB, it: Item, esfera: string, fonte: string, autor: string | null, ja: Conhecidas, comTexto: boolean) {
  const chave = chaveNorma(it.tipo, it.numero, it.ano);
  if (ja.urls.has(it.url) || (it.planalto && ja.urls.has(it.planalto)) || ja.chaves.has(chave)) return false;
  ja.chaves.add(chave); ja.urls.add(it.url);
  if (comTexto) {
    for (const u of [it.planalto, it.url].filter(Boolean) as string[]) {
      try { const r = await importar(db, u, esfera, autor, fonte); if (r?.nova) { ja.urls.add(u); return true; } if (r) return false; } catch { /* sem texto nesse endereço */ }
    }
  }
  const { error } = await db.from('normas').insert({
    tipo: it.tipo.slice(0, 60), numero: it.numero.slice(0, 40), ano: it.ano, data: it.data, esfera, ementa: it.ementa.slice(0, 4000),
    situacao: 'vigente', url: it.url, fonte, criado_por: autor, atualizado_por: autor,
  });
  if (error && !/duplicate|unique/i.test(error.message)) throw error;
  return !error;
}

/* Itens novos de uma fonte com leitor próprio (Senado, ALESC, Anvisa). */
async function itensDaFonte(f: { leitor: string; url: string }): Promise<Item[]> {
  const limite = somaDias(hojeBR(), -120); // só o que é recente: o acervo antigo entra pela inclusão manual
  if (f.leitor === 'senado') {
    const ano = Number(hojeBR().slice(0, 4));
    const anos = new Date().getUTCMonth() === 0 ? [ano, ano - 1] : [ano];
    const out: Item[] = [];
    for (const a of anos) {
      const u = new URL(f.url.replace('/lista?', '/lista.json?')); u.searchParams.set('ano', String(a));
      out.push(...lerSenado(await pedirJSON(u.toString())).filter((x: Item) => RELEVANTE.test(x.ementa)));
    }
    return out.filter((x) => !x.data || x.data >= limite);
  }
  if (f.leitor === 'alesc') return lerAlesc((await baixar(f.url)).html).slice(0, 60).filter((x) => !x.data || x.data >= limite);
  if (f.leitor === 'anvisa') return lerAnvisa((await baixar(f.url)).html, f.url);
  return [];
}

/* Diário Oficial de SC: guarda as publicações com a palavra procurada (ex.: Indaial) entre "de" e "ate". */
/* Quem grava é sempre o servidor: as pessoas só leem as publicações (supabase/seguranca.sql). */
const doServidor = () => { if (!admin) throw new Error('Falta a chave de servidor (SUPABASE_SERVICE_ROLE_KEY) na função.'); return admin; };
async function coletarDoe(termo: string, de: string | null, ate: string | null, maximo = 500) {
  const db = doServidor();
  const fim = ate || hojeBR();
  let ini = de;
  if (!ini) {
    const { data: ult } = await db.from('doe_publicacoes').select('data').contains('termos', [termo]).order('data', { ascending: false }).limit(1);
    ini = ult?.[0]?.data ? somaDias(ult[0].data, -2) : somaDias(fim, -30); // primeira vez: últimos 30 dias
  }
  const achadas = new Map<number, ReturnType<typeof lerDoe>[number]>();
  let total = 0;
  for (let from = 0; from < maximo; from += 50) {
    const j = await pedirJSON(DOE + '/apis/busca-materia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doeBusca(termo, ini, fim, from, 50)) });
    total = Number(j?.total) || 0;
    const lista = lerDoe(j, termo);
    for (const p of lista) achadas.set(p.id, p);
    if (!j?.materias?.length || from + 50 >= total) break;
  }
  if (!achadas.size) return { termo, de: ini, ate: fim, achadas: 0, novas: 0 };
  // Endereço do PDF de cada edição.
  let pdfs: Record<string, string> = {};
  try { pdfs = pdfsDoe({ records: { data: await paginasEdicoes(ini!, fim) } }) as Record<string, string>; } catch { /* sem PDF, segue */ }
  const ids = [...achadas.keys()];
  const existentes = new Map<number, string[]>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('doe_publicacoes').select('id,termos').in('id', ids.slice(i, i + 200));
    for (const r of data || []) existentes.set(Number(r.id), r.termos || []);
  }
  const novas = [...achadas.values()].filter((p) => !existentes.has(p.id)).map((p) => ({ ...p, pdf_url: (p.cd_jornal && pdfs[p.cd_jornal]) || null }));
  for (let i = 0; i < novas.length; i += 200) {
    const { error } = await db.from('doe_publicacoes').upsert(novas.slice(i, i + 200), { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  }
  for (const [id, termos] of existentes) {
    if (!termos.includes(termo)) await db.from('doe_publicacoes').update({ termos: [...termos, termo] }).eq('id', id);
  }
  return { termo, de: ini, ate: fim, achadas: achadas.size, novas: novas.length };
}

async function textoDaPublicacao(db: DB, id: number) {
  const { data: p } = await db.from('doe_publicacoes').select('id,texto,preview_url').eq('id', id).maybeSingle();
  if (!p) throw new Error('Publicação não encontrada.');
  if (p.texto) return { texto: p.texto };
  if (!p.preview_url || !p.preview_url.startsWith(DOE + '/')) throw new Error('Esta publicação não tem texto no portal. Abra o PDF da edição.');
  const texto = textoDoe((await baixar(p.preview_url)).html);
  if (!texto) throw new Error('O portal não devolveu o texto. Abra o PDF da edição.');
  await doServidor().from('doe_publicacoes').update({ texto }).eq('id', id);
  return { texto };
}

/* Todas as páginas da lista de edições (o portal devolve no máximo 50 por página; um ano tem umas 350). */
async function paginasEdicoes(de: string, ate: string) {
  // deno-lint-ignore no-explicit-any
  const todas: any[] = [];
  for (let pg = 1; pg <= 20; pg++) {
    const j = await pedirJSON(`${DOE}/apis/jornal/?page=${pg}&perPage=50&dtStart=${de}%2000:00:00&dtEnd=${ate}%2023:59:59`);
    todas.push(...(j?.records?.data || []));
    if (!j?.records?.data?.length || pg >= Number(j?.records?.meta?.last_page || 1)) break;
  }
  return todas;
}
/* Edições do Diário Oficial de SC num período (com o endereço do PDF oficial). */
async function edicoesDoe(de: string, ate: string) {
  return (await paginasEdicoes(de, ate)).filter((e) => e.dsArquivo && !e.stCancelado).map((e) => ({
    cd_jornal: Number(e.cdJornal), numero: String(e.vlNumero || ''), data: String(e.dtPublicacao || '').slice(0, 10),
    tipo: ({ '0': 'Ordinária', '1': 'Extra' } as Record<string, string>)[String(e.tpJornal)] || 'Suplemento', paginas: Number(e.vlNumeropaginas) || null,
    pdf_url: DOE + '/repositorio' + e.dsArquivo,
  }));
}
async function guardarEdicoes(de: string, ate: string) {
  const eds = await edicoesDoe(de, ate);
  if (eds.length) { const { error } = await doServidor().from('doe_edicoes').upsert(eds, { onConflict: 'cd_jornal' }); if (error) throw error; }
  return eds.length;
}

/* ---------- Diário Oficial dos Municípios de SC (DOM/SC): tudo o que as entidades de Indaial publicam ---------- */
// Códigos das entidades de Indaial no DOM/SC (as que aparecem em ?r=pesquisa/municipio&id=170, "Município de Indaial").
const DOM_ENTIDADES = [
  { codigo: 118, nome: 'Prefeitura' },
  { codigo: 6491, nome: 'Câmara de Vereadores' },
  { codigo: 6516, nome: 'INDAPREV' },
  { codigo: 6118, nome: 'Convênio de Trânsito' },
];
/* Os dois Diários ficam guardados por 1 ano (a limpeza é do banco: limpar_diarios, supabase/diarios-um-ano.sql). */
const DIAS_GUARDADOS = 365;
/* Um alerta de palavra muito comum traz no máximo este tanto de publicações do ano. */
const MAXIMO_ALERTA = 1000;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
/* O DOM/SC às vezes responde erro 500 quando recebe pedidos seguidos: espera e tenta de novo. */
async function baixarDom(url: string, tentativas = 3) {
  let erro: Error | null = null;
  for (let i = 0; i < tentativas; i++) {
    if (i) await pausa(2500 * i);
    try { return (await baixar(url)).html; } catch (e) { erro = e as Error; if (/erro 40[34]/.test(erro.message)) break; }
  }
  throw erro!;
}
async function alertasAtivos(db: DB) {
  const { data } = await (admin ?? db).from('doe_alertas').select('termo').eq('ativo', true);
  return [...new Set((data || []).map((a: { termo: string }) => a.termo.trim()).filter(Boolean))] as string[];
}
/* Arquivo original do ato (Word, LibreOffice ou PDF), até 15 MB. */
async function baixarArquivoDom(url: string) {
  const r = await pedir(url, {}, 40);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.length > 15_000_000) throw new Error('Arquivo grande demais.');
  return buf;
}
async function textoDePdf(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(bytes);
  const paginas: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
    const c = await (await pdf.getPage(i)).getTextContent();
    paginas.push(c.items.map((it: { str?: string; hasEOL?: boolean }) => (it.str || '') + (it.hasEOL ? '\n' : '')).join(''));
  }
  try { await pdf.destroy(); } catch { /* nada */ }
  return textoLinhasPdf(paginas);
}
/* Texto de um arquivo pelo começo dele: PDF, .docx/.odt (zip), .doc antigo, RTF ou texto puro. */
async function textoDoArquivo(bytes: Uint8Array) {
  const ini = String.fromCharCode(...bytes.slice(0, 4));
  if (ini === '%PDF') return await textoDePdf(bytes);
  if (ini.startsWith('PK')) {
    const z = unzipSync(bytes, { filter: (f) => f.name === 'word/document.xml' || f.name === 'content.xml' });
    if (z['word/document.xml']) return textoXmlWord(strFromU8(z['word/document.xml']));
    if (z['content.xml']) return textoXmlOdt(strFromU8(z['content.xml']));
    return '';
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return textoDoc(bytes);
  if (ini === '{\\rt') return textoRtf(bytes);
  return textoPuro(bytes);
}
type AtoDom = { id: number; original_url?: string | null; pdf_url?: string | null };
/* Texto inteiro do ato: primeiro o arquivo original (o que a entidade enviou), depois o texto extraído do Diário
   (responde 403 quando não tem) e por último o PDF do ato. Volta '' quando nada deu texto. */
async function textoAtoDom(p: AtoDom) {
  const tentar = async (f: () => Promise<string>) => { try { return (await f()).slice(0, 200000).trim(); } catch { return ''; } };
  let t = p.original_url ? await tentar(async () => textoDoArquivo(await baixarArquivoDom(p.original_url!))) : '';
  if (t.length < 40) t = await tentar(async () => textoDom(await baixarDom(domTextoUrl(p.id), 1))) || t;
  // O PDF do ato (não o da edição inteira, que tem milhares de páginas).
  if (t.length < 40 && p.pdf_url && /\/arquivosbd\/atos\//.test(p.pdf_url)) t = await tentar(async () => textoDoArquivo(await baixarArquivoDom(p.pdf_url!))) || t;
  return t;
}
/* A mesma lista em ordem sorteada. */
const sortear = <T,>(l: T[]): T[] => l.map((p) => ({ p, n: Math.random() })).sort((a, b) => a.n - b.n).map((x) => x.p);
const SEM_TEXTO_DOM = 'Não deu para ler o texto deste ato. Abra o arquivo original.';

/* Um dia de uma entidade: todas as páginas da pesquisa (10 por página). */
async function lerDiaEntidadeDom(codigo: number, data: string) {
  const itens: ReturnType<typeof lerDomEntidade>['itens'] = [];
  for (let pg = 1; pg <= 15; pg++) {
    if (pg > 1) await pausa(600);
    const r = lerDomEntidade(await baixarDom(domEntidadeUrl(codigo, data, pg)));
    itens.push(...r.itens);
    if (!r.itens.length || itens.length >= r.total) break;
  }
  return itens;
}
/* Busca dia a dia na pesquisa por entidade de Indaial (a página "Município de Indaial" do site lista as quatro).
   Os últimos 3 dias são sempre conferidos de novo (publicação que entra mais tarde); os outros dias dos últimos
   30 entram uma vez só (tabela dom_dias), até `maxDias` por vez. Depois lê o texto inteiro dos atos sem texto.
   Com `historico`, vai até 1 ano atrás (só dias ainda não conferidos) e sorteia os atos sem texto: um arquivo que
   derrube a função não trava os outros. */
async function coletarDom(db: DB, maxDias = 8, historico = false) {
  const w = admin ?? db;
  const comeco = Date.now();
  const termos = await alertasAtivos(db);
  const hoje = hojeBR();
  const alcance = historico ? DIAS_GUARDADOS - 1 : 30;
  const { data: feitos, error: eFeitos } = await w.from('dom_dias').select('data').gte('data', somaDias(hoje, -alcance)).limit(1000);
  if (eFeitos) throw new Error(eFeitos.message);
  const conferidos = new Set((feitos || []).map((d: { data: string }) => d.data));
  const datas: string[] = [];
  for (let i = historico ? 1 : 0; i <= alcance && datas.length < maxDias; i++) {
    const d = somaDias(hoje, -i);
    if ((i < 3 && !historico) || !conferidos.has(d)) datas.push(d);
  }
  let novas = 0, dias = 0; const resumo: string[] = []; const erros: string[] = [];
  for (const data of datas) {
    if (Date.now() - comeco > 70000) break;
    let total = 0, ok = true;
    for (const ent of DOM_ENTIDADES) {
      try {
        await pausa(400);
        const itens = await lerDiaEntidadeDom(ent.codigo, data);
        total += itens.length;
        if (!itens.length) continue;
        const { data: ja } = await w.from('dom_publicacoes').select('id').in('id', itens.map((p) => p.id));
        const conhecidos = new Set((ja || []).map((r: { id: number }) => Number(r.id)));
        // As novas entram com os alertas achados; as já guardadas só atualizam tipo, começo do texto e arquivo original
        // (o texto inteiro e os alertas ficam). Dois envios: num envio só, a coluna que falta numa linha iria vazia.
        const novos = itens.filter((p) => !conhecidos.has(p.id)).map((p) => ({ ...p, termos: termosAchados(`${p.titulo}\n${p.resumo}`, termos) }));
        const velhos = itens.filter((p) => conhecidos.has(p.id));
        for (const lote of [novos, velhos]) {
          if (!lote.length) continue;
          const { error } = await w.from('dom_publicacoes').upsert(lote, { onConflict: 'id' });
          if (error) throw new Error(error.message);
        }
        novas += novos.length;
      } catch (e) { ok = false; erros.push(`${data.split('-').reverse().join('/')} ${ent.nome}: ${(e as Error).message}`); }
    }
    if (ok) { await w.from('dom_dias').upsert({ data, total, conferido_em: new Date().toISOString() }, { onConflict: 'data' }); dias++; }
  }
  resumo.push(`Diário dos Municípios: ${dias} dia(s) conferido(s), ${novas} publicação(ões) nova(s).`);
  if (erros.length) resumo.push('Diário dos Municípios, erros: ' + erros.slice(0, 5).join('; '));
  // Texto inteiro dos mais novos que ainda não têm (para mostrar tudo e para a busca e os alertas acharem).
  const { data: semTexto } = await w.from('dom_publicacoes').select('id,titulo,resumo,original_url,pdf_url')
    .is('texto', null).order('data', { ascending: false }).order('id', { ascending: false }).limit(historico ? 300 : 30);
  const fila = historico ? sortear(semTexto || []).slice(0, 40) : semTexto || [];
  let textos = 0;
  for (const p of fila) {
    if (Date.now() - comeco > 120000) break;
    await pausa(300);
    const texto = await textoAtoDom(p as AtoDom); // '' = não deu para ler (não tenta de novo)
    await w.from('dom_publicacoes').update({ texto, termos: termosAchados(`${p.titulo}\n${p.resumo}\n${texto}`, termos) }).eq('id', p.id);
    if (texto) textos++;
  }
  resumo.push(`Diário dos Municípios: texto inteiro de ${textos} ato(s).`);
  return { novas, dias, textos, resumo };
}
/* Os meses que já passaram, aos poucos (tarefa "diarios-historico", de madrugada; supabase/diarios-um-ano.sql).
   Primeiro o ano do Diário do Estado, de uma vez (umas 850 publicações com "Indaial"); depois os dias dos Municípios. */
async function buscarHistorico(db: DB) {
  const w = admin ?? db, hoje = hojeBR(), inicio = somaDias(hoje, 1 - DIAS_GUARDADOS);
  const { count, error } = await w.from('doe_publicacoes').select('id', { count: 'exact', head: true }).contains('termos', ['Indaial']).lt('data', somaDias(hoje, -300));
  if (error) throw new Error(error.message);
  if (count) return await coletarDom(db, 8, true);
  const resumo = [`Edições: ${await guardarEdicoes(inicio, hoje)}.`];
  // "Indaial" por último: é ela que marca o ano do Estado como trazido.
  for (const termo of [...(await alertasAtivos(db)).filter((t) => t !== 'Indaial'), 'Indaial']) {
    const r = await coletarDoe(termo, inicio, hoje, termo === 'Indaial' ? 2000 : MAXIMO_ALERTA);
    resumo.push(`Diário do Estado: ${r.novas} nova(s) de ${r.achadas}.`);
  }
  return { resumo };
}
async function textoDoAtoDom(db: DB, id: number) {
  const { data: p } = await db.from('dom_publicacoes').select('id,titulo,resumo,texto,original_url,pdf_url').eq('id', id).maybeSingle();
  if (!p) throw new Error('Publicação não encontrada.');
  if (p.texto) return { texto: p.texto };
  if (p.texto === '') throw new Error(SEM_TEXTO_DOM);
  const texto = await textoAtoDom(p as AtoDom);
  // Guardar o texto é com a chave do servidor (as contas só leem esta tabela).
  if (admin) await admin.from('dom_publicacoes').update({ texto, termos: termosAchados(`${p.titulo}\n${p.resumo}\n${texto}`, await alertasAtivos(db)) }).eq('id', id);
  if (!texto) throw new Error(SEM_TEXTO_DOM);
  return { texto };
}

/* ---------- contas (criadas pela Coordenação, Administrativo ou Administrador) ---------- */
const USUARIO_OK = /^[a-z0-9][a-z0-9._-]{1,39}$/;
const NIVEIS_OK = ['fiscal', 'administrativo', 'coordenacao', 'administrador']; // do menor para o maior
/* Cada nível só cuida de quem está abaixo dele; o Administrador cuida de todos (a mesma regra do banco, em supabase/seguranca.sql). */
const cuidaDe = (meu: string, alvo: string) => meu === 'administrador' || NIVEIS_OK.indexOf(alvo) < NIVEIS_OK.indexOf(meu);
/* Senha de toda conta nova e de todo reset; a pessoa é obrigada a trocar no primeiro acesso. */
const SENHA_PADRAO = '12345678';
/* Erro de senha do Supabase Auth em português (as exigências ficam em Authentication → Sign In / Providers → Email). */
const erroSenha = (m: string) => /password/i.test(m)
  ? `o Supabase recusou a senha padrão ${SENHA_PADRAO}: em Authentication → Sign In / Providers → Email, deixe o tamanho mínimo em 8 e "Password Requirements" sem exigência de letras`
  : m;
async function contaCriar(db: DB, perfil: Perfil, c: { nome?: string; usuario?: string; senha?: string; nivel?: string; equipe_id?: string | null }) {
  if (!admin) throw new Error('Falta a chave de servidor (SUPABASE_SERVICE_ROLE_KEY) na função.');
  const nome = String(c.nome || '').trim().slice(0, 80), usuario = String(c.usuario || '').trim().toLowerCase(), senha = SENHA_PADRAO;
  const nivel = NIVEIS_OK.includes(String(c.nivel)) ? String(c.nivel) : 'fiscal';
  if (nome.length < 3) throw new Error('Escreva o nome completo.');
  if (!USUARIO_OK.test(usuario)) throw new Error('Usuário inválido: use letras minúsculas, números e ponto (ex.: guilherme.lv).');
  if (!cuidaDe(perfil.nivel, nivel)) throw new Error('Você só cria contas de um nível abaixo do seu.');
  if (nivel === 'fiscal' && !c.equipe_id) throw new Error('Escolha a equipe do Fiscal.');
  const { data: ja } = await admin.from('perfis').select('id').eq('usuario', usuario).maybeSingle();
  if (ja) throw new Error('Já existe alguém com o usuário ' + usuario + '.');
  // O banco só aceita conta nova cujo e-mail o servidor liberou antes (cadastro fechado; ver supabase/contas-liberadas.sql).
  const { error: eLib } = await admin.from('contas_liberadas').upsert({ email: usuario + '@fiscaliza.local', criado_em: new Date().toISOString() });
  if (eLib) throw new Error(/contas_liberadas/.test(eLib.message) ? 'Falta rodar o arquivo supabase/contas-liberadas.sql no banco.' : 'Não consegui preparar a conta (' + eLib.message + ').');
  const { data, error } = await admin.auth.admin.createUser({
    email: usuario + '@fiscaliza.local', password: senha, email_confirm: true,
    user_metadata: { nome, usuario }, app_metadata: { criado_pelo_app: 'sim' },
  });
  if (error || !data?.user) throw new Error(/already/i.test(error?.message || '') ? 'Já existe alguém com o usuário ' + usuario + '.' : 'Não consegui criar a conta (' + erroSenha(error?.message || 'sem resposta') + ').');
  // Libera com o login de quem criou: o histórico mostra quem fez e as regras do banco conferem o nível.
  const { error: e2 } = await db.from('perfis').update({ nome, nivel, equipe_id: c.equipe_id || null, ativo: true }).eq('id', data.user.id);
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw new Error('Não consegui liberar a conta (' + e2.message + ').'); }
  await admin.from('perfis').update({ trocar_senha: true }).eq('id', data.user.id);
  return { id: data.user.id, usuario, senha: SENHA_PADRAO };
}
async function contaSenha(db: DB, perfil: Perfil, id: string) {
  if (!admin) throw new Error('Falta a chave de servidor (SUPABASE_SERVICE_ROLE_KEY) na função.');
  const { data: alvo } = await db.from('perfis').select('id,nivel').eq('id', id).maybeSingle();
  if (!alvo) throw new Error('Pessoa não encontrada.');
  if (!cuidaDe(perfil.nivel, alvo.nivel)) throw new Error('Você só reseta a senha de quem está abaixo do seu nível.');
  const { error } = await admin.auth.admin.updateUserById(id, { password: SENHA_PADRAO });
  if (error) throw new Error('Não consegui resetar a senha (' + erroSenha(error.message) + ').');
  await admin.from('perfis').update({ trocar_senha: true }).eq('id', id);
  await db.from('perfis').update({ atualizado_em: new Date().toISOString() }).eq('id', id); // fica no histórico
  return { ok: true, senha: SENHA_PADRAO };
}
async function contaApagar(db: DB, perfil: Perfil, id: string) {
  if (!admin || perfil.nivel !== 'administrador') throw new Error('Só o Administrador pode excluir contas.');
  if (!id || id === perfil.id) throw new Error('Não é possível excluir sua própria conta por esta tela.');
  const { data: alvo } = await db.from('perfis').select('id,nivel,nome').eq('id', id).maybeSingle();
  if (!alvo) throw new Error('Pessoa não encontrada.');
  if (alvo.nivel === 'administrador') {
    const { count } = await admin.from('perfis').select('id', { count: 'exact', head: true }).eq('nivel', 'administrador').eq('ativo', true);
    if ((count || 0) <= 1) throw new Error('Não é possível excluir o último Administrador ativo.');
  }
  const { data: arquivos, error: eList } = await admin.storage.from('recibos').list(id, { limit: 1000 });
  if (eList) throw new Error('Não consegui conferir os recibos da conta (' + eList.message + ').');
  if (arquivos?.length) {
    const { error } = await admin.storage.from('recibos').remove(arquivos.map((x) => `${id}/${x.name}`));
    if (error) throw new Error('Não consegui apagar os recibos da conta (' + error.message + ').');
  }
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) throw new Error('Não consegui excluir a conta (' + error.message + ').');
  return { ok: true };
}

/* Ruas de Indaial no OpenStreetMap (Overpass), para sugerir endereços na Agenda e nos Retornos. */
const OVERPASS = 'https://overpass-api.de/api/interpreter';
async function carregarEnderecos(db: DB) {
  const consulta = '[out:json][timeout:90];area["name"="Indaial"]["boundary"="administrative"]["admin_level"="8"]->.a;' +
    'way(area.a)["highway"]["name"];out tags;';
  const r = await fetch(OVERPASS, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'Fiscaliza/1.0' },
    body: 'data=' + encodeURIComponent(consulta), signal: AbortSignal.timeout(100000) });
  if (!r.ok) throw new Error('O OpenStreetMap não respondeu (' + r.status + '). Tente de novo mais tarde.');
  const ruas = ruasOverpass(await r.json());
  if (!ruas.length) throw new Error('O OpenStreetMap não devolveu nenhuma rua de Indaial.');
  let novas = 0;
  for (let i = 0; i < ruas.length; i += 500) {
    const { data, error } = await db.from('enderecos').upsert(ruas.slice(i, i + 500), { onConflict: 'logradouro,bairro,cidade', ignoreDuplicates: true }).select('id');
    if (error) throw new Error('Não consegui guardar as ruas (' + error.message + ').');
    novas += (data || []).length;
  }
  return { ruas: ruas.length, novas };
}

async function coletar(db: DB, autor: string | null) {
  const resumo: string[] = []; let novas = 0, atualizadas = 0, tentativas = 0, doeNovas = 0;
  const { data: fontes } = await db.from('legis_fontes').select('*').eq('ativa', true);
  const ja = await conhecidas(db);
  for (const f of fontes || []) {
    try {
      if (f.leitor === 'doe') {
        const termos = String(f.termos || '').split(/[,;\n]/).map((t: string) => t.trim()).filter(Boolean);
        for (const t of termos.length ? termos : ['Indaial']) {
          const r = await coletarDoe(t, null, null);
          doeNovas += r.novas;
          resumo.push(`${f.nome} (${t}): ${r.novas} publicação(ões) nova(s) de ${r.achadas} achada(s) entre ${r.de} e ${r.ate}.`);
        }
        // Alertas: palavras procuradas no Diário Oficial inteiro.
        // Os alertas são de cada pessoa (só quem criou vê): lidos com a chave do servidor, sem repetir a mesma palavra.
        const { data: alertas } = await (admin ?? db).from('doe_alertas').select('termo').eq('ativo', true);
        const termosAlerta = [...new Set((alertas || []).map((a: { termo: string }) => a.termo.trim()).filter(Boolean))];
        for (const a of termosAlerta.map((termo) => ({ termo }))) {
          try {
            const r = await coletarDoe(a.termo, null, null, 300);
            resumo.push(`Alerta pessoal: ${r.novas} nova(s) de ${r.achadas}.`);
          } catch (e) { resumo.push(`Alerta pessoal: erro (${(e as Error).message}).`); }
        }
        try { resumo.push(`Edições guardadas: ${await guardarEdicoes(somaDias(hojeBR(), -30), hojeBR())}.`); } catch (e) { resumo.push(`Edições: erro (${(e as Error).message}).`); }
        continue;
      }
      if (f.leitor && f.leitor !== 'pagina') {
        const itens = await itensDaFonte(f);
        let daFonte = 0;
        for (const it of itens) {
          if (tentativas >= 40) break;
          const nova = await guardarItem(db, it, f.esfera, 'coleta: ' + f.nome, autor, ja, tentativas++ < 15);
          if (nova) { novas++; daFonte++; }
        }
        resumo.push(`${f.nome}: ${daFonte} nova(s) de ${itens.length} recente(s).`);
        continue;
      }
      const pg = await baixar(f.url);
      const links = linksDaPagina(pg.html, pg.url, f.filtro_links).filter((u) => !ja.urls.has(u));
      let daFonte = 0;
      for (const u of links) {
        if (tentativas >= 40) break; tentativas++;
        try { const r = await importar(db, u, f.esfera, autor, 'coleta: ' + f.nome, true); ja.urls.add(u); if (r?.nova) { novas++; daFonte++; } } catch { /* página que não é norma */ }
      }
      resumo.push(`${f.nome}: ${daFonte} nova(s) de ${links.length} link(s) novo(s).`);
    } catch (e) { resumo.push(`${f.nome}: erro (${(e as Error).message}).`); }
  }
  // Diário Oficial dos Municípios (DOM/SC): sempre, sem depender das fontes cadastradas.
  let domNovas = 0;
  try { const r = await coletarDom(db); domNovas = r.novas; resumo.push(...r.resumo); }
  catch (e) { resumo.push(`Diário dos Municípios: erro (${(e as Error).message}).`); }
  // Confere o texto das normas guardadas há mais tempo sem conferência.
  const { data: velhas } = await db.from('normas').select('id').not('url', 'is', null).not('texto_hash', 'is', null).order('texto_conferido_em', { ascending: true, nullsFirst: true }).limit(10);
  for (const v of velhas || []) { try { if ((await atualizar(db, v.id, autor)).mudou) atualizadas++; } catch { /* fonte fora do ar */ } }
  // Avisos da coleta vão para os Informes gerais da Visão geral (autor: Coleta automática).
  if (novas) await db.from('informes').insert({ texto: `Coleta: ${novas} norma(s) sanitária(s) nova(s) na aba Legislação.\n` + resumo.filter((l) => / [1-9]\d* nova/.test(l) && !/Alerta|Diário/.test(l)).join('\n').slice(0, 3500) });
  if (doeNovas) await db.from('informes').insert({ texto: `Diário Oficial de SC: ${doeNovas} publicação(ões) nova(s) de Indaial. Veja na aba Diário Oficial.` });
  // Os achados dos alertas não vão para os Informes gerais: cada pessoa vê os próprios na aba Diário Oficial.
  await (admin ?? db).from('legis_coletas').insert({ quem: autor, novas: novas + doeNovas + domNovas, atualizadas, resumo: resumo.join('\n').slice(0, 8000) });
  return { novas, atualizadas, doe: doeNovas, dom: domNovas, resumo };
}

/* Avisos meteorológicos do INMET (apiprevmet3.inmet.gov.br/avisos/ativos) que incluem Indaial (código IBGE 4207502).
   A resposta do INMET tem o Brasil inteiro (centenas de KB, sem liberação para o navegador): aqui sobra só o que é de Indaial. */
const IBGE_INDAIAL = '4207502';
let cacheInmet: { t: number; d: unknown } | null = null;
async function alertasInmet() {
  if (cacheInmet && Date.now() - cacheInmet.t < 10 * 60 * 1000) return cacheInmet.d;
  const ctl = new AbortController(); const tempo = setTimeout(() => ctl.abort(), 20000);
  let j: Record<string, unknown>;
  try {
    const r = await fetch('https://apiprevmet3.inmet.gov.br/avisos/ativos', { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Fiscaliza; Vigilância Sanitária de Indaial)', Accept: 'application/json' } });
    if (!r.ok) throw new Error('INMET respondeu ' + r.status);
    j = await r.json();
  } catch (e) { throw new Error((e as Error).name === 'AbortError' ? 'O INMET demorou demais para responder.' : 'Não consegui ler os avisos do INMET (' + (e as Error).message + ').'); }
  finally { clearTimeout(tempo); }
  const out: unknown[] = [];
  for (const quando of ['hoje', 'futuro']) {
    for (const a of (j[quando] as Record<string, unknown>[]) || []) {
      const geos = String(a.geocodes || '').split(',').map((x) => x.trim());
      if (!geos.includes(IBGE_INDAIAL) && !/Indaial - SC/.test(String(a.municipios || ''))) continue;
      out.push({ id: a.id, quando, descricao: a.descricao, severidade: a.severidade, cor: a.aviso_cor, inicio: a.inicio, fim: a.fim,
        riscos: a.riscos || [], instrucoes: a.instrucoes || [], codigo: a.codigo || '' });
    }
  }
  const d = { alertas: out, lido_em: new Date().toISOString() };
  cacheInmet = { t: Date.now(), d };
  return d;
}

/* Abre cada fonte uma vez e diz se o servidor consegue ler. */
async function testar(db: DB) {
  const { data: fontes } = await db.from('legis_fontes').select('*').order('nome');
  const extra = [{ nome: 'Planalto (texto das leis federais)', url: 'https://www.planalto.gov.br/ccivil_03/leis/l9294.htm', leitor: 'pagina' },
    { nome: 'Diário Oficial dos Municípios (Indaial)', url: domEntidadeUrl(118, somaDias(hojeBR(), -1)), leitor: 'dom' }];
  const out: { nome: string; ok: boolean; detalhe: string; ms: number }[] = [];
  await Promise.all([...(fontes || []), ...extra].map(async (f: { nome: string; url: string; leitor: string; termos?: string }) => {
    const t0 = Date.now();
    try {
      let detalhe = '';
      if (f.leitor === 'dom') {
        const l = lerDomEntidade(await baixarDom(f.url));
        detalhe = `${l.total} publicação(ões) da Prefeitura ontem (${l.itens.length} na 1ª página)`;
      } else if (f.leitor === 'doe') {
        const j = await pedirJSON(DOE + '/apis/busca-materia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doeBusca((f.termos || 'Indaial').split(',')[0].trim(), somaDias(hojeBR(), -7), hojeBR(), 0, 5)) });
        detalhe = `${j?.total ?? 0} publicação(ões) nos últimos 7 dias`;
      } else if (f.leitor && f.leitor !== 'pagina') {
        detalhe = `${(await itensDaFonte(f)).length} norma(s) recente(s) lida(s)`;
      } else {
        const pg = await baixar(f.url); detalhe = `página aberta (${Math.round(pg.html.length / 1024)} KB)`;
      }
      out.push({ nome: f.nome, ok: true, detalhe, ms: Date.now() - t0 });
    } catch (e) { out.push({ nome: f.nome, ok: false, detalhe: (e as Error).message, ms: Date.now() - t0 }); }
  }));
  return { fontes: out.sort((a, b) => a.nome.localeCompare(b.nome)) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ erro: 'Use POST.' }, 405);
  try {
    const { perfil, robo, db, motivo } = await quemChama(req);
    const corpo = await req.json().catch(() => ({}));
    const autor = perfil?.id ?? null;
    const negado = () => resp({ erro: motivo ? 'Entre com uma conta liberada (' + motivo + ').' : 'Só Administrativo, Coordenação ou Administrador.' }, 403);
    if (corpo.acao === 'coletar' || corpo.acao === 'testar') {
      if (!robo && !veTudo(perfil)) return negado();
      if (!db) return resp({ erro: 'Chave de servidor ausente para a coleta automática.' }, 500);
      return resp(corpo.acao === 'coletar' ? await coletar(db, perfil?.modo ? null : autor) : await testar(db));
    }
    if (corpo.acao === 'diarios_historico') {
      if (!robo) return negado();
      if (!db) return resp({ erro: 'Chave de servidor ausente para a coleta automática.' }, 500);
      return resp(await buscarHistorico(db));
    }
    if (corpo.acao === 'dom_coletar') {
      // O botão "Buscar" da aba Diário Oficial: qualquer conta liberada (uma busca por vez, com 2 minutos de intervalo).
      if (!robo && !liberado(perfil)) return resp({ erro: 'Entre com uma conta liberada' + (motivo ? ' (' + motivo + ')' : '') + '.' }, 401);
      if (!db) return resp({ erro: 'Chave de servidor ausente para a coleta automática.' }, 500);
      if (!robo) {
        const { data: ult } = await (admin ?? db).from('dom_dias').select('conferido_em').order('conferido_em', { ascending: false }).limit(1);
        if (ult?.[0] && Date.now() - Date.parse(ult[0].conferido_em) < 120000) return resp({ novas: 0, recente: true, resumo: ['O Diário dos Municípios foi conferido agora há pouco.'] });
      }
      return resp(await coletarDom(db));
    }
    if (!liberado(perfil) || !db) return resp({ erro: 'Entre com uma conta liberada' + (motivo ? ' (' + motivo + ')' : ' (nível ' + (perfil?.nivel || '?') + ')') + '.' }, 401);
    if (corpo.acao === 'importar') return resp(await importar(db, String(corpo.url || '').trim(), String(corpo.esfera || 'federal'), autor));
    if (corpo.acao === 'vigencia') return resp(await conferirVigencia(db, (Array.isArray(corpo.ids) ? corpo.ids : []).map(String).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)), autor));
    if (corpo.acao === 'atualizar') {
      const { data: n } = await db.from('normas').select('criado_por').eq('id', corpo.id).maybeSingle();
      if (!n) return resp({ erro: 'Norma não encontrada.' }, 404);
      if (n.criado_por !== autor && !veTudo(perfil)) return resp({ erro: 'Sem permissão.' }, 403);
      return resp(await atualizar(db, String(corpo.id), autor));
    }
    if (corpo.acao === 'doe_buscar') {
      const termo = String(corpo.termo || '').trim().slice(0, 80);
      if (termo.length < 3) return resp({ erro: 'Escreva pelo menos 3 letras para procurar.' }, 400);
      const dia = /^\d{4}-\d{2}-\d{2}$/;
      const de = dia.test(corpo.de) ? corpo.de : null, ate = dia.test(corpo.ate) ? corpo.ate : null;
      return resp(await coletarDoe(termo, de, ate, MAXIMO_ALERTA));
    }
    if (corpo.acao === 'dom_texto') return resp(await textoDoAtoDom(db, Number(corpo.id)));
    if (corpo.acao === 'doe_texto') return resp(await textoDaPublicacao(db, Number(corpo.id)));
    if (corpo.acao === 'doe_edicoes') {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(corpo.data) ? corpo.data : hojeBR();
      if (d < '2011-10-03' || d > hojeBR()) return resp({ erro: 'O portal tem edições de 03/10/2011 até hoje.' }, 400);
      return resp({ data: d, edicoes: await edicoesDoe(d, d) });
    }
    if (corpo.acao === 'inmet_alertas') return resp(await alertasInmet());
    if (corpo.acao === 'enderecos_carregar') {
      if (!veTudo(perfil)) return negado();
      return resp(await carregarEnderecos(db));
    }
    if (corpo.acao === 'conta_criar' || corpo.acao === 'conta_senha' || corpo.acao === 'conta_apagar') {
      if (!veTudo(perfil)) return resp({ erro: 'Só Coordenação, Administrativo ou Administrador criam contas e trocam senhas.' }, 403);
      if (corpo.acao === 'conta_apagar' && perfil!.nivel !== 'administrador') return resp({ erro: 'Só o Administrador pode excluir contas.' }, 403);
      return resp(corpo.acao === 'conta_criar' ? await contaCriar(db, perfil!, corpo) : corpo.acao === 'conta_senha' ? await contaSenha(db, perfil!, String(corpo.id || '')) : await contaApagar(db, perfil!, String(corpo.id || '')));
    }
    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resp({ erro: (e as Error).message || 'Erro no servidor.' }, 400);
  }
});
