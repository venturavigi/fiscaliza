/* Aba Usuários e equipes (só Administrativo, Coordenação e Administrador): liberar contas, nível, equipe e histórico. */
import { html, useState, S, q, tentar, confirmar, useDados, carregarBase, Janela, Campo, NIVEIS, podeModerar, quandoBR, dataBR } from './base.js?v=1';

const TABELAS = { informes: 'Informe', avisos: 'Aviso', postits: 'Post-it', agendamentos: 'Agenda', retornos: 'Retorno', normas: 'Norma',
  norma_eventos: 'Linha do tempo', sinonimos: 'Sinônimos', legis_fontes: 'Fonte da coleta', equipes: 'Equipe', perfis: 'Usuário' };

function Pessoas() {
  useDados(() => carregarBase(), ['perfis']);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const mudar = async (p, campo, valor) => {
    await tentar(() => q(S.sb.from('perfis').update({ [campo]: valor }).eq('id', p.id)), 'Salvo.').catch(() => {});
    await carregarBase();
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
      <table class="vs-tab"><thead><tr><th>Nome</th><th>E-mail</th><th>Cadastro</th><th>Liberar como Fiscal da equipe</th></tr></thead><tbody>
        ${pend.map((p) => html`<tr><td>${p.nome}</td><td>${p.email}</td><td>${dataBR(p.criado_em)}</td>
          <td class="vs-linha">${S.equipes.map((e) => html`<button onClick=${() => liberar(p, e.id)}>${e.nome}</button>`)}</td></tr>`)}
      </tbody></table></div>` : ''}
    <div class="panel">
      <h2>Usuários</h2>
      <p class="note">Fiscal fica em uma equipe e vê só o que é dela. Administrativo, Coordenação e Administrador veem todas as equipes. Só o Administrador dá o nível de Administrador.</p>
      <div class="scroll" style="max-height:none;margin-top:10px"><table class="vs-tab"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível</th><th>Equipe</th><th>Situação</th></tr></thead><tbody>
        ${outros.map((p) => {
          const eu = p.id === S.user.id, travado = eu || (p.nivel === 'administrador' && !souAdmin);
          return html`<tr><td>${p.nome || '—'}${eu ? html` <small class="muted">(você)</small>` : ''}</td><td>${p.email}</td>
            <td>${travado ? NIVEIS[p.nivel] : html`<select value=${p.nivel} onChange=${(e) => mudar(p, 'nivel', e.target.value)}>
              ${p.nivel === 'pendente' ? html`<option value="pendente">${NIVEIS.pendente}</option>` : ''}${niveis.map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>`}</td>
            <td><select value=${p.equipe_id || ''} onChange=${(e) => mudar(p, 'equipe_id', e.target.value || null)}>
              <option value="">— nenhuma —</option>${S.equipes.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}</select></td>
            <td>${eu ? 'ativo' : html`<button class=${p.ativo ? 'danger-btn' : ''} disabled=${travado} onClick=${() => desativar(p)}>${p.ativo ? 'Desativar' : 'Reativar'}</button>`}</td></tr>`;
        })}
      </tbody></table></div>
      <p class="note">Para entrar, a pessoa cria a conta na tela inicial ("Criar conta") com o próprio e-mail e aparece aqui para ser liberada.</p>
    </div>
  </div>`;
}

function Equipes() {
  const [form, setForm] = useState(null);
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Equipes</h2><p class="note">Áreas de atuação dos fiscais.</p></div><button class="primary" onClick=${() => setForm({})}>+ Nova equipe</button></div>
    ${S.equipes.map((e) => html`<div class="vs-dia"><span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span>
      <span style="flex:1" class="muted">${S.pessoas.filter((p) => p.equipe_id === e.id && p.ativo).length} pessoa(s)</span>
      <button class="link-btn" onClick=${() => setForm(e)}>Editar</button></div>`)}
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
  return html`<div><${Pessoas} /><${Equipes} /><${Historico} /></div>`;
}
