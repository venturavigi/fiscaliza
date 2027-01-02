/* Backup feito pelo próprio navegador (Chrome ou Edge), sem instalar programa.
   Em Configurações, quem é Administrativo ou acima e está marcado com "Backup" escolhe uma pasta do computador
   ("Escolha a pasta de destino do backup"). Com o Fiscaliza aberto, nos horários de Configurações (ou logo ao abrir,
   se um horário passou com o app fechado), o app grava uma pasta nova com a data, só com as informações do app:
   Retornos e Agenda em Excel por equipe, Legislação em PDF, Arquivos e Colinhas (pela função do servidor "backup").
   O que não mudou desde o último backup é copiado da pasta anterior, sem baixar de novo. No fim, um aviso no canto da tela. */
import { html, useState, useEffect, S, q, useDados, quandoBR, toast, msgErro, comProgresso, hojeISO, veTudo, qtd } from './base.js?v=b4540978';
import { camposExtras } from './ajustes.js?v=137ece7a';
import { planilhasDoBackup } from './backup-planilhas.js?v=05c9af23';
import { gerarColinhaPDF } from './colinha-pdf.js?v=daab2b5f';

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

/* Todas as linhas de uma tabela, pela função do servidor. */
async function tabelaToda(plano, nome, ctl) {
  const total = plano.tabelas.find((t) => t.nome === nome)?.total ?? 0;
  const linhas = [];
  for (let p = 0; p <= total + 1; p++) { // até a função dizer que acabou
    if (ctl?.signal?.aborted) throw new DOMException('Cancelado pelo usuário.', 'AbortError');
    const r = await pedir({ acao: 'tabela', nome, pagina: p });
    linhas.push(...(r.linhas || []));
    if (r.fim) break;
  }
  return linhas;
}
const semExtensao = (n) => n.replace(/\.[^.]{1,8}$/, '');
const ehPdf = (a) => /\.pdf$/i.test(a.nome || '') || /pdf/i.test(a.tipo || '');

/* Faz o backup na pasta escolhida: só as informações que as pessoas puseram no app.
   Retornos e Agenda em Excel (um arquivo por equipe), Legislação sempre em PDF, Arquivos como foram enviados,
   Colinhas em PDF. Devolve { nome, planilhas, baixados, copiados, gerados, falhas }. */
async function fazerBackup(raiz, plano, estado, ctl) {
  const passo = (t) => ctl?.texto?.('Backup: ' + t);
  const parar = () => { if (ctl?.signal?.aborted) throw new DOMException('Cancelado pelo usuário.', 'AbortError'); };
  const agora = new Date();
  let nome = nomeDaPasta(agora);
  try { await raiz.getDirectoryHandle(nome); nome += '-' + dd(agora.getSeconds()); } catch (e) { /* ainda não existe */ }
  const destino = await raiz.getDirectoryHandle(nome, { create: true });
  try {
    // 1. Retornos e Agenda: um Excel por equipe.
    passo('lendo as equipes e as pessoas…');
    const [equipes, perfis] = [await tabelaToda(plano, 'equipes', ctl), await tabelaToda(plano, 'perfis', ctl)];
    passo('lendo os retornos…'); const retornos = await tabelaToda(plano, 'retornos', ctl);
    passo('lendo a agenda…'); const agendamentos = await tabelaToda(plano, 'agendamentos', ctl);
    parar();
    const planilhas = planilhasDoBackup({ equipes, perfis, retornos, agendamentos, campos: { retornos: camposExtras('retornos'), agendamentos: camposExtras('agendamentos') }, hoje: hojeISO() });
    for (const x of planilhas) { passo(`gravando ${x.pasta}\\${x.nome}…`); await escrever(await subpasta(destino, [x.pasta]), x.nome, x.bytes); }

    // 2. Arquivos e Legislação.
    passo('lendo a lista de arquivos…');
    const arquivos = (await tabelaToda(plano, 'arquivos', ctl)).filter((a) => a.caminho);
    const usados = new Set(), novos = {}, faltam = [], falhas = [];
    let copiados = 0, baixados = 0, gerados = 0;
    const lugar = (aba, pasta, arq) => {
      const ext = /\.[^.]{1,8}$/.exec(arq)?.[0] || '', raizNome = arq.slice(0, arq.length - ext.length);
      for (let n = 2; usados.has((aba + '/' + pasta + '/' + arq).toLowerCase()); n++) arq = `${raizNome} (${n})${ext}`;
      usados.add((aba + '/' + pasta + '/' + arq).toLowerCase());
      return [aba, pasta, arq];
    };
    const pdfDoTexto = (a) => gerarColinhaPDF({ titulo: a.titulo || semExtensao(a.nome), categoria: a.area || 'Legislação', atualizado: a.atualizado_em || a.criado_em,
      linhas: String(a.texto).split(/\r?\n/).map((l) => ({ t: 'p', p: [{ x: l }] })) });
    for (const a of arquivos) {
      parar();
      const leg = a.aba === 'legislacao';
      const pasta = nomeLimpo(leg ? (a.area || a.pasta || 'Sem área') : (a.pasta || 'Sem pasta'));
      // Legislação sempre em PDF: o que não é PDF vira PDF com o texto lido do arquivo.
      if (leg && !ehPdf(a) && String(a.texto || '').trim()) {
        const rel = lugar('Legislação', pasta, nomeLimpo(semExtensao(a.nome)) + '.pdf');
        passo(`gerando o PDF de ${a.nome}…`);
        try { await escrever(await subpasta(destino, rel.slice(0, 2)), rel[2], await pdfDoTexto(a)); gerados++; }
        catch (e) { faltam.push({ a, rel: lugar('Legislação', pasta, nomeLimpo(a.nome)) }); }
        continue;
      }
      const rel = lugar(leg ? 'Legislação' : 'Arquivos', pasta, nomeLimpo(a.nome));
      const antes = estado.arquivos?.[a.caminho];
      const velho = antes ? await arquivoAnterior(raiz, antes) : null;
      if (velho && (!a.tamanho || velho.size === Number(a.tamanho))) {
        passo(`copiando ${a.nome} do backup anterior…`);
        await escrever(await subpasta(destino, rel.slice(0, 2)), rel[2], velho);
        copiados++; novos[a.caminho] = nome + '/' + rel.join('/');
      } else faltam.push({ a, rel });
    }
    for (let i = 0; i < faltam.length; i += 50) {
      parar();
      const lote = faltam.slice(i, i + 50);
      const { urls } = await pedir({ acao: 'urls', caminhos: lote.map((f) => f.a.caminho) });
      const mapa = Object.fromEntries((urls || []).filter((u) => u.caminho).map((u) => [u.caminho, u.url]));
      for (const { a, rel } of lote) {
        parar();
        try {
          if (!mapa[a.caminho]) throw new Error('sem endereço');
          passo(`baixando ${a.nome}…`);
          const r = await fetch(mapa[a.caminho], { signal: ctl?.signal });
          if (!r.ok || !r.body) throw new Error('resposta ' + r.status);
          await escrever(await subpasta(destino, rel.slice(0, 2)), rel[2], r.body);
          baixados++; novos[a.caminho] = nome + '/' + rel.join('/');
        } catch (e) { if (e?.name === 'AbortError') throw e; falhas.push(a.nome); }
      }
    }

    // 3. Colinhas em PDF.
    passo('gerando as colinhas…');
    const colinhas = await tabelaToda(plano, 'colinhas', ctl);
    for (const c of colinhas) {
      parar();
      const rel = lugar('Colinhas', nomeLimpo(c.categoria || 'Sem categoria'), nomeLimpo(c.titulo || 'Colinha') + '.pdf');
      try { await escrever(await subpasta(destino, rel.slice(0, 2)), rel[2], await gerarColinhaPDF({ titulo: c.titulo, categoria: c.categoria, linhas: c.linhas || [], atualizado: c.atualizado_em })); gerados++; }
      catch (e) { falhas.push('Colinha ' + (c.titulo || '')); }
    }

    // 4. Explicação, por último: a pasta só tem o LEIA-ME quando terminou.
    await escrever(destino, 'LEIA-ME.txt', [
      'Backup do Fiscaliza', '',
      'Feito em ' + agora.toLocaleString('pt-BR') + ' por ' + (plano.pessoa || '') + ', pelo navegador.',
      'Retornos e Agenda: um arquivo do Excel por equipe, com o nome da equipe.',
      'Legislação: os arquivos da aba Legislação, sempre em PDF, separados por área.',
      'Arquivos: os arquivos da aba Arquivos, como foram enviados, nas mesmas pastas do app.',
      'Colinhas: cada colinha em PDF, separadas por categoria.',
      'Ficam de fora: recibos da Folha, dados pessoais, Meus documentos, mensagens, post-its, informes e o histórico.',
      falhas.length ? '\r\nNão consegui guardar: ' + falhas.join(', ') : '',
    ].join('\r\n'));
    estado.arquivos = novos;
    return { nome, planilhas: planilhas.length, baixados, copiados, gerados, falhas };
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
      const r = await comProgresso((ctl) => fazerBackup(raiz, plano, estado, ctl), 'Backup: começando…');
      estado.ultimo = new Date().toISOString(); estado.pasta = raiz.name;
      await gravar(chEstado(), estado);
      const onde = raiz.name + '\\' + r.nome;
      const det = `${r.planilhas} planilhas; ${r.gerados} PDFs gerados; ${r.baixados} arquivos baixados e ${r.copiados} copiados do backup anterior` + (r.falhas.length ? `; não baixou: ${r.falhas.slice(0, 10).join(', ')}` : '');
      await registrar('ok', onde, det);
      avisarNoCanto('Backup do Fiscaliza', `Backup salvo na pasta ${onde}.` + (r.falhas.length ? ` ${qtd(r.falhas.length, 'arquivo não baixou', 'arquivos não baixaram')}.` : ''));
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

/* Em Configurações (Administrativo ou acima): escolher a pasta deste computador onde o backup é gravado. */
export function PastaDoBackup() {
  const e = useEstadoBackup();
  const [pasta, setPasta] = useState(null);
  const [ultimo, setUltimo] = useState('');
  useEffect(() => { if (S.user) { pegarPasta().then((h) => setPasta(h || null)); pegarEstado().then((x) => setUltimo(x.ultimo)); } }, [e.rodando]);
  if (!veTudo()) return null;
  if (!temPastaNoNavegador()) return html`<p class="note red">Este navegador não grava em pastas do computador. Para escolher a pasta do backup, abra o Fiscaliza no <b>Google Chrome</b> ou no <b>Microsoft Edge</b>.</p>`;
  const marcado = !!S.perfil?.backup;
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
  return html`<div class="vs-backup-pasta">
    <div class="vs-backup-botoes">
      <button type="button" class="primary" disabled=${!marcado} onClick=${escolher}
        title=${marcado ? 'A pasta fica guardada neste navegador, neste computador' : 'Marque antes a caixa "Backup" na janela da sua conta, em Usuários'}>Escolha a pasta de destino do backup</button>
      ${pasta && marcado ? html`<button type="button" disabled=${e.rodando} onClick=${() => rodarBackup({ agora: true, pedirPermissao: true })}>${e.rodando ? 'Fazendo o backup…' : 'Fazer o backup agora'}</button>` : ''}
    </div>
    <p class="note">${marcado
      ? html`Pasta neste computador: ${pasta ? html`<b>${pasta.name}</b>` : html`<span class="muted">ainda não escolhida</span>`}. Último backup daqui: ${ultimo ? quandoBR(ultimo) : 'nenhum'}.
        Com o Fiscaliza aberto no Chrome ou no Edge (pode ficar minimizado), o backup sai sozinho nos horários acima. Se o navegador pedir licença de novo para a pasta,
        aparece o botão amarelo <b>Permitir o backup</b> no alto da tela.`
      : html`Para gravar o backup neste computador, a Coordenação ou o Administrador marca a caixa <b>Backup</b> na janela da sua conta, em Usuários.`}</p>
  </div>`;
}
