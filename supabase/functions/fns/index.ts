/* Função do servidor da aba Transparência: repassa os depósitos do Fundo Nacional de Saúde para Indaial (fns.js). Não guarda nada.
   Fica aqui, e não em functions/ do Cloudflare, porque o site do Ministério não aceita ser lido por outra página nem respondeu ao Cloudflare; responde ao servidor de São Paulo.
   Quem chama é o Administrador (ou o segredo da coleta, para conferir). Corpo: { ano: 2026 } */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { depositos, anoValido } from './fns.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-coleta-segredo', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function podeChamar(req: Request) {
  const segredo = req.headers.get('x-coleta-segredo') || '';
  if (segredo.length >= 20) return (await db.rpc('coleta_segredo_confere', { s: segredo })).data === true;
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); if (!token) return false;
  // O nível vem do banco com o login da pessoa (meu_nivel), que também confere se a conta está ativa.
  const chave = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || ''; if (!chave) return false;
  const pessoa = createClient(Deno.env.get('SUPABASE_URL')!, chave, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } });
  return (await pessoa.rpc('meu_nivel')).data === 'administrador';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (!(await podeChamar(req))) return resp({ erro: 'Sem permissão.' }, 403);
  const ano = Number((await req.json().catch(() => ({})))?.ano); if (!anoValido(ano)) return resp({ erro: 'Ano inválido.' }, 400);
  // erro com situação 200: o supabase-js esconde a mensagem das outras
  try { return resp({ itens: await depositos(ano) }); } catch (e) { console.error(String(e)); return resp({ erro: 'O site do Fundo Nacional de Saúde não respondeu' + (/respondeu/.test(String(e)) ? ' direito.' : '.') }); }
});
