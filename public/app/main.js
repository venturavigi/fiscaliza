/* Estrutura do app: barra lateral com as abas, barra do topo e a aba aberta.
   O login fica no shell.js, que avisa com o evento "app-user" quando alguém entra. */
import { html, render, useState, useEffect, S, avisar, useSessao, carregarBase, carregarRuas, NIVEIS, veTudo, q, hojeISO, Janela, Campo, tentar, toast, msgErro, funcao } from './base.js?v=6';
import { VisaoGeral } from './visao.js?v=13';
import { Agenda } from './agenda.js?v=9';
import { Retornos } from './retornos.js?v=9';
import { Legislacao } from './legislacao.js?v=15';
import { DiarioOficial } from './diario.js?v=10';
import { Usuarios, SENHA_PADRAO } from './usuarios.js?v=8';
import { Arquivos } from './arquivos.js?v=8';
import { Ruas, ehAdministrador, atualizarRuas } from './ruas.js?v=3';
import { DocumentosRH } from './rh.js?v=7';
import { Envelope } from './mensagens.js?v=4';
import { Colinha } from './colinha.js?v=1';

const I = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${d} /></svg>`;
const ICONES = {
  visao: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  agenda: 'M5 5h14v15H5zM5 9h14M9 3v4M15 3v4',
  retornos: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2',
  folha: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4',
  legislacao: 'M12 4v16M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0zM8 20h8',
  diario: 'M4 5h11v14H6a2 2 0 0 1-2-2zM15 8h4v9a2 2 0 0 1-2 2h-2M7 9h5M7 12h5M7 15h3',
  arquivos: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  rh: 'M8 3h8v4H8zM6 5H5v16h14V5h-1M9 12h6M9 16h4',
  colinha: 'M7 3h10a2 2 0 0 1 2 2v16l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
  ruas: 'M7 3 4 21M17 3l3 18M12 4v3M12 10v4M12 17v3',
  atualizar: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v3h3M4 13a8 8 0 0 0 14.6 4.5M20 20v-3h-3',
  usuarios: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6',
  tema: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
const ABAS = [
  { id: 'visao', nome: 'Visão Geral' },
  { id: 'agenda', nome: 'Agenda' },
  { id: 'retornos', nome: 'Retornos' },
  { id: 'rh', nome: 'Documentos RH' },
  { id: 'arquivos', nome: 'Arquivos' },
  { id: 'legislacao', nome: 'Legislação' },
  { id: 'colinha', nome: 'Colinha' },
  { id: 'diario', nome: 'Diário Oficial' },
  { id: 'ruas', nome: 'Ruas' },
  { id: 'folha', nome: 'Folha de Pagamento' },
];
const ADMIN = [{ id: 'usuarios', nome: 'Configurações' }];
const SO_ADMINISTRADOR = [];
const senhaFraca = (s) => s.length < 8;

const rota = () => (location.hash.replace(/^#\/?/, '').split('/')[0] || 'visao');

function useRota() {
  const [r, set] = useState(rota());
  useEffect(() => { const f = () => set(rota()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

function tema() {
  const atual = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const novo = atual === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = novo;
  try { localStorage.setItem('vs_tema', novo); } catch (e) { /* ignora */ }
}

function Atrasados() {
  const [n, set] = useState(0);
  useEffect(() => {
    let vivo = true;
    const f = () => S.sb.from('retornos').select('id', { count: 'exact', head: true }).is('concluido_em', null).lt('data_retorno', hojeISO())
      .then(({ count }) => { if (vivo) set(count || 0); });
    f(); const t = setInterval(f, 120000); addEventListener('vs-retornos-mudou', f);
    return () => { vivo = false; clearInterval(t); removeEventListener('vs-retornos-mudou', f); };
  }, []);
  return n ? html`<span class="vs-badge" title=${n + ' retorno(s) em atraso'}>${n}</span>` : null;
}

/* Agendamentos novos (de outras pessoas) desde a última vez que a pessoa abriu a Agenda: número ao lado da aba, no menu. */
const chaveVisto = () => 'vs_agenda_visto_' + (S.user?.id || '');
function AgendaNovos({ aberta }) {
  const [n, set] = useState(0);
  useEffect(() => {
    if (aberta) { try { localStorage.setItem(chaveVisto(), new Date().toISOString()); } catch (e) { /* sem espaço */ } set(0); return; }
    let vivo = true, canal = null;
    const f = () => {
      let visto = null; try { visto = localStorage.getItem(chaveVisto()); } catch (e) { /* ignora */ }
      if (!visto) { visto = new Date().toISOString(); try { localStorage.setItem(chaveVisto(), visto); } catch (e) { /* ignora */ } }
      S.sb.from('agendamentos').select('id', { count: 'exact', head: true }).gt('criado_em', visto).neq('criado_por', S.user.id)
        .then(({ count }) => {
          if (vivo) set(count || 0);
        });
    };
    f(); const t = setInterval(f, 60000);
    try { canal = S.sb.channel('vs-agenda-novos-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'agendamentos' }, f).subscribe(); } catch (e) { /* sem tempo real: fica o intervalo */ }
    return () => { vivo = false; clearInterval(t); if (canal) S.sb.removeChannel(canal); };
  }, [aberta]);
  return n ? html`<span class="vs-badge vs-badge-azul" title=${n + ' agendamento(s) novo(s)'}>${n}</span>` : null;
}

/* Troca da própria senha: obrigatória no primeiro acesso e depois de um reset (senha padrão). */
function NovaSenha({ obrigatoria, onFechar }) {
  const [s1, set1] = useState(''), [s2, set2] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const salvar = async (e) => {
    e.preventDefault(); setErro('');
    if (senhaFraca(s1)) return setErro('Use pelo menos 8 caracteres.');
    if (s1 === SENHA_PADRAO || /^(\d)\1+$/.test(s1) || '1234567890'.includes(s1)) return setErro('Essa senha é fácil de adivinhar. Escolha outra, diferente da senha padrão.');
    if (s1 !== s2) return setErro('As duas senhas não são iguais.');
    setOcupado(true);
    try {
      const { error } = await S.sb.auth.updateUser({ password: s1 });
      if (error) throw error;
      await q(S.sb.from('perfis').update({ trocar_senha: false }).eq('id', S.user.id));
      toast('Senha nova salva.'); await carregarBase(); onFechar?.();
    } catch (err) { setErro(/different from the old|same/i.test(String(err?.message)) ? 'A senha nova precisa ser diferente da atual.' : msgErro(err)); }
    finally { setOcupado(false); }
  };
  const form = html`<form class="vs-form" onSubmit=${salvar}>
    <${Campo} rotulo="Senha nova" dica="Pelo menos 8 caracteres. Misturar letras e números deixa a senha mais segura."><input type="password" autocomplete="new-password" required minlength="8" autofocus value=${s1} onInput=${(e) => set1(e.target.value)} /><//>
    <${Campo} rotulo="Repita a senha nova"><input type="password" autocomplete="new-password" required minlength="8" value=${s2} onInput=${(e) => set2(e.target.value)} /><//>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-acoes">${obrigatoria ? html`<button type="button" onClick=${() => window.APP_SAIR?.()}>Sair</button>` : html`<button type="button" onClick=${onFechar}>Cancelar</button>`}
      <button class="primary" disabled=${ocupado}>${ocupado ? 'Salvando…' : 'Salvar senha'}</button></div>
  </form>`;
  if (obrigatoria) return html`<div class="panel vs-pendente"><h2>Crie a sua senha</h2>
    <p>Você entrou com a senha padrão. Para continuar, crie uma senha só sua.</p>${form}</div>`;
  return html`<${Janela} titulo="Trocar minha senha" onFechar=${onFechar}>${form}<//>`;
}

function MeuPerfil({ onFechar }) {
  const [nome, setNome] = useState(S.perfil?.nome || ''), [senha, setSenha] = useState(false);
  if (senha) return html`<${NovaSenha} onFechar=${onFechar} />`;
  const salvar = async (e) => {
    e.preventDefault();
    await tentar(() => q(S.sb.from('perfis').update({ nome: nome.trim() }).eq('id', S.user.id)), 'Nome salvo.');
    await carregarBase(); onFechar();
  };
  return html`<${Janela} titulo="Meu perfil" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome que aparece para a equipe"><input value=${nome} maxlength="80" required onInput=${(e) => setNome(e.target.value)} /><//>
      <p class="note">Usuário: ${S.perfil?.usuario || S.user?.email} · Nível: ${NIVEIS[S.perfil?.nivel]} · Equipe: ${S.equipes.find((x) => x.id === S.perfil?.equipe_id)?.nome || 'nenhuma'}</p>
      <div class="vs-linha"><button type="button" onClick=${() => setSenha(true)}>Trocar minha senha</button>
        <a class="vs-btn" href="#/rh" onClick=${onFechar}>Meus dados para documentos</a></div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

function Conta() {
  const [aberto, setAberto] = useState(false), [perfil, setPerfil] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    const f = (e) => { if (!e.target.closest('.vs-conta')) setAberto(false); };
    document.addEventListener('click', f); return () => document.removeEventListener('click', f);
  }, [aberto]);
  const nome = S.perfil?.nome || S.user?.email || '';
  const ir = (f) => () => { setAberto(false); f(); };
  return html`<div class="vs-conta">
    <button type="button" class="vs-conta-btn" aria-expanded=${aberto} onClick=${() => setAberto(!aberto)}>
      <span class="vs-ini">${(nome[0] || '?').toUpperCase()}</span><span class="vs-conta-nome">${nome}</span>
    </button>
    ${aberto ? html`<div class="vs-conta-pop">
      <button type="button" onClick=${ir(() => setPerfil(true))}>Meu perfil</button>
      <a href="/privacidade.html" target="_blank" rel="noopener">Privacidade e termos</a>
      <button type="button" onClick=${ir(() => window.APP_APAGAR_COPIA?.())}>Apagar cópia deste aparelho</button>
      <button type="button" onClick=${ir(() => window.APP_SAIR?.())}>Sair</button>
    </div>` : ''}
    ${perfil ? html`<${MeuPerfil} onFechar=${() => setPerfil(false)} />` : ''}
  </div>`;
}

/* Botão do Administrador no topo: roda todas as buscas do site (normas novas, Diário Oficial de SC, ruas de Indaial) e recarrega as telas. */
function AtualizarSite() {
  const [passo, setPasso] = useState('');
  const rodar = async () => {
    const falhas = [], feito = [];
    try {
      setPasso('Buscando normas e Diário Oficial…');
      try { const r = await funcao({ acao: 'coletar' }); feito.push(`${r.novas || 0} norma(s) nova(s), ${r.doe || 0} publicação(ões) nova(s) no Diário Oficial`); }
      catch (e) { falhas.push('coleta: ' + msgErro(e)); }
      setPasso('Buscando ruas de Indaial…');
      try { const r = await atualizarRuas((m) => setPasso(m)); feito.push(`${r.ruas} ruas, ${r.rodovias} rodovias, ${r.numeros} endereços e ${r.bairros} bairros de Indaial`); }
      catch (e) { falhas.push('ruas: ' + msgErro(e)); }
      setPasso('Recarregando…');
      try { sessionStorage.removeItem('vs_tempo'); } catch (e) { /* sem cache */ }
      await carregarBase().catch(() => {}); await carregarRuas(true).catch(() => {});
      dispatchEvent(new Event('vs-mudou')); dispatchEvent(new Event('vs-retornos-mudou'));
      toast((feito.length ? 'Site atualizado: ' + feito.join('; ') + '.' : '') + (falhas.length ? ' Não deu certo: ' + falhas.join('; ') : ''));
    } finally { setPasso(''); }
  };
  return html`<button type="button" class="vs-atualizar" disabled=${!!passo} onClick=${rodar}
    title="Busca normas novas, o Diário Oficial de SC e as ruas, endereços, bairros e rodovias de Indaial (OpenStreetMap), e recarrega as telas">${I(ICONES.atualizar)} ${passo || 'Atualizar o site'}</button>`;
}

function Pendente() {
  return html`<div class="panel vs-pendente">
    <h2>Conta aguardando liberação</h2>
    <p>Sua conta foi criada. Peça a alguém da Coordenação, do Administrativo ou ao Administrador para liberar o seu acesso e colocar você na sua equipe.</p>
    <p class="muted">Enquanto isso, você já pode usar a aba Folha de pagamento, que é só sua.</p>
    <p><button type="button" onClick=${() => carregarBase().catch(() => {})}>Já fui liberado</button></p>
  </div>`;
}

function App() {
  useSessao();
  const r = useRota();
  const [menu, setMenu] = useState(false);
  const pend = !S.perfil || S.perfil.nivel === 'pendente' || !S.perfil.ativo;
  const abas = pend ? ABAS.filter((a) => a.id === 'folha' || a.id === 'visao') : ABAS;
  const admin = pend ? [] : [...(veTudo() ? ADMIN : []), ...(ehAdministrador() ? SO_ADMINISTRADOR : [])];
  const atual = [...abas, ...admin].find((a) => a.id === r) || abas[0];

  useEffect(() => {
    const f = document.getElementById('folha'); if (!f) return;
    const naFolha = atual.id === 'folha' && !S.perfil?.trocar_senha;
    f.classList.toggle('hidden', !naFolha);
    if (naFolha) window.CA_RENDER_FOLHA?.();
    setMenu(false);
    document.title = atual.nome + ' · ' + (window.APP_CONFIG?.name || 'App');
  }, [atual.id, S.perfil?.trocar_senha]);

  const item = (a) => html`<a href=${'#/' + a.id} class=${'vs-nav-item' + (a.id === atual.id ? ' ativo' : '')} aria-current=${a.id === atual.id ? 'page' : null}>
    ${I(ICONES[a.id])}<span>${a.nome}</span>${a.id === 'retornos' && !pend ? html`<${Atrasados} />` : ''}${a.id === 'agenda' && !pend ? html`<${AgendaNovos} aberta=${atual.id === 'agenda'} />` : ''}</a>`;

  let corpo = null;
  if (S.perfil?.trocar_senha) corpo = html`<${NovaSenha} obrigatoria />`;
  else if (atual.id === 'folha') corpo = null;
  else if (pend) corpo = html`<${Pendente} />`;
  else if (atual.id === 'visao') corpo = html`<${VisaoGeral} />`;
  else if (atual.id === 'agenda') corpo = html`<${Agenda} />`;
  else if (atual.id === 'retornos') corpo = html`<${Retornos} />`;
  else if (atual.id === 'legislacao') corpo = html`<${Legislacao} />`;
  else if (atual.id === 'diario') corpo = html`<${DiarioOficial} />`;
  else if (atual.id === 'usuarios') corpo = html`<${Usuarios} />`;
  else if (atual.id === 'arquivos') corpo = html`<${Arquivos} />`;
  else if (atual.id === 'rh') corpo = html`<${DocumentosRH} />`;
  else if (atual.id === 'ruas') corpo = html`<${Ruas} />`;
  else if (atual.id === 'colinha') corpo = html`<${Colinha} />`;

  return html`
    <aside class=${'vs-side' + (menu ? ' aberto' : '')}>
      <div class="vs-marca"><img src="/icon.svg" alt="" width="40" height="40" />
        <div><strong>${window.APP_CONFIG?.name || 'App'}</strong><span class="vs-nivel">${NIVEIS[S.perfil?.nivel] || ''}</span></div></div>
      <nav>${abas.map(item)}
        ${admin.length ? html`<div class="vs-nav-grupo">ADMINISTRAÇÃO</div>${admin.map(item)}` : ''}</nav>
      <button type="button" class="vs-tema" onClick=${tema}>${I(ICONES.tema)} Tema claro / escuro</button>
    </aside>
    ${menu ? html`<div class="vs-veu" onClick=${() => setMenu(false)}></div>` : ''}
    <header class="vs-top">
      <button type="button" class="vs-menu-btn" aria-label="Abrir menu" onClick=${() => setMenu(!menu)}>${I(ICONES.menu)}</button>
      <h1>${atual.nome}</h1>
      <div class="vs-top-dir">
        ${S.perfil?.equipe_id ? html`<span class="muted vs-top-equipe">Equipe ${S.equipes.find((e) => e.id === S.perfil.equipe_id)?.nome || ''}</span>` : ''}
        ${!pend && ehAdministrador() ? html`<${AtualizarSite} />` : ''}
        ${!pend && !S.perfil?.trocar_senha ? html`<${Envelope} />` : ''}
        <${Conta} />
      </div>
    </header>
    <div class=${'vs-view' + (corpo ? '' : ' vazio')}>${corpo}</div>`;
}

let montado = false;
async function entrar(u) {
  if (!u || S.user?.id === u.id) return;
  S.sb = window.APP_SB; S.user = u;
  try { await carregarBase(); } catch (err) { console.warn('Perfil', err); S.perfil = null; avisar(); }
  if (!montado) { render(html`<${App} />`, document.getElementById('vsRoot')); montado = true; }
}
document.addEventListener('app-user', (e) => entrar(e.detail));
if (window.APP_USER) entrar(window.APP_USER); // login terminou antes deste arquivo carregar
document.addEventListener('app-leave', () => { S.user = null; S.perfil = null; S.equipes = []; S.pessoas = []; avisar(); });
