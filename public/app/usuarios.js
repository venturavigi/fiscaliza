/* Aba Configurações (só Administrativo, Coordenação e Administrador): pessoas, senhas, equipes e histórico (só Administrador). As ruas ficam na aba Ruas. */
import { QuadroModo } from './modo.js?v=0ab03663';
import { html, useState, useEffect, useRef, S, SENHA_PADRAO, avisar, q, tentar, confirmar, useDados, carregarBase, Janela, Campo, NIVEIS, podeModerar, quandoBR, dataBR, toast, msgErro, funcao, pessoasVisiveis, useSalvar, BotaoSalvar, Falha } from './base.js?v=054eff1e';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { Ficha, linhaQueAbre } from './ficha.js?v=829f8771';
import { GRUPOS_ICONES, ICONES_EQUIPE, IconeEquipe, sugerirIcone } from './icones-equipe.js?v=948d88ad';
import { sugerirUsuario, cuidaDe, podeFazerBackup } from './regras.js?v=c08c7780';
import { useRegistrosBackup, Situacao, PastaDoBackup } from './backup.js?v=b0f92278';

/* Os níveis que esta pessoa pode dar: só os abaixo do dela; o Administrador dá todos. */
const niveisQueDou = () => Object.entries(NIVEIS).filter(([k]) => k !== 'pendente' && cuidaDe(S.perfil?.nivel, k));

function NovaPessoa({ onFechar }) {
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
          ${niveisQueDou().map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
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

const TABELAS = { rh_modelos: 'Modelo RH', informes: 'Informe', avisos: 'Aviso', postits: 'Post-it', agendamentos: 'Agenda', retornos: 'Retorno', normas: 'Norma',
  norma_eventos: 'Linha do tempo', sinonimos: 'Sinônimos', legis_fontes: 'Fonte da coleta', doe_alertas: 'Alerta do Diário Oficial', arquivos: 'Arquivo', equipes: 'Equipe', perfis: 'Usuário', modo_acesso: 'Modo administrador' };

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
  const { erro, recarregar } = useDados(() => carregarBase(), ['perfis']);
  const { aniv, recarregarAniv } = useAniversarios();
  const [nova, setNova] = useState(false), [excluir, setExcluir] = useState(null);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const mudar = async (p, campo, valor) => {
    await tentar(() => q(S.sb.from('perfis').update({ [campo]: valor }).eq('id', p.id)), 'Salvo.').catch(() => {});
    await carregarBase();
  };
  const mudarNivel = async (e, p) => {
    const novo = e.target.value, quem = p.nome || p.usuario;
    const efeito = novo === 'fiscal' ? 'Fiscal vê só a agenda e os retornos da própria equipe.' + (p.backup ? ' O backup desta pessoa será desmarcado.' : '')
      : novo === 'administrador' ? 'O Administrador vê e muda tudo no app, inclusive o histórico e as contas dos outros.' : `${NIVEIS[novo]} vê e muda a agenda e os retornos de todas as equipes e cria contas.`;
    if (!(await confirmar(`Mudar ${quem} de ${NIVEIS[p.nivel]} para ${NIVEIS[novo]}? ${efeito}`, { ok: 'Mudar o nível' }))) { e.target.value = p.nivel; return; }
    await mudar(p, 'nivel', novo);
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
  const niveis = niveisQueDou();
  return html`<div>
    ${erro ? html`<div class="panel"><${Falha} erro=${erro + ' Os usuários e as equipes abaixo podem estar desatualizados.'} tentar=${recarregar} /></div>` : ''}
    ${pend.length ? html`<div class="panel" style="border-color:var(--accent)">
      <h2>Aguardando liberação (${pend.length})</h2><p class="note">Contas novas só veem a própria Folha até alguém liberar.</p>
      <${Ordem} itens=${pend} por=${[(p) => p.nome, (p) => p.usuario || p.email, (p) => p.criado_em, null]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Nome</th><th>Usuário ou e-mail</th><th>Cadastro</th><th>Liberar como Fiscal da equipe</th></tr></thead><tbody>
        ${ord.map((p) => html`<tr key=${p.id}><td>${p.nome}</td><td>${p.usuario || p.email}</td><td>${dataBR(p.criado_em)}</td>
          <td class="vs-linha">${S.equipes.map((e) => html`<button onClick=${() => liberar(p, e.id)}>${e.nome}</button>`)}</td></tr>`)}
      </tbody></table>`}<//></div>` : ''}
    <div class="panel">
      <div class="vs-cab"><div><h2>Usuários</h2>
        <p class="note">Fiscal fica em uma equipe: vê e inclui agenda e retornos só dela. Administrativo, Coordenação e Administrador podem estar em qualquer equipe (ou em nenhuma) e continuam vendo e incluindo em todas; a equipe deles só decide os post-its da equipe. Cada nível cuida de quem está abaixo dele: muda o nível, reseta a senha e desativa. O Administrador cuida de todos.</p></div>
        <button class="primary" onClick=${() => setNova(true)}>+ Nova pessoa</button></div>
      <div class="scroll" style="max-height:none;margin-top:10px"><${Ordem} itens=${outros} por=${[(p) => p.nome, (p) => p.usuario || p.email, (p) => NIVEIS[p.nivel], (p) => S.equipes.find((e) => e.id === p.equipe_id)?.nome, null, (p) => (p.aniversario ? aniv[p.id]?.dia_mes || '' : null), (p) => !!p.sobreaviso_acesso, (p) => !!p.backup, (p) => (p.ativo ? 'ativo' : 'desativado')]}>${(ord, clicar) => html`<table class="vs-tab vs-usuarios vs-usu-cartoes">
        <colgroup><col style="width:15%" /><col style="width:9%" /><col style="width:14.5%" /><col style="width:15.5%" /><col style="width:7.5%" /><col style="width:10%" /><col style="width:9.5%" /><col style="width:7%" /><col style="width:12%" /></colgroup>
        <thead onClick=${clicar}><tr><th>Nome</th><th>Usuário</th><th>Nível</th><th>Equipe</th><th class="c">Senha</th>
          <th class="c" title="No dia do aniversário, o app posta um informe para todos (só o dia e o mês)">Aniversário</th>
          <th class="c" title="Quem estiver marcado entra na escala de sobreaviso e pode abrir a aba">Sobreaviso</th>
          <th class="c" title="O Fiscaliza aberto no Chrome ou Edge das pessoas marcadas grava o backup numa pasta do computador, nos horários escolhidos abaixo">Backup</th><th class="c">Situação</th></tr></thead><tbody>
        ${ord.map((p) => {
          const eu = p.id === S.user.id, travado = eu || !cuidaDe(S.perfil?.nivel, p.nivel);
          return html`<tr key=${p.id}><td class="nome">${p.nome || '—'}${eu ? html` <small class="muted">(você)</small>` : ''}</td><td class="nome">${p.usuario || html`<span class="muted">${p.email}</span>`}</td>
            <td>${travado ? NIVEIS[p.nivel] : html`<select aria-label=${'Nível de ' + (p.nome || p.usuario)} value=${p.nivel} onChange=${(e) => mudarNivel(e, p)}>
              ${p.nivel === 'pendente' ? html`<option value="pendente">${NIVEIS.pendente}</option>` : ''}${niveis.map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>`}</td>
            <td><select aria-label=${'Equipe de ' + (p.nome || p.usuario)} value=${p.equipe_id || ''} onChange=${(e) => mudar(p, 'equipe_id', e.target.value || null)}>
              <option value="">— nenhuma —</option>${S.equipes.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}</select></td>
            <td class="c">${travado ? '' : html`<button class="link-btn" onClick=${() => resetarSenha(p)}>Resetar</button>`}</td>
            <td class="c"><label class="vs-aniv" title=${aniv[p.id]?.tem_data ? 'Posta um informe no dia do aniversário' : 'A pessoa ainda não preencheu a data de nascimento no Meu perfil'}>
              <input type="checkbox" aria-label=${'Aviso de aniversário de ' + (p.nome || p.usuario)} checked=${!!p.aniversario} onChange=${(e) => marcarAniversario(p, e.target.checked)} />
              ${p.aniversario ? (aniv[p.id]?.dia_mes ? html`<small>${diaMes(aniv[p.id].dia_mes)}</small>` : html`<small class="red">sem data</small>`) : ''}</label></td>
            <td class="c"><input type="checkbox" checked=${!!p.sobreaviso_acesso} disabled=${!podeModerar() || !p.ativo || p.nivel === 'pendente'}
              aria-label=${'Acesso à aba Sobreaviso de ' + (p.nome || p.usuario)} title=${podeModerar() ? 'Esta pessoa entra na escala e pode ver a aba Sobreaviso' : 'Só a Coordenação e o Administrador mudam esse acesso'}
              onChange=${(e) => mudar(p, 'sobreaviso_acesso', e.target.checked)} /></td>
            <td class="c"><input type="checkbox" checked=${!!p.backup} disabled=${!podeModerar() || (!p.backup && !podeFazerBackup(p.nivel))} aria-label=${'Backup no computador de ' + (p.nome || p.usuario)}
              title=${!podeFazerBackup(p.nivel) ? 'O backup leva os dados de todas as equipes: só de Administrativo para cima' : podeModerar() ? 'Marque quem guarda o backup no próprio computador' : 'Só a Coordenação e o Administrador mudam'} onChange=${(e) => mudar(p, 'backup', e.target.checked)} /></td>
            <td class="c"><div class="vs-usuario-acoes">${eu ? 'ativo' : html`<button class=${p.ativo ? 'danger-btn' : ''} disabled=${travado} onClick=${() => desativar(p)}>${p.ativo ? 'Desativar' : 'Reativar'}</button>`}
              ${souAdmin && !eu ? html`<button type="button" class="danger-btn" onClick=${() => setExcluir(p)}>Excluir</button>` : ''}</div></td></tr>`;
        })}
      </tbody></table>`}<//></div>
      <p class="note">As contas são criadas aqui. Toda conta nova e todo reset usam a senha ${SENHA_PADRAO}, e a pessoa troca no primeiro acesso.
        Com "Aniversário" marcado (vem marcado em toda conta nova), o app posta um informe para todos no dia do aniversário da pessoa (só o dia e o mês), usando a data de nascimento que ela preencheu no Meu perfil. É o único informe que o app posta sozinho.</p>
    </div>
    ${nova ? html`<${NovaPessoa} onFechar=${() => setNova(false)} />` : ''}
    ${excluir ? html`<${ExcluirConta} p=${excluir} onFechar=${() => setExcluir(null)} onDesativar=${() => { setExcluir(null); desativar(excluir); }} />` : ''}
  </div>`;
}

/* Horários do backup (configuracoes.backup_horarios): todos de Configurações veem; só Coordenação e Administrador mudam. */
const HORAS = Array.from({ length: 48 }, (_, i) => String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'));
function HorariosBackup() {
  const pode = podeModerar();
  const { dados, erro, recarregar } = useDados(async () => {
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
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    <div class="vs-backup-horas">
      <b>Horários:</b>
      ${lista.length ? lista.map((h) => html`<span class="vs-rh-chip">${h}${pode ? html`<button type="button" class="link-btn" style="padding:0 2px" aria-label=${'Tirar ' + h}
        onClick=${() => salvar(lista.filter((x) => x !== h))}>✕</button>` : ''}</span>`) : html`<span class="muted">${dados ? 'nenhum' : erro ? 'não consegui ler' : 'Carregando…'}</span>`}
      ${pode && dados ? html`<form class="vs-linha" onSubmit=${incluir}><select value=${nova} onChange=${(e) => setNova(e.target.value)} aria-label="Novo horário" style="width:auto">
          <option value="">Escolha a hora…</option>${HORAS.filter((h) => !lista.includes(h)).map((h) => html`<option value=${h}>${h}</option>`)}</select>
        <button type="submit" disabled=${!nova}>+ Incluir horário</button></form>` : ''}
    </div>
    ${marcados.length ? html`<${Ordem} itens=${marcados} por=${[(p) => p.nome || p.usuario, (p) => ult[p.id]?.quando]}>${(ord, clicar) => html`<table class="vs-tab vs-usuarios" style="margin-top:12px">
      <colgroup><col style="width:30%" /><col style="width:70%" /></colgroup>
      <thead onClick=${clicar}><tr><th>Pessoa</th><th>Último backup</th></tr></thead><tbody>
      ${ord.map((p) => html`<tr key=${p.id}><td class="nome">${p.nome || p.usuario}</td>
        <td><${Situacao} r=${ult[p.id]} /></td></tr>`)}
      </tbody></table>`}<//>
      <p class="note">O backup guarda só as informações do app: Retornos e Agenda em Excel (um arquivo por equipe, com o nome da equipe), os arquivos da Legislação sempre em PDF, os arquivos da aba Arquivos e as colinhas em PDF.</p>`
      : html`<p class="note">Ninguém marcado ainda.</p>`}
    <${PastaDoBackup} />
  </div>`;
}

const iniciais = (n) => { const p = String(n || '?').trim().split(/\s+/); return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); };
const esperarTela = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
const COR_SEM_EQUIPE = '#94a3b8';

/* Segurar e arrastar uma pessoa: o cartão dela sai do lugar e acompanha o mouse (ou o dedo, segurando um instante) até ser solto.
   aoSoltar(pessoa, equipeId) devolve true quando a pessoa mudou de equipe; se não mudou, o cartão volta para o lugar de onde saiu. */
function useArrastar(aoSoltar) {
  const quadro = useRef(null), cartao = useRef(null), g = useRef(null), soltarRef = useRef(null);
  const [arr, setArr] = useState(null), [sobre, setSobre] = useState(undefined), [chegou, setChegou] = useState(null);
  soltarRef.current = aoSoltar;
  const posicionar = (d, extra = 'rotate(2.5deg) scale(1.04)') => { if (cartao.current) cartao.current.style.transform = `translate(${d.x - d.dx}px,${d.y - d.dy}px) ${extra}`; };
  useEffect(() => {
    const alvoEm = (x, y) => { const el = document.elementFromPoint(x, y)?.closest('[data-equipe]'); return el && quadro.current?.contains(el) ? (el.dataset.equipe || null) : undefined; };
    const comecar = () => {
      const d = g.current; if (!d || d.ativo) return;
      d.ativo = true; document.body.classList.add('vs-arrastando');
      setChegou(null); setArr({ p: d.p, w: d.w, cor: d.cor, origem: d.p.equipe_id || null });
      const rolar = () => { // perto da borda da tela, a página rola sozinha
        if (g.current !== d || d.fim) return;
        const v = d.y < 70 ? -10 : d.y > innerHeight - 70 ? 10 : 0;
        if (v) { scrollBy(0, v); setSobre(alvoEm(d.x, d.y)); }
        posicionar(d); requestAnimationFrame(rolar);
      };
      requestAnimationFrame(rolar);
    };
    const limpar = () => { clearTimeout(g.current?.t); g.current = null; document.body.classList.remove('vs-arrastando'); setArr(null); setSobre(undefined); };
    const terminar = async (cancelar) => {
      const d = g.current; if (!d || d.fim) return;
      if (!d.ativo) { limpar(); return; }
      d.fim = true;
      const eq = cancelar ? undefined : alvoEm(d.x, d.y);
      const mudou = eq !== undefined && soltarRef.current(d.p, eq);
      setSobre(undefined);
      await esperarTela();
      // O cartão desliza até o lugar da pessoa na lista (a nova ou a de antes).
      const r = quadro.current?.querySelector(`[data-pessoa="${d.p.id}"]`)?.getBoundingClientRect();
      if (r && cartao.current && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
        cartao.current.style.transition = 'transform .24s cubic-bezier(.2,.8,.2,1)';
        cartao.current.style.transform = `translate(${r.left}px,${r.top}px)`;
        await new Promise((ok) => setTimeout(ok, 240));
      }
      limpar();
      if (mudou) setChegou(d.p.id);
    };
    const mover = (e) => {
      const d = g.current; if (!d || d.fim || e.pointerId !== d.id) return;
      const longe = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
      d.x = e.clientX; d.y = e.clientY;
      if (!d.ativo) { if (d.toque) { if (longe > 10) limpar(); return; } if (longe < 5) return; comecar(); }
      posicionar(d); setSobre(alvoEm(d.x, d.y));
    };
    const soltou = (e) => { if (e.pointerId === g.current?.id) terminar(false); };
    const cancelou = (e) => { if (e.pointerId === g.current?.id) terminar(true); };
    const tecla = (e) => { if (e.key === 'Escape' && g.current?.ativo) terminar(true); };
    const segurar = (e) => { if (g.current?.ativo) e.preventDefault(); }; // no celular, a página não rola nem abre menu enquanto arrasta
    const menu = (e) => { if (g.current?.toque) e.preventDefault(); };
    const el = quadro.current;
    addEventListener('pointermove', mover); addEventListener('pointerup', soltou); addEventListener('pointercancel', cancelou); addEventListener('keydown', tecla);
    el.addEventListener('touchmove', segurar, { passive: false }); el.addEventListener('contextmenu', menu);
    quadro.comecar = comecar;
    return () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltou); removeEventListener('pointercancel', cancelou); removeEventListener('keydown', tecla);
      el.removeEventListener('touchmove', segurar); el.removeEventListener('contextmenu', menu);
      clearTimeout(g.current?.t); g.current = null; document.body.classList.remove('vs-arrastando');
    };
  }, []);
  const pegar = (p, cor) => (e) => {
    if (e.button || g.current) return;
    const r = e.currentTarget.getBoundingClientRect(), toque = e.pointerType === 'touch';
    if (toque) e.target.releasePointerCapture?.(e.pointerId);
    g.current = { p, cor, id: e.pointerId, toque, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width };
    if (toque) g.current.t = setTimeout(quadro.comecar, 260);
  };
  const refCartao = (el) => { cartao.current = el; if (el && g.current && !g.current.fim) posicionar(g.current); };
  return { quadro, refCartao, arr, sobre, chegou, pegar };
}

function Equipes() {
  const [form, setForm] = useState(null);
  const souAdmin = S.perfil?.nivel === 'administrador';
  const podeMover = (p) => souAdmin || p.nivel !== 'administrador';
  const gravar = async (p, equipeId) => {
    const nomeEq = S.equipes.find((e) => e.id === equipeId)?.nome;
    await tentar(() => q(S.sb.from('perfis').update({ equipe_id: equipeId }).eq('id', p.id)), `${p.nome || p.usuario} ${equipeId ? 'agora está na equipe ' + nomeEq : 'ficou sem equipe'}.`).catch(() => {});
    await carregarBase(); // se a gravação falhou, a pessoa volta para a equipe de antes
  };
  const { quadro, refCartao, arr, sobre, chegou, pegar } = useArrastar((p, equipeId) => {
    if ((p.equipe_id || null) === equipeId) return false;
    S.pessoas = S.pessoas.map((x) => (x.id === p.id ? { ...x, equipe_id: equipeId } : x)); avisar(); // aparece na hora; o banco grava em seguida
    gravar(p, equipeId);
    return true;
  });
  const miolo = (p) => html`<span class="vs-ini">${iniciais(p.nome || p.usuario)}</span>
    <span class="vs-membro-txt"><b>${p.nome || p.usuario}</b><small>${NIVEIS[p.nivel]}</small></span>
    ${podeMover(p) ? html`<svg class="vs-pega" viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><path d="M2 2h.01M8 2h.01M2 8h.01M8 8h.01M2 14h.01M8 14h.01" /></svg>` : ''}`;
  const ativos = pessoasVisiveis().filter((p) => p.ativo && p.nivel !== 'pendente');
  const coluna = (id, nome, cor, eq) => {
    const membros = ativos.filter((p) => (p.equipe_id || null) === id);
    const alvo = arr && arr.origem !== id, aqui = alvo && sobre === id;
    return html`<section key=${id || 'sem'} data-equipe=${id || ''} aria-label=${nome} style=${'--tag:' + cor}
        class=${'vs-equipe' + (eq ? '' : ' vs-sem-equipe') + (alvo ? ' alvo' : '') + (aqui ? ' soltar' : '')}>
      <div class="vs-equipe-top"><b>${nome}</b><span>${membros.length} ${membros.length === 1 ? 'pessoa' : 'pessoas'}</span>
        ${eq ? html`<button type="button" class="link-btn" onClick=${() => setForm(eq)}>Editar</button>` : ''}</div>
      <ul>
        ${membros.map((p) => html`<li key=${p.id} data-pessoa=${p.id} title=${podeMover(p) ? 'Segure e arraste para outra equipe' : ''}
          class=${'vs-membro' + (podeMover(p) ? ' movel' : '') + (arr?.p.id === p.id ? ' vaga' : '') + (chegou === p.id ? ' chegou' : '')}
          onPointerDown=${podeMover(p) ? pegar(p, cor) : null}>${miolo(p)}</li>`)}
        ${aqui ? html`<li key="solte" class="vs-solte">Solte para mudar para ${eq ? nome : '"Sem equipe"'}</li>`
          : !membros.length ? html`<li key="vazio" class="vs-vazia">${arr ? 'Arraste até aqui' : eq ? 'Ninguém ainda. Arraste alguém para cá.' : 'Todos estão em uma equipe.'}</li>` : ''}
      </ul>
    </section>`;
  };
  const fiscaisSem = ativos.filter((p) => p.nivel === 'fiscal' && !p.equipe_id);
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Equipes</h2><p class="note">Para mudar alguém de equipe, segure o cartão da pessoa e arraste até a outra equipe.
      Cada Fiscal fica em uma equipe; quem vê todas as equipes pode estar em uma ou em nenhuma.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Nova equipe</button></div>
    <div class=${'vs-equipes' + (arr ? ' movendo' : '')} ref=${quadro}>
      ${S.equipes.map((e) => coluna(e.id, e.nome, e.cor, e))}
      ${coluna(null, 'Sem equipe', COR_SEM_EQUIPE, null)}
    </div>
    ${arr ? html`<div class="vs-membro vs-cartao-solto" ref=${refCartao} aria-hidden="true" style=${`--tag:${arr.cor};width:${arr.w}px`}>${miolo(arr.p)}</div>` : ''}
    ${fiscaisSem.length ? html`<p class="note red">Fiscais sem equipe: ${fiscaisSem.map((p) => p.nome || p.usuario).join(', ')}.</p>` : ''}
    ${form ? html`<${FormEquipe} e=${form} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function FormEquipe({ e: eq, onFechar }) {
  const [nome, setNome] = useState(eq.nome || ''), [cor, setCor] = useState(eq.cor || '#2563eb');
  const [icone, setIcone] = useState(eq.icone || ''), [escolheu, setEscolheu] = useState(!!eq.id);
  // Equipe nova: o ícone acompanha o nome até a pessoa escolher um. Depois de criada, só Coordenação e Administrador mudam.
  const podeIcone = !eq.id || podeModerar();
  const ic = icone || sugerirIcone(nome);
  const [salvar, salvando] = useSalvar(async () => {
    const dados = { nome: nome.trim(), cor, ...(podeIcone ? { icone: ic } : {}) };
    await tentar(() => q(eq.id ? S.sb.from('equipes').update(dados).eq('id', eq.id) : S.sb.from('equipes').insert(dados)), 'Equipe salva.');
    await carregarBase(); onFechar();
  });
  const apagar = async () => {
    if (!(await confirmar(`Apagar a equipe ${eq.nome}? A agenda, os retornos e os post-its dela também são apagados.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('equipes').delete().eq('id', eq.id)), 'Equipe apagada.'); await carregarBase(); onFechar();
  };
  return html`<${Janela} titulo=${eq.id ? 'Editar equipe' : 'Nova equipe'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${nome} required maxlength="60" onInput=${(e) => { setNome(e.target.value); if (!escolheu) setIcone(''); }} /><//>
      <div class="vs-campo"><span>Ícone${podeIcone ? '' : ' (só a Coordenação e o Administrador mudam)'}</span>
        <p class="vs-icone-atual" style=${'--tag:' + cor}><span><${IconeEquipe} icone=${ic} tamanho="26" /></span><b>${(ICONES_EQUIPE[ic] || ICONES_EQUIPE.grupo)[0]}</b></p>
        <div class="vs-icones-grupos" role="radiogroup" aria-label="Ícone da equipe" style=${'--tag:' + cor}>
          ${GRUPOS_ICONES.map(([grupo, icones]) => html`<div><small>${grupo}</small><div class="vs-icones">
            ${Object.entries(icones).map(([k, [rot]]) => html`<button type="button" role="radio" aria-checked=${ic === k} class=${ic === k ? 'ativo' : ''} title=${rot} aria-label=${rot}
              disabled=${!podeIcone} onClick=${() => { setIcone(k); setEscolheu(true); }}><${IconeEquipe} icone=${k} tamanho="22" /></button>`)}
          </div></div>`)}
        </div></div>
      <${Campo} rotulo="Cor na agenda"><input type="color" value=${cor} onInput=${(e) => setCor(e.target.value)} style="height:40px;padding:2px" /><//>
      <div class="vs-acoes">${eq.id && podeModerar() ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} /></div>
    </form>
  <//>`;
}

/* Onde ver o que mudou. O que não tem tela própria (ou foi apagado) mostra só o registro. */
const ONDE_VER = { rh_modelos: 'rh', arquivos: 'arquivos', informes: 'visao', avisos: 'visao', postits: 'visao', agendamentos: 'agenda', retornos: 'retornos', normas: 'legislacao', doe_alertas: 'diario', equipes: 'usuarios', perfis: 'usuarios', modo_acesso: 'usuarios', colinhas: 'arquivos/colinhas', sobreaviso: 'sobreaviso', feriados_excecoes: 'calendario' };
function Historico() {
  const [tabela, setTabela] = useState(''), [aberta, setAberta] = useState(null);
  const { dados, erro, recarregar } = useDados(async () => {
    let c = S.sb.from('atividades').select('*').order('quando', { ascending: false }).limit(300);
    if (tabela) c = c.eq('tabela', tabela);
    return q(c);
  }, [], [tabela]);
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Histórico</h2><p class="note">Quem criou, mudou ou apagou o quê (últimas 300 ações).</p></div>
      <select aria-label="Mostrar no histórico" value=${tabela} onChange=${(e) => setTabela(e.target.value)} style="width:auto"><option value="">Tudo</option>${Object.entries(TABELAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select></div>
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    <div class="scroll" style="max-height:480px"><${Ordem} itens=${dados || []} por=${[(a) => a.quando, (a) => a.usuario_nome, (a) => TABELAS[a.tabela] || a.tabela, (a) => a.acao, (a) => a.resumo]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Ação</th><th>Detalhe</th></tr></thead><tbody>
      ${ord.map((a) => html`<tr ...${linhaQueAbre(() => setAberta(a))}><td>${quandoBR(a.quando)}</td><td><b>${a.usuario_nome || '—'}</b></td><td>${TABELAS[a.tabela] || a.tabela}</td><td>${a.acao}</td><td>${a.resumo}${a.modo && a.tabela !== 'modo_acesso' ? html` <small class="muted">· modo administrador</small>` : ''}</td></tr>`)}
    </tbody></table>`}<//></div>
    ${aberta ? html`<${Ficha} titulo=${`${TABELAS[aberta.tabela] || aberta.tabela}: ${aberta.acao}`} onFechar=${() => setAberta(null)} campos=${[['Quando', quandoBR(aberta.quando)], ['Quem', aberta.usuario_nome || 'O próprio app'], ['O quê', TABELAS[aberta.tabela] || aberta.tabela], ['Ação', aberta.acao], ['Detalhe', aberta.resumo], ...(aberta.modo ? [['Como', 'No modo administrador']] : [])]}>
      ${/^(apagou|excluiu)/.test(aberta.acao) ? html`<p class="note">O que foi apagado fica na lixeira, no alto da tela, até você confirmar ou restaurar.</p>` : ONDE_VER[aberta.tabela] ? html`<p><button type="button" onClick=${() => { setAberta(null); location.hash = '#/' + ONDE_VER[aberta.tabela]; }}>Ir para a aba</button></p>` : ''}<//>` : ''}
  </div>`;
}

export function Usuarios() {
  return html`<div><${Pessoas} /><${Equipes} /><${HorariosBackup} />${S.perfil?.nivel === 'administrador' ? html`<${QuadroModo} /><${Historico} />` : ''}</div>`;
}
