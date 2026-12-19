/* Aba Visão Geral: previsão do tempo, informes gerais (com curtidas), o resumo do dia e os post-its (meus e da equipe). */
import { html, useState, useEffect, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, Etiqueta, equipesGravaveis, souAutor, podeModerar,
  hojeISO, dataBR, deISO, DIAS_SEMANA, nomePessoa, nomeEquipe, funcao, msgErro, toast, quandoBR } from './base.js?v=7';
import { carregar as carregarMensagens, marcarLida, CORES_MSG } from './mensagens.js?v=5';

const CORES = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa', vermelho: '#fca5a5' };
const podeMexer = (r) => souAutor(r) || podeModerar();

const CORES_INFORME = { azul: '#3b82f6', verde: '#10b981', amarelo: '#f59e0b', laranja: '#f97316', rosa: '#ec4899', roxo: '#8b5cf6' };
const EMOJI_INFORME = { azul: '📢', verde: '✅', amarelo: '💡', laranja: '⚠️', rosa: '🎉', roxo: '📌' };

function FormInforme({ informe, onFechar }) {
  const [f, set] = useState({ titulo: informe?.titulo || '', texto: informe?.texto || '', cor: informe?.cor || 'azul' });
  const salvar = async (e) => {
    e.preventDefault();
    const d = { titulo: f.titulo.trim(), texto: f.texto.trim(), cor: f.cor };
    await tentar(() => q(informe ? S.sb.from('informes').update(d).eq('id', informe.id) : S.sb.from('informes').insert(d)), informe ? 'Informe salvo.' : 'Informe publicado.');
    onFechar();
  };
  return html`<${Janela} titulo=${informe ? 'Editar informe' : 'Criar informe'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Título (opcional)"><input value=${f.titulo} maxlength="120" autofocus placeholder="Ex.: Reunião geral" onInput=${(e) => set({ ...f, titulo: e.target.value })} /><//>
      <${Campo} rotulo="Informe"><textarea rows="6" maxlength="4000" required placeholder="Escreva o informe para todos…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}></textarea><//>
      <div class="vs-campo"><span>Estilo do card</span><div class="vs-escolha">
        ${Object.entries(CORES_INFORME).map(([k, c]) => html`<label class=${'vs-estilo' + (f.cor === k ? ' ativo' : '')} style=${'--ic:' + c}>
          <input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} />${EMOJI_INFORME[k]}</label>`)}
      </div></div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">${informe ? 'Salvar' : 'Publicar'}</button></div>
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

const POR_VEZ = 3;

function Informes() {
  const [form, setForm] = useState(null);
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const { dados } = useDados(async () => {
    // Os informes escritos por pessoas e o aviso de aniversário (o único automático); os avisos antigos da coleta não aparecem.
    const lista = await q(S.sb.from('informes').select('*').or('criado_por.not.is.null,automatico.eq.aniversario').order('criado_em', { ascending: false }).limit(200));
    const reacoes = lista.length ? await q(S.sb.from('informe_reacoes').select('*').in('informe_id', lista.map((i) => i.id))) : [];
    return { lista, reacoes };
  }, ['informes', 'informe_reacoes']);
  const apagar = async (i) => { if (await confirmar('Apagar este informe?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('informes').delete().eq('id', i.id)), 'Informe apagado.'); };
  const reagir = async (i, tipo, minha) => {
    if (minha?.tipo === tipo) await tentar(() => q(S.sb.from('informe_reacoes').delete().eq('informe_id', i.id).eq('usuario_id', S.user.id)));
    else await tentar(() => q(S.sb.from('informe_reacoes').upsert({ informe_id: i.id, usuario_id: S.user.id, tipo }, { onConflict: 'informe_id,usuario_id' })));
  };
  return html`<div class="panel vs-informes">
    <div class="vs-cab"><div><h2>Informes gerais</h2><p class="note">Todos veem.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Criar informe</button></div>
    <div class="vs-informes-lista">
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !dados.lista.length ? html`<p class="vs-vazio">Nenhum informe ainda. Que tal criar o primeiro?</p>`
      : dados.lista.slice(0, mostrar).map((i) => {
        const rs = dados.reacoes.filter((r) => r.informe_id === i.id), minha = rs.find((r) => r.usuario_id === S.user.id);
        const cor = CORES_INFORME[i.cor] || CORES_INFORME.azul;
        return html`<article class="vs-informe" style=${'--ic:' + cor}>
          <div class="vs-informe-emoji">${EMOJI_INFORME[i.cor] || '📢'}</div>
          <div class="vs-informe-corpo">
            ${i.titulo ? html`<h3>${i.titulo}</h3>` : ''}
            <p>${i.texto}</p>
            <div class="vs-informe-rod">${i.automatico ? html`<span class="vs-autor">Aviso automático, ${quandoBR(i.criado_em)}</span>` : html`<${Autor} r=${i} />`}
              <span class="vs-reacoes">
                <${Reacao} tipo="gostei" lista=${rs.filter((r) => r.tipo === 'gostei')} minha=${minha?.tipo === 'gostei'} onClick=${() => reagir(i, 'gostei', minha)} />
                <${Reacao} tipo="nao_gostei" lista=${rs.filter((r) => r.tipo === 'nao_gostei')} minha=${minha?.tipo === 'nao_gostei'} onClick=${() => reagir(i, 'nao_gostei', minha)} />
              </span>
              ${podeMexer(i) ? html`<span><button class="link-btn" onClick=${() => setForm(i)}>Editar</button><button class="link-btn danger-btn" onClick=${() => apagar(i)}>Apagar</button></span>` : ''}</div>
          </div>
        </article>`;
      })}
    </div>
    ${dados && dados.lista.length > POR_VEZ ? html`<div class="vs-informes-mais">
      ${mostrar < dados.lista.length ? html`<button onClick=${() => setMostrar(mostrar + POR_VEZ)}>Mostrar mais (${dados.lista.length - mostrar})</button>` : ''}
      ${mostrar > POR_VEZ ? html`<button class="link-btn" onClick=${() => setMostrar(POR_VEZ)}>Mostrar menos</button>` : ''}
    </div>` : ''}
    ${form ? html`<${FormInforme} informe=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Previsão do tempo de Indaial para hoje, com as horas até as 17h (Open-Meteo, sem cadastro; só as coordenadas da cidade são enviadas). */
const TEMPO = { 0: ['☀️', 'Céu limpo'], 1: ['🌤️', 'Poucas nuvens'], 2: ['⛅', 'Parcialmente nublado'], 3: ['☁️', 'Nublado'], 45: ['🌫️', 'Neblina'], 48: ['🌫️', 'Neblina'],
  51: ['🌦️', 'Garoa fraca'], 53: ['🌦️', 'Garoa'], 55: ['🌧️', 'Garoa forte'], 61: ['🌦️', 'Chuva fraca'], 63: ['🌧️', 'Chuva'], 65: ['🌧️', 'Chuva forte'],
  80: ['🌦️', 'Pancadas de chuva'], 81: ['🌧️', 'Pancadas de chuva'], 82: ['⛈️', 'Pancadas fortes'], 95: ['⛈️', 'Trovoadas'], 96: ['⛈️', 'Trovoadas com granizo'], 99: ['⛈️', 'Trovoadas com granizo'] };
const URL_TEMPO = 'https://api.open-meteo.com/v1/forecast?latitude=-26.8978&longitude=-49.2317&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&hourly=temperature_2m,precipitation_probability,weather_code&timezone=America%2FSao_Paulo&forecast_days=1';
export const ATE_HORA = 17;
/* Organiza a resposta do Open-Meteo: o dia de hoje e as horas de hoje até as 17h. */
export function organizarPrevisao(j) {
  const d = j.daily, h = j.hourly || { time: [] };
  const dia = d.time.length ? { dia: d.time[0], codigo: d.weather_code[0], max: Math.round(d.temperature_2m_max[0]), min: Math.round(d.temperature_2m_min[0]), chuva: d.precipitation_probability_max?.[0] } : null;
  const horas = h.time.map((t, i) => ({ t, hora: Number(t.slice(11, 13)), codigo: h.weather_code[i], temp: Math.round(h.temperature_2m[i]), chuva: h.precipitation_probability?.[i] }))
    .filter((x) => dia && x.t.slice(0, 10) === dia.dia && x.hora <= ATE_HORA);
  return { dia, horas };
}
async function previsao() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_tempo_hoje') || 'null'); if (c && Date.now() - c.t < 1800000) return c.d; } catch (e) { /* sem cache */ }
  const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('sem previsão');
  const d = organizarPrevisao(await r.json());
  try { sessionStorage.setItem('vs_tempo_hoje', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* sem espaço */ }
  return d;
}
/* Avisos meteorológicos do INMET para Indaial (lidos pela função do servidor; guardados 10 minutos nesta aba). */
async function alertasInmet() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_inmet') || 'null'); if (c && Date.now() - c.t < 600000) return c.d; } catch (e) { /* sem cache */ }
  const d = await funcao({ acao: 'inmet_alertas' });
  try { sessionStorage.setItem('vs_inmet', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* sem espaço */ }
  return d;
}
const quandoAviso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/); return m ? `${m[3]}/${m[2]} ${m[4]}` : s || ''; };
function AlertasInmet() {
  const [d, setD] = useState(null), [erro, setErro] = useState(''), [aberto, setAberto] = useState(null);
  useEffect(() => { let vivo = true; alertasInmet().then((x) => vivo && setD(x)).catch((e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, []);
  const lista = d?.alertas || [];
  return html`<div class="vs-inmet">
    <div class="vs-inmet-cab"><span>⚠️ Alertas do INMET · Indaial</span><a href="https://alertas2.inmet.gov.br/" target="_blank" rel="noopener noreferrer" class="link-btn">Ver no INMET ↗</a></div>
    ${erro ? html`<small class="muted">Não consegui ler os alertas agora.</small>` : !d ? html`<small class="muted">Carregando…</small>`
      : !lista.length ? html`<small class="muted">Nenhum alerta para Indaial agora.</small>`
      : lista.map((a) => html`<div class="vs-inmet-item" style=${'--ac:' + (a.cor || '#f59e0b')}>
        <button type="button" class="vs-inmet-tit" onClick=${() => setAberto(aberto === a.id ? null : a.id)} aria-expanded=${aberto === a.id}>
          <b>${a.descricao}</b> <span class="vs-inmet-sev">${a.severidade}</span><small class="muted">${a.quando === 'hoje' ? 'Agora' : 'Próximos dias'} · ${quandoAviso(a.inicio)} até ${quandoAviso(a.fim)}</small></button>
        ${aberto === a.id ? html`<div class="vs-inmet-det">${a.riscos.map((r) => html`<p>${r}</p>`)}${a.instrucoes.length ? html`<ul>${a.instrucoes.map((i) => html`<li>${i}</li>`)}</ul>` : ''}</div>` : ''}
      </div>`)}
  </div>`;
}

const CLIMATEMPO = 'https://www.climatempo.com.br/previsao-do-tempo/cidade/378/indaial-sc';
/* No fim do painel "Hoje": a previsão do dia e, menores, as horas de agora até as 17h.
   Clicar abre a previsão completa de Indaial no Climatempo (nova aba). */
function Tempo() {
  const [p, setP] = useState(null), [erro, setErro] = useState(false);
  useEffect(() => { let vivo = true; previsao().then((d) => vivo && setP(d)).catch(() => vivo && setErro(true)); return () => { vivo = false; }; }, []);
  const h = p?.dia && p.dia.dia === hojeISO() ? p.dia : null;
  const agora = new Date().getHours();
  const horas = h ? p.horas.filter((x) => x.hora >= agora) : [];
  const [icH, txtH] = h ? TEMPO[h.codigo] || ['🌡️', ''] : [];
  return html`<a class="vs-clima" href=${CLIMATEMPO} target="_blank" rel="noopener noreferrer" title="Abrir a previsão completa de Indaial no Climatempo">
    <span class="vs-clima-rot">Tempo em Indaial hoje ↗</span>
    ${erro ? html`<small class="muted">Ver previsão no Climatempo</small>` : !p ? html`<small class="muted">Carregando…</small>` : !h ? html`<small class="muted">Ver previsão no Climatempo</small>` : html`
      <div class="vs-clima-hoje">
        <span class="vs-clima-ic">${icH}</span>
        <div class="vs-clima-info">
          <b class="vs-clima-temp">${h.max}° <span class="muted">/ ${h.min}°</span></b>
          <span>${txtH}${h.chuva != null ? html` · 💧 ${h.chuva}% de chuva` : ''}</span>
        </div>
      </div>
      ${horas.length ? html`<div class="vs-clima-semana">${horas.map((x) => {
        const [ic, txt] = TEMPO[x.codigo] || ['🌡️', ''];
        return html`<span class="vs-clima-dia" title=${txt + (x.chuva != null ? ' · chance de chuva ' + x.chuva + '%' : '')}>
          <small>${x.hora}h</small><span>${ic}</span><small>${x.temp}°</small></span>`; })}</div>`
        : html`<small class="muted">Previsão por hora só até as ${ATE_HORA}h.</small>`}`}
  </a>`;
}

/* Rio Itajaí-Açu em Indaial: não há leitura pública aberta da régua de Indaial que o app possa ler sozinho,
   por isso o quadro leva às fontes oficiais (Defesa Civil de Indaial e Defesa Civil de SC). */
const RIO_COTAS = 'https://indaial.atende.net/cidadao/pagina/cotas-de-enchente';
const RIO_DEFESA = 'https://indaial.atende.net/cidadao/pagina/defesa-civil';
const RIO_MAPA_SC = 'https://monitoramento.defesacivil.sc.gov.br/';
function Rio() {
  return html`<div class="vs-rio">
    <div class="vs-inmet-cab"><span>🌊 Rio Itajaí-Açu · Indaial</span></div>
    <small class="muted">Nível do rio e avisos de cheia pela Defesa Civil.</small>
    <div class="vs-rio-links">
      <a href=${RIO_MAPA_SC} target="_blank" rel="noopener noreferrer" class="link-btn">Nível agora (Defesa Civil SC) ↗</a>
      <a href=${RIO_DEFESA} target="_blank" rel="noopener noreferrer" class="link-btn">Defesa Civil de Indaial ↗</a>
      <a href=${RIO_COTAS} target="_blank" rel="noopener noreferrer" class="link-btn">Cotas de enchente ↗</a>
    </div>
  </div>`;
}

function FormPostit({ postit, equipePadrao, onFechar }) {
  const [f, set] = useState({ texto: postit?.texto || '', cor: postit?.cor || 'amarelo' });
  const equipeId = postit?.id ? postit.equipe_id : (equipePadrao ?? null); // Meus post-its: sem equipe; da equipe: a minha equipe
  const salvar = async (e) => {
    e.preventDefault();
    const dados = { texto: f.texto.trim(), cor: f.cor };
    await tentar(() => q(postit ? S.sb.from('postits').update(dados).eq('id', postit.id) : S.sb.from('postits').insert({ ...dados, equipe_id: equipeId })), 'Post-it salvo.');
    onFechar();
  };
  return html`<${Janela} titulo=${(postit ? 'Editar post-it' : 'Novo post-it') + (equipeId ? ' da equipe ' + nomeEquipe(equipeId) : ' (só você vê)')} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <textarea rows="5" maxlength="1000" required autofocus placeholder="Anotação…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}
        style=${'background:' + CORES[f.cor] + ';color:#1f2937'}></textarea>
      <div class="vs-campo"><span>Cor</span><div class="vs-cores">
        ${Object.entries(CORES).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} /></label>`)}
      </div></div>
      <p class="note">${equipeId ? '👥 Só quem é da equipe ' + nomeEquipe(equipeId) + ' vê.' : '🔒 Só você vê.'}</p>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

function Postit({ p, onEditar }) {
  const arquivar = async () => { if (await confirmar('Arquivar este post-it? Ele some da lista.', { ok: 'Arquivar' })) await tentar(() => q(S.sb.from('postits').update({ arquivado: true }).eq('id', p.id)), 'Post-it arquivado.'); };
  let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return html`<div class="vs-postit" style=${'--pc:' + CORES[p.cor] + ';--rot:' + ((h % 5) - 2) * 0.6 + 'deg'}>
    <span class="vs-pi-eq" title="Quem vê este post-it">${p.equipe_id ? '👥 Equipe ' + nomeEquipe(p.equipe_id) : '🔒 Só você'}</span>
    <p onClick=${() => onEditar(p)} style="cursor:pointer;padding-top:8px">${p.texto}</p>
    <div class="vs-pi-rod"><span>${nomePessoa(p.criado_por)}${p.atualizado_por && p.atualizado_por !== p.criado_por ? ' · mudado por ' + nomePessoa(p.atualizado_por) : ''}</span>
      <button onClick=${arquivar} title="Arquivar">✓</button></div>
  </div>`;
}

/* Post-its em duas colunas: os meus (só eu vejo) e os da minha equipe (só quem é da equipe vê). */
function Postits() {
  const [form, setForm] = useState(null);
  const { dados } = useDados(() => q(S.sb.from('postits').select('*').eq('arquivado', false).order('criado_em', { ascending: false })), ['postits']);
  const minhaEquipe = S.perfil?.equipe_id || null;
  const meus = (dados || []).filter((p) => !p.equipe_id && p.criado_por === S.user.id);
  const daEquipe = (dados || []).filter((p) => p.equipe_id && p.equipe_id === minhaEquipe);
  const novo = (equipe) => html`<div class="vs-postit novo" role="button" tabindex="0" onClick=${() => setForm({ equipePadrao: equipe })}
    onKeyDown=${(e) => e.key === 'Enter' && setForm({ equipePadrao: equipe })}>+ Novo post-it</div>`;
  return html`<div class="vs-grade vs-2 vs-postits-col">
    <div class="panel">
      <h2>Meus post-its</h2><p class="note">🔒 Privados: só você vê. Clique num post-it para editar.</p>
      <div class="vs-postits">${novo(null)}${meus.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    <div class="panel">
      <h2>Post-its da equipe</h2><p class="note">👥 ${minhaEquipe ? 'Só quem é da equipe ' + nomeEquipe(minhaEquipe) + ' vê.' : 'Você não está em nenhuma equipe, por isso não há post-its de equipe.'}</p>
      <div class="vs-postits">${minhaEquipe ? novo(minhaEquipe) : ''}${daEquipe.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    ${form ? html`<${FormPostit} postit=${form.id ? form : null} equipePadrao=${form.equipePadrao} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Painel Hoje: alertas do INMET e a previsão do tempo (a agenda e os retornos ficam nas abas deles). */
function ResumoDia() {
  return html`<div class="panel vs-hoje">
    <div class="vs-cab"><h2>Hoje, ${dataBR(hojeISO())}</h2></div>
    <${Tempo} />
    <${Rio} />
    <${AlertasInmet} />
  </div>`;
}

/* Mensagens que chegaram e ainda não foram lidas: um aviso como post-it, vibrando até a pessoa clicar.
   Ao clicar, abre a mensagem e marca como lida (quem enviou vê que ela leu). A cor é a que quem enviou escolheu. */
function MensagensNovas() {
  const { dados } = useDados(carregarMensagens, ['mensagens', 'mensagem_leituras']);
  const [aberta, setAberta] = useState(null);
  const novas = (dados?.recebidas || []).filter((m) => !m.lida);
  const abrir = (m) => { setAberta(m); marcarLida(m).catch((e) => toast(msgErro(e))); };
  if (!novas.length && !aberta) return null;
  return html`<div class="vs-msg-novas">
    ${novas.map((m) => html`<button type="button" key=${m.id} class="vs-msg-nova" style=${'--pc:' + (CORES_MSG[m.cor] || CORES_MSG.amarelo)} onClick=${() => abrir(m)}
      title="Clique para ler a mensagem">
      <span class="vs-msg-de">✉️ Mensagem de <b>${nomePessoa(m.remetente)}</b></span>
      <span class="vs-msg-assunto">${m.assunto || m.texto.slice(0, 90)}</span>
      <small>${quandoBR(m.criado_em)} · clique para ler</small>
    </button>`)}
    ${aberta ? html`<${Janela} titulo=${aberta.assunto || 'Mensagem de ' + nomePessoa(aberta.remetente)} onFechar=${() => setAberta(null)}>
      <p class="muted">De <b>${nomePessoa(aberta.remetente)}</b>, ${quandoBR(aberta.criado_em)}</p>
      <div class="vs-msg-texto" style=${'--pc:' + (CORES_MSG[aberta.cor] || CORES_MSG.amarelo)}>${aberta.texto}</div>
      <p class="note">${nomePessoa(aberta.remetente)} já pode ver que você leu. Para responder, use o envelope no alto da tela.</p>
    <//>` : ''}
  </div>`;
}

export function VisaoGeral() {
  return html`<${MensagensNovas} /><div class="vs-grade vs-visao"><${Informes} /><${ResumoDia} /></div><${Postits} />`;
}
