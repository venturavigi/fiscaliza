/* Aba Configurações (só Administrativo, Coordenação e Administrador): pessoas, senhas, equipes e histórico (só Administrador). As ruas ficam na aba Ruas. */
import { html, useState, useEffect, S, q, tentar, confirmar, useDados, carregarBase, Janela, Campo, NIVEIS, podeModerar, quandoBR, dataBR, toast, msgErro, funcao, ICONES_EQUIPE, IconeEquipe, sugerirIcone, pessoasVisiveis } from './base.js?v=8';
import { sugerirUsuario } from './regras.js?v=4';
import { useRegistrosBackup, Situacao, PastaDoBackup } from './backup.js?v=3';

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

/* Excluir a conta não tem volta (não passa pela lixeira): a janela diz o que some e pede o nome de usuário. */
function ExcluirConta({ p, onFechar, onDesativar }) {
  const nome = p.nome || p.usuario || p.email, chave = p.usuario || p.email;
  const [txt, setTxt] = useState(''), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState('');
  const certo = txt.trim().toLowerCase() === String(chave).toLowerCase();
  const apagar = async (e) => {
    e.preventDefault(); if (!certo) return;
    setOcupado(true); setErro('');
    try { await funcao({ acao: 'conta_apagar', id: p.id }); toast(`Conta de ${nome} excluída.`); onFechar(); await carregarBase(); }
    catch (err) { setErro(msgErro(err)); setOcupado(false); }
  };
  return html`<${Janela} titulo=${'Excluir a conta de ' + nome} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${apagar}>
      <p><b class="red">Não dá para desfazer.</b> Somem de vez os recibos, os dados pessoais, os documentos de RH, os post-its e as mensagens que essa pessoa enviou ou recebeu diretamente.</p>
      ${p.ativo ? html`<p class="note">Se a pessoa só saiu da equipe, prefira desativar: ela não vê mais nada do app e nada é apagado. <button type="button" class="link-btn" onClick=${onDesativar}>Desativar a conta</button></p>` : ''}
      <${Campo} rotulo=${'Para confirmar, digite ' + chave}><input value=${txt} autocomplete="off" autocapitalize="off" spellcheck="false" autofocus onInput=${(e) => setTxt(e.target.value)} /><//>
      ${erro ? html`<p class="red">${erro}</p>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="danger-btn" disabled=${!certo || ocupado}>${ocupado ? 'Excluindo…' : 'Excluir de vez'}</button></div>
    </form>
  <//>`;
}

function Pessoas() {
  useDados(() => carregarBase(), ['perfis']);
  const { aniv, recarregarAniv } = useAniversarios();
  const [nova, setNova] = useState(false), [excluir, setExcluir] = useState(null);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const mudar = async (p, campo, valor) => {
    await tentar(() => q(S.sb.from('perfis').update({ [campo]: valor }).eq('id', p.id)), 'Salvo.').catch(() => {});
    await carregarBase();
  };
  const marcarAniversario = async (p, valor) => {
    await mudar(p, 'aniversario', valor);
    recarregarAniv();
    // Se hoje já é o aniversário, o banco posta os parabéns na hora (gatilho aniversario_na_hora).
    dispatchEvent(new Event('vs-mudou'));
  };
  const liberar = async (p, equipe_id) => {
    await tentar(() => q(S.sb.from('perfis').update({ nivel: 'fiscal', equipe_id: equipe_id || null }).eq('id', p.id)), (p.nome || p.email) + ' liberado como Fiscal.').catch(() => {});
    await carregarBase();
  };
  const desativar = async (p) => {
    if (p.ativo && !(await confirmar(`Desativar ${p.nome || p.email}? A pessoa não verá mais nada do app (a Folha dela continua guardada).`, { ok: 'Desativar', danger: true }))) return;
    mudar(p, 'ativo', !p.ativo);
  };
  const pend = pessoasVisiveis().filter((p) => p.nivel === 'pendente' && p.ativo);
  const outros = pessoasVisiveis().filter((p) => !(p.nivel === 'pendente' && p.ativo));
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
      <div class="scroll" style="max-height:none;margin-top:10px"><table class="vs-tab vs-usuarios">
        <colgroup><col style="width:17%" /><col style="width:10%" /><col style="width:13%" /><col style="width:12%" /><col style="width:7%" /><col style="width:9%" /><col style="width:9%" /><col style="width:8%" /><col style="width:15%" /></colgroup>
        <thead><tr><th>Nome</th><th>Usuário</th><th>Nível</th><th>Equipe</th><th class="c">Senha</th>
          <th class="c" title="No dia do aniversário, o app posta um informe para todos (só o dia e o mês)">Aniversário</th>
          <th class="c" title="Quem estiver marcado entra na escala de sobreaviso e pode abrir a aba">Sobreaviso</th>
          <th class="c" title="O Fiscaliza aberto no Chrome ou Edge das pessoas marcadas grava o backup numa pasta do computador, nos horários escolhidos abaixo">Backup</th><th class="c">Situação</th></tr></thead><tbody>
        ${outros.map((p) => {
          const eu = p.id === S.user.id, travado = eu || (p.nivel === 'administrador' && !souAdmin);
          return html`<tr><td class="nome">${p.nome || '—'}${eu ? html` <small class="muted">(você)</small>` : ''}</td><td class="nome">${p.usuario || html`<span class="muted">${p.email}</span>`}</td>
            <td>${travado ? NIVEIS[p.nivel] : html`<select value=${p.nivel} onChange=${(e) => mudar(p, 'nivel', e.target.value)}>
              ${p.nivel === 'pendente' ? html`<option value="pendente">${NIVEIS.pendente}</option>` : ''}${niveis.map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>`}</td>
            <td><select value=${p.equipe_id || ''} onChange=${(e) => mudar(p, 'equipe_id', e.target.value || null)}>
              <option value="">— nenhuma —</option>${S.equipes.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}</select></td>
            <td class="c">${eu || (p.nivel === 'administrador' && !souAdmin) ? '' : html`<button class="link-btn" onClick=${() => resetarSenha(p)}>Resetar</button>`}</td>
            <td class="c"><label class="vs-aniv" title=${aniv[p.id]?.tem_data ? 'Posta um informe no dia do aniversário' : 'A pessoa ainda não preencheu a data de nascimento no Meu perfil'}>
              <input type="checkbox" checked=${!!p.aniversario} onChange=${(e) => marcarAniversario(p, e.target.checked)} />
              ${p.aniversario ? (aniv[p.id]?.dia_mes ? html`<small>${diaMes(aniv[p.id].dia_mes)}</small>` : html`<small class="red">sem data</small>`) : ''}</label></td>
            <td class="c"><input type="checkbox" checked=${!!p.sobreaviso_acesso} disabled=${!podeModerar() || !p.ativo || p.nivel === 'pendente'}
              aria-label=${'Acesso à aba Sobreaviso de ' + (p.nome || p.usuario)} title=${podeModerar() ? 'Esta pessoa entra na escala e pode ver a aba Sobreaviso' : 'Só a Coordenação e o Administrador mudam esse acesso'}
              onChange=${(e) => mudar(p, 'sobreaviso_acesso', e.target.checked)} /></td>
            <td class="c"><input type="checkbox" checked=${!!p.backup} disabled=${!podeModerar()} aria-label=${'Backup no computador de ' + (p.nome || p.usuario)}
              title=${podeModerar() ? 'Marque quem guarda o backup no próprio computador' : 'Só a Coordenação e o Administrador mudam'} onChange=${(e) => mudar(p, 'backup', e.target.checked)} /></td>
            <td class="c"><div class="vs-usuario-acoes">${eu ? 'ativo' : html`<button class=${p.ativo ? 'danger-btn' : ''} disabled=${travado} onClick=${() => desativar(p)}>${p.ativo ? 'Desativar' : 'Reativar'}</button>`}
              ${souAdmin && !eu ? html`<button type="button" class="danger-btn" onClick=${() => setExcluir(p)}>Excluir</button>` : ''}</div></td></tr>`;
        })}
      </tbody></table></div>
      <p class="note">As contas são criadas aqui. Toda conta nova e todo reset usam a senha ${SENHA_PADRAO}, e a pessoa troca no primeiro acesso.
        Com "Aniversário" marcado (vem marcado em toda conta nova), o app posta um informe para todos no dia do aniversário da pessoa (só o dia e o mês), usando a data de nascimento que ela preencheu no Meu perfil. É o único informe que o app posta sozinho.</p>
    </div>
    <${HorariosBackup} />
    ${nova ? html`<${NovaPessoa} onFechar=${() => setNova(false)} />` : ''}
    ${excluir ? html`<${ExcluirConta} p=${excluir} onFechar=${() => setExcluir(null)} onDesativar=${() => { setExcluir(null); desativar(excluir); }} />` : ''}
  </div>`;
}

/* Horários do backup (configuracoes.backup_horarios): todos de Configurações veem; só Coordenação e Administrador mudam. */
const HORAS = Array.from({ length: 48 }, (_, i) => String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'));
function HorariosBackup() {
  const pode = podeModerar();
  const { dados } = useDados(async () => {
    const d = await q(S.sb.from('configuracoes').select('valor').eq('chave', 'backup_horarios').maybeSingle());
    return Array.isArray(d?.valor) ? d.valor : ['12:00'];
  }, ['configuracoes']);
  const [horas, setHoras] = useState(null), [nova, setNova] = useState('');
  useEffect(() => { if (dados) setHoras(dados); }, [dados]);
  const lista = horas || dados || [];
  const marcados = pessoasVisiveis().filter((p) => p.backup && p.ativo);
  const ult = useRegistrosBackup();
  const salvar = async (l) => {
    const ord = [...new Set(l)].sort();
    setHoras(ord);
    await tentar(() => q(S.sb.from('configuracoes').update({ valor: ord }).eq('chave', 'backup_horarios').select('chave')), 'Horários do backup salvos.').catch(() => setHoras(dados));
  };
  const incluir = (e) => { e.preventDefault(); if (!/^\d{2}:\d{2}$/.test(nova) || lista.includes(nova)) return; if (lista.length >= 6) { toast('No máximo 6 horários.'); return; } salvar([...lista, nova]); setNova(''); };
  return html`<div class="panel">
    <h2>Backup</h2>
    <p class="note">Marque na coluna "Backup" quem guarda a cópia de segurança no próprio computador. Não precisa instalar nada: com o Fiscaliza aberto no Chrome ou no Edge, o backup sai sozinho nos horários abaixo, todo dia, na pasta escolhida aqui embaixo (só Administrativo, Coordenação e Administrador escolhem).
      ${pode ? '' : ' Só a Coordenação e o Administrador mudam os horários e as pessoas marcadas.'}</p>
    <div class="vs-backup-horas">
      <b>Horários:</b>
      ${lista.length ? lista.map((h) => html`<span class="vs-rh-chip">${h}${pode ? html`<button type="button" class="link-btn" style="padding:0 2px" aria-label=${'Tirar ' + h}
        onClick=${() => salvar(lista.filter((x) => x !== h))}>✕</button>` : ''}</span>`) : html`<span class="muted">nenhum</span>`}
      ${pode ? html`<form class="vs-linha" onSubmit=${incluir}><select value=${nova} onChange=${(e) => setNova(e.target.value)} aria-label="Novo horário" style="width:auto">
          <option value="">Escolha a hora…</option>${HORAS.filter((h) => !lista.includes(h)).map((h) => html`<option value=${h}>${h}</option>`)}</select>
        <button type="submit" disabled=${!nova}>+ Incluir horário</button></form>` : ''}
    </div>
    ${marcados.length ? html`<table class="vs-tab vs-usuarios" style="margin-top:12px">
      <colgroup><col style="width:30%" /><col style="width:70%" /></colgroup>
      <thead><tr><th>Pessoa</th><th>Último backup</th></tr></thead><tbody>
      ${marcados.map((p) => html`<tr><td class="nome">${p.nome || p.usuario}</td>
        <td><${Situacao} r=${ult[p.id]} /></td></tr>`)}
      </tbody></table>
      <p class="note">O backup guarda só as informações do app: Retornos e Agenda em Excel (um arquivo por equipe, com o nome da equipe), os arquivos da Legislação sempre em PDF, os arquivos da aba Arquivos e as colinhas em PDF.</p>`
      : html`<p class="note">Ninguém marcado ainda.</p>`}
    <${PastaDoBackup} />
  </div>`;
}

function Equipes() {
  const [form, setForm] = useState(null);
  const sem = pessoasVisiveis().filter((p) => p.ativo && p.nivel === 'fiscal' && !p.equipe_id);
  // Arrastar uma pessoa para outra equipe (ou para "Sem equipe") muda a equipe dela.
  const [arrastando, setArrastando] = useState(null), [sobre, setSobre] = useState(undefined);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const podeMover = (p) => p && (souAdmin || p.nivel !== 'administrador');
  const soltar = async (ev, equipeId) => {
    ev.preventDefault(); setSobre(undefined);
    const p = S.pessoas.find((x) => x.id === (ev.dataTransfer.getData('text/x-pessoa') || arrastando));
    setArrastando(null);
    if (!podeMover(p) || (p.equipe_id || null) === equipeId) return;
    const nomeEq = equipeId ? S.equipes.find((e) => e.id === equipeId)?.nome : '';
    await tentar(() => q(S.sb.from('perfis').update({ equipe_id: equipeId }).eq('id', p.id)), `${p.nome || p.usuario} ${equipeId ? 'agora está na equipe ' + nomeEq : 'ficou sem equipe'}.`).catch(() => {});
    await carregarBase();
  };
  const alvo = (equipeId) => ({
    onDragOver: (ev) => { if (!arrastando) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (sobre !== equipeId) setSobre(equipeId); },
    onDragLeave: (ev) => { if (!ev.currentTarget.contains(ev.relatedTarget)) setSobre(undefined); },
    onDrop: (ev) => soltar(ev, equipeId),
  });
  const item = (p, cor) => html`<li draggable=${podeMover(p) ? 'true' : 'false'} class=${'vs-arrastavel' + (arrastando === p.id ? ' arrastando' : '')}
      title="Segure e arraste para outra equipe"
      onDragStart=${(ev) => { ev.dataTransfer.setData('text/x-pessoa', p.id); ev.dataTransfer.effectAllowed = 'move'; setArrastando(p.id); }}
      onDragEnd=${() => { setArrastando(null); setSobre(undefined); }}>
    <span class="vs-ini" style=${'background:' + cor}>${(p.nome || '?')[0].toUpperCase()}</span>
    <span>${p.nome || p.usuario}</span><small class="muted">${NIVEIS[p.nivel]}</small></li>`;
  const semEquipe = pessoasVisiveis().filter((p) => !p.equipe_id && p.ativo && p.nivel !== 'pendente');
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Equipes</h2><p class="note">Áreas de atuação. Cada Fiscal fica em uma equipe; quem vê todas as equipes pode estar em uma ou em nenhuma.
      Para mudar alguém de equipe, segure o nome com o mouse e arraste para a outra equipe.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Nova equipe</button></div>
    <div class="vs-equipes">
      ${S.equipes.map((e) => {
        const membros = pessoasVisiveis().filter((p) => p.equipe_id === e.id && p.ativo && p.nivel !== 'pendente');
        return html`<div class=${'vs-equipe' + (sobre === e.id ? ' soltar' : '')} style=${'--tag:' + e.cor} ...${alvo(e.id)}>
          <div class="vs-equipe-top"><b>${e.nome}</b><span>${membros.length} pessoa(s)</span>
            <button class="link-btn" onClick=${() => setForm(e)}>Editar</button></div>
          <ul>${membros.length ? membros.map((p) => item(p, e.cor)) : html`<li class="muted">Ninguém ainda.</li>`}</ul>
        </div>`;
      })}
      <div class=${'vs-equipe vs-sem-equipe' + (sobre === null ? ' soltar' : '')} style="--tag:#94a3b8" ...${alvo(null)}>
        <div class="vs-equipe-top"><b>Sem equipe</b><span>${semEquipe.length} pessoa(s)</span></div>
        <ul>${semEquipe.length ? semEquipe.map((p) => item(p, '#94a3b8')) : html`<li class="muted">Ninguém.</li>`}</ul>
      </div>
    </div>
    ${sem.length ? html`<p class="note red">Fiscais sem equipe: ${sem.map((p) => p.nome || p.usuario).join(', ')}.</p>` : ''}
    ${form ? html`<${FormEquipe} e=${form} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function FormEquipe({ e: eq, onFechar }) {
  const [nome, setNome] = useState(eq.nome || ''), [cor, setCor] = useState(eq.cor || '#2563eb');
  const [icone, setIcone] = useState(eq.icone || ''), [escolheu, setEscolheu] = useState(!!eq.id);
  // Equipe nova: o ícone acompanha o nome até a pessoa escolher um. Depois de criada, só Coordenação e Administrador mudam.
  const podeIcone = !eq.id || podeModerar();
  const ic = icone || sugerirIcone(nome);
  const salvar = async (ev) => {
    ev.preventDefault();
    const dados = { nome: nome.trim(), cor, ...(podeIcone ? { icone: ic } : {}) };
    await tentar(() => q(eq.id ? S.sb.from('equipes').update(dados).eq('id', eq.id) : S.sb.from('equipes').insert(dados)), 'Equipe salva.');
    await carregarBase(); onFechar();
  };
  const apagar = async () => {
    if (!(await confirmar(`Apagar a equipe ${eq.nome}? A agenda, os retornos e os post-its dela também são apagados.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('equipes').delete().eq('id', eq.id)), 'Equipe apagada.'); await carregarBase(); onFechar();
  };
  return html`<${Janela} titulo=${eq.id ? 'Editar equipe' : 'Nova equipe'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${nome} required maxlength="60" onInput=${(e) => { setNome(e.target.value); if (!escolheu) setIcone(''); }} /><//>
      <div class="vs-campo"><span>Ícone${podeIcone ? '' : ' (só a Coordenação e o Administrador mudam)'}</span>
        <div class="vs-icones" role="radiogroup" aria-label="Ícone da equipe" style=${'--tag:' + cor}>
          ${Object.entries(ICONES_EQUIPE).map(([k, [rot]]) => html`<button type="button" role="radio" aria-checked=${ic === k} class=${ic === k ? 'ativo' : ''} title=${rot} aria-label=${rot}
            disabled=${!podeIcone} onClick=${() => { setIcone(k); setEscolheu(true); }}><${IconeEquipe} icone=${k} tamanho="22" /></button>`)}
        </div></div>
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
