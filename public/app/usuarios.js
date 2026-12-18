/* Aba Configurações (só Administrativo, Coordenação e Administrador): pessoas, senhas, equipes e histórico (só Administrador). As ruas ficam na aba Ruas. */
import { html, useState, S, q, tentar, confirmar, useDados, carregarBase, Janela, Campo, NIVEIS, podeModerar, quandoBR, dataBR, toast, msgErro, funcao } from './base.js?v=6';
import { sugerirUsuario } from './regras.js?v=4';

export const SENHA_PADRAO = '12345678';

function NovaPessoa({ onFechar }) {
  const souAdmin = S.perfil?.nivel === 'administrador';
  const [f, set] = useState({ nome: '', usuario: '', nivel: 'fiscal', equipe_id: S.equipes[0]?.id || '' });
  const [mexeu, setMexeu] = useState(false), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState('');
  const usados = S.pessoas.map((p) => p.usuario);
  const nome = (v) => set({ ...f, nome: v, usuario: mexeu ? f.usuario : sugerirUsuario(v, usados) });
  const salvar = async (e) => {
    e.preventDefault(); setErro('');
    setOcupado(true);
    try {
      const r = await funcao({ acao: 'conta_criar', nome: f.nome.trim(), usuario: f.usuario.trim(), nivel: f.nivel, equipe_id: f.equipe_id || null });
      toast(`Conta criada. Usuário: ${r.usuario}`); await carregarBase(); onFechar();
    } catch (err) { setErro(msgErro(err)); } finally { setOcupado(false); }
  };
  return html`<${Janela} titulo="Nova pessoa" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome completo"><input value=${f.nome} required maxlength="80" autofocus placeholder="Ex.: Guilherme Luiz Ventura" onInput=${(e) => nome(e.target.value)} /><//>
      <${Campo} rotulo="Usuário (para entrar)" dica="Sugerido: primeiro nome, ponto e a primeira letra de cada sobrenome. Pode mudar.">
        <input value=${f.usuario} required maxlength="40" pattern="[a-z0-9][a-z0-9._\\-]{1,39}" autocapitalize="none" spellcheck="false"
          onInput=${(e) => { setMexeu(true); set({ ...f, usuario: e.target.value.toLowerCase().replace(/\s/g, '') }); }} /><//>
      <div class="vs-2c">
        <${Campo} rotulo="Nível"><select value=${f.nivel} onChange=${(e) => set({ ...f, nivel: e.target.value })}>
          ${Object.entries(NIVEIS).filter(([k]) => k !== 'pendente' && (souAdmin || k !== 'administrador')).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Equipe"><select value=${f.equipe_id} onChange=${(e) => set({ ...f, equipe_id: e.target.value })}>
          ${f.nivel !== 'fiscal' ? html`<option value="">— nenhuma —</option>` : ''}${S.equipes.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}</select><//>
      </div>
      ${erro ? html`<p class="red">${erro}</p>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${ocupado}>${ocupado ? 'Criando…' : 'Criar conta'}</button></div>
    </form>
  <//>`;
}

/* Volta a senha da pessoa para a padrão; ela cria uma nova no próximo acesso. */
async function resetarSenha(p) {
  const quem = p.nome || p.usuario || p.email;
  if (!(await confirmar(`Resetar a senha de ${quem}? A senha volta a ser ${SENHA_PADRAO} e a pessoa cria uma nova ao entrar.`, { ok: 'Resetar senha' }))) return;
  try { await funcao({ acao: 'conta_senha', id: p.id }); toast(`Senha de ${quem} resetada para ${SENHA_PADRAO}.`); }
  catch (err) { toast(msgErro(err)); }
}

const TABELAS = { rh_modelos: 'Modelo RH', arquivos: 'Arquivo', informes: 'Informe', avisos: 'Aviso', postits: 'Post-it', agendamentos: 'Agenda', retornos: 'Retorno', normas: 'Norma',
  norma_eventos: 'Linha do tempo', sinonimos: 'Sinônimos', legis_fontes: 'Fonte da coleta', doe_alertas: 'Alerta do Diário Oficial', arquivos: 'Arquivo', equipes: 'Equipe', perfis: 'Usuário' };

/* Aviso de aniversário: quem preencheu a data de nascimento no Meu perfil e, com o aviso marcado, o dia e o mês. */
function useAniversarios() {
  const { dados, recarregar } = useDados(async () => {
    const { data, error } = await S.sb.rpc('aniversarios');
    return error ? {} : Object.fromEntries((data || []).map((r) => [r.id, r]));
  }, ['perfis', 'dados_pessoais']);
  return { aniv: dados || {}, recarregarAniv: recarregar };
}
const diaMes = (s) => (s ? s.slice(3, 5) + '/' + s.slice(0, 2) : '');

function Pessoas() {
  useDados(() => carregarBase(), ['perfis']);
  const { aniv, recarregarAniv } = useAniversarios();
  const [nova, setNova] = useState(false);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const mudar = async (p, campo, valor) => {
    await tentar(() => q(S.sb.from('perfis').update({ [campo]: valor }).eq('id', p.id)), 'Salvo.').catch(() => {});
    await carregarBase();
  };
  const marcarAniversario = async (p, valor) => {
    await mudar(p, 'aniversario', valor);
    recarregarAniv();
    // Se hoje já é o aniversário, o informe sai na hora (a função não repete o mesmo aviso no ano).
    if (valor) S.sb.rpc('postar_aniversarios').then(({ data }) => { if (data) { toast('Hoje é o aniversário! O informe já está na Visão Geral.'); dispatchEvent(new Event('vs-mudou')); } });
  };
  const liberar = async (p, equipe_id) => {
    await tentar(() => q(S.sb.from('perfis').update({ nivel: 'fiscal', equipe_id: equipe_id || null }).eq('id', p.id)), (p.nome || p.email) + ' liberado como Fiscal.').catch(() => {});
    await carregarBase();
  };
  const desativar = async (p) => {
    if (p.ativo && !(await confirmar(`Desativar ${p.nome || p.email}? A pessoa não verá mais nada do app (a Folha dela continua guardada).`, { ok: 'Desativar', danger: true }))) return;
    mudar(p, 'ativo', !p.ativo);
  };
  const pend = S.pessoas.filter((p) => p.nivel === 'pendente' && p.ativo);
  const outros = S.pessoas.filter((p) => !(p.nivel === 'pendente' && p.ativo));
  const niveis = Object.entries(NIVEIS).filter(([k]) => k !== 'pendente' && (souAdmin || k !== 'administrador'));
  return html`<div>
    ${pend.length ? html`<div class="panel" style="border-color:var(--accent)">
      <h2>Aguardando liberação (${pend.length})</h2><p class="note">Contas novas só veem a própria Folha até alguém liberar.</p>
      <table class="vs-tab"><thead><tr><th>Nome</th><th>Usuário ou e-mail</th><th>Cadastro</th><th>Liberar como Fiscal da equipe</th></tr></thead><tbody>
        ${pend.map((p) => html`<tr><td>${p.nome}</td><td>${p.usuario || p.email}</td><td>${dataBR(p.criado_em)}</td>
          <td class="vs-linha">${S.equipes.map((e) => html`<button onClick=${() => liberar(p, e.id)}>${e.nome}</button>`)}</td></tr>`)}
      </tbody></table></div>` : ''}
    <div class="panel">
      <div class="vs-cab"><div><h2>Usuários</h2>
        <p class="note">Fiscal fica em uma equipe: vê e inclui agenda e retornos só dela. Administrativo, Coordenação e Administrador podem estar em qualquer equipe (ou em nenhuma) e continuam vendo e incluindo em todas; a equipe deles só decide os post-its da equipe. Só o Administrador dá o nível de Administrador.</p></div>
        <button class="primary" onClick=${() => setNova(true)}>+ Nova pessoa</button></div>
      <div class="scroll" style="max-height:none;margin-top:10px"><table class="vs-tab"><thead><tr><th>Nome</th><th>Usuário</th><th>Nível</th><th>Equipe</th><th>Senha</th><th title="No dia do aniversário, o app posta um informe para todos (só o dia e o mês)">Aniversário</th><th>Situação</th></tr></thead><tbody>
        ${outros.map((p) => {
          const eu = p.id === S.user.id, travado = eu || (p.nivel === 'administrador' && !souAdmin);
          return html`<tr><td>${p.nome || '—'}${eu ? html` <small class="muted">(você)</small>` : ''}</td><td>${p.usuario || html`<span class="muted">${p.email}</span>`}</td>
            <td>${travado ? NIVEIS[p.nivel] : html`<select value=${p.nivel} onChange=${(e) => mudar(p, 'nivel', e.target.value)}>
              ${p.nivel === 'pendente' ? html`<option value="pendente">${NIVEIS.pendente}</option>` : ''}${niveis.map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>`}</td>
            <td><select value=${p.equipe_id || ''} onChange=${(e) => mudar(p, 'equipe_id', e.target.value || null)}>
              <option value="">— nenhuma —</option>${S.equipes.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}</select></td>
            <td>${eu || (p.nivel === 'administrador' && !souAdmin) ? '' : html`<button class="link-btn" onClick=${() => resetarSenha(p)}>Resetar</button>`}</td>
            <td><label class="vs-aniv" title=${aniv[p.id]?.tem_data ? 'Posta um informe no dia do aniversário' : 'A pessoa ainda não preencheu a data de nascimento no Meu perfil'}>
              <input type="checkbox" checked=${!!p.aniversario} onChange=${(e) => marcarAniversario(p, e.target.checked)} />
              ${p.aniversario ? (aniv[p.id]?.dia_mes ? html`<small>${diaMes(aniv[p.id].dia_mes)}</small>` : html`<small class="red">sem data</small>`) : ''}</label></td>
            <td>${eu ? 'ativo' : html`<button class=${p.ativo ? 'danger-btn' : ''} disabled=${travado} onClick=${() => desativar(p)}>${p.ativo ? 'Desativar' : 'Reativar'}</button>`}</td></tr>`;
        })}
      </tbody></table></div>
      <p class="note">As contas são criadas aqui. Toda conta nova e todo reset usam a senha ${SENHA_PADRAO}, e a pessoa troca no primeiro acesso.
        Com "Aniversário" marcado, o app posta um informe para todos no dia do aniversário da pessoa (só o dia e o mês), usando a data de nascimento que ela preencheu no Meu perfil. É o único informe que o app posta sozinho.</p>
    </div>
    ${nova ? html`<${NovaPessoa} onFechar=${() => setNova(false)} />` : ''}
  </div>`;
}

function Equipes() {
  const [form, setForm] = useState(null);
  const sem = S.pessoas.filter((p) => p.ativo && p.nivel === 'fiscal' && !p.equipe_id);
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Equipes</h2><p class="note">Áreas de atuação. Cada Fiscal fica em uma equipe; quem vê todas as equipes pode estar em uma ou em nenhuma.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Nova equipe</button></div>
    <div class="vs-equipes">
      ${S.equipes.map((e) => {
        const membros = S.pessoas.filter((p) => p.equipe_id === e.id && p.ativo && p.nivel !== 'pendente');
        return html`<div class="vs-equipe" style=${'--tag:' + e.cor}>
          <div class="vs-equipe-top"><b>${e.nome}</b><span>${membros.length} pessoa(s)</span>
            <button class="link-btn" onClick=${() => setForm(e)}>Editar</button></div>
          <ul>${membros.length ? membros.map((p) => html`<li><span class="vs-ini" style=${'background:' + e.cor}>${(p.nome || '?')[0].toUpperCase()}</span>
            <span>${p.nome || p.usuario}</span><small class="muted">${NIVEIS[p.nivel]}</small></li>`) : html`<li class="muted">Ninguém ainda.</li>`}</ul>
        </div>`;
      })}
    </div>
    ${sem.length ? html`<p class="note red">Fiscais sem equipe: ${sem.map((p) => p.nome || p.usuario).join(', ')}.</p>` : ''}
    ${form ? html`<${FormEquipe} e=${form} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function FormEquipe({ e: eq, onFechar }) {
  const [nome, setNome] = useState(eq.nome || ''), [cor, setCor] = useState(eq.cor || '#2563eb');
  const salvar = async (ev) => {
    ev.preventDefault();
    await tentar(() => q(eq.id ? S.sb.from('equipes').update({ nome: nome.trim(), cor }).eq('id', eq.id) : S.sb.from('equipes').insert({ nome: nome.trim(), cor })), 'Equipe salva.');
    await carregarBase(); onFechar();
  };
  const apagar = async () => {
    if (!(await confirmar(`Apagar a equipe ${eq.nome}? A agenda, os retornos e os post-its dela também são apagados.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('equipes').delete().eq('id', eq.id)), 'Equipe apagada.'); await carregarBase(); onFechar();
  };
  return html`<${Janela} titulo=${eq.id ? 'Editar equipe' : 'Nova equipe'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${nome} required maxlength="60" onInput=${(e) => setNome(e.target.value)} /><//>
      <${Campo} rotulo="Cor na agenda"><input type="color" value=${cor} onInput=${(e) => setCor(e.target.value)} style="height:40px;padding:2px" /><//>
      <div class="vs-acoes">${eq.id && podeModerar() ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

function Historico() {
  const [tabela, setTabela] = useState('');
  const { dados } = useDados(async () => {
    let c = S.sb.from('atividades').select('*').order('quando', { ascending: false }).limit(300);
    if (tabela) c = c.eq('tabela', tabela);
    return q(c);
  }, [], [tabela]);
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Histórico</h2><p class="note">Quem criou, mudou ou apagou o quê (últimas 300 ações).</p></div>
      <select value=${tabela} onChange=${(e) => setTabela(e.target.value)} style="width:auto"><option value="">Tudo</option>${Object.entries(TABELAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select></div>
    <div class="scroll" style="max-height:480px"><table class="vs-tab"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Ação</th><th>Detalhe</th></tr></thead><tbody>
      ${(dados || []).map((a) => html`<tr><td>${quandoBR(a.quando)}</td><td><b>${a.usuario_nome || '—'}</b></td><td>${TABELAS[a.tabela] || a.tabela}</td><td>${a.acao}</td><td>${a.resumo}</td></tr>`)}
    </tbody></table></div>
  </div>`;
}

export function Usuarios() {
  return html`<div><${Pessoas} /><${Equipes} />${S.perfil?.nivel === 'administrador' ? html`<${Historico} />` : ''}</div>`;
}
