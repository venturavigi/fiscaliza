/* Backup feito pelo próprio navegador (Chrome ou Edge), sem instalar programa.
   Quem a Coordenação ou o Administrador marcou com "Backup" em Configurações escolhe uma pasta uma vez no Meu perfil.
   Com o Fiscaliza aberto, nos horários de Configurações (ou logo ao abrir, se um horário passou com o app fechado),
   o app grava uma pasta nova com a data: dados (JSON por tabela, pela função do servidor "backup") e arquivos guardados.
   O que não mudou desde o último backup é copiado da pasta anterior, sem baixar de novo. No fim, um aviso no canto da tela. */
import { html, useState, useEffect, S, q, useDados, quandoBR, toast, msgErro, comProgresso } from './base.js?v=7';

export const temPastaNoNavegador = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

/* ---------- Pasta escolhida e estado (IndexedDB do navegador, por pessoa) ---------- */
let banco = null;
function abrirBanco() {
  if (banco) return banco;
  banco = new Promise((ok, falha) => {
    const r = indexedDB.open('fiscaliza-backup', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dados');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  return banco;
}
async function ler(chave) {
  const db = await abrirBanco();
  return new Promise((ok, falha) => { const r = db.transaction('dados').objectStore('dados').get(chave); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
}
async function gravar(chave, valor) {
  const db = await abrirBanco();
  return new Promise((ok, falha) => { const t = db.transaction('dados', 'readwrite'); t.objectStore('dados').put(valor, chave); t.oncomplete = () => ok(); t.onerror = () => falha(t.error); });
}
const chPasta = () => 'pasta:' + S.user.id;
const chEstado = () => 'estado:' + S.user.id;
export const pegarPasta = () => (S.user ? ler(chPasta()).catch(() => null) : Promise.resolve(null));
const pegarEstado = async () => (await ler(chEstado()).catch(() => null)) || { ultimo: '', pasta: '', arquivos: {} };

/* ---------- Estado na tela (quadro do topo e Meu perfil) ---------- */
const E = { rodando: false, precisaPermitir: false, nomePasta: '', ouvintes: new Set() };
const mudou = () => { for (const f of E.ouvintes) f(); };
function useEstadoBackup() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); E.ouvintes.add(f); return () => E.ouvintes.delete(f); }, []);
  return E;
}

/* ---------- Pedidos à função do servidor ---------- */
async function pedir(corpo) {
  for (let i = 1; ; i++) {
    const { data, error } = await S.sb.functions.invoke('backup', { body: corpo });
    if (!error && data && !data.erro) return data;
    let j = data; try { if (!j && error?.context?.json) j = await error.context.json(); } catch (e) { /* sem corpo */ }
    if (j?.desligado || i >= 3) { const er = new Error(j?.erro || 'A função do servidor "backup" não respondeu.'); er.desligado = !!j?.desligado; throw er; }
    await new Promise((r) => setTimeout(r, 4000 * i));
  }
}
const registrar = (situacao, pasta, detalhe) => pedir({ acao: 'fim', situacao, pasta, detalhe }).catch(() => {});

/* ---------- Horários ---------- */
const dd = (n) => String(n).padStart(2, '0');
/* O último horário marcado que já passou (hoje ou ontem). */
export function ultimoHorario(horarios, agora = new Date()) {
  let melhor = null;
  for (const dia of [-1, 0]) for (const h of horarios || []) {
    const m = /^(\d{2}):(\d{2})$/.exec(h); if (!m) continue;
    const t = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dia, +m[1], +m[2]);
    if (t <= agora && (!melhor || t > melhor)) melhor = t;
  }
  return melhor;
}
const nomeDaPasta = (d) => `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())} ${dd(d.getHours())}h${dd(d.getMinutes())}`;
export const nomeLimpo = (t) => String(t || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '') || '_';

/* ---------- Gravar na pasta ---------- */
async function subpasta(raiz, partes, criar = true) {
  let d = raiz;
  for (const p of partes) d = await d.getDirectoryHandle(p, { create: criar });
  return d;
}
async function escrever(dir, nome, conteudo) {
  const fh = await dir.getFileHandle(nome, { create: true });
  const w = await fh.createWritable();
  if (conteudo instanceof ReadableStream) { await conteudo.pipeTo(w); return; }
  await w.write(conteudo); await w.close();
}
async function arquivoAnterior(raiz, rel) {
  try {
    const partes = rel.split('/');
    const dir = await subpasta(raiz, partes.slice(0, -1), false);
    return await (await dir.getFileHandle(partes[partes.length - 1])).getFile();
  } catch (e) { return null; }
}

/* Faz o backup na pasta escolhida. Devolve { nome, linhas, baixados, copiados, falhas }. */
async function fazerBackup(raiz, plano, estado) {
  const agora = new Date();
  let nome = nomeDaPasta(agora);
  try { await raiz.getDirectoryHandle(nome); nome += '-' + dd(agora.getSeconds()); } catch (e) { /* ainda não existe */ }
  const destino = await raiz.getDirectoryHandle(nome, { create: true });
  try {
    // 1. Dados do app: uma pasta por tabela, 1000 linhas por arquivo.
    let linhas = 0;
    for (const t of plano.tabelas) {
      const dir = await subpasta(destino, ['dados', t.nome]);
      const paginas = Math.max(1, Math.ceil(t.total / 1000));
      for (let p = 0; p < paginas; p++) {
        const r = await pedir({ acao: 'tabela', nome: t.nome, pagina: p });
        await escrever(dir, `pagina-${String(p + 1).padStart(3, '0')}.json`, JSON.stringify(r));
      }
      linhas += t.total;
    }
    // 2. Arquivos guardados, com o nome e a pasta que têm no app.
    const usados = new Set(), novos = {}, faltam = [], falhas = [];
    let copiados = 0, baixados = 0;
    for (const a of plano.arquivos) {
      const aba = a.aba === 'legislacao' ? 'Legislação' : 'Arquivos';
      let arq = nomeLimpo(a.nome);
      const pasta = a.pasta ? nomeLimpo(a.pasta) : 'Sem pasta';
      const ext = /\.[^.]{1,8}$/.exec(arq)?.[0] || '', raizNome = arq.slice(0, arq.length - ext.length);
      for (let n = 2; usados.has((aba + '/' + pasta + '/' + arq).toLowerCase()); n++) arq = `${raizNome} (${n})${ext}`;
      usados.add((aba + '/' + pasta + '/' + arq).toLowerCase());
      const rel = ['arquivos', aba, pasta, arq];
      const antes = estado.arquivos?.[a.caminho];
      const velho = antes ? await arquivoAnterior(raiz, antes) : null;
      if (velho && (!a.tamanho || velho.size === a.tamanho)) {
        await escrever(await subpasta(destino, rel.slice(0, 3)), arq, velho);
        copiados++; novos[a.caminho] = nome + '/' + rel.join('/');
      } else faltam.push({ a, rel });
    }
    for (let i = 0; i < faltam.length; i += 50) {
      const lote = faltam.slice(i, i + 50);
      const { urls } = await pedir({ acao: 'urls', caminhos: lote.map((f) => f.a.caminho) });
      const mapa = Object.fromEntries((urls || []).filter((u) => u.caminho).map((u) => [u.caminho, u.url]));
      for (const { a, rel } of lote) {
        try {
          if (!mapa[a.caminho]) throw new Error('sem endereço');
          const r = await fetch(mapa[a.caminho]);
          if (!r.ok || !r.body) throw new Error('resposta ' + r.status);
          await escrever(await subpasta(destino, rel.slice(0, 3)), rel[3], r.body);
          baixados++; novos[a.caminho] = nome + '/' + rel.join('/');
        } catch (e) { falhas.push(a.nome); }
      }
    }
    // 3. Explicação, por último: a pasta só tem o LEIA-ME quando terminou.
    await escrever(destino, 'LEIA-ME.txt', [
      'Backup do Fiscaliza', '',
      'Feito em ' + agora.toLocaleString('pt-BR') + ' por ' + (plano.pessoa || '') + ', pelo navegador.',
      'Pasta "dados": uma pasta por tabela do app, com arquivos JSON de até 1000 linhas.',
      'Pasta "arquivos": os arquivos das abas Arquivos e Legislação, nas mesmas pastas do app.',
      'Ficam de fora: recibos da Folha, dados pessoais, Meus documentos, mensagens, post-its pessoais, alertas do Diário e o histórico.',
      falhas.length ? '\nNão consegui baixar: ' + falhas.join(', ') : '',
    ].join('\r\n'));
    estado.arquivos = novos;
    return { nome, linhas, baixados, copiados, falhas };
  } catch (e) {
    // Backup pela metade não fica na pasta.
    try { await raiz.removeEntry(nome, { recursive: true }); } catch (e2) { /* fica como está */ }
    throw e;
  }
}

function avisarNoCanto(titulo, texto) {
  toast(texto);
  try { if (window.Notification && Notification.permission === 'granted') new Notification(titulo, { body: texto, icon: '/icon.svg', tag: 'fiscaliza-backup' }); } catch (e) { /* sem aviso do sistema */ }
}

let cacheHoras = { em: 0, v: null };
async function horarios() {
  if (cacheHoras.v && Date.now() - cacheHoras.em < 10 * 60000) return cacheHoras.v;
  const d = await q(S.sb.from('configuracoes').select('valor').eq('chave', 'backup_horarios').maybeSingle()).catch(() => null);
  cacheHoras = { em: Date.now(), v: Array.isArray(d?.valor) ? d.valor : ['12:00'] };
  return cacheHoras.v;
}

/* Roda um backup agora (ou só se um horário passou, com agora=false). Um por vez, mesmo com várias abas abertas. */
export async function rodarBackup({ agora = false, pedirPermissao = false } = {}) {
  if (!S.perfil?.backup || !temPastaNoNavegador() || E.rodando) return;
  if (pedirPermissao) {
    // Logo no clique: o navegador só pergunta enquanto o clique é recente.
    const h = await pegarPasta();
    try { if (h && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted') await h.requestPermission({ mode: 'readwrite' }); } catch (e) { /* segue e avisa abaixo */ }
  }
  const trabalho = async () => {
    const raiz = await pegarPasta();
    if (!raiz) { if (agora) toast('Escolha antes a pasta do backup no Meu perfil.'); return; }
    E.nomePasta = raiz.name;
    const estado = await pegarEstado();
    if (!agora) {
      // Confere os horários direto na tabela (leve); o plano completo só quando está na hora.
      const limite = ultimoHorario(await horarios());
      if (!limite || (estado.ultimo && new Date(estado.ultimo) >= limite)) { if (E.precisaPermitir) { E.precisaPermitir = false; mudou(); } return; }
    }
    const perm = await raiz.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      if (agora) toast('O navegador não deu licença para gravar na pasta ' + raiz.name + '.');
      // O navegador só deixa pedir a permissão com um clique: mostra o botão no alto da tela.
      if (!E.precisaPermitir) { E.precisaPermitir = true; mudou(); avisarNoCanto('Backup do Fiscaliza', 'Está na hora do backup. Clique em "Permitir o backup", no alto da tela do Fiscaliza.'); }
      return;
    }
    E.precisaPermitir = false; E.rodando = true; mudou();
    try {
      const plano = await pedir({ acao: 'plano' });
      const r = await comProgresso(fazerBackup(raiz, plano, estado), 'Fazendo o backup…');
      estado.ultimo = new Date().toISOString(); estado.pasta = raiz.name;
      await gravar(chEstado(), estado);
      const onde = raiz.name + '\\' + r.nome;
      const det = `${r.linhas} linhas; ${r.baixados} arquivos baixados e ${r.copiados} copiados do backup anterior` + (r.falhas.length ? `; não baixou: ${r.falhas.slice(0, 10).join(', ')}` : '');
      await registrar('ok', onde, det);
      avisarNoCanto('Backup do Fiscaliza', `Backup salvo na pasta ${onde}.` + (r.falhas.length ? ` ${r.falhas.length} arquivo(s) não baixaram.` : ''));
    } catch (e) {
      // Erro: não insiste até o próximo horário (o botão "Fazer o backup agora" tenta na hora).
      estado.ultimo = new Date().toISOString(); await gravar(chEstado(), estado).catch(() => {});
      await registrar('erro', raiz.name, msgErro(e));
      avisarNoCanto('Backup do Fiscaliza', 'O backup não terminou: ' + msgErro(e));
    } finally { E.rodando = false; mudou(); }
  };
  if (navigator.locks) return navigator.locks.request('fiscaliza-backup', { ifAvailable: true }, (trava) => (trava ? trabalho() : null));
  return trabalho();
}

/* Confere a cada minuto, enquanto o app está aberto. Fica no topo: mostra o botão quando precisa de um clique. */
export function BackupAutomatico() {
  const e = useEstadoBackup();
  const ligado = !!S.perfil?.backup && temPastaNoNavegador();
  useEffect(() => {
    if (!ligado) return undefined;
    const t0 = setTimeout(() => rodarBackup(), 8000); // deixa o app abrir antes
    const t = setInterval(() => rodarBackup(), 60000);
    return () => { clearTimeout(t0); clearInterval(t); };
  }, [ligado, S.user?.id]);
  if (!ligado) return '';
  if (e.rodando) return html`<span class="vs-backup-topo muted" title="Não feche o Fiscaliza até terminar">Fazendo o backup…</span>`;
  if (e.precisaPermitir) return html`<button type="button" class="vs-backup-topo vs-backup-permitir" title=${'Gravar o backup na pasta ' + e.nomePasta}
    onClick=${() => rodarBackup({ pedirPermissao: true })}>Permitir o backup</button>`;
  return '';
}

/* ---------- Situação (Configurações e Meu perfil) ---------- */
const SIT = { ok: 'salvo', erro: 'deu erro', instalado: 'pasta escolhida' };
export function useRegistrosBackup() {
  const { dados } = useDados(async () => {
    const d = await q(S.sb.from('backup_registros').select('perfil_id,quando,situacao,pasta,detalhe').order('quando', { ascending: false }).limit(200));
    const ult = {};
    for (const r of d || []) if (!ult[r.perfil_id]) ult[r.perfil_id] = r;
    return ult;
  }, ['backup_registros']);
  return dados || {};
}
export const Situacao = ({ r }) => (r ? html`<span class=${r.situacao === 'erro' ? 'red' : ''} title=${r.detalhe}>${quandoBR(r.quando)}: ${SIT[r.situacao] || r.situacao}${r.pasta ? (r.situacao === 'erro' ? ' (' : ' em ') + r.pasta + (r.situacao === 'erro' ? ')' : '') : ''}</span>`
  : html`<span class="muted">pasta ainda não escolhida</span>`);

/* Quadro do Meu perfil para quem está marcado com "Backup". */
export function MeuBackup() {
  const ult = useRegistrosBackup();
  const e = useEstadoBackup();
  const [pasta, setPasta] = useState(null);
  const [ultimo, setUltimo] = useState('');
  useEffect(() => { if (S.perfil?.backup) { pegarPasta().then((h) => setPasta(h || null)); pegarEstado().then((s) => setUltimo(s.ultimo)); } }, [e.rodando]);
  if (!S.perfil?.backup) return null;
  if (!temPastaNoNavegador()) return html`<div class="panel"><h2>Backup neste computador</h2>
    <p class="note">A Coordenação escolheu você para guardar a cópia de segurança do app, mas este navegador não grava em pastas do computador.
      Abra o Fiscaliza no <b>Google Chrome</b> ou no <b>Microsoft Edge</b> e volte aqui no Meu perfil.</p></div>`;
  const escolher = async () => {
    let h;
    try { h = await window.showDirectoryPicker({ id: 'fiscaliza-backup', mode: 'readwrite', startIn: 'documents' }); }
    catch (er) { if (er?.name !== 'AbortError') toast(msgErro(er)); return; }
    try {
      await gravar(chPasta(), h);
      setPasta(h);
      if (window.Notification && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
      await registrar('instalado', h.name, 'Pasta escolhida no navegador');
      toast('Pasta do backup escolhida: ' + h.name + '.');
    } catch (er) { toast(msgErro(er)); }
  };
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Backup neste computador</h2>
      <p class="note">A Coordenação escolheu você para guardar a cópia de segurança do app. Não precisa instalar nada:
        com o Fiscaliza aberto no Chrome ou no Edge, nos horários escolhidos em Configurações, o app grava uma pasta nova com a data
        dentro da pasta que você escolher. Se o computador estava desligado no horário, o backup sai assim que você abrir o Fiscaliza.</p>
      <ol class="note" style="margin:6px 0 0 18px;padding:0">
        <li>Crie, se quiser, uma pasta só para isso (por exemplo, em Documentos, "Backup Fiscaliza").</li>
        <li>Clique em <b>Escolher a pasta</b>, abra a pasta e clique em <b>Selecionar pasta</b>. Quando o navegador perguntar, clique em <b>Editar arquivos</b> (ou <b>Permitir</b>).</li>
        <li>Se aparecer a pergunta sobre notificações, clique em <b>Permitir</b>: é o aviso de "backup salvo" no canto da tela.</li>
        <li>Deixe o Fiscaliza aberto (pode ficar minimizado). Às vezes, ao abrir o app de novo, o navegador pede licença outra vez:
          aparece o botão amarelo <b>Permitir o backup</b> no alto da tela; clique nele e depois em <b>Permitir</b>.</li>
      </ol>
      <p class="note">Pasta: ${pasta ? html`<b>${pasta.name}</b>` : html`<span class="muted">ainda não escolhida</span>`}.
        Último backup neste computador: ${ultimo ? quandoBR(ultimo) : 'nenhum'}.
        ${ult[S.user.id]?.situacao === 'erro' ? html`<span class="red">O último backup não terminou: ${ult[S.user.id].detalhe}</span>` : ''}</p></div>
      <div class="vs-backup-botoes">
        <button type="button" class=${pasta ? '' : 'primary'} onClick=${escolher}>${pasta ? 'Trocar a pasta' : 'Escolher a pasta'}</button>
        ${pasta ? html`<button type="button" class="primary" disabled=${e.rodando} onClick=${() => rodarBackup({ agora: true, pedirPermissao: true })}>${e.rodando ? 'Fazendo o backup…' : 'Fazer o backup agora'}</button>` : ''}
      </div></div>
  </div>`;
}
