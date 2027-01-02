/* Estrutura do app: barra lateral com as abas, barra do topo e a aba aberta.
   O login fica no shell.js, que avisa com o evento "app-user" quando alguém entra. */
import { html, render, useState, useEffect, S, avisar, useSessao, carregarBase, carregarRuas, NIVEIS, veTudo, podeModerar, hojeISO, Janela, Campo, toast, msgErro, funcao, tituloDaAba, ehAdministrador, qtd } from './base.js?v=4dce7c72';
import { VisaoGeral, TempoNoTopo } from './visao.js?v=cb073c2d';
import { IconeEquipe } from './icones-equipe.js?v=948d88ad';
import { MensagensNumero } from './mensagens.js?v=dd075a9e';
import { BotaoModo, LigarModo, VigiaModo } from './modo.js?v=66c8a598';
import { AvisoExclusoes } from './exclusoes.js?v=07641580';
import { contarUso } from './uso.js?v=83dbf074';
import { ajustes, carregarAjustes } from './ajustes.js?v=d2b32751';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d'; // a lista das abas (nome, ordem e quem vê) fica aqui
import { senhaRuim } from './regras.js?v=4475add1';
import { Icone } from './icones.js?v=43575855';
import { Tela, adiantar, adiantarAbas, carregarFolha, carregarTudo } from './carregar-tela.js?v=6d91ffb2';
import { BarraDeBaixo, EscolherAtalhos, AvisoRede, UsoSemInternet, BaixarApp, noApp, useCelular, atalhosEmUso } from './movel.js?v=daed8f55';

const I = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${d} /></svg>`;
const ICONES = {
  visao: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  agenda: 'M5 5h14v15H5zM5 9h14M9 3v4M15 3v4',
  calendario: 'M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 2v4M16 2v4M3 9h18M7 13h3M14 13h3M7 17h3',
  retornos: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2',
  folha: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4',
  legislacao: 'M12 4v16M5 7h14M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0zM8 20h8',
  diario: 'M4 5h11v14H6a2 2 0 0 1-2-2zM15 8h4v9a2 2 0 0 1-2 2h-2M7 9h5M7 12h5M7 15h3',
  arquivos: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  rh: 'M8 3h8v4H8zM6 5H5v16h14V5h-1M9 12h6M9 16h4',
  colinha: 'M7 3h10a2 2 0 0 1 2 2v16l-3-2-2 2-2-2-2 2-2-2-3 2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h3',
  empresas: 'M4 21V9l8-5 8 5v12M2 21h20M9 21v-6h6v6M8 11h2M14 11h2',
  transparencia: 'M3 10h18L12 4zM5 10v8M10 10v8M14 10v8M19 10v8M3 21h18',
  ruas: 'M7 3 4 21M17 3l3 18M12 4v3M12 10v4M12 17v3',
  atualizar: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v3h3M4 13a8 8 0 0 0 14.6 4.5M20 20v-3h-3',
  usuarios: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6',
  sobreaviso: 'M12 3v3M5.6 5.6l2.1 2.1M3 12h3M5.6 18.4l2.1-2.1M12 18v3M18.4 18.4l-2.1-2.1M18 12h3M18.4 5.6l-2.1 2.1M12 8v4l3 2',
  manutencao: 'M14.7 6.3a4 4 0 0 0-5.4 5l-6 6a1.4 1.4 0 0 0 0 2l1.4 1.4a1.4 1.4 0 0 0 2 0l6-6a4 4 0 0 0 5-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  tema: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
const ADMIN = [{ id: 'usuarios', nome: 'Configurações' }];
const SO_ADMINISTRADOR = [{ id: 'manutencao', nome: 'Manutenção' }];
const FORA_DO_MENU = [{ id: 'perfil', nome: 'Meu perfil' }, { id: 'offline', nome: 'Uso sem internet' }]; // aberto pelo menu do nome, no topo

/* Clicar no logo recarrega o app e abre a Visão Geral (a aba é trocada só depois de recarregar, para o navegador ainda perguntar se há algo sem salvar). */
const inicio = (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); try { sessionStorage.setItem('vs_inicio', '1'); } catch (err) { location.hash = '#/visao'; } location.reload(); };
try { if (sessionStorage.getItem('vs_inicio')) { sessionStorage.removeItem('vs_inicio'); history.replaceState(null, '', '#/visao'); } } catch (e) { /* sem armazenamento */ }

const rota = () => (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'visao');

function useRota() {
  if (rota() === 'colinha') location.replace('#/arquivos/colinhas'); // a Colinha virou uma pasta da aba Arquivos
  const [r, set] = useState(rota());
  useEffect(() => {
    const f = () => { if (rota() === 'colinha') location.replace('#/arquivos/colinhas'); else set(rota()); };
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

/* Atalho para quem usa o teclado: pula o menu. Na Folha, o conteúdo fica em #folha. */
const irAoConteudo = () => (document.querySelector('#conteudo:not(.vazio)') || document.getElementById('folha'))?.focus();

function tema() {
  const novo = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = novo;
  try { localStorage.setItem('vs_tema', novo); } catch (e) { /* ignora */ }
}

function Atrasados() {
  const [n, set] = useState(0);
  useEffect(() => {
    let vivo = true;
    const f = () => S.sb.from('retornos').select('id', { count: 'exact', head: true }).is('concluido_em', null).lt('data_retorno', hojeISO())
      .then(({ count, error }) => { if (vivo && !error) set(count || 0); });
    f(); const t = setInterval(f, 120000); addEventListener('vs-retornos-mudou', f);
    return () => { vivo = false; clearInterval(t); removeEventListener('vs-retornos-mudou', f); };
  }, []);
  return n ? html`<span class="vs-badge" title=${qtd(n, 'retorno', 'retornos') + ' em atraso'}>${n}</span>` : null;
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
        .then(({ count, error }) => { if (vivo && !error) set(count || 0); });
    };
    f(); const t = setInterval(f, 60000);
    try { canal = S.sb.channel('vs-agenda-novos-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'agendamentos' }, f).subscribe(); } catch (e) { /* sem tempo real: fica o intervalo */ }
    return () => { vivo = false; clearInterval(t); if (canal) S.sb.removeChannel(canal); };
  }, [aberta]);
  return n ? html`<span class="vs-badge vs-badge-azul" title=${qtd(n, 'agendamento novo', 'agendamentos novos')}>${n}</span>` : null;
}

/* Troca da própria senha: obrigatória no primeiro acesso e depois de um reset (senha padrão). */
function NovaSenha({ obrigatoria, onFechar }) {
  const [s1, set1] = useState(''), [s2, set2] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const salvar = async (e) => {
    e.preventDefault(); setErro('');
    const ruim = senhaRuim(s1, { usuario: S.perfil?.usuario, nome: S.perfil?.nome, email: S.user?.email }); if (ruim) return setErro(ruim);
    if (s1 !== s2) return setErro('As duas senhas não são iguais.');
    setOcupado(true);
    try {
      const { error } = await S.sb.auth.updateUser({ password: s1 });
      if (error) throw error;
      // Quem tira a exigência de trocar a senha é o banco, ao ver a senha nova gravada (supabase/seguranca.sql).
      window.APP_OFERECER_SENHA?.(S.perfil?.usuario || S.user?.email, s1);
      toast('Senha nova salva.'); await carregarBase(); onFechar?.();
    } catch (err) { setErro(/different from the old|same/i.test(String(err?.message)) ? 'A senha nova precisa ser diferente da atual.' : msgErro(err)); }
    finally { setOcupado(false); }
  };
  const form = html`<form class="vs-form" onSubmit=${salvar}>
    <input type="text" autocomplete="username" value=${S.perfil?.usuario || S.user?.email || ''} readonly hidden />
    <${Campo} rotulo="Senha nova" dica="Pelo menos 8 caracteres, sem o seu nome nem o seu usuário. Misturar letras e números deixa a senha mais segura."><input type="password" autocomplete="new-password" required minlength="8" autofocus value=${s1} onInput=${(e) => set1(e.target.value)} /><//>
    <${Campo} rotulo="Repita a senha nova"><input type="password" autocomplete="new-password" required minlength="8" value=${s2} onInput=${(e) => set2(e.target.value)} /><//>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-acoes">${obrigatoria ? html`<button type="button" onClick=${() => window.APP_SAIR?.()}>Sair</button>` : html`<button type="button" onClick=${onFechar}>Cancelar</button>`}
      <button class="primary" disabled=${ocupado}>${ocupado ? 'Salvando…' : 'Salvar senha'}</button></div>
  </form>`;
  if (obrigatoria) return html`<main class="vs-nova-senha"><section class="panel vs-nova-senha-card"><div class="vs-senha-icone" aria-hidden="true"><${Icone} n="cadeado" so tam=${30} /></div><p class="vs-senha-etapa">PRIMEIRO ACESSO</p><h1>Crie a sua senha</h1>
    <p>Você entrou com a senha inicial. Defina uma senha pessoal para continuar no Fiscaliza.</p>${form}</section></main>`;
  return html`<${Janela} titulo="Trocar minha senha" onFechar=${onFechar}>${form}<//>`;
}

function Conta() {
  const [aberto, setAberto] = useState(false), [ligar, setLigar] = useState(false);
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
      <a href="#/perfil" onClick=${() => setAberto(false)}>Meu perfil</a>
      <${BotaoModo} aoAbrir=${ir(() => setLigar(true))} />
      ${noApp ? html`<a href="#/offline" onClick=${() => setAberto(false)}>Uso sem internet</a>` : ''}
      <a href="/privacidade.html" target="_blank" rel="noopener">Privacidade e termos</a>
      <button type="button" onClick=${ir(() => window.APP_APAGAR_COPIA?.())}>Apagar cópia deste aparelho</button>
      <button type="button" onClick=${ir(() => window.APP_SAIR?.())}>Sair</button>
      <${BaixarApp} />
    </div>` : ''}
    ${ligar ? html`<${LigarModo} onFechar=${() => setLigar(false)} />` : ''}<${VigiaModo} />
  </div>`;
}

/* Botão do Administrador no topo: roda a coleta (normas novas e Diário Oficial) e recarrega as telas. As ruas de Indaial ficam só na aba Ruas. */
function AtualizarSite() {
  const [passo, setPasso] = useState('');
  const rodar = async () => {
    const falhas = [], feito = [];
    try {
      setPasso('Buscando normas e Diário Oficial…');
      try { const r = await funcao({ acao: 'coletar' }); feito.push(`${qtd(r.novas, 'norma nova', 'normas novas')}, ${qtd(r.doe, 'publicação nova', 'publicações novas')} no Diário Oficial`); }
      catch (e) { falhas.push('coleta: ' + msgErro(e)); }
      setPasso('Recarregando…');
      try { sessionStorage.removeItem('vs_tempo_v3'); sessionStorage.removeItem('vs_inmet'); } catch (e) { /* sem cache */ }
      await carregarBase().catch(() => {}); await carregarRuas(true).catch(() => {});
      dispatchEvent(new Event('vs-mudou')); dispatchEvent(new Event('vs-retornos-mudou'));
      toast((feito.length ? 'Site atualizado: ' + feito.join('; ') + '.' : '') + (falhas.length ? ' Não deu certo: ' + falhas.join('; ') : ''));
    } finally { setPasso(''); }
  };
  return html`<button type="button" class="vs-atualizar" disabled=${!!passo} onClick=${rodar}
    title="Busca normas novas e o Diário Oficial e recarrega as telas (as ruas e os CEPs de Indaial são buscados na aba Ruas)">${I(ICONES.atualizar)} <span class="vs-atualizar-txt">${passo || 'Atualizar o site'}</span></button>`;
}

function Pendente() {
  return html`<div class="panel vs-pendente">
    <h2>Conta aguardando liberação</h2>
    <p>Sua conta foi criada. Peça a alguém da Coordenação, do Administrativo ou ao Administrador para liberar o seu acesso e colocar você na sua equipe.</p>
    <p><button type="button" onClick=${() => carregarBase().catch((e) => toast(msgErro(e)))}>Já fui liberado</button></p>
  </div>`;
}

/* O perfil não pôde ser lido: nada a ver com a liberação da conta. Tenta de novo sozinho quando a internet volta e a cada 15 segundos. */
function SemResposta() {
  const [lendo, setLendo] = useState(false);
  const tentarDeNovo = async () => { setLendo(true); await lerConta(); setLendo(false); };
  useEffect(() => { const t = setInterval(lerConta, 15000); addEventListener('online', lerConta); return () => { clearInterval(t); removeEventListener('online', lerConta); }; }, []);
  return html`<div class="panel vs-pendente" role="alert">
    <h2>Não consegui falar com o servidor</h2>
    <p>Você entrou, mas os seus dados não chegaram. A sua conta continua liberada do mesmo jeito. Confira a internet: o app tenta de novo sozinho a cada 15 segundos.</p>
    <p><button type="button" class="primary" disabled=${lendo} onClick=${tentarDeNovo}>${lendo ? 'Tentando…' : 'Tentar de novo'}</button></p>
  </div>`;
}

const PESADAS = ['empresas', 'ruas', 'transparencia', 'folha']; // as outras ficam em -1, na ordem do menu
function App() {
  useSessao(); ligarOrigens();
  const r = useRota();
  const [menu, setMenu] = useState(false);
  const pend = !S.perfil || S.perfil.nivel === 'pendente' || !S.perfil.ativo;
  const todas = abasAjustadas(ajustes());
  const abas = (pend ? todas.filter((a) => a.id === 'folha' || a.id === 'visao') : todas)
    .filter((a) => podeVer(a, S.perfil?.nivel))
    .filter((a) => a.id !== 'sobreaviso' || S.perfil?.sobreaviso_acesso || podeModerar());
  const admin = pend ? [] : [...(veTudo() ? ADMIN : []), ...(ehAdministrador() ? SO_ADMINISTRADOR : [])];
  const atual = [...abas, ...admin, ...FORA_DO_MENU].find((a) => a.id === r) || abas.find((a) => a.id === 'visao');
  const [trocarSenha, setTrocarSenha] = useState(false), [atalhos, setAtalhos] = useState(false);
  const celular = useCelular();

  useEffect(() => {
    const f = document.getElementById('folha'); if (!f) return;
    const naFolha = atual.id === 'folha' && !S.perfil?.trocar_senha;
    f.classList.toggle('hidden', !naFolha);
    if (naFolha) abrirFolha();
    setMenu(false);
    tituloDaAba({ nome: atual.nome + ' · ' + (window.APP_CONFIG?.name || 'App') });
  }, [atual.id, S.perfil?.trocar_senha]);

  // Com a primeira tela aberta, o resto vem por trás; as abas mais pesadas por último. No aplicativo do celular já veio tudo no começo.
  const porTras = pend || S.perfil?.trocar_senha || noApp ? '' : [...abas, ...admin].map((a) => a.id).filter((id) => id !== 'visao').sort((a, b) => PESADAS.indexOf(a) - PESADAS.indexOf(b)).join();
  useEffect(() => (porTras ? adiantarAbas(porTras.split(',')) : undefined), [porTras, S.user?.id]);

  const naBarra = new Set(celular && !pend ? atalhosEmUso([...abas, ...admin]).map((a) => a.id) : []); // no celular, o número fica no atalho
  // Número ao lado da aba: mensagens novas, retornos em atraso e agendamentos novos.
  const numero = (id) => (pend ? '' : id === 'visao' && !S.perfil?.trocar_senha ? html`<${MensagensNumero} />` : id === 'retornos' ? html`<${Atrasados} />` : id === 'agenda' ? html`<${AgendaNovos} aberta=${atual.id === 'agenda'} />` : id === 'transparencia' ? html`<${Tela} id="saudeNumero" discreta />` : '');
  const item = (a) => html`<a href=${'#/' + a.id} class=${'vs-nav-item' + (a.id === atual.id ? ' ativo' : '')} aria-current=${a.id === atual.id ? 'page' : null}
    onPointerEnter=${() => adiantar(a.id)} onFocus=${() => adiantar(a.id)}>
    ${I(ICONES[a.id])}<span>${a.nome}</span>${naBarra.has(a.id) ? '' : numero(a.id)}</a>`;

  let corpo = null;
  if (S.perfil?.trocar_senha) corpo = html`<${NovaSenha} obrigatoria />`;
  else if (atual.id === 'folha') corpo = null;
  else if (atual.id === 'offline') corpo = html`<${UsoSemInternet} />`;
  else if (atual.id === 'perfil') corpo = html`<${Tela} id="perfil" onTrocarSenha=${() => setTrocarSenha(true)} />`;
  else if (S.semResposta) corpo = html`<${SemResposta} />`;
  else if (pend) corpo = html`<${Pendente} />`;
  else if (atual.id === 'visao') corpo = html`<${VisaoGeral} />`;
  else corpo = html`<${Tela} id=${atual.id} />`;

  return html`
    <button type="button" class="vs-pular" onClick=${irAoConteudo}>Ir para o conteúdo</button>
    <aside class=${'vs-side' + (menu ? ' aberto' : '')}>
      <div class="vs-marca">
        <a class="vs-marca-link" href="#/visao" title="Atualizar o app e ir para a Visão Geral" onClick=${inicio}>
        <img class="marca-logo claro" src="/marca/logo.png" alt="Vigilância Sanitária, Secretaria de Saúde de Indaial" width="800" height="297" />
        <img class="marca-logo escuro" src="/marca/logo-escuro.png" alt="" width="800" height="297" /></a>
        ${NIVEIS[S.nivelReal] ? html`<span class="vs-nivel">${NIVEIS[S.nivelReal]}</span>` : ''}</div>
      <nav aria-label="Abas">${abas.map(item)}
        ${admin.length ? html`<div class="vs-nav-grupo">ADMINISTRAÇÃO</div>${admin.map(item)}` : ''}</nav>
      <button type="button" class="vs-tema vs-so-celular" onClick=${() => { setMenu(false); setAtalhos(true); }}>${I(ICONES.menu)} Escolher os atalhos de baixo</button>
      <button type="button" class="vs-tema" onClick=${tema}>${I(ICONES.tema)} Tema claro / escuro</button>
    </aside>
    ${menu ? html`<div class="vs-veu" onClick=${() => setMenu(false)}></div>` : ''}
    <header class="vs-top">
      <button type="button" class="vs-menu-btn" aria-label="Abrir menu" onClick=${() => setMenu(!menu)}>${I(ICONES.menu)}</button>
      <h1>${atual.nome}${atual.id === 'visao' && !pend && !S.perfil?.trocar_senha ? html`<${TempoNoTopo} />` : ''}</h1>
      <div class="vs-top-dir">
        ${!pend && !S.perfil?.trocar_senha && S.perfil?.sobreaviso_acesso ? html`<${Tela} id="avisoSobreaviso" discreta />` : ''}
        ${S.perfil?.equipe_id ? (() => { const e = S.equipes.find((x) => x.id === S.perfil.equipe_id);
          return html`<span class="muted vs-top-equipe">${e ? html`<${IconeEquipe} icone=${e.icone} cor=${e.cor} />` : ''}Equipe ${e?.nome || ''}</span>`; })() : ''}
        ${!pend && ehAdministrador() ? html`<${AtualizarSite} />` : ''}
        ${!pend && ehAdministrador() && !S.perfil?.trocar_senha ? html`<${Tela} id="avisoEmpresas" discreta /><${AvisoExclusoes} />` : ''}
        ${!pend && S.perfil?.backup && !S.perfil?.trocar_senha ? html`<${Tela} id="backup" discreta />` : ''}
        <${Conta} />
      </div>
    </header>
    <div id="conteudo" role="main" tabindex="-1" class=${'vs-view' + (corpo ? '' : ' vazio')}>${corpo ? html`<${AvisoRede} />` : ''}${corpo}</div>
    ${celular && !pend && !S.perfil?.trocar_senha ? html`<${BarraDeBaixo} abas=${[...abas, ...admin]} atual=${atual.id} icone=${(id) => I(ICONES[id])} numero=${numero} maisAberto=${menu} onMais=${() => setMenu(!menu)} />` : ''}
    ${atalhos ? html`<${EscolherAtalhos} abas=${[...abas, ...admin]} icone=${(id) => I(ICONES[id])} onFechar=${() => setAtalhos(false)} />` : ''}
    ${trocarSenha ? html`<${NovaSenha} onFechar=${() => setTrocarSenha(false)} />` : ''}`;
}

/* A Folha (folha.js) e os gráficos dela só vêm quando alguém abre a aba. */
async function abrirFolha() {
  const host = document.getElementById('folhaHost');
  if (!host.firstChild) host.innerHTML = '<div class="panel"><p class="vs-vazio" role="status">Abrindo…</p></div>';
  try { await carregarFolha(); window.CA_RENDER_FOLHA?.(); }
  catch (e) { console.warn('Folha', e); host.innerHTML = '<div class="panel"><p class="red" role="alert">Não consegui abrir a Folha. Confira a sua internet e recarregue a página.</p></div>'; }
}
let origens = false;
const ligarOrigens = () => { if (!origens && ehAdministrador()) { origens = true; import('./origens.js?v=39e05c24').then((m) => m.iniciarOrigens()).catch(() => { origens = false; }); } };

/* Perfil, equipes e ajustes de quem entrou. Se não vierem, a tela diz que faltou conexão (e não que a conta espera liberação). */
async function lerConta() {
  const u = S.user?.id;
  try { await Promise.all([carregarBase(), carregarAjustes().catch(() => {})]); avisar(); return true; }
  catch (err) { console.warn('Perfil', err); if (S.user?.id === u && !S.perfil) { S.semResposta = true; avisar(); } return false; }
}
let montado = false;
async function entrar(u) {
  if (!u || S.user?.id === u.id) return;
  S.sb = window.APP_SB; S.user = u;
  await lerConta();
  if (!montado) { render(html`<${App} />`, document.getElementById('vsRoot')); montado = true; }
  contarUso();
}
document.addEventListener('app-user', (e) => entrar(e.detail));
if (window.APP_USER) entrar(window.APP_USER); // login terminou antes deste arquivo carregar
window.APP_SENHA_RUIM = senhaRuim; // a tela de senha nova do shell.js usa a mesma regra
document.addEventListener('app-leave', () => { S.user = null; S.perfil = null; S.semResposta = false; S.modo = null; S.nivelReal = ''; S.equipes = []; S.pessoas = []; avisar(); });

if (noApp) window.VS_TELAS = carregarTudo(); // o aplicativo guarda tudo no aparelho, para abrir sem internet (offline.js)
else if (window.opener) carregarFolha().catch(() => {}); // aberto pelo favorito do portal: a Folha recebe os recibos
