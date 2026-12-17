/* Aba Visão Geral: previsão do tempo, informes gerais (com curtidas), o resumo do dia e os post-its (meus e da equipe). */
import { html, useState, useEffect, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, Etiqueta, equipesGravaveis, souAutor, podeModerar,
  hojeISO, dataBR, deISO, DIAS_SEMANA, nomePessoa, nomeEquipe, funcao, msgErro } from './base.js?v=5';

const CORES = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa' };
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

function Informes() {
  const [form, setForm] = useState(null);
  const { dados } = useDados(async () => {
    const lista = await q(S.sb.from('informes').select('*').order('criado_em', { ascending: false }).limit(40));
    const reacoes = lista.length ? await q(S.sb.from('informe_reacoes').select('*').in('informe_id', lista.map((i) => i.id))) : [];
    return { lista, reacoes };
  }, ['informes', 'informe_reacoes']);
  const apagar = async (i) => { if (await confirmar('Apagar este informe?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('informes').delete().eq('id', i.id)), 'Informe apagado.'); };
  const reagir = async (i, tipo, minha) => {
    if (minha?.tipo === tipo) await tentar(() => q(S.sb.from('informe_reacoes').delete().eq('informe_id', i.id).eq('usuario_id', S.user.id)));
    else await tentar(() => q(S.sb.from('informe_reacoes').upsert({ informe_id: i.id, usuario_id: S.user.id, tipo }, { onConflict: 'informe_id,usuario_id' })));
  };
  return html`<div class="panel vs-informes">
    <div class="vs-cab"><div><h2>Informes gerais</h2><p class="note">Todos veem. Avisos da coleta automática também aparecem aqui.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Criar informe</button></div>
    <div class="vs-informes-lista">
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !dados.lista.length ? html`<p class="vs-vazio">Nenhum informe ainda. Que tal criar o primeiro?</p>`
      : dados.lista.map((i) => {
        const rs = dados.reacoes.filter((r) => r.informe_id === i.id), minha = rs.find((r) => r.usuario_id === S.user.id);
        const cor = CORES_INFORME[i.cor] || CORES_INFORME.azul, robo = !i.criado_por;
        return html`<article class="vs-informe" style=${'--ic:' + (robo ? '#64748b' : cor)}>
          <div class="vs-informe-emoji">${robo ? '🤖' : EMOJI_INFORME[i.cor] || '📢'}</div>
          <div class="vs-informe-corpo">
            ${i.titulo ? html`<h3>${i.titulo}</h3>` : ''}
            <p>${i.texto}</p>
            <div class="vs-informe-rod"><${Autor} r=${i} />
              <span class="vs-reacoes">
                <${Reacao} tipo="gostei" lista=${rs.filter((r) => r.tipo === 'gostei')} minha=${minha?.tipo === 'gostei'} onClick=${() => reagir(i, 'gostei', minha)} />
                <${Reacao} tipo="nao_gostei" lista=${rs.filter((r) => r.tipo === 'nao_gostei')} minha=${minha?.tipo === 'nao_gostei'} onClick=${() => reagir(i, 'nao_gostei', minha)} />
              </span>
              ${podeMexer(i) ? html`<span><button class="link-btn" onClick=${() => setForm(i)}>Editar</button><button class="link-btn danger-btn" onClick=${() => apagar(i)}>Apagar</button></span>` : ''}</div>
          </div>
        </article>`;
      })}
    </div>
    ${form ? html`<${FormInforme} informe=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Previsão do tempo de Indaial para 5 dias (Open-Meteo, sem cadastro; só as coordenadas da cidade são enviadas). */
const TEMPO = { 0: ['☀️', 'Céu limpo'], 1: ['🌤️', 'Poucas nuvens'], 2: ['⛅', 'Parcialmente nublado'], 3: ['☁️', 'Nublado'], 45: ['🌫️', 'Neblina'], 48: ['🌫️', 'Neblina'],
  51: ['🌦️', 'Garoa fraca'], 53: ['🌦️', 'Garoa'], 55: ['🌧️', 'Garoa forte'], 61: ['🌦️', 'Chuva fraca'], 63: ['🌧️', 'Chuva'], 65: ['🌧️', 'Chuva forte'],
  80: ['🌦️', 'Pancadas de chuva'], 81: ['🌧️', 'Pancadas de chuva'], 82: ['⛈️', 'Pancadas fortes'], 95: ['⛈️', 'Trovoadas'], 96: ['⛈️', 'Trovoadas com granizo'], 99: ['⛈️', 'Trovoadas com granizo'] };
const URL_TEMPO = 'https://api.open-meteo.com/v1/forecast?latitude=-26.8978&longitude=-49.2317&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=America%2FSao_Paulo&forecast_days=5';
async function previsao() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_tempo') || 'null'); if (c && Date.now() - c.t < 1800000) return c.d; } catch (e) { /* sem cache */ }
  const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('sem previsão');
  const j = await r.json(), d = j.daily;
  const dias = d.time.map((dia, i) => ({ dia, codigo: d.weather_code[i], max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]), chuva: d.precipitation_probability_max?.[i] }));
  try { sessionStorage.setItem('vs_tempo', JSON.stringify({ t: Date.now(), d: dias })); } catch (e) { /* sem espaço */ }
  return dias;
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
/* Faixa pequena no fim do painel "Hoje". Clicar abre a previsão completa de Indaial no Climatempo (nova aba). */
function Tempo() {
  const [dias, setDias] = useState(null), [erro, setErro] = useState(false);
  useEffect(() => { let vivo = true; previsao().then((d) => vivo && setDias(d)).catch(() => vivo && setErro(true)); return () => { vivo = false; }; }, []);
  const hoje = hojeISO();
  return html`<a class="vs-clima" href=${CLIMATEMPO} target="_blank" rel="noopener noreferrer" title="Abrir a previsão completa de Indaial no Climatempo">
    <span class="vs-clima-rot">Tempo em Indaial ↗</span>
    ${erro ? html`<small class="muted">Ver previsão no Climatempo</small>` : !dias ? html`<small class="muted">Carregando…</small>` : dias.map((d) => {
      const [ic, txt] = TEMPO[d.codigo] || ['🌡️', '']; const eh = d.dia === hoje;
      return html`<span class=${'vs-clima-dia' + (eh ? ' hoje' : '')} title=${txt + (d.chuva != null ? ' · chance de chuva ' + d.chuva + '%' : '')}>
        <small>${eh ? 'Hoje' : DIAS_SEMANA[deISO(d.dia).getDay()].slice(0, 3)}</small><span>${ic}</span><small><b>${d.max}°</b> <span class="muted">${d.min}°</span></small></span>`; })}
  </a>`;
}

function FormPostit({ postit, equipePadrao, onFechar }) {
  const minhas = equipesGravaveis();
  const [f, set] = useState({ texto: postit?.texto || '', cor: postit?.cor || 'amarelo', equipe_id: postit?.id ? postit.equipe_id : (equipePadrao ?? null) });
  const salvar = async (e) => {
    e.preventDefault();
    const dados = { texto: f.texto.trim(), cor: f.cor, equipe_id: f.equipe_id || null };
    await tentar(() => q(postit ? S.sb.from('postits').update(dados).eq('id', postit.id) : S.sb.from('postits').insert(dados)), 'Post-it salvo.');
    onFechar();
  };
  return html`<${Janela} titulo=${postit ? 'Editar post-it' : 'Novo post-it'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <textarea rows="5" maxlength="1000" required autofocus placeholder="Anotação…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}
        style=${'background:' + CORES[f.cor] + ';color:#1f2937'}></textarea>
      <div class="vs-campo"><span>Cor</span><div class="vs-cores">
        ${Object.entries(CORES).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} /></label>`)}
      </div></div>
      <div class="vs-campo"><span>Quem vê</span><div class="vs-escolha">
        <label><input type="radio" name="vis" checked=${!f.equipe_id} onChange=${() => set({ ...f, equipe_id: null })} /> 🔒 Só eu</label>
        ${minhas.map((e) => html`<label><input type="radio" name="vis" checked=${f.equipe_id === e.id} onChange=${() => set({ ...f, equipe_id: e.id })} /> 👥 Equipe ${e.nome}</label>`)}
      </div></div>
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

/* Post-its em duas colunas: os meus (só eu vejo) e os da equipe (todos da equipe veem). */
function Postits() {
  const [form, setForm] = useState(null), [filtro, setFiltro] = useState('');
  const { dados } = useDados(() => q(S.sb.from('postits').select('*').eq('arquivado', false).order('criado_em', { ascending: false })), ['postits']);
  const meus = (dados || []).filter((p) => !p.equipe_id && p.criado_por === S.user.id);
  const daEquipe = (dados || []).filter((p) => p.equipe_id && (!filtro || p.equipe_id === filtro));
  const equipesVistas = [...new Set((dados || []).map((p) => p.equipe_id).filter(Boolean))];
  const minhaEquipe = S.perfil?.equipe_id || equipesGravaveis()[0]?.id || null;
  const novo = (equipe) => html`<div class="vs-postit novo" role="button" tabindex="0" onClick=${() => setForm({ equipePadrao: equipe })}
    onKeyDown=${(e) => e.key === 'Enter' && setForm({ equipePadrao: equipe })}>+ Novo post-it</div>`;
  return html`<div class="vs-grade vs-2 vs-postits-col">
    <div class="panel">
      <h2>Meus post-its</h2><p class="note">🔒 Privados: só você vê. Clique num post-it para editar.</p>
      <div class="vs-postits">${novo(null)}${meus.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Post-its da equipe</h2><p class="note">👥 ${S.perfil?.equipe_id ? 'Só a equipe ' + nomeEquipe(S.perfil.equipe_id) + ' vê.' : 'Cada post-it só aparece para a equipe dele.'}</p></div>
        ${equipesVistas.length > 1 ? html`<select value=${filtro} onChange=${(e) => setFiltro(e.target.value)} style="width:auto">
          <option value="">Todas as equipes</option>${equipesVistas.map((id) => html`<option value=${id}>${nomeEquipe(id)}</option>`)}</select>` : ''}</div>
      <div class="vs-postits">${minhaEquipe ? novo(minhaEquipe) : ''}${daEquipe.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    ${form ? html`<${FormPostit} postit=${form.id ? form : null} equipePadrao=${form.equipePadrao} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function ResumoDia() {
  const hoje = hojeISO();
  const { dados } = useDados(async () => {
    const [ag, at] = await Promise.all([
      q(S.sb.from('agendamentos').select('*').eq('dia', hoje).order('hora')),
      q(S.sb.from('retornos').select('id,estabelecimento,data_retorno,equipe_id').is('concluido_em', null).lt('data_retorno', hoje).order('data_retorno').limit(8)),
    ]);
    return { ag, at };
  }, ['agendamentos', 'retornos']);
  return html`<div class="panel">
    <div class="vs-cab"><h2>Hoje, ${dataBR(hoje)}</h2><a href="#/agenda" class="link-btn">Abrir agenda</a></div>
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : html`
      ${dados.ag.length ? dados.ag.map((a) => html`<div class="vs-dia"><b>${a.hora.slice(0, 5)}</b><span style="flex:1">${a.titulo}</span><${Etiqueta} equipeId=${a.equipe_id} /></div>`)
        : html`<p class="vs-vazio">Nada na agenda hoje.</p>`}
      <h3 style="margin-top:16px">Retornos em atraso</h3>
      ${dados.at.length ? dados.at.map((r) => html`<div class="vs-dia"><b class="red">${dataBR(r.data_retorno).slice(0, 5)}</b><span style="flex:1">${r.estabelecimento}</span><${Etiqueta} equipeId=${r.equipe_id} /></div>`)
        : html`<p class="vs-vazio">Nenhum retorno atrasado.</p>`}
      ${dados.at.length ? html`<p><a href="#/retornos" class="link-btn">Ver todos os retornos</a></p>` : ''}`}
    <${AlertasInmet} />
    <${Tempo} />
  </div>`;
}

export function VisaoGeral() {
  return html`<div class="vs-grade vs-visao"><${Informes} /><${ResumoDia} /></div><${Postits} />`;
}
