/* Aba Visão Geral: informes gerais (com curtidas), o painel Hoje (alerta da Defesa Civil e mensagens) e os post-its (meus e da equipe).
   A temperatura de agora (tempo.js) fica no topo, ao lado do título. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, souAutor, podeModerar,
  hojeISO, dataBR, nomePessoa, nomeEquipe, funcao, quandoBR, nomeAVista, comLinks, useSalvar, BotaoSalvar, Falha } from './base.js?v=8e0cd57f';
import { Icone } from './icones.js?v=43575855';
import { Mensagens } from './mensagens.js?v=7b804a11';
import { useCelular } from './movel.js?v=1bbd9564';
import { URL_TEMPO, tempoAgora, tempoDe, alertaMaisAtual } from './tempo.js?v=f787d822';

const CORES = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa', vermelho: '#fca5a5' };
const podeMexer = (r) => souAutor(r) || podeModerar();

const CORES_INFORME = { azul: '#3b82f6', verde: '#10b981', amarelo: '#f59e0b', laranja: '#f97316', rosa: '#ec4899', roxo: '#8b5cf6' };
const EMOJI_INFORME = { azul: '📢', verde: '✅', amarelo: '💡', laranja: '⚠️', rosa: '🎉', roxo: '📌' };

function FormInforme({ informe, onFechar }) {
  const [f, set] = useState({ titulo: informe?.titulo || '', texto: informe?.texto || '', cor: informe?.cor || 'azul' });
  const [salvar, salvando] = useSalvar(async () => {
    if (informe && !souAutor(informe) && !(await nomeAVista())) return;
    const d = { titulo: f.titulo.trim(), texto: f.texto.trim(), cor: f.cor };
    await tentar(() => q(informe ? S.sb.from('informes').update(d).eq('id', informe.id) : S.sb.from('informes').insert(d)), informe ? 'Informe salvo.' : 'Informe publicado.');
    onFechar();
  });
  return html`<${Janela} titulo=${informe ? 'Editar informe' : 'Criar informe'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Título (opcional)"><input value=${f.titulo} maxlength="120" autofocus placeholder="Ex.: Reunião geral" onInput=${(e) => set({ ...f, titulo: e.target.value })} /><//>
      <${Campo} rotulo="Informe"><textarea rows="6" maxlength="4000" required placeholder="Escreva o informe para todos…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}></textarea><//>
      <div class="vs-campo"><span>Estilo do card</span><div class="vs-escolha">
        ${Object.entries(CORES_INFORME).map(([k, c]) => html`<label class=${'vs-estilo' + (f.cor === k ? ' ativo' : '')} style=${'--ic:' + c}>
          <input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} />${EMOJI_INFORME[k]}</label>`)}
      </div></div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} fazendo=${informe ? 'Salvando…' : 'Publicando…'}>${informe ? 'Salvar' : 'Publicar'}<//></div>
    </form>
  <//>`;
}

/* Botão de curtir / não curtir: ao passar o mouse, mostra quem clicou. */
function Reacao({ tipo, lista, minha, onClick }) {
  const nomes = lista.map((r) => nomePessoa(r.usuario_id));
  return html`<span class="vs-reacao-wrap">
    <button type="button" class=${'vs-reacao' + (minha ? ' minha' : '')} onClick=${onClick} aria-label=${tipo === 'gostei' ? 'Gostei' : 'Não gostei'}>
      ${tipo === 'gostei' ? '👍' : '👎'} <b>${lista.length}</b></button>
    <span class="vs-reacao-quem" role="tooltip">${nomes.length ? nomes.map((n) => html`<span>${n}</span>`) : html`<span class="muted">Ninguém ainda</span>`}</span>
  </span>`;
}

/* Os informes têm sempre o mesmo tamanho e cabem 4 na tela; clicar abre o informe inteiro. */
const POR_VEZ = 4;

function Informes() {
  const [form, setForm] = useState(null), [aberto, setAberto] = useState(null);
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const { dados, erro, recarregar } = useDados(async () => {
    // Os informes escritos por pessoas e os avisos de aniversário e de feriado (os únicos automáticos); os avisos antigos da coleta não aparecem.
    const lista = await q(S.sb.from('informes').select('*').or('criado_por.not.is.null,automatico.in.(aniversario,feriado)').order('criado_em', { ascending: false }).limit(200));
    const reacoes = lista.length ? await q(S.sb.from('informe_reacoes').select('*').in('informe_id', lista.map((i) => i.id))) : [];
    return { lista, reacoes };
  }, ['informes', 'informe_reacoes']);
  const apagar = async (i) => { if (await confirmar('Apagar este informe?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('informes').delete().eq('id', i.id)), 'Informe apagado.'); };
  const reagir = async (i, tipo, minha) => {
    if (minha?.tipo === tipo) await tentar(() => q(S.sb.from('informe_reacoes').delete().eq('informe_id', i.id).eq('usuario_id', S.user.id)));
    else await tentar(() => q(S.sb.from('informe_reacoes').upsert({ informe_id: i.id, usuario_id: S.user.id, tipo }, { onConflict: 'informe_id,usuario_id' })));
  };
  const todos = dados?.lista || [];
  const rodape = (i) => {
    const rs = dados.reacoes.filter((r) => r.informe_id === i.id), minha = rs.find((r) => r.usuario_id === S.user.id);
    return html`${i.automatico ? html`<span class="vs-autor">Aviso automático, ${quandoBR(i.criado_em)}</span>` : html`<${Autor} r=${i} />`}
      <span class="vs-reacoes" onClick=${(e) => e.stopPropagation()}>
        <${Reacao} tipo="gostei" lista=${rs.filter((r) => r.tipo === 'gostei')} minha=${minha?.tipo === 'gostei'} onClick=${() => reagir(i, 'gostei', minha)} />
        <${Reacao} tipo="nao_gostei" lista=${rs.filter((r) => r.tipo === 'nao_gostei')} minha=${minha?.tipo === 'nao_gostei'} onClick=${() => reagir(i, 'nao_gostei', minha)} />
      </span>
      ${podeMexer(i) ? html`<span onClick=${(e) => e.stopPropagation()}><button class="link-btn" onClick=${() => { setAberto(null); setForm(i); }}>Editar</button><button class="link-btn danger-btn" onClick=${() => { setAberto(null); apagar(i); }}>Apagar</button></span>` : ''}`;
  };
  const corDe = (i) => CORES_INFORME[i.cor] || CORES_INFORME.azul;
  const emojiDe = (i) => EMOJI_INFORME[i.cor] || '📢';
  return html`<div class="panel vs-informes">
    <div class="vs-cab"><div><h2>Informes gerais</h2><p class="note">Todos veem. Clique num informe para ler inteiro.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Criar informe</button></div>
    <div class="vs-informes-lista">
    ${!dados && erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : !dados ? html`<p class="vs-vazio">Carregando…</p>` : !todos.length ? html`<p class="vs-vazio">Nenhum informe ainda. Que tal criar o primeiro?</p>`
      : todos.slice(0, mostrar).map((i) => html`<article key=${i.id} class="vs-informe" style=${'--ic:' + corDe(i)}
          title="Clique para ler o informe inteiro" onClick=${(e) => { if (!e.target.closest('a,button')) setAberto(i); }}>
          <div class="vs-informe-emoji">${emojiDe(i)}</div>
          <div class="vs-informe-corpo">
            ${i.titulo ? html`<h3><button type="button" class="vs-informe-abre" onClick=${() => setAberto(i)}>${i.titulo}</button></h3>` : html`<button type="button" class="vs-informe-abre so-tab" onClick=${() => setAberto(i)}>Ler o informe inteiro</button>`}
            <p class=${i.titulo ? '' : 'sem-titulo'}>${comLinks(i.texto)}</p>
            <div class="vs-informe-rod">${rodape(i)}</div>
          </div>
        </article>`)}
    </div>
    ${todos.length > POR_VEZ ? html`<div class="vs-informes-mais">
      ${mostrar < todos.length ? html`<button onClick=${() => setMostrar(mostrar + POR_VEZ)}>Mostrar mais (${todos.length - mostrar})</button>` : ''}
      ${mostrar > POR_VEZ ? html`<button class="link-btn" onClick=${() => setMostrar(POR_VEZ)}>Mostrar menos</button>` : ''}
    </div>` : ''}
    ${aberto ? html`<${Janela} titulo=${aberto.titulo || 'Informe'} onFechar=${() => setAberto(null)}>
      <div class="vs-informe-inteiro" style=${'--ic:' + corDe(aberto)}>${comLinks(aberto.texto)}</div>
      <div class="vs-informe-rod">${rodape(aberto)}</div>
    <//>` : ''}
    ${form ? html`<${FormInforme} informe=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Previsão do tempo de Indaial: só o desenho e a temperatura de agora, bem discretos, ao lado do título da Visão Geral. Clicar abre o
   Climatempo. Atualiza sozinha a cada hora. */
const UMA_HORA = 3600000;
const horaDe = (t) => Math.floor(t / UMA_HORA);
/* A guardada nesta aba vale só dentro da mesma hora do relógio. */
async function previsao() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_tempo_v3') || 'null'); if (c?.d && horaDe(c.t) === horaDe(Date.now())) return c.d; } catch (e) { /* sem cache */ }
  const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('sem previsão');
  const d = tempoAgora(await r.json());
  try { sessionStorage.setItem('vs_tempo_v3', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* sem espaço */ }
  return d;
}
const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const CLIMATEMPO = 'https://www.climatempo.com.br/previsao-do-tempo/cidade/378/indaial-sc';
export function TempoNoTopo() {
  const [a, setA] = useState(null), [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true, t = null;
    const ler = () => previsao().then((d) => { if (vivo) { setA(d); setFalhou(!d); } }).catch(() => vivo && setFalhou(true));
    // Na virada de cada hora (1 minuto depois, para o serviço já ter a hora nova) busca de novo; e ao voltar para a tela, se a hora mudou.
    const proxima = () => { t = setTimeout(() => { ler(); proxima(); }, UMA_HORA - (Date.now() % UMA_HORA) + 60000); };
    ler(); proxima();
    const voltar = () => { if (document.visibilityState === 'visible') ler(); };
    document.addEventListener('visibilitychange', voltar);
    return () => { vivo = false; clearTimeout(t); document.removeEventListener('visibilitychange', voltar); };
  }, []);
  if (!a && !falhou) return null;
  const [ic, txt] = a ? tempoDe(a.codigo, a.deDia) : ['', ''];
  return html`<a class="vs-tempo-topo" href=${CLIMATEMPO} target="_blank" rel="noopener noreferrer" aria-label=${a ? `Tempo em Indaial: ${a.temp} graus, ${txt}. Abrir o Climatempo` : 'Abrir o Climatempo'}
    title=${(a ? `Indaial agora: ${txt}, sensação de ${a.sensacao}°. ` : 'Não consegui ler a temperatura. ') + 'Clique para abrir o Climatempo.'}>${a ? html`<span aria-hidden="true">${ic}</span>${a.temp}°` : 'Climatempo'}</a>`;
}

/* Alertas da Defesa Civil para Indaial (avisos do INMET, lidos pela função do servidor; guardados 10 minutos nesta aba). */
async function alertasInmet() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_inmet') || 'null'); if (c && Date.now() - c.t < 600000) return c.d; } catch (e) { /* sem cache */ }
  const d = await funcao({ acao: 'inmet_alertas' });
  try { sessionStorage.setItem('vs_inmet', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* sem espaço */ }
  return d;
}
const quandoAviso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/); return m ? `${m[3]}/${m[2]} ${m[4]}` : s || ''; };
const corAlerta = (sev) => (/grande/i.test(sev || '') ? '#dc2626' : /potencial/i.test(sev || '') ? '#eab308' : '#f97316');

/* No alto do painel Hoje, uma linha pequena só com o alerta mais atual; clicar abre os riscos e as instruções. Sem alerta, não aparece nada. */
function AlertasTempo() {
  const [alertas, setAlertas] = useState([]), [aberto, setAberto] = useState(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => alertasInmet().then((d) => vivo && setAlertas(d?.alertas || [])).catch(() => {});
    ler(); const t = setInterval(ler, 600000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  // Os que a Coordenação ou o Administrador apagaram: o alerta não é uma linha nossa, fica guardado só o número dele.
  const { dados: ocultos, erro } = useDados(async () => new Set((await q(S.sb.from('informes_ocultos').select('chave').like('chave', 'inmet:%').order('ocultado_em', { ascending: false }).limit(500))).map((o) => o.chave)), ['informes_ocultos']);
  const apagar = async (a) => {
    if (!await confirmar('Apagar este alerta da Defesa Civil para todos? Se sair um alerta novo, ele aparece normalmente.', { ok: 'Apagar', danger: true })) return;
    setAberto(null);
    await tentar(() => q(S.sb.from('informes_ocultos').insert({ chave: 'inmet:' + a.id })), 'Alerta apagado.');
  };
  // Se o mais atual foi apagado, não volta um mais antigo no lugar.
  const agora = hojeISO() + ' ' + hhmm(new Date()), a = ocultos || erro ? alertaMaisAtual(alertas, agora) : null;
  if (!a || ocultos?.has('inmet:' + a.id)) return '';
  const vale = (a) => `${a.quando === 'hoje' ? 'Agora' : 'Próximos dias'} · ${quandoAviso(a.inicio)} até ${quandoAviso(a.fim)}`;
  return html`<div class="vs-clima-alertas">
    <button type="button" class="vs-clima-alerta" style=${'--ac:' + corAlerta(a.severidade)} title="Alerta da Defesa Civil. Clique para ver os riscos e as instruções" onClick=${() => setAberto(a)}>
      <i aria-hidden="true"></i><span><b>${a.descricao}</b>${a.severidade ? ' · ' + a.severidade : ''} · ${a.quando === 'hoje' ? 'até ' + quandoAviso(a.fim) : 'a partir de ' + quandoAviso(a.inicio)}</span></button>
    ${aberto ? html`<${Janela} titulo=${`Alerta da Defesa Civil: ${aberto.descricao}${aberto.severidade ? ' (' + aberto.severidade + ')' : ''}`} onFechar=${() => setAberto(null)}>
      <div class="vs-informe-inteiro vs-alerta-inteiro" style=${'--ic:' + corAlerta(aberto.severidade)}>${[...(aberto.riscos || []), ...(aberto.instrucoes || []).map((i) => '• ' + i)].join('\n')}</div>
      <div class="vs-informe-rod"><span class="vs-autor">${vale(aberto)} · <a href="https://alertas2.inmet.gov.br/" target="_blank" rel="noopener noreferrer">ver no INMET ↗</a></span>
        ${podeModerar() ? html`<button class="link-btn danger-btn" onClick=${() => apagar(aberto)}>Apagar</button>` : ''}</div>
    <//>` : ''}
  </div>`;
}

function FormPostit({ postit, equipePadrao, onFechar }) {
  const [f, set] = useState({ texto: postit?.texto || '', cor: postit?.cor || 'amarelo' });
  const f0 = (postit?.texto || '').length > 160 || (postit?.texto || '').split('\n').length > 5; // texto longo abre num campo maior, para ler inteiro
  const equipeId = postit?.id ? postit.equipe_id : (equipePadrao ?? null); // Meus post-its: sem equipe; da equipe: a minha equipe
  const [salvar, salvando] = useSalvar(async () => {
    const dados = { texto: f.texto.trim(), cor: f.cor };
    await tentar(() => q(postit ? S.sb.from('postits').update(dados).eq('id', postit.id) : S.sb.from('postits').insert({ ...dados, equipe_id: equipeId })), 'Post-it salvo.');
    onFechar();
  });
  return html`<${Janela} titulo=${(postit ? 'Editar post-it' : 'Novo post-it') + (equipeId ? ' da equipe ' + nomeEquipe(equipeId) : ' (só você vê)')} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <textarea rows=${f0 ? 14 : 5} maxlength="1000" required autofocus placeholder="Anotação…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}
        style=${'background:' + CORES[f.cor] + ';color:#1f2937'}></textarea>
      <div class="vs-campo"><span>Cor</span><div class="vs-cores">
        ${Object.entries(CORES).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} /></label>`)}
      </div></div>
      <p class="note"><${Icone} n=${equipeId ? 'grupo' : 'cadeado'} />${equipeId ? 'Só quem é da equipe ' + nomeEquipe(equipeId) + ' vê.' : 'Só você vê.'}</p>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} /></div>
    </form>
  <//>`;
}

/* Todos os post-its têm o mesmo tamanho; o texto que não cabe termina em "…" e aparece "Ler tudo". */
function Postit({ p, onEditar }) {
  const texto = useRef(null), [cortado, setCortado] = useState(false);
  useEffect(() => {
    const el = texto.current, medir = () => setCortado(el.scrollHeight > el.clientHeight + 2);
    medir();
    const ob = new ResizeObserver(medir); ob.observe(el); return () => ob.disconnect();
  }, [p.texto]);
  const arquivar = async () => { if (await confirmar('Arquivar este post-it? Ele some da lista.', { ok: 'Arquivar' })) await tentar(() => q(S.sb.from('postits').update({ arquivado: true }).eq('id', p.id)), 'Post-it arquivado.'); };
  const apagar = async () => {
    if (!await confirmar(p.equipe_id ? 'Apagar este post-it para toda a equipe?' : 'Apagar este post-it?', { ok: 'Apagar', danger: true })) return;
    await tentar(async () => { if (!(await q(S.sb.from('postits').delete().eq('id', p.id).select('id'))).length) throw new Error('O post-it não foi apagado. Só quem criou ou a Coordenação pode apagar.'); }, 'Post-it apagado.');
  };
  let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return html`<div class="vs-postit" style=${'--pc:' + CORES[p.cor] + ';--rot:' + ((h % 5) - 2) * 0.6 + 'deg'}>
    <span class="vs-pi-eq" title="Quem vê este post-it"><${Icone} n=${p.equipe_id ? 'grupo' : 'cadeado'} tam=${13} />${p.equipe_id ? 'Equipe ' + nomeEquipe(p.equipe_id) : 'Só você'}</span>
    <p ref=${texto} role="button" tabindex="0" title="Clique para ler inteiro ou editar" onClick=${() => onEditar(p)}
      onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); onEditar(p); } }}>${p.texto}</p>
    <div class="vs-pi-rod"><span class="vs-pi-quem">${nomePessoa(p.criado_por)}${p.atualizado_por && p.atualizado_por !== p.criado_por ? ' · mudado por ' + nomePessoa(p.atualizado_por) : ''}</span>
      ${cortado ? html`<button class="vs-pi-ler" onClick=${() => onEditar(p)}>Ler tudo</button>` : ''}
      <button onClick=${arquivar} title="Arquivar" aria-label="Arquivar"><${Icone} n="certo" so tam=${15} /></button>
      ${podeMexer(p) ? html`<button onClick=${apagar} title="Apagar" aria-label="Apagar"><${Icone} n="apagar" so tam=${15} /></button>` : ''}</div>
  </div>`;
}

/* Post-its em duas colunas: os meus (só eu vejo) e os da minha equipe (só quem é da equipe vê). */
function Postits() {
  const [form, setForm] = useState(null);
  const { dados, erro, recarregar } = useDados(() => q(S.sb.from('postits').select('*').eq('arquivado', false).order('criado_em', { ascending: false })), ['postits']);
  const minhaEquipe = S.perfil?.equipe_id || null;
  const meus = (dados || []).filter((p) => !p.equipe_id && p.criado_por === S.user.id);
  const daEquipe = (dados || []).filter((p) => p.equipe_id && p.equipe_id === minhaEquipe);
  const novo = (equipe) => html`<button type="button" class="primary" onClick=${() => setForm({ equipePadrao: equipe })}>+ Novo post-it</button>`;
  const nenhum = (l) => (dados && !l.length ? html`<p class="vs-vazio">Nenhum post-it por aqui.</p>` : '');
  return html`<div class="vs-grade vs-2 vs-postits-col">
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus post-its</h2><p class="note">Só você vê. Clique num post-it para editar.</p></div>${novo(null)}</div>
      ${!dados && erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
      <div class="vs-postits">${meus.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>${nenhum(meus)}
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Post-its da equipe</h2><p class="note">${minhaEquipe ? 'Só quem é da equipe ' + nomeEquipe(minhaEquipe) + ' vê.' : 'Você não está em nenhuma equipe, por isso não há post-its de equipe.'}</p></div>${minhaEquipe ? novo(minhaEquipe) : ''}</div>
      <div class="vs-postits">${daEquipe.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>${minhaEquipe ? nenhum(daEquipe) : ''}
    </div>
    ${form ? html`<${FormPostit} postit=${form.id ? form : null} equipePadrao=${form.equipePadrao} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Painel Hoje: o alerta da Defesa Civil, quando há, e as mensagens (a agenda e os retornos ficam nas abas deles). */
function ResumoDia() {
  return html`<div class="panel vs-hoje">
    <div class="vs-cab"><h2>Hoje, ${dataBR(hojeISO())}</h2></div>
    <${AlertasTempo} />
    <${Mensagens} />
  </div>`;
}

/* No celular, "Hoje" (com as mensagens) vem antes dos informes. */
export function VisaoGeral() {
  const celular = useCelular(), informes = html`<${Informes} key="informes" />`, hoje = html`<${ResumoDia} key="hoje" />`;
  return html`<div class="vs-grade vs-visao">${celular ? [hoje, informes] : [informes, hoje]}</div><${Postits} />`;
}
