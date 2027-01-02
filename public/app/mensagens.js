/* Mensagens entre usuários, no alto do painel "Hoje" da Visão Geral: as novas como post-it e, abaixo, uma lista só de conversas (recebidas e
   enviadas juntas, a mais recente em cima), com a resposta escrita ali mesmo. Quem enviou vê "Lida" na linha da conversa. O número do menu
   e o da aba do navegador contam só o que falta ler (contas em mensagens-regras.js). */
import { html, useState, useEffect, useMemo, useRef, S, pessoasVisiveis, q, useDados, Janela, Campo, nomePessoa, nomeCompleto, nomeEquipe, quandoBR, comLinks, tituloDaAba, toast, msgErro, confirmar, tentar, Falha } from './base.js?v=054eff1e';
import { organizar } from './mensagens-regras.js?v=c569517b';

/* Cores do aviso que aparece na Visão Geral de quem recebe (as mesmas dos post-its). */
const CORES_MSG = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa', vermelho: '#fca5a5' };
/* Marca como lida: quem enviou é avisado e a mensagem continua na lista. */
const marcarLida = (...ms) => S.sb.from('mensagem_leituras').upsert(ms.map((m) => ({ mensagem_id: m.id, usuario_id: S.user.id })), { onConflict: 'mensagem_id,usuario_id', ignoreDuplicates: true })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });
/* Tira a conversa da própria lista (quem enviou continua vendo que foi lida; se chegar outra mensagem, ela volta com o histórico). */
const arquivar = (m) => S.sb.from('mensagem_leituras').upsert(m.historico.filter((x) => !x.minha).map((x) => ({ mensagem_id: x.id, usuario_id: S.user.id, arquivada: true })), { onConflict: 'mensagem_id,usuario_id' })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });

async function carregar() {
  const msgs = await q(S.sb.from('mensagens').select('*').order('criado_em', { ascending: false }).limit(1000));
  const leituras = await q(S.sb.from('mensagem_leituras').select('*').order('lida_em', { ascending: false }).limit(1000));
  return organizar(msgs, leituras, S.user?.id, S.perfil?.criado_em);
}

const ativos = () => pessoasVisiveis().filter((p) => p.ativo !== false && p.nivel && p.nivel !== 'pendente');
/* Quem deve receber a mensagem (para mostrar ao remetente quem já leu). */
function destinatarios(m) {
  if (m.destino === 'pessoa') return S.pessoas.filter((p) => p.id === m.para_pessoa);
  const lista = ativos().filter((p) => p.id !== m.remetente);
  return m.destino === 'equipe' ? lista.filter((p) => p.equipe_id === m.para_equipe) : lista;
}
const paraQuem = (m) => m.destino === 'todos' ? 'Todos' : m.destino === 'equipe' ? 'Equipe ' + nomeEquipe(m.para_equipe) : nomePessoa(m.para_pessoa);

const naoLidasDe = (dados) => dados?.novas.length || 0;

/* Número de mensagens novas ao lado de "Visão Geral", no menu. Fica sempre montado: também avisa na tela quem enviou, na hora em que alguém lê a mensagem. */
export function MensagensNumero() {
  const { dados } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
  useEffect(() => {
    const canal = S.sb.channel('vs-aviso-leitura-' + S.user.id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagem_leituras' }, async (evento) => {
      const leitura = evento.new;
      if (!leitura?.mensagem_id || leitura.usuario_id === S.user.id) return;
      const { data } = await S.sb.from('mensagens').select('id,remetente,assunto').eq('id', leitura.mensagem_id).eq('remetente', S.user.id).maybeSingle();
      if (data) toast(`${nomePessoa(leitura.usuario_id)} leu a sua mensagem${data.assunto ? ': ' + data.assunto : ''}.`);
    }).subscribe();
    return () => { S.sb.removeChannel(canal); };
  }, []);
  const n = naoLidasDe(dados);
  useEffect(() => { tituloDaAba({ novas: n }); }, [n]);
  useEffect(() => () => tituloDaAba({ novas: 0 }), []);
  return n ? html`<span class="vs-badge" title=${n === 1 ? '1 mensagem nova' : n + ' mensagens novas'}>${n > 99 ? '99+' : n}</span>` : null;
}

/* A conversa inteira, da mais antiga para a mais nova: as minhas à direita. */
function Historico({ itens, onApagar }) {
  const ref = useRef();
  useEffect(() => { const t = setTimeout(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }); return () => clearTimeout(t); }, [itens.length]); // mostra a mais nova, depois que a conversa abre
  return html`<div ref=${ref} class="vs-msg-hist" role="log" aria-label="Histórico da conversa">${itens.map((m) => html`<div key=${m.id} class=${'vs-msg-fala' + (m.minha ? ' minha' : '')}>
    <small><b>${m.minha ? 'Você' : nomePessoa(m.remetente)}</b>${m.destino === 'pessoa' ? '' : ' para ' + paraQuem(m).replace(/^./, (c) => c.toLowerCase())} · ${quandoBR(m.criado_em)}${m.minha && m.destino === 'pessoa' && m.leituras.length ? ' · ✓ lida' : ''}</small>
    ${m.assunto ? html`<b>${m.assunto}</b>` : ''}
    <div class="vs-msg-corpo">${comLinks(m.texto)}</div>
    ${m.minha && onApagar ? html`<button type="button" class="link-btn red" onClick=${() => onApagar(m)}>Apagar para todos</button>` : ''}
  </div>`)}</div>`;
}

/* Resposta escrita na própria conversa, sem assunto nem cor: já vai para a outra pessoa. O que foi escrito e não enviado continua ali se ela fechar ou trocar de aba. */
const rascunhos = new Map();
function Resposta({ m, foco, onEnviada, onCancelar }) {
  const chave = S.user.id + '|' + m.chave;
  const [texto, setTexto] = useState(rascunhos.get(chave) || ''), [enviando, setEnviando] = useState(false), campo = useRef(null);
  const escrever = (t) => { setTexto(t); if (t) rascunhos.set(chave, t); else rascunhos.delete(chave); };
  useEffect(() => { if (foco) campo.current?.focus(); }, []);
  const enviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (!texto.trim()) { campo.current?.focus(); return; }
    setEnviando(true);
    try {
      await q(S.sb.from('mensagens').insert({ destino: 'pessoa', para_pessoa: m.outro, para_equipe: null, assunto: '', texto: texto.trim(), responde_a: m.id }));
      const porLer = m.historico.filter((x) => !x.lida); // quem responde já leu
      if (porLer.length) await marcarLida(...porLer).catch(() => {});
      escrever(''); toast('Resposta enviada.'); await onEnviada();
    } catch (err) { toast(msgErro(err)); } finally { setEnviando(false); }
  };
  return html`<form class="vs-msg-resp" onSubmit=${enviar}>
    <textarea ref=${campo} rows="2" maxlength="5000" aria-label=${'Resposta para ' + nomePessoa(m.outro)} placeholder=${'Escreva para ' + nomePessoa(m.outro) + '…'} value=${texto} onInput=${(e) => escrever(e.target.value)}
      onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) enviar(e); }}></textarea>
    <div><button type="submit" class="primary" disabled=${enviando}>${enviando ? 'Enviando…' : 'Enviar'}</button>${onCancelar ? html`<button type="button" onClick=${onCancelar}>Cancelar</button>` : ''}</div>
  </form>`;
}

/* Tudo de mensagens, no alto do painel "Hoje". A mensagem nova é um post-it aberto, na cor de quem enviou, com "Marcar como lida" nele mesmo;
   o resto é uma linha por conversa, com a última fala, que abre ao clicar. */
const POR_VEZ = 5;
export function Mensagens() {
  const { dados, erro, recarregar } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
  const [nova, setNova] = useState(false), [aberta, setAberta] = useState(null), [respondendo, setRespondendo] = useState(null), [marcando, setMarcando] = useState(''), [mostrar, setMostrar] = useState(POR_VEZ);
  const novas = dados?.novas || [], conversas = dados?.conversas || [];

  const ver = async (m) => { setMarcando(m.id); try { await marcarLida(m); await recarregar(); } catch (e) { toast(msgErro(e)); } finally { setMarcando(''); } };
  const tirar = (m) => tentar(async () => { await arquivar(m); recarregar(); }, 'A conversa saiu da sua lista.').catch(() => {});
  const apagar = async (m) => {
    if (!(await confirmar('Apagar esta mensagem para todos que receberam?', { ok: 'Apagar', danger: true }))) return;
    tentar(async () => { await q(S.sb.from('mensagens').delete().eq('id', m.id)); recarregar(); }, 'Mensagem apagada.').catch(() => {});
  };
  const grupo = (m) => (m.destino !== 'pessoa' ? ' para ' + (m.destino === 'todos' ? 'todos' : 'a equipe ' + nomeEquipe(m.para_equipe)) : '');

  return html`<section class="vs-msg-painel" aria-label="Mensagens">
    <div class="vs-msg-painel-cab"><h3>Mensagens</h3><button type="button" class="primary" onClick=${() => setNova(true)}>+ Nova</button></div>
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : !dados ? html`<p class="muted">Carregando mensagens…</p>`
      : !novas.length && !conversas.length ? html`<p class="muted">Nenhuma mensagem ainda. Use “+ Nova” para escrever a uma pessoa, a uma equipe ou a todos.</p>` : ''}
    ${novas.length || conversas.length ? html`<div class="vs-msg-lista">
      ${novas.map((m) => html`<article key=${m.id} class="vs-msg-nova" style=${'--pc:' + (CORES_MSG[m.cor] || CORES_MSG.amarelo)}>
        <span class="vs-msg-de"><b>${nomePessoa(m.remetente)}</b>${grupo(m)} · ${quandoBR(m.criado_em)}</span>
        ${m.assunto ? html`<b class="vs-msg-assunto">${m.assunto}</b>` : ''}
        <div class="vs-msg-corpo">${comLinks(m.texto)}</div>
        ${m.historico.length > 1 ? html`<details class="vs-msg-antes"><summary>Ver a conversa (${m.historico.length} mensagens)</summary><${Historico} itens=${m.historico} /></details>` : ''}
        ${respondendo === m.id ? html`<${Resposta} m=${m} foco onCancelar=${() => setRespondendo(null)} onEnviada=${async () => { setRespondendo(null); await recarregar(); }} />`
          : html`<div class="vs-msg-pe"><button type="button" class="vs-msg-vista" disabled=${marcando === m.id} title=${nomePessoa(m.remetente) + ' vê que você leu'} onClick=${() => ver(m)}><i aria-hidden="true"></i>Marcar como lida</button>
          <button type="button" class="vs-msg-vista" onClick=${() => setRespondendo(m.id)}>Responder</button></div>`}
      </article>`)}
      ${conversas.slice(0, mostrar).map((m) => {
        const dest = m.minha ? destinatarios(m) : [], leram = new Set(m.leituras.map((l) => l.usuario_id)), sim = aberta === m.chave;
        const assunto = m.historico.find((x) => x.assunto)?.assunto || '';
        const situacao = !m.minha ? '' : m.destino === 'pessoa' ? (leram.size ? 'Lida' : 'Enviada') : `${dest.filter((p) => leram.has(p.id)).length} de ${dest.length} leram`;
        return html`<article key=${m.chave} class=${'vs-msg-linha' + (sim ? ' aberta' : '')}>
          <button type="button" class="vs-msg-abre" aria-expanded=${sim} onClick=${() => setAberta(sim ? null : m.chave)}>
            <span><span class="vs-msg-quem"><b>${m.outro ? nomePessoa(m.outro) : m.destino === 'todos' ? 'Todos' : 'Equipe ' + nomeEquipe(m.para_equipe)}</b>${assunto ? ' ' + assunto : ''}</span><small>${quandoBR(m.criado_em)}</small></span>
            <span><span class="vs-msg-resumo">${m.minha ? 'Você: ' : ''}${m.texto.slice(0, 120)}</span>
              ${situacao ? html`<small class=${leram.size ? 'vs-msg-ok' : ''}>${situacao}</small>` : ''}</span>
          </button>
          ${sim ? html`<div class="vs-msg-dentro">
            <${Historico} itens=${m.historico} onApagar=${apagar} />
            ${m.minha && m.destino !== 'pessoa' ? html`<small class="muted">${dest.map((p) => (leram.has(p.id) ? '✓ ' : '') + nomePessoa(p.id)).join(', ')}</small>` : ''}
            ${m.outro ? html`<${Resposta} key=${m.chave} m=${m} onEnviada=${recarregar} />` : ''}
            ${m.historico.some((x) => !x.minha) ? html`<div class="vs-msg-pe"><button type="button" class="link-btn" onClick=${() => tirar(m)}>Tirar da lista</button></div>` : ''}
          </div>` : ''}
        </article>`;
      })}
      ${conversas.length > mostrar ? html`<button type="button" class="link-btn vs-msg-mais" onClick=${() => setMostrar(mostrar + 10)}>Mostrar mais conversas (${conversas.length - mostrar})</button>` : ''}
    </div>` : ''}
    ${nova ? html`<${NovaMensagem} onFechar=${() => setNova(false)} onEnviada=${() => { setNova(false); recarregar(); }} />` : ''}
  </section>`;
}

/* Mensagem nova: para uma pessoa, uma equipe ou todos, com assunto e cor. */
function NovaMensagem({ onFechar, onEnviada }) {
  const [destino, setDestino] = useState('pessoa');
  const [pessoaId, setPessoaId] = useState(''), [equipeId, setEquipeId] = useState(S.perfil?.equipe_id || S.equipes[0]?.id || '');
  const [assunto, setAssunto] = useState(''), [texto, setTexto] = useState(''), [enviando, setEnviando] = useState(false), [cor, setCor] = useState('amarelo');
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
