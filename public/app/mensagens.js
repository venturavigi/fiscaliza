/* Mensagens entre usuários, todas num lugar só: na Visão Geral, abaixo da previsão do tempo (recebidas, enviadas e nova mensagem para uma
   pessoa, uma equipe ou todos). O menu mostra o número de novas. Não é conversa: para responder, envia outra mensagem. */
import { html, useState, useEffect, useMemo, S, pessoasVisiveis, q, useDados, Janela, Campo, nomePessoa, nomeCompleto, nomeEquipe, quandoBR, toast, msgErro, confirmar, tentar } from './base.js?v=9';

/* Cores do aviso que aparece na Visão Geral de quem recebe (as mesmas dos post-its). */
const CORES_MSG = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa', vermelho: '#fca5a5' };
/* Marca como vista: quem enviou é avisado e a mensagem continua na lista. */
const marcarLida = (m) => S.sb.from('mensagem_leituras').upsert({ mensagem_id: m.id, usuario_id: S.user.id }, { onConflict: 'mensagem_id,usuario_id', ignoreDuplicates: true })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });
/* Tira da própria lista (quem enviou continua vendo que foi vista). */
const arquivar = (m) => S.sb.from('mensagem_leituras').upsert({ mensagem_id: m.id, usuario_id: S.user.id, arquivada: true }, { onConflict: 'mensagem_id,usuario_id' })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });

async function carregar() {
  const uid = S.user?.id;
  const msgs = await q(S.sb.from('mensagens').select('*').order('criado_em', { ascending: false }).limit(300));
  const lei = await q(S.sb.from('mensagem_leituras').select('*').limit(5000));
  const minhas = new Map(), porMsg = new Map();
  for (const l of lei || []) {
    if (l.usuario_id === uid) minhas.set(l.mensagem_id, l);
    if (!porMsg.has(l.mensagem_id)) porMsg.set(l.mensagem_id, []);
    porMsg.get(l.mensagem_id).push(l);
  }
  const recebidas = [], enviadas = [];
  for (const m of msgs || []) {
    if (m.remetente === uid) enviadas.push({ ...m, leituras: porMsg.get(m.id) || [] });
    else { const l = minhas.get(m.id); if (!l?.arquivada) recebidas.push({ ...m, lida: !!l }); }
  }
  return { recebidas, enviadas };
}

const ativos = () => pessoasVisiveis().filter((p) => p.ativo !== false && p.nivel && p.nivel !== 'pendente');
/* Quem deve receber a mensagem (para mostrar ao remetente quem já leu). */
function destinatarios(m) {
  if (m.destino === 'pessoa') return S.pessoas.filter((p) => p.id === m.para_pessoa);
  const lista = ativos().filter((p) => p.id !== m.remetente);
  return m.destino === 'equipe' ? lista.filter((p) => p.equipe_id === m.para_equipe) : lista;
}
const paraQuem = (m) => m.destino === 'todos' ? 'Todos' : m.destino === 'equipe' ? 'Equipe ' + nomeEquipe(m.para_equipe) : nomePessoa(m.para_pessoa);

const naoLidasDe = (dados) => (dados ? dados.recebidas.filter((m) => !m.lida).length : 0);

/* Número de mensagens novas ao lado de "Visão Geral", no menu. Fica sempre montado: também avisa na tela quem enviou, na hora em que alguém vê a mensagem. */
export function MensagensNumero() {
  const { dados } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
  useEffect(() => {
    const canal = S.sb.channel('vs-aviso-leitura-' + S.user.id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagem_leituras' }, async (evento) => {
      const leitura = evento.new;
      if (!leitura?.mensagem_id || leitura.usuario_id === S.user.id) return;
      const { data } = await S.sb.from('mensagens').select('id,remetente,assunto').eq('id', leitura.mensagem_id).eq('remetente', S.user.id).maybeSingle();
      if (data) toast(`${nomePessoa(leitura.usuario_id)} viu a sua mensagem${data.assunto ? ': ' + data.assunto : ''}.`);
    }).subscribe();
    return () => { S.sb.removeChannel(canal); };
  }, []);
  const n = naoLidasDe(dados);
  return n ? html`<span class="vs-badge" title=${n === 1 ? '1 mensagem nova' : n + ' mensagens novas'}>${n > 99 ? '99+' : n}</span>` : null;
}

/* Tudo de mensagens, na Visão Geral, abaixo da previsão do tempo. A mensagem nova é um post-it aberto, na cor de quem enviou, com a caixa
   "Marcar como vista" nela mesma: um clique e quem enviou é avisado. As já vistas viram uma linha, que abre ao clicar. */
export function Mensagens() {
  const { dados, erro, recarregar } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
  const [aba, setAba] = useState('recebidas'), [nova, setNova] = useState(null), [aberta, setAberta] = useState(null), [marcando, setMarcando] = useState('');
  const recebidas = aba === 'recebidas', n = naoLidasDe(dados);
  const novas = recebidas && dados ? dados.recebidas.filter((m) => !m.lida) : [];
  const lista = !dados ? [] : recebidas ? dados.recebidas.filter((m) => m.lida) : dados.enviadas;

  const ver = async (m) => { setMarcando(m.id); try { await marcarLida(m); await recarregar(); } catch (e) { toast(msgErro(e)); } finally { setMarcando(''); } };
  const tirar = (m) => tentar(async () => { await arquivar(m); recarregar(); }, 'A mensagem saiu da sua lista.').catch(() => {});
  const apagar = async (m) => {
    if (!(await confirmar('Apagar esta mensagem para todos que receberam?', { ok: 'Apagar', danger: true }))) return;
    tentar(async () => { await q(S.sb.from('mensagens').delete().eq('id', m.id)); recarregar(); }, 'Mensagem apagada.').catch(() => {});
  };
  const responder = (m) => setNova({ destino: 'pessoa', para_pessoa: m.remetente, assunto: m.assunto ? 'Re: ' + m.assunto.replace(/^re:\s*/i, '') : '' });
  const grupo = (m) => (m.destino !== 'pessoa' ? ' para ' + (m.destino === 'todos' ? 'todos' : 'a equipe ' + nomeEquipe(m.para_equipe)) : '');
  const trocarAba = (a) => { setAba(a); setAberta(null); };

  return html`<section class="vs-msg-painel" aria-label="Mensagens">
    <div class="vs-msg-painel-cab"><h3>Mensagens</h3>
      <div class="vs-modo" role="group">
        <button type="button" class=${recebidas ? 'ativo' : ''} aria-pressed=${recebidas} onClick=${() => trocarAba('recebidas')}>Recebidas${n ? ` (${n})` : ''}</button>
        <button type="button" class=${recebidas ? '' : 'ativo'} aria-pressed=${!recebidas} onClick=${() => trocarAba('enviadas')}>Enviadas</button></div>
      <button type="button" class="primary" onClick=${() => setNova({})}>+ Nova</button></div>
    ${erro ? html`<p class="red">${erro}</p>` : !dados ? html`<p class="muted">Carregando mensagens…</p>`
      : !novas.length && !lista.length ? html`<p class="muted">${recebidas ? 'Nenhuma mensagem recebida.' : 'Você ainda não enviou mensagens.'}</p>` : ''}
    ${novas.length || lista.length ? html`<div class="vs-msg-lista">
      ${novas.map((m) => html`<article key=${m.id} class="vs-msg-nova" style=${'--pc:' + (CORES_MSG[m.cor] || CORES_MSG.amarelo)}>
        <span class="vs-msg-de"><b>${nomePessoa(m.remetente)}</b>${grupo(m)} · ${quandoBR(m.criado_em)}</span>
        ${m.assunto ? html`<b class="vs-msg-assunto">${m.assunto}</b>` : ''}
        <div class="vs-msg-corpo">${m.texto}</div>
        <div class="vs-msg-pe"><button type="button" class="vs-msg-vista" disabled=${marcando === m.id} title=${'Um clique avisa ' + nomePessoa(m.remetente) + ' que você viu'} onClick=${() => ver(m)}><i aria-hidden="true"></i>Marcar como vista</button>
          <button type="button" class="link-btn" onClick=${() => responder(m)}>Responder</button></div>
      </article>`)}
      ${lista.map((m) => {
        const dest = recebidas ? [] : destinatarios(m), leram = new Set((m.leituras || []).map((l) => l.usuario_id)), sim = aberta === m.id;
        return html`<article key=${m.id} class=${'vs-msg-linha' + (sim ? ' aberta' : '')}>
          <button type="button" class="vs-msg-abre" aria-expanded=${sim} onClick=${() => setAberta(sim ? null : m.id)}>
            <span><b>${recebidas ? nomePessoa(m.remetente) : 'Para ' + paraQuem(m)}</b><small>${quandoBR(m.criado_em)}</small></span>
            <span><span class="vs-msg-resumo">${m.assunto || m.texto.slice(0, 90)}</span>
              ${recebidas ? '' : html`<small class=${leram.size ? 'vs-msg-ok' : ''}>${m.destino === 'pessoa' ? (leram.size ? '✓ vista' : 'não vista') : `${dest.filter((p) => leram.has(p.id)).length} de ${dest.length} viram`}</small>`}</span>
          </button>
          ${sim ? html`<div class="vs-msg-dentro">
            <div class="vs-msg-corpo">${m.texto}</div>
            ${!recebidas && m.destino !== 'pessoa' ? html`<small class="muted">${dest.length ? dest.map((p) => (leram.has(p.id) ? '✓ ' : '') + nomePessoa(p.id)).join(', ') : ''}</small>` : ''}
            <div class="vs-msg-pe">${recebidas ? html`<button type="button" class="link-btn" onClick=${() => responder(m)}>Responder</button><button type="button" class="link-btn" onClick=${() => tirar(m)}>Tirar da lista</button>`
              : html`<button type="button" class="link-btn red" onClick=${() => apagar(m)}>Apagar para todos</button>`}</div>
          </div>` : ''}
        </article>`;
      })}
    </div>` : ''}
    ${nova ? html`<${NovaMensagem} inicial=${nova} onFechar=${() => setNova(null)} onEnviada=${() => { setNova(null); trocarAba('enviadas'); recarregar(); }} />` : ''}
  </section>`;
}

function NovaMensagem({ inicial, onFechar, onEnviada }) {
  const [destino, setDestino] = useState(inicial.destino || 'pessoa');
  const [pessoaId, setPessoaId] = useState(inicial.para_pessoa || ''), [equipeId, setEquipeId] = useState(S.perfil?.equipe_id || S.equipes[0]?.id || '');
  const [assunto, setAssunto] = useState(inicial.assunto || ''), [texto, setTexto] = useState(''), [enviando, setEnviando] = useState(false), [cor, setCor] = useState('amarelo');
  const pessoas = useMemo(() => ativos().filter((p) => p.id !== S.user?.id).sort((a, b) => nomeCompleto(a.id).localeCompare(nomeCompleto(b.id), 'pt-BR')), []);
  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return toast('Escreva a mensagem.');
    if (destino === 'pessoa' && !pessoaId) return toast('Escolha a pessoa.');
    if (destino === 'equipe' && !equipeId) return toast('Escolha a equipe.');
    setEnviando(true);
    try {
      await q(S.sb.from('mensagens').insert({ destino, para_pessoa: destino === 'pessoa' ? pessoaId : null, para_equipe: destino === 'equipe' ? equipeId : null, assunto: assunto.trim(), texto: texto.trim(), cor }));
      toast('Mensagem enviada.'); onEnviada();
    } catch (err) { toast(msgErro(err)); } finally { setEnviando(false); }
  };
  return html`<${Janela} titulo="Nova mensagem" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${enviar}>
      <div class="vs-campo"><span>Para</span>
        <div class="vs-botoes-eq" role="radiogroup">
          ${[['pessoa', 'Uma pessoa'], ['equipe', 'Uma equipe'], ['todos', 'Todos']].map(([v, n]) => html`<button type="button" role="radio" aria-checked=${destino === v} class=${destino === v ? 'ativo' : ''} onClick=${() => setDestino(v)}>${n}</button>`)}
        </div></div>
      ${destino === 'pessoa' ? html`<${Campo} rotulo="Pessoa"><select value=${pessoaId} onChange=${(e) => setPessoaId(e.target.value)}>
          <option value="">Escolha…</option>${pessoas.map((p) => html`<option value=${p.id}>${nomeCompleto(p.id)}${p.equipe_id ? ' · ' + nomeEquipe(p.equipe_id) : ''}</option>`)}</select></${Campo}>` : ''}
      ${destino === 'equipe' ? html`<${Campo} rotulo="Equipe"><select value=${equipeId} onChange=${(e) => setEquipeId(e.target.value)}>
          ${S.equipes.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select></${Campo}>` : ''}
      ${destino === 'todos' ? html`<p class="muted">Vai para todas as pessoas do app.</p>` : ''}
      <${Campo} rotulo="Assunto (opcional)"><input value=${assunto} maxlength="150" onInput=${(e) => setAssunto(e.target.value)} /></${Campo}>
      <${Campo} rotulo="Mensagem"><textarea rows="6" maxlength="5000" value=${texto} onInput=${(e) => setTexto(e.target.value)} required style=${'background:' + CORES_MSG[cor] + ';color:#1f2937'}></textarea></${Campo}>
      <div class="vs-campo"><span>Cor do aviso na Visão Geral de quem recebe</span><div class="vs-cores">
        ${Object.entries(CORES_MSG).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor-msg" checked=${cor === k} onChange=${() => setCor(k)} /></label>`)}
      </div></div>
      <div class="vs-linha"><button type="submit" class="primary" disabled=${enviando}>${enviando ? 'Enviando…' : 'Enviar'}</button><button type="button" onClick=${onFechar}>Cancelar</button></div>
    </form>
  </${Janela}>`;
}
