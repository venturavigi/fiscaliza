/* Função do servidor da aba Transparência: lê as publicações da Prefeitura que a coleta do Diário dos Municípios já guardou e tira delas as mudanças no
   orçamento, as nomeações e exonerações (sem nomes) e o andamento das licitações (diario-dados.js). Só abre o arquivo original quando o texto guardado não basta.
   Quem chama é o banco (public.diario_dados_chamar, com o segredo da coleta) ou o Administrador. Tabela: supabase/diario-dados.sql. */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { unzipSync, strFromU8 } from 'npm:fflate@0.8.2';
import { getDocumentProxy } from 'npm:unpdf@1.9.1';
import { VERSAO, extrair, ehSaude, lerDoc, linhasPdf, textoXml, precisaOriginal, melhor, termosAchados } from './diario-dados.js';

const URL_SB = Deno.env.get('SUPABASE_URL')!, db = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-coleta-segredo', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const oficial = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)sc\.gov\.br$/i.test(x.hostname); } catch { return false; } };
type Pub = { id: number; titulo: string; categoria: string; resumo: string; texto: string | null; original_url: string | null; pdf_url: string | null };

async function podeChamar(req: Request) {
  const segredo = req.headers.get('x-coleta-segredo') || '';
  if (segredo.length >= 20) return (await db.rpc('coleta_segredo_confere', { s: segredo })).data === true;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); if (!token) return false;
  // O nível vem do banco com o login da pessoa (meu_nivel), que também confere se a conta está ativa.
  const chave = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || ''; if (!chave) return false;
  const pessoa = createClient(Deno.env.get('SUPABASE_URL')!, chave, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } });
  return (await pessoa.rpc('meu_nivel')).data === 'administrador';
}
async function original(url: string) {
  if (!oficial(url)) return '';
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; leitor-de-normas)' } });
  if (!r.ok || !oficial(r.url)) { await r.body?.cancel(); return ''; }
  const b = new Uint8Array(await r.arrayBuffer()); if (b.length > 15_000_000) return '';
  if (b[0] === 0xd0 && b[1] === 0xcf) return lerDoc(b);
  if (b[0] === 0x50 && b[1] === 0x4b) { const z = unzipSync(b, { filter: (f) => f.name === 'word/document.xml' || f.name === 'content.xml' }), x = z['word/document.xml'] || z['content.xml']; return x ? textoXml(strFromU8(x)) : ''; }
  if (b[0] !== 0x25 || b[1] !== 0x50) return '';
  const pdf = await getDocumentProxy(b), paginas: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) paginas.push(linhasPdf((await (await pdf.getPage(i)).getTextContent()).items));
  try { await pdf.destroy(); } catch { /* nada */ }
  return paginas.join('\n').trim();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (!(await podeChamar(req))) return resp({ erro: 'Sem permissão.' }, 403);
    const comeco = Date.now(), { data: fila, error } = await db.rpc('diario_dados_fila', { p_versao: VERSAO, p_limite: 120 });
    if (error) throw new Error(error.message);
    const { data: alertas } = await db.from('doe_alertas').select('termo').eq('ativo', true), termos = [...new Set((alertas || []).map((a: { termo: string }) => a.termo))] as string[];
    const gravar = async (linha: Record<string, unknown>) => { const { error: e } = await db.from('dom_dados').upsert({ ...linha, v: VERSAO, lido_em: new Date().toISOString() }, { onConflict: 'id' }); if (e) throw new Error(e.message); };
    let lidas = 0, abertos = 0, falhas = 0;
    for (const p of (fila || []) as (Pub & { tentativas: number })[]) {
      if (abertos >= 12 || Date.now() - comeco > 90000) break;
      let texto = p.texto || '', dados = extrair({ ...p, texto: texto || p.resumo }), falhou = false;
      if (precisaOriginal(texto, dados) && p.tentativas < 3) {
        // Marca antes de abrir: um arquivo que derrube a função conta como tentativa e não trava os outros.
        await gravar({ id: p.id, falhou: true, tentativas: p.tentativas + 1 }); abertos++; falhou = true;
        for (const u of [p.original_url, /\/arquivosbd\/atos\//.test(p.pdf_url || '') ? p.pdf_url : null]) {
          if (!u) continue;
          let novo = ''; try { novo = (await original(u)).slice(0, 200000); } catch { /* tenta de novo outro dia */ }
          if (novo.length < 40) continue;
          falhou = false; dados = melhor(dados, extrair({ ...p, texto: novo }));
          // O texto novo só entra na aba Diário Oficial quando não havia nenhum ou quando o antigo tinha perdido os valores do decreto.
          if (texto.length < 40 || dados?.t === 'orcamento') { texto = novo; await db.from('dom_publicacoes').update({ texto, termos: termosAchados(`${p.titulo}\n${p.resumo}\n${texto}`, termos) }).eq('id', p.id); }
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      await gravar({ id: p.id, dados, saude: ehSaude({ ...p, texto: texto || p.resumo }, dados), falhou }); lidas++; if (falhou) falhas++;
    }
    return resp({ ok: true, lidas, abertos, falhas, fila: (fila || []).length - lidas });
  } catch (e) { return resp({ erro: (e as Error).message }, 500); }
});
