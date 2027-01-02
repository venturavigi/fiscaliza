/* Mensagens entre usuários, no alto do painel "Hoje" da Visão Geral: as novas como post-it e, abaixo, uma lista só de conversas (recebidas e
   enviadas juntas, a mais recente em cima), com a resposta escrita ali mesmo. Quem enviou vê "Lida" na linha da conversa. O número do menu
   e o da aba do navegador contam só o que falta ler (contas em mensagens-regras.js). */
import { html, useState, useEffect, useMemo, useRef, S, pessoasVisiveis, q, useDados, Janela, Campo, nomePessoa, nomeCompleto, nomeEquipe, quandoBR, comLinks, tituloDaAba, toast, msgErro, confirmar, tentar, Falha, useSalvar, BotaoSalvar } from './base.js?v=8e0cd57f';
import { Icone } from './icones.js?v=43575855';
import { piscar, pararDePiscar, foraDaAba, compasso } from './aba-piscando.js?v=960bb23c';
import { organizar, resumoDe } from './mensagens-regras.js?v=0527b130';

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
  const { dados, recarregar } = useDados(carregar, ['mensagens', 'mensagem_leituras']);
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
  useEffect(() => () => { pararDePiscar(); tituloDaAba({ novas: 0 }); }, []);
  // Chegou mensagem com a pessoa em outra aba ou programa: a aba pisca na cor dela. As que já estavam ali ao abrir o app não contam.
  const vistas = useRef(null);
  useEffect(() => {
    if (!dados) return;
    const chegou = vistas.current && dados.novas.find((m) => !vistas.current.has(m.id));
    vistas.current = new Set([...(vistas.current || []), ...dados.novas.map((m) => m.id)]);
    if (!dados.novas.length) pararDePiscar(); // lida em outro aparelho
    else if (chegou && foraDaAba()) piscar({ cor: chegou.cor, titulo: 'Mensagem de ' + nomePessoa(chegou.remetente) });
  }, [dados]);
  // Aba escondida há muito tempo pode perder o aviso na hora: uma vez por minuto, pergunta só qual é a última mensagem.
  useEffect(() => {
    let ultima = null;
    return compasso(async () => {
      if (document.visibilityState !== 'hidden') { ultima = null; return; }
      const { data, error } = await S.sb.from('mensagens').select('id').order('criado_em', { ascending: false }).limit(1);
      if (error) return;
      const id = data?.[0]?.id || ''; if (ultima !== null ? id !== ultima : id && !vistas.current?.has(id)) recarregar(); ultima = id;
    }, 60000);
  }, []);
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

/* Resposta escrita na própria conversa, sem assunto nem cor: já vai para a outra pessoa (ou, no aviso que eu mandei, para a mesma equipe ou para todos). O que foi escrito e não enviado continua ali se ela fechar ou trocar de aba. */
const rascunhos = new Map();
function Resposta({ m, foco, onEnviada, onCancelar }) {
  const chave = S.user.id + '|' + m.chave;
  const nome = m.outro ? nomePessoa(m.outro) : m.destino === 'todos' ? 'todos' : 'a equipe ' + nomeEquipe(m.para_equipe);
  const [texto, setTexto] = useState(rascunhos.get(chave) || ''), [enviando, setEnviando] = useState(false), campo = useRef(null);
  const escrever = (t) => { setTexto(t); if (t) rascunhos.set(chave, t); else rascunhos.delete(chave); };
  useEffect(() => { if (foco) campo.current?.focus(); }, []);
  const enviar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (!texto.trim()) { campo.current?.focus(); return; }
    setEnviando(true);
    try {
      await q(S.sb.from('mensagens').insert({ destino: m.outro ? 'pessoa' : m.destino, para_pessoa: m.outro, para_equipe: m.outro ? null : m.para_equipe, assunto: '', texto: texto.trim(), responde_a: m.id }));
      const porLer = m.historico.filter((x) => !x.lida); // quem responde já leu
      if (porLer.length) await marcarLida(...porLer).catch(() => {});
      escrever(''); toast('Resposta enviada.'); await onEnviada();
    } catch (err) { toast(msgErro(err)); } finally { setEnviando(false); }
  };
  return html`<form class="vs-msg-resp" onSubmit=${enviar}>
    <textarea ref=${campo} rows="3" maxlength="5000" aria-label=${'Resposta para ' + nome} placeholder=${'Escreva para ' + nome + '…'} value=${texto} onInput=${(e) => escrever(e.target.value)}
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
        <div class="vs-msg-corpo" title="Clique para responder" onClick=${(e) => { if (!e.target.closest('a') && !String(getSelection())) setRespondendo(m.id); }}>${comLinks(m.texto)}</div>
        ${m.historico.length > 1 ? html`<details class="vs-msg-antes" onToggle=${(e) => { if (e.currentTarget.open) setRespondendo(m.id); }}><summary>Ver a conversa (${m.historico.length} mensagens)</summary><${Historico} itens=${m.historico} /></details>` : ''}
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
            <span><span class="vs-msg-resumo">${m.minha ? 'Você: ' : ''}${resumoDe(m.texto)}</span>
              ${situacao ? html`<small class=${leram.size ? 'vs-msg-ok' : ''}>${situacao}</small>` : ''}</span>
          </button>
          ${sim ? html`<div class="vs-msg-dentro">
            <${Historico} itens=${m.historico} onApagar=${apagar} />
            ${m.minha && m.destino !== 'pessoa' ? html`<small class="muted">${dest.map((p) => (leram.has(p.id) ? '✓ ' : '') + nomePessoa(p.id)).join(', ')}</small>` : ''}
            <${Resposta} key=${m.chave} m=${m} foco onEnviada=${recarregar} />
            ${m.historico.some((x) => !x.minha) ? html`<div class="vs-msg-pe"><button type="button" class="link-btn" onClick=${() => tirar(m)}>Tirar da lista</button></div>` : ''}
          </div>` : ''}
        </article>`;
      })}
      ${conversas.length > mostrar ? html`<button type="button" class="link-btn vs-msg-mais" onClick=${() => setMostrar(mostrar + 10)}>Mostrar mais conversas (${conversas.length - mostrar})</button>` : ''}
    </div>` : ''}
    ${nova ? html`<${NovaMensagem} onFechar=${() => setNova(false)} onEnviada=${() => { setNova(false); recarregar(); }} />` : ''}
  </section>`;
}

/* "Para": um campo só. Uma ou mais pessoas, uma equipe ou todos, cada escolha vira uma etiqueta. para = { tipo: 'pessoas', ids } | { tipo: 'equipe', id } | { tipo: 'todos' }. */
const limpar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function CampoPara({ para, onTroca }) {
  const [txt, setTxt] = useState(''), [aberto, setAberto] = useState(false), [sel, setSel] = useState(0), campo = useRef(null);
  const pessoas = useMemo(() => ativos().filter((p) => p.id !== S.user?.id).sort((a, b) => nomeCompleto(a.id).localeCompare(nomeCompleto(b.id), 'pt-BR')), []);
  const ids = para.tipo === 'pessoas' ? para.ids : [], t = limpar(txt.trim()), casa = (...xs) => !t || xs.some((x) => limpar(x).includes(t));
  const opcoes = [
    ...pessoas.filter((p) => !ids.includes(p.id) && casa(nomeCompleto(p.id), nomeEquipe(p.equipe_id))).map((p) => ({ k: p.id, nome: nomeCompleto(p.id), nota: p.equipe_id ? nomeEquipe(p.equipe_id) : '', v: { tipo: 'pessoas', ids: [...ids, p.id] } })),
    ...(ids.length ? [] : [...S.equipes.filter((e) => casa('Equipe ' + e.nome)).map((e) => ({ k: e.id, nome: 'Equipe ' + e.nome, nota: 'todos da equipe', v: { tipo: 'equipe', id: e.id } })), ...(casa('Todos') ? [{ k: 'todos', nome: 'Todos', nota: 'todas as pessoas do app', v: { tipo: 'todos' } }] : [])]),
  ];
  const escolher = (o) => { onTroca(o.v); setTxt(''); setSel(0); setAberto(false); campo.current?.focus(); };
  const etiquetas = para.tipo === 'todos' ? [['todos', 'Todos']] : para.tipo === 'equipe' ? [[para.id, 'Equipe ' + nomeEquipe(para.id)]] : ids.map((id) => [id, nomeCompleto(id)]);
  const tirar = (id) => { onTroca({ tipo: 'pessoas', ids: ids.filter((x) => x !== id) }); campo.current?.focus(); };
  const geral = para.tipo !== 'pessoas', mostra = aberto && !geral;
  const tecla = (e) => {
    if (e.key === 'Backspace' && !txt && etiquetas.length) { e.preventDefault(); tirar(etiquetas.at(-1)[0]); return; }
    if (e.key === 'Escape' && mostra) { e.preventDefault(); e.stopPropagation(); setAberto(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!mostra) setAberto(true); else if (opcoes.length) setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + opcoes.length) % opcoes.length); }
    else if (e.key === 'Enter') { e.preventDefault(); if (mostra && opcoes[sel]) escolher(opcoes[sel]); } // Enter aqui nunca envia a mensagem
  };
  return html`<div class="vs-campo"><span>Para</span>
    <div class="vs-sug-caixa vs-para" onClick=${(e) => { if (e.target === e.currentTarget) campo.current?.focus(); }}>
      ${etiquetas.map(([id, nome]) => html`<span class="vs-rh-chip" key=${id}>${nome}<button type="button" class="link-btn" aria-label=${'Tirar ' + nome} onClick=${() => tirar(id)}>✕</button></span>`)}
      <input ref=${campo} data-solto type="text" role="combobox" aria-label="Para quem" aria-expanded=${mostra} autocomplete="off" autofocus=${!etiquetas.length} readonly=${geral} placeholder=${geral ? '' : ids.length ? 'Mais alguém?' : 'Nome da pessoa, equipe ou Todos'} value=${txt}
        onInput=${(e) => { setTxt(e.target.value); setSel(0); setAberto(true); }} onFocus=${() => setAberto(true)} onClick=${() => setAberto(true)} onBlur=${() => setTimeout(() => setAberto(false), 150)} onKeyDown=${tecla} />
      ${mostra ? html`<ul class="vs-sug" role="listbox">${opcoes.map((o, i) => html`<li key=${o.k} role="option" aria-selected=${i === sel} class=${i === sel ? 'sel' : ''} ref=${(el) => { if (el && i === sel) el.scrollIntoView({ block: 'nearest' }); }} onMouseDown=${(e) => { e.preventDefault(); escolher(o); }}><b>${o.nome}</b><small>${o.nota}</small></li>`)}
        ${!opcoes.length ? html`<li class="vs-sug-dica">Ninguém com esse nome.</li>` : ''}</ul>` : ''}
    </div>
    ${ids.length > 1 ? html`<small class="muted">Cada pessoa recebe a mensagem separada e não vê quem mais recebeu.</small>` : ''}</div>`;
}

/* Mensagem nova, com assunto e cor. Num retorno ou agendamento, leva junto o endereço dele (anexo = { link, nome, equipes }), que quem recebe abre com um clique. */
export function NovaMensagem({ onFechar, onEnviada, assunto: inicial = '', anexo }) {
  const [para, setPara] = useState({ tipo: 'pessoas', ids: [] }), [assunto, setAssunto] = useState(inicial.slice(0, 150)), [texto, setTexto] = useState(''), [cor, setCor] = useState('amarelo');
  const [enviar, enviando] = useSalvar(async () => {
    const corpo = [texto.trim(), anexo?.link].filter(Boolean).join('\n\n');
    if (para.tipo === 'pessoas' && !para.ids.length) return toast('Escolha para quem é a mensagem.');
    if (!corpo) return toast('Escreva a mensagem.');
    const base = { para_pessoa: null, para_equipe: null, assunto: assunto.trim(), texto: corpo, cor };
    const linhas = para.tipo === 'pessoas' ? para.ids.map((id) => ({ ...base, destino: 'pessoa', para_pessoa: id })) : [{ ...base, destino: para.tipo, para_equipe: para.tipo === 'equipe' ? para.id : null }];
    await tentar(() => q(S.sb.from('mensagens').insert(linhas)), linhas.length > 1 ? `Mensagem enviada para ${linhas.length} pessoas.` : 'Mensagem enviada.');
    (onEnviada || onFechar)(); return null;
  });
  // Fiscal de outra equipe recebe a mensagem, mas o banco não deixa abrir o registro.
  const naoAbrem = !anexo ? [] : (para.tipo === 'pessoas' ? para.ids.map((id) => S.pessoas.find((p) => p.id === id)).filter(Boolean) : para.tipo === 'equipe' ? ativos().filter((p) => p.equipe_id === para.id) : ativos()).filter((p) => p.nivel === 'fiscal' && !anexo.equipes.includes(p.equipe_id));
  return html`<${Janela} titulo="Nova mensagem" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${enviar}>
      <${CampoPara} para=${para} onTroca=${setPara} />
      <${Campo} rotulo="Assunto (opcional)"><input value=${assunto} maxlength="150" onInput=${(e) => setAssunto(e.target.value)} /><//>
      <${Campo} rotulo=${anexo ? 'Mensagem (opcional)' : 'Mensagem'}><textarea rows="6" maxlength="4800" value=${texto} onInput=${(e) => setTexto(e.target.value)} required=${!anexo} style=${'background:' + CORES_MSG[cor] + ';color:#1f2937'}></textarea><//>
      ${anexo ? html`<p class="note"><${Icone} n="abrir" />Vai junto um botão para abrir ${anexo.nome}.${naoAbrem.length ? html` <b class="red">${naoAbrem.length > 3 ? naoAbrem.length + ' pessoas são' : naoAbrem.map((p) => nomePessoa(p.id)).join(', ') + (naoAbrem.length > 1 ? ' são' : ' é')} de outra equipe e não ${naoAbrem.length > 1 ? 'conseguem' : 'consegue'} abrir.</b>` : ''}</p>` : ''}
      <div class="vs-campo"><span>Cor do aviso na Visão Geral de quem recebe</span><div class="vs-cores">
        ${Object.entries(CORES_MSG).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor-msg" checked=${cor === k} onChange=${() => setCor(k)} /></label>`)}
      </div></div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${enviando} fazendo="Enviando…">Enviar<//></div>
    </form>
  <//>`;
}
