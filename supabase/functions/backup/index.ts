// Função do servidor "backup" (Supabase Edge Function): entrega os dados do app ao backup feito no navegador
// (backup.js grava numa pasta do computador). Só para quem a Coordenação ou o Administrador marcou com "Backup" em Configurações.
// Ações (corpo JSON), com o login da pessoa (ou o cabeçalho x-backup-chave, de um programa com chave própria):
//   { acao: "chave" }  (só com o login) → cria uma chave para programa (a anterior deixa de valer) e devolve.
//   { acao: "plano" }               → horários, pasta, tabelas (com o total de linhas) e arquivos guardados.
//   { acao: "tabela", nome, pagina } → uma página da tabela (1000 linhas; menos nas de texto grande), na ordem da chave.
//   { acao: "urls", caminhos }      → endereços temporários (1 hora) para baixar até 50 arquivos.
//   { acao: "fim", situacao, pasta, detalhe } → registra o resultado (instalado, ok ou erro), mostrado em Configurações.
// Fica de fora o que é particular: recibos da Folha, dados pessoais, Meus documentos do RH, mensagens,
// post-its pessoais, alertas do Diário, histórico e exclusões.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-chave',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const CHAVE_SERVIDOR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const admin = createClient(URL_SB, CHAVE_SERVIDOR, { auth: { persistSession: false } });

// Tabela → [colunas da ordem, filtro]. Só estas entram no backup.
// deno-lint-ignore no-explicit-any
const TABELAS: Record<string, { ordem: string[]; colunas?: string; filtro?: (q: any) => any; porPagina?: number }> = {
  equipes: { ordem: ['id'] },
  perfis: { ordem: ['id'], colunas: 'id,nome,usuario,email,nivel,equipe_id,ativo,aniversario,backup,criado_em', filtro: (q) => q.neq('nivel', 'administrador') }, // o Administrador fica de fora: a planilha mostra "Bot"
  configuracoes: { ordem: ['chave'] },
  informes: { ordem: ['id'] },
  informe_reacoes: { ordem: ['informe_id', 'usuario_id'] },
  avisos: { ordem: ['id'] },
  postits: { ordem: ['id'], filtro: (q) => q.not('equipe_id', 'is', null) }, // só os da equipe; os pessoais são de quem criou
  agendamentos: { ordem: ['id'] },
  retornos: { ordem: ['id'] },
  normas: { ordem: ['id'], porPagina: 100 },
  norma_dispositivos: { ordem: ['id'] },
  norma_eventos: { ordem: ['id'] },
  sinonimos: { ordem: ['id'] },
  legis_fontes: { ordem: ['id'] },
  areas: { ordem: ['nome'] },
  arquivos: { ordem: ['id'], porPagina: 40 }, // o texto lido de cada arquivo pode ser grande
  arquivo_pastas: { ordem: ['nome'] },
  colinhas: { ordem: ['id'], porPagina: 100 },
  rh_modelos: { ordem: ['id'] },
  dom_publicacoes: { ordem: ['id'] },
  doe_publicacoes: { ordem: ['id'] },
  enderecos: { ordem: ['id'] },
  endereco_numeros: { ordem: ['id'] },
  bairros: { ordem: ['id'] },
};
const POR_PAGINA = 1000;

async function sha256(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const novaChave = () => { const b = new Uint8Array(32); crypto.getRandomValues(b); return 'fzb_' + [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };

type Pessoa = { id: string; nome: string; nivel: string; ativo: boolean; backup: boolean; backup_pasta: string };
const VE_TUDO = ['administrativo', 'coordenacao', 'administrador'];
let motivo = '';
async function pessoaDaChave(req: Request): Promise<Pessoa | null> {
  motivo = '';
  const chave = req.headers.get('x-backup-chave') || '';
  let id = '', agora = '';
  if (/^fzb_[0-9a-f]{64}$/.test(chave)) {
    const { data: c } = await admin.from('backup_chaves').select('perfil_id').eq('hash', await sha256(chave)).maybeSingle();
    id = c?.perfil_id || '';
  } else {
    // Pelo navegador: o login da própria pessoa (como na função legislacao: cliente com a chave pública e o token).
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const chavePub = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!token) { motivo = 'sem login'; return null; }
    const doUsuario = chavePub ? createClient(URL_SB, chavePub, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + token } } }) : null;
    const r = await admin.auth.getUser(token);
    id = r?.data?.user?.id || '';
    // Sessão antiga que o login já não acha: o banco ainda confere a assinatura do token (quem_sou = auth.uid()).
    if (!id && doUsuario) { const { data: u } = await doUsuario.rpc('quem_sou'); id = typeof u === 'string' ? u : ''; }
    // O nível que vale agora é o do banco.
    if (id && doUsuario) { const { data: n } = await doUsuario.rpc('meu_nivel'); agora = typeof n === 'string' ? n : 'pendente'; }
    if (!id) { motivo = 'login não reconhecido (' + (r?.error?.message || 'sem usuário') + ')'; return null; }
  }
  if (!id) { motivo = 'chave do programa não reconhecida'; return null; }
  const { data: p, error } = await admin.from('perfis').select('id,nome,nivel,ativo,backup,backup_pasta,trocar_senha').eq('id', id).maybeSingle();
  if (!p) { motivo = 'perfil não lido (' + (error?.message || 'vazio') + ')'; return null; }
  // O backup leva os dados de todas as equipes: nunca para Fiscal, nem para quem ainda não criou a própria senha.
  if (!(p.ativo && p.backup && !p.trocar_senha && VE_TUDO.includes(agora || p.nivel))) { motivo = 'desmarcado'; return null; }
  return p as Pessoa;
}

async function colunasDe(nome: string) {
  const t = TABELAS[nome];
  if (!t.colunas) return '*';
  // Coluna que ainda não existe no banco não derruba o backup: tenta com todas e, se der erro, com '*'.
  const { error } = await admin.from(nome).select(t.colunas).limit(1);
  return error ? '*' : t.colunas;
}

async function plano(p: Pessoa) {
  const { data: cfg } = await admin.from('configuracoes').select('valor').eq('chave', 'backup_horarios').maybeSingle();
  const tabelas: { nome: string; total: number }[] = [];
  for (const nome of Object.keys(TABELAS)) {
    let q = admin.from(nome).select('*', { count: 'exact', head: true });
    if (TABELAS[nome].filtro) q = TABELAS[nome].filtro!(q);
    const { count, error } = await q;
    if (!error) tabelas.push({ nome, total: count || 0 });
  }
  const arquivos: { caminho: string; nome: string; pasta: string; aba: string; tamanho: number }[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await admin.from('arquivos').select('caminho,nome,pasta,aba,tamanho').order('id').range(i * 1000, i * 1000 + 999);
    if (error || !data?.length) break;
    arquivos.push(...data.map((a: Record<string, unknown>) => ({ caminho: String(a.caminho || ''), nome: String(a.nome || ''), pasta: String(a.pasta || ''), aba: String(a.aba || 'arquivos'), tamanho: Number(a.tamanho || 0) })));
    if (data.length < 1000) break;
  }
  return { pessoa: String(p.nome || '').split(/\s+/)[0], pasta: p.backup_pasta || '', horarios: Array.isArray(cfg?.valor) ? cfg!.valor : ['12:00'], tabelas, arquivos: arquivos.filter((a) => a.caminho) };
}

async function tabela(nome: string, pagina: number) {
  const t = TABELAS[nome];
  if (!t) throw new Error('Tabela fora do backup.');
  let q = admin.from(nome).select(await colunasDe(nome));
  for (const o of t.ordem) q = q.order(o);
  if (t.filtro) q = t.filtro(q);
  const n = t.porPagina || POR_PAGINA;
  const { data, error } = await q.range(pagina * n, pagina * n + n - 1);
  if (error) throw new Error(error.message);
  return { nome, pagina, por_pagina: n, linhas: data || [], fim: (data || []).length < n };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return resp({ erro: 'Use POST.' }, 405);
  try {
    const corpo = await req.json().catch(() => ({}));
    if (corpo.acao === 'chave') {
      // Pelo app: a pessoa logada, marcada com "Backup", baixa o programa com uma chave nova.
      const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const { data } = token ? await admin.auth.getUser(token) : { data: null };
      if (!data?.user) return resp({ erro: 'Entre no app para baixar o programa.' }, 401);
      const { data: p } = await admin.from('perfis').select('id,ativo,backup,nivel,trocar_senha').eq('id', data.user.id).maybeSingle();
      if (!p?.ativo || !p.backup || p.trocar_senha || !VE_TUDO.includes(p.nivel)) return resp({ erro: 'Só quem a Coordenação ou o Administrador marcou com "Backup" em Configurações baixa o programa.' }, 403);
      const chave = novaChave();
      const { error } = await admin.from('backup_chaves').upsert({ perfil_id: p.id, hash: await sha256(chave), criado_em: new Date().toISOString() });
      if (error) throw new Error(error.message);
      return resp({ chave });
    }
    const p = await pessoaDaChave(req);
    if (!p) return motivo === 'desmarcado'
      ? resp({ erro: 'Você não está marcado para o backup em Configurações (a caixa "Backup" foi desmarcada).', desligado: true }, 403)
      : resp({ erro: 'O servidor não reconheceu o seu login para o backup: ' + motivo + '. Saia e entre de novo no app.' }, 401);
    if (corpo.acao === 'plano') return resp(await plano(p));
    if (corpo.acao === 'tabela') return resp(await tabela(String(corpo.nome || ''), Math.max(0, Math.floor(Number(corpo.pagina) || 0))));
    if (corpo.acao === 'urls') {
      const caminhos = (Array.isArray(corpo.caminhos) ? corpo.caminhos : []).map(String).slice(0, 50);
      const { data, error } = await admin.storage.from('arquivos').createSignedUrls(caminhos, 3600);
      if (error) throw new Error(error.message);
      return resp({ urls: (data || []).map((u: { path: string | null; signedUrl: string }) => ({ caminho: u.path, url: u.signedUrl })) });
    }
    if (corpo.acao === 'fim') {
      const situacao = ['ok', 'erro', 'instalado'].includes(corpo.situacao) ? corpo.situacao : 'erro';
      await admin.from('backup_registros').insert({ perfil_id: p.id, situacao, pasta: String(corpo.pasta || '').slice(0, 300), detalhe: String(corpo.detalhe || '').slice(0, 1000) });
      return resp({ ok: true });
    }
    return resp({ erro: 'Ação desconhecida.' }, 400);
  } catch (e) {
    return resp({ erro: (e as Error).message || 'Erro no servidor.' }, 400);
  }
});
