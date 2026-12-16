// Função do servidor (Supabase Edge Function "legislacao"): baixa normas das páginas oficiais e confere as novas.
// Ações (corpo JSON):
//   { acao: "importar", url, esfera }  → baixa a página, separa os artigos, acha alterações/revogações e guarda.
//   { acao: "atualizar", id }          → confere se o texto da norma mudou na fonte e atualiza.
//   { acao: "coletar" }                → confere as fontes cadastradas e guarda só as normas sanitárias novas.
// Quem chama: um usuário logado (pelo app) ou o agendamento do banco (cabeçalho x-coleta-segredo = segredo COLETA_SEGREDO).
// Só baixa de endereços oficiais (*.gov.br e *.leg.br). Nada dos recibos passa por aqui.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { lerNorma } from './legis-texto.js';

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

const HOSTS_OK = /(^|\.)(gov\.br|leg\.br)$/i;
const RELEVANTE = /sanit[aá]ri|vigil[aâ]ncia|anvisa|aliment|sa[uú]de|medicament|cosm[eé]tic|saneante|higien|zoonose|[aá]gua para consumo|agrot[oó]xic|farm[aá]cia|hospital|resíduos de servi/i;

function urlPermitida(u: string) {
  try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && HOSTS_OK.test(x.hostname); } catch { return false; }
}

async function baixar(url: string) {
  if (!urlPermitida(url)) throw new Error('Só dá para baixar de sites oficiais (gov.br ou leg.br).');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; leitor-de-normas)' } });
    if (!r.ok) throw new Error(`A página respondeu com erro ${r.status}.`);
    if (!urlPermitida(r.url)) throw new Error('A página redirecionou para um site que não é oficial.');
    const tipo = r.headers.get('content-type') || '';
    if (/pdf/i.test(tipo)) throw new Error('Este endereço é um PDF. Baixe o arquivo e use a opção "Arquivo PDF".');
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 8_000_000) throw new Error('Página grande demais.');
    let cs = (tipo.match(/charset=([\w-]+)/i) || [])[1];
    if (!cs) { const cab = new TextDecoder('latin1').decode(buf.slice(0, 4000)); cs = (cab.match(/charset=["']?([\w-]+)/i) || [])[1]; }
    let dec: TextDecoder; try { dec = new TextDecoder(cs || 'utf-8'); } catch { dec = new TextDecoder('utf-8'); }
    return { html: dec.decode(buf), url: r.url };
  } finally { clearTimeout(t); }
}

type Perfil = { id: string; nivel: string; ativo: boolean };
async function quemChama(req: Request): Promise<{ perfil: Perfil | null; robo: boolean; db: DB | null; motivo: string }> {
  const segredo = Deno.env.get('COLETA_SEGREDO');
  if (segredo && req.headers.get('x-coleta-segredo') === segredo) return { perfil: null, robo: true, db: admin, motivo: '' };
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const chave = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!token || !chave) return { perfil: null, robo: false, db: null, motivo: 'sem login' };
  const db = createClient(URL_SB, chave, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } });
  const { data, error } = await db.auth.getUser(token);
  if (!data?.user) return { perfil: null, robo: false, db: null, motivo: 'login não reconhecido (' + (error?.message || 'sem usuário') + ')' };
  const { data: p, error: e2 } = await db.from('perfis').select('id,nivel,ativo').eq('id', data.user.id).maybeSingle();
  if (!p) return { perfil: null, robo: false, db, motivo: 'perfil não encontrado (' + (e2?.message || 'vazio') + ')' };
  return { perfil: p as Perfil, robo: false, db, motivo: '' };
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
  await db.from('avisos').insert({ titulo: `Norma atualizada: ${titulo(n)}`, texto: 'O texto mudou na fonte oficial. Confira a linha do tempo na aba Legislação.', importancia: 'atencao',
    validade: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), criado_por: autor, atualizado_por: autor });
  return { mudou: true };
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

async function coletar(db: DB, autor: string | null) {
  const resumo: string[] = []; let novas = 0, atualizadas = 0, tentativas = 0;
  const { data: fontes } = await db.from('legis_fontes').select('*').eq('ativa', true);
  const { data: conhecidas } = await db.from('normas').select('url').not('url', 'is', null);
  const ja = new Set((conhecidas || []).map((x: { url: string }) => x.url));
  for (const f of fontes || []) {
    try {
      const pg = await baixar(f.url);
      const links = linksDaPagina(pg.html, pg.url, f.filtro_links).filter((u) => !ja.has(u));
      let daFonte = 0;
      for (const u of links) {
        if (tentativas >= 25) break; tentativas++;
        try { const r = await importar(db, u, f.esfera, autor, 'coleta: ' + f.nome, true); ja.add(u); if (r?.nova) { novas++; daFonte++; } } catch { /* página que não é norma */ }
      }
      resumo.push(`${f.nome}: ${daFonte} nova(s) de ${links.length} link(s) novo(s).`);
    } catch (e) { resumo.push(`${f.nome}: erro (${(e as Error).message}).`); }
  }
  // Confere o texto das normas guardadas há mais tempo sem conferência.
  const { data: velhas } = await db.from('normas').select('id').not('url', 'is', null).order('texto_conferido_em', { ascending: true, nullsFirst: true }).limit(10);
  for (const v of velhas || []) { try { if ((await atualizar(db, v.id, autor)).mudou) atualizadas++; } catch { /* fonte fora do ar */ } }
  if (novas) {
    await db.from('avisos').insert({ titulo: `${novas} norma(s) sanitária(s) nova(s) na aba Legislação`, texto: resumo.join('\n'), importancia: 'informativo',
      validade: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), criado_por: autor, atualizado_por: autor });
  }
  await (admin ?? db).from('legis_coletas').insert({ quem: autor, novas, atualizadas, resumo: resumo.join('\n').slice(0, 8000) });
  return { novas, atualizadas, resumo };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ erro: 'Use POST.' }, 405);
  try {
    const { perfil, robo, db, motivo } = await quemChama(req);
    const corpo = await req.json().catch(() => ({}));
    const autor = perfil?.id ?? null;
    if (corpo.acao === 'coletar') {
      if (!robo && !veTudo(perfil)) return resp({ erro: motivo ? 'Entre com uma conta liberada (' + motivo + ').' : 'Só Administrativo, Coordenação ou Administrador.' }, 403);
      if (!db) return resp({ erro: 'Chave de servidor ausente para a coleta automática.' }, 500);
      return resp(await coletar(db, autor));
    }
    if (!liberado(perfil) || !db) return resp({ erro: 'Entre com uma conta liberada' + (motivo ? ' (' + motivo + ')' : ' (nível ' + (perfil?.nivel || '?') + ')') + '.' }, 401);
    if (corpo.acao === 'importar') return resp(await importar(db, String(corpo.url || '').trim(), String(corpo.esfera || 'federal'), autor));
    if (corpo.acao === 'atualizar') {
      const { data: n } = await db.from('normas').select('criado_por').eq('id', corpo.id).maybeSingle();
      if (!n) return resp({ erro: 'Norma não encontrada.' }, 404);
      if (n.criado_por !== autor && !veTudo(perfil)) return resp({ erro: 'Sem permissão.' }, 403);
      return resp(await atualizar(db, String(corpo.id), autor));
    }
    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resp({ erro: (e as Error).message || 'Erro no servidor.' }, 400);
  }
});
