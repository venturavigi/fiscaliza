/* Mensagens entre usuários: envelope no topo com o número de não lidas, caixa de recebidas e enviadas e nova mensagem
   (para uma pessoa, uma equipe ou todos). Não é conversa: para responder, envia outra mensagem. */
import { html, useState, useEffect, useMemo, S, pessoasVisiveis, q, useDados, Janela, Campo, nomePessoa, nomeCompleto, nomeEquipe, quandoBR, toast, msgErro, confirmar, tentar } from './base.js?v=8';

const ENVELOPE = 'M3 6h18v12H3zM3 7l9 7 9-7';
/* Cores do aviso que aparece na Visão Geral de quem recebe (as mesmas dos post-its). */
export const CORES_MSG = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa', vermelho: '#fca5a5' };
/* Confirma a leitura: quem enviou é avisado e a mensagem continua na caixa, como lida. */
export const marcarLida = (m) => S.sb.from('mensagem_leituras').upsert({ mensagem_id: m.id, usuario_id: S.user.id }, { onConflict: 'mensagem_id,usuario_id', ignoreDuplicates: true })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });
/* Tira da própria caixa (quem enviou continua vendo que foi lida). */
const arquivar = (m) => S.sb.from('mensagem_leituras').upsert({ mensagem_id: m.id, usuario_id: S.user.id, arquivada: true }, { onConflict: 'mensagem_id,usuario_id' })
  .then(({ error }) => { if (error) throw error; dispatchEvent(new Event('vs-mudou')); });

export async function carregar() {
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

/* Botão do topo. */
export function Envelope() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => { const f = () => setAberto(true); addEventListener('vs-abrir-mensagens', f); return () => removeEventListener('vs-abrir-mensagens', f); }, []);
  useEffect(() => {
    const canal = S.sb.channel('vs-aviso-leitura-' + S.user.id).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagem_leituras' }, async (evento) => {
      const leitura = evento.new;
      if (!leitura?.mensagem_id || leitura.usuario_id === S.user.id) return;
      const { data } = await S.sb.from('mensagens').select('id,remetente,assunto').eq('id', leitura.mensagem_id).eq('remetente', S.user.id).maybeSingle();
      if (!data) return;
      toast(`${nomePessoa(leitura.usuario_id)} confirmou a leitura${data.assunto ? ': ' + data.assunto : ' da sua mensagem'}.`);
      dispatchEvent(new Event('vs-mudou'));
    }).subscribe();
    return () => { S.sb.removeChannel(canal); };
  }, []);
  const { dados, erro, recarregar } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
  const naoLidas = dados ? dados.recebidas.filter((m) => !m.lida).length : 0;
  const titulo = naoLidas ? `Mensagens: ${naoLidas} não lida(s)` : 'Mensagens';
  return html`<span class="vs-env">
    <button type="button" class="vs-env-btn" aria-label=${titulo} title=${titulo} onClick=${() => setAberto(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${ENVELOPE} /></svg>
      ${naoLidas ? html`<span class="vs-env-num">${naoLidas > 99 ? '99+' : naoLidas}</span>` : ''}
    </button>
    ${aberto ? html`<${Caixa} dados=${dados} erro=${erro} recarregar=${recarregar} onFechar=${() => setAberto(false)} />` : ''}
  </span>`;
}

function Caixa({ dados, erro, recarregar, onFechar }) {
  const [aba, setAba] = useState('recebidas'), [nova, setNova] = useState(null), [aberta, setAberta] = useState(null);
  const semTabela = /mensage/i.test(erro) && /exist|schema|relation/i.test(erro);
  const lista = dados ? dados[aba] : [];
  const naoLidas = dados ? dados.recebidas.filter((m) => !m.lida).length : 0;

  const abrir = async (m) => {
    setAberta(aberta === m.id ? null : m.id);
  };
  const confirmarLida = (m) => tentar(async () => { await marcarLida(m); recarregar(); }, 'Leitura confirmada.').catch(() => {});
  const tirar = (m) => tentar(async () => { await arquivar(m); recarregar(); }, 'A mensagem saiu da sua caixa.').catch(() => {});
  const apagar = async (m) => {
    if (!(await confirmar('Apagar esta mensagem para todos que receberam?', { ok: 'Apagar', danger: true }))) return;
    tentar(async () => { await q(S.sb.from('mensagens').delete().eq('id', m.id)); recarregar(); }, 'Mensagem apagada.').catch(() => {});
  };

  return html`<${Janela} titulo="Mensagens" larga onFechar=${onFechar}>
    <div class="vs-env-barra">
      <div class="vs-botoes-eq" role="group">
        <button type="button" class=${aba === 'recebidas' ? 'ativo' : ''} onClick=${() => { setAba('recebidas'); setAberta(null); }}>Recebidas${naoLidas ? ` (${naoLidas} nova${naoLidas > 1 ? 's' : ''})` : ''}</button>
        <button type="button" class=${aba === 'enviadas' ? 'ativo' : ''} onClick=${() => { setAba('enviadas'); setAberta(null); }}>Enviadas</button>
      </div>
      <button type="button" class="primary" disabled=${semTabela} onClick=${() => setNova({})}>+ Nova mensagem</button>
    </div>
    ${semTabela ? html`<p class="vs-erro">As mensagens ainda não foram ligadas no banco: rode o arquivo supabase/mensagens.sql no SQL Editor do Supabase.</p>`
      : erro ? html`<p class="vs-erro">${erro}</p>` : ''}
    ${!dados && !erro ? html`<p class="muted">Carregando…</p>` : ''}
    ${dados && !lista.length ? html`<p class="muted">${aba === 'recebidas' ? 'Nenhuma mensagem recebida.' : 'Você ainda não enviou mensagens.'}</p>` : ''}
    <ul class="vs-env-lista">
      ${lista.map((m) => {
        const dest = aba === 'enviadas' ? destinatarios(m) : [];
        const leram = aba === 'enviadas' ? new Set(m.leituras.map((l) => l.usuario_id)) : null;
        return html`<li class=${'vs-env-item' + (aba === 'recebidas' && !m.lida ? ' nova' : '') + (aberta === m.id ? ' aberta' : '')}>
          <button type="button" class="vs-env-cab" aria-expanded=${aberta === m.id} onClick=${() => abrir(m)}>
            <span class="vs-env-de">${aba === 'recebidas' ? nomePessoa(m.remetente) : 'Para: ' + paraQuem(m)}</span>
            <span class="vs-env-assunto">${m.assunto || m.texto.slice(0, 80)}</span>
            <span class="muted vs-env-quando">${aba === 'recebidas' && m.destino !== 'pessoa' ? paraQuem(m) + ' · ' : ''}${quandoBR(m.criado_em)}</span>
            ${aba === 'enviadas' ? html`<span class="vs-env-leram">${m.destino === 'pessoa' ? (leram.size ? '✓ lida' : 'não lida') : `${dest.filter((p) => leram.has(p.id)).length} de ${dest.length} leram`}</span>` : ''}
          </button>
          ${aberta === m.id ? html`<div class="vs-env-corpo">
            <p class="muted">De <b>${nomePessoa(m.remetente)}</b> para <b>${paraQuem(m)}</b>, ${quandoBR(m.criado_em)}</p>
            ${m.assunto ? html`<h4>${m.assunto}</h4>` : ''}
            <div class="vs-env-texto">${m.texto}</div>
            ${aba === 'enviadas' ? html`<div class="vs-env-lidas">
              <b>Já leram:</b> ${m.leituras.length ? m.leituras.map((l) => html`<span class="vs-rh-chip" title=${quandoBR(l.lida_em)}>${nomePessoa(l.usuario_id)}</span>`) : html`<span class="muted">ninguém ainda</span>`}
              ${m.destino !== 'pessoa' && dest.some((p) => !leram.has(p.id)) ? html`<br /><b>Ainda não leram:</b> ${dest.filter((p) => !leram.has(p.id)).map((p) => html`<span class="vs-rh-chip apagado">${nomePessoa(p.id)}</span>`)}` : ''}
            </div>` : ''}
            <div class="vs-linha">
              ${aba === 'recebidas' ? html`
                <button type="button" onClick=${() => setNova({ destino: 'pessoa', para_pessoa: m.remetente, assunto: m.assunto ? 'Re: ' + m.assunto.replace(/^re:\s*/i, '') : '' })}>Enviar mensagem a ${nomePessoa(m.remetente)}</button>
                ${m.lida ? html`<button type="button" class="link-btn" onClick=${() => tirar(m)}>Tirar da minha caixa</button>`
                  : html`<button type="button" class="primary" onClick=${() => confirmarLida(m)}>Confirmar que li</button>`}`
              : html`<button type="button" class="danger" onClick=${() => apagar(m)}>Apagar para todos</button>`}
            </div>
          </div>` : ''}
        </li>`;
      })}
    </ul>
    ${nova ? html`<${NovaMensagem} inicial=${nova} onFechar=${() => setNova(null)} onEnviada=${() => { setNova(null); setAba('enviadas'); recarregar(); }} />` : ''}
  </${Janela}>`;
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
