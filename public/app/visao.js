/* Aba Visão Geral: previsão do tempo (tempo.js), informes gerais (com curtidas), o resumo do dia e os post-its (meus e da equipe). */
import { html, useState, useEffect, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, Etiqueta, equipesGravaveis, souAutor, podeModerar,
  hojeISO, dataBR, deISO, DIAS_SEMANA, nomePessoa, nomeEquipe, funcao, msgErro, toast, quandoBR } from './base.js?v=8';
import { carregar as carregarMensagens, confirmarLeitura, CORES_MSG } from './mensagens.js?v=7';
import { URL_TEMPO, organizarPrevisao, horasDoGrafico, tempoDe, nomeDia, diaCurto } from './tempo.js?v=1';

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

/* Texto com os endereços (http://, https:// e www.) virando links que abrem em outra aba. */
const RE_LINK = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
export function comLinks(texto) {
  const partes = String(texto || '').split(RE_LINK);
  return partes.map((t, i) => {
    if (i % 2 === 0) return t;
    const fim = (t.match(/[.,;:!?)\]]+$/) || [''])[0], url = fim ? t.slice(0, -fim.length) : t; // pontuação no fim não faz parte do link
    const href = /^www\./i.test(url) ? 'https://' + url : url;
    return [html`<a href=${href} target="_blank" rel="noopener noreferrer" onClick=${(e) => e.stopPropagation()}>${url}</a>`, fim];
  });
}

/* Os informes têm sempre o mesmo tamanho e cabem 4 na tela; clicar abre o informe inteiro. */
const POR_VEZ = 4;
const VERMELHO = '#dc2626';
const quandoAviso = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/); return m ? `${m[3]}/${m[2]} ${m[4]}` : s || ''; };
/* Alertas da Defesa Civil para Indaial (avisos do INMET, lidos pela função do servidor; guardados 10 minutos nesta aba). */
async function alertasInmet() {
  try { const c = JSON.parse(sessionStorage.getItem('vs_inmet') || 'null'); if (c && Date.now() - c.t < 600000) return c.d; } catch (e) { /* sem cache */ }
  const d = await funcao({ acao: 'inmet_alertas' });
  try { sessionStorage.setItem('vs_inmet', JSON.stringify({ t: Date.now(), d })); } catch (e) { /* sem espaço */ }
  return d;
}
/* Um alerta vira um informe vermelho: título, quando vale e os riscos e instruções no texto. */
const alertaComoInforme = (a) => ({
  id: 'alerta-' + a.id, alerta: true,
  titulo: `Alerta da Defesa Civil: ${a.descricao}${a.severidade ? ' (' + a.severidade + ')' : ''}`,
  quando: `${a.quando === 'hoje' ? 'Agora' : 'Próximos dias'} · ${quandoAviso(a.inicio)} até ${quandoAviso(a.fim)}`,
  texto: [...(a.riscos || []), ...(a.instrucoes || []).map((i) => '• ' + i)].join('\n'),
});

function Informes() {
  const [form, setForm] = useState(null), [aberto, setAberto] = useState(null);
  const [mostrar, setMostrar] = useState(POR_VEZ);
  const [alertas, setAlertas] = useState([]);
  useEffect(() => {
    let vivo = true;
    const ler = () => alertasInmet().then((d) => vivo && setAlertas((d?.alertas || []).map(alertaComoInforme))).catch(() => {});
    ler(); const t = setInterval(ler, 600000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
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
  const todos = dados ? [...alertas, ...dados.lista] : [];
  const rodape = (i) => {
    if (i.alerta) return html`<span class="vs-autor">${i.quando} · <a href="https://alertas2.inmet.gov.br/" target="_blank" rel="noopener noreferrer" onClick=${(e) => e.stopPropagation()}>ver no INMET ↗</a></span>`;
    const rs = dados.reacoes.filter((r) => r.informe_id === i.id), minha = rs.find((r) => r.usuario_id === S.user.id);
    return html`${i.automatico ? html`<span class="vs-autor">Aviso automático, ${quandoBR(i.criado_em)}</span>` : html`<${Autor} r=${i} />`}
      <span class="vs-reacoes" onClick=${(e) => e.stopPropagation()}>
        <${Reacao} tipo="gostei" lista=${rs.filter((r) => r.tipo === 'gostei')} minha=${minha?.tipo === 'gostei'} onClick=${() => reagir(i, 'gostei', minha)} />
        <${Reacao} tipo="nao_gostei" lista=${rs.filter((r) => r.tipo === 'nao_gostei')} minha=${minha?.tipo === 'nao_gostei'} onClick=${() => reagir(i, 'nao_gostei', minha)} />
      </span>
      ${podeMexer(i) ? html`<span onClick=${(e) => e.stopPropagation()}><button class="link-btn" onClick=${() => { setAberto(null); setForm(i); }}>Editar</button><button class="link-btn danger-btn" onClick=${() => { setAberto(null); apagar(i); }}>Apagar</button></span>` : ''}`;
  };
  const corDe = (i) => (i.alerta ? VERMELHO : CORES_INFORME[i.cor] || CORES_INFORME.azul);
  const emojiDe = (i) => (i.alerta ? '🚨' : EMOJI_INFORME[i.cor] || '📢');
  return html`<div class="panel vs-informes">
    <div class="vs-cab"><div><h2>Informes gerais</h2><p class="note">Todos veem. Clique num informe para ler inteiro.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Criar informe</button></div>
    <div class="vs-informes-lista">
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !todos.length ? html`<p class="vs-vazio">Nenhum informe ainda. Que tal criar o primeiro?</p>`
      : todos.slice(0, mostrar).map((i) => html`<article key=${i.id} class=${'vs-informe' + (i.alerta ? ' alerta' : '')} style=${'--ic:' + corDe(i)}
          role="button" tabindex="0" title="Clique para ler o informe inteiro" onClick=${() => setAberto(i)}
          onKeyDown=${(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setAberto(i); }}>
          <div class="vs-informe-emoji">${emojiDe(i)}</div>
          <div class="vs-informe-corpo">
            ${i.titulo ? html`<h3>${i.titulo}</h3>` : ''}
            <p class=${i.titulo ? '' : 'sem-titulo'}>${comLinks(i.texto)}</p>
            <div class="vs-informe-rod">${rodape(i)}</div>
          </div>
        </article>`)}
    </div>
    ${todos.length > POR_VEZ ? html`<div class="vs-informes-mais">
      ${mostrar < todos.length ? html`<button onClick=${() => setMostrar(mostrar + POR_VEZ)}>Mostrar mais (${todos.length - mostrar})</button>` : ''}
      ${mostrar > POR_VEZ ? html`<button class="link-btn" onClick=${() => setMostrar(POR_VEZ)}>Mostrar menos</button>` : ''}
    </div>` : ''}
    ${aberto ? html`<${Janela} titulo=${aberto.titulo || (aberto.alerta ? 'Alerta da Defesa Civil' : 'Informe')} onFechar=${() => setAberto(null)}>
      <div class=${'vs-informe-inteiro' + (aberto.alerta ? ' alerta' : '')} style=${'--ic:' + corDe(aberto)}>${comLinks(aberto.texto)}</div>
      <div class="vs-informe-rod">${rodape(aberto)}</div>
    <//>` : ''}
    ${form ? html`<${FormInforme} informe=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

/* Previsão do tempo de Indaial, no modelo do quadro de clima do Google: agora, sensação térmica, gráfico por hora
   (temperatura, chuva ou vento) e os próximos 8 dias. Atualiza sozinha a cada hora. */
const UMA_HORA = 3600000;
const horaDe = (t) => Math.floor(t / UMA_HORA);
/* Lê a previsão; a guardada nesta aba vale só dentro da mesma hora do relógio. Devolve { d, t } (t = quando foi lida). */
async function previsao(forcar) {
  try { const c = JSON.parse(sessionStorage.getItem('vs_tempo_v2') || 'null'); if (!forcar && c?.d && horaDe(c.t) === horaDe(Date.now())) return c; } catch (e) { /* sem cache */ }
  const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('sem previsão');
  const c = { t: Date.now(), d: organizarPrevisao(await r.json()) };
  try { sessionStorage.setItem('vs_tempo_v2', JSON.stringify(c)); } catch (e) { /* sem espaço */ }
  return c;
}
const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const CLIMATEMPO = 'https://www.climatempo.com.br/previsao-do-tempo/cidade/378/indaial-sc';
const GRAFICOS = [['temp', 'Temperatura'], ['chuva', 'Chuva'], ['vento', 'Vento']];
/* Gráfico das 24 horas: a linha e a área em SVG; os números e as horas por cima, em HTML (não esticam). */
function GraficoHoras({ horas, tipo }) {
  if (!horas.length) return html`<small class="muted">Sem previsão por hora.</small>`;
  const n = horas.length, xs = (i) => (n === 1 ? 50 : 4 + (i / (n - 1)) * 92); // margem nas pontas para os números
  const valor = (x) => (tipo === 'temp' ? x.temp : tipo === 'chuva' ? x.chuva : x.vento) ?? 0;
  const vs = horas.map(valor);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (tipo === 'chuva') { lo = 0; hi = 100; } else if (tipo === 'vento') { lo = 0; hi = Math.max(hi, 10); } else { lo -= 2; hi += 2; }
  // 0 a 100, de cima para baixo, deixando espaço para os números; na chuva, 0% fica sem barra.
  const ys = (v) => (tipo === 'chuva' ? 100 - v * 0.72 : 92 - ((v - lo) / (hi - lo || 1)) * 62);
  const marca = (i) => i % 3 === 0;
  const linha = horas.map((x, i) => `${xs(i).toFixed(2)},${ys(valor(x)).toFixed(2)}`).join(' ');
  const rot = (x) => (tipo === 'temp' ? x.temp + '' : tipo === 'chuva' ? (x.chuva ?? 0) + '%' : (x.vento ?? 0) + ' km/h');
  return html`<div class=${'vs-clima-graf vs-graf-' + tipo}>
    <div class="vs-clima-area">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${tipo === 'chuva' ? horas.map((x, i) => html`<rect x=${xs(i) - 50 / n} width=${(100 / n) * 0.7} y=${ys(valor(x))} height=${100 - ys(valor(x))} />`)
          : html`<polygon points=${`0,100 0,${ys(valor(horas[0])).toFixed(2)} ${linha} 100,${ys(valor(horas[n - 1])).toFixed(2)} 100,100`} /><polyline points=${`0,${ys(valor(horas[0])).toFixed(2)} ${linha} 100,${ys(valor(horas[n - 1])).toFixed(2)}`} vector-effect="non-scaling-stroke" />`}
      </svg>
      ${horas.map((x, i) => marca(i) ? html`<span class="vs-clima-val" style=${`left:${xs(i)}%;top:${ys(valor(x))}%`}>${rot(x)}</span>` : '')}
    </div>
    <div class="vs-clima-horas">${horas.map((x, i) => marca(i) ? html`<span style=${'left:' + xs(i) + '%'}>${String(x.hora).padStart(2, '0')}:00</span>` : '')}</div>
  </div>`;
}

function Tempo() {
  const [p, setP] = useState(null), [lida, setLida] = useState(0), [erro, setErro] = useState(false), [tipo, setTipo] = useState('temp'), [dia, setDia] = useState(null);
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    let vivo = true, t = null;
    const ler = (forcar) => previsao(forcar).then((c) => { if (vivo) { setP(c.d); setLida(c.t); setErro(false); } }).catch(() => vivo && setErro(true));
    // Na virada de cada hora (1 minuto depois, para o serviço já ter a hora nova) busca de novo; o relógio anda a cada 20 segundos.
    const proxima = () => { const ms = UMA_HORA - (Date.now() % UMA_HORA) + 60000; t = setTimeout(() => { ler(true); proxima(); }, ms); };
    ler(false); proxima();
    const relogio = setInterval(() => setAgora(new Date()), 20000);
    // Computador que dormiu: ao voltar para a tela, se a hora mudou, busca de novo.
    const voltar = () => { setAgora(new Date()); if (document.visibilityState === 'visible') ler(false); };
    document.addEventListener('visibilitychange', voltar);
    return () => { vivo = false; clearTimeout(t); clearInterval(relogio); document.removeEventListener('visibilitychange', voltar); };
  }, []);
  if (erro && !p) return html`<a class="vs-clima vs-clima-vazio" href=${CLIMATEMPO} target="_blank" rel="noopener noreferrer">Não consegui ler a previsão agora. Ver no Climatempo ↗</a>`;
  if (!p?.atual) return html`<div class="vs-clima vs-clima-vazio"><small class="muted">Carregando a previsão…</small></div>`;
  const a = p.atual, hoje = a.quando.slice(0, 10), escolhido = dia && dia !== hoje ? p.dias.find((x) => x.dia === dia) : null;
  const [ic, txt] = escolhido ? tempoDe(escolhido.codigo) : tempoDe(a.codigo, a.deDia);
  const horas = horasDoGrafico(p, escolhido?.dia);
  return html`<div class="vs-clima">
    <div class="vs-clima-topo">
      <div class="vs-clima-agora">
        <span class="vs-clima-ic" title=${txt}>${ic}</span>
        ${escolhido ? html`<b class="vs-clima-temp">${escolhido.max}<small>°C</small></b>
          <div class="vs-clima-det"><span>Mínima: ${escolhido.min}°</span>${escolhido.chuva != null ? html`<span>Chuva: ${escolhido.chuva}%</span>` : ''}</div>`
        : html`<b class="vs-clima-temp">${a.temp}<small>°C</small></b>
          <div class="vs-clima-det">${a.chuva != null ? html`<span>Chuva: ${a.chuva}%</span>` : ''}<span>Umidade: ${a.umidade}%</span><span>Vento: ${a.vento} km/h</span></div>`}
      </div>
      <div class="vs-clima-onde">
        <a href=${CLIMATEMPO} target="_blank" rel="noopener noreferrer" title="Abrir a previsão completa de Indaial no Climatempo">Tempo em Indaial ↗</a>
        <span>${escolhido ? nomeDia(escolhido.dia) : nomeDia(hoje) + ', ' + hhmm(agora)}</span>
        <span>${txt}</span>
      </div>
    </div>
    ${!escolhido && a.sensacao != null ? html`<div class="vs-clima-sensacao" title="Como o corpo sente a temperatura, com a umidade e o vento">Sensação térmica <b>${a.sensacao}°</b></div>` : ''}
    <div class="vs-clima-abas" role="tablist">${GRAFICOS.map(([k, nome]) => html`<button type="button" role="tab" aria-selected=${tipo === k} class=${tipo === k ? 'ativo' : ''} onClick=${() => setTipo(k)}>${nome}</button>`)}</div>
    <${GraficoHoras} horas=${horas} tipo=${tipo} />
    <div class="vs-clima-dias">${p.dias.map((x) => {
      const [icD, txtD] = tempoDe(x.codigo), ativo = (escolhido?.dia || hoje) === x.dia;
      return html`<button type="button" class=${'vs-clima-dia' + (ativo ? ' ativo' : '')} title=${txtD + (x.chuva != null ? ' · chuva ' + x.chuva + '%' : '')} onClick=${() => setDia(x.dia === hoje ? null : x.dia)}>
        <span>${diaCurto(x.dia)}</span><span class="vs-clima-dia-ic">${icD}</span><span><b>${x.max}°</b> <span class="muted">${x.min}°</span></span></button>`; })}</div>
    <small class="vs-clima-lida muted" title="A previsão é buscada de novo a cada hora">Previsão atualizada às ${hhmm(new Date(lida))}${erro ? ' · não consegui atualizar agora, tento de novo na próxima hora' : ''}</small>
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

/* Painel Hoje: a previsão do tempo (os alertas da Defesa Civil entram nos informes, em vermelho; (a agenda e os retornos ficam nas abas deles). */
function ResumoDia() {
  return html`<div class="panel vs-hoje">
    <div class="vs-cab"><h2>Hoje, ${dataBR(hojeISO())}</h2></div>
    <${Tempo} />
    <${MensagensNovas} />
  </div>`;
}

/* Mensagens que chegaram e ainda não foram lidas: um aviso como post-it, vibrando até a pessoa clicar.
   Ao clicar, abre a mensagem e marca como lida (quem enviou vê que ela leu). A cor é a que quem enviou escolheu. */
function MensagensNovas() {
  const { dados } = useDados(carregarMensagens, ['mensagens', 'mensagem_leituras']);
  const [aberta, setAberta] = useState(null);
  const recentes = (dados?.recebidas || []).slice(0, 5);
  const abrir = (m) => setAberta(m);
  return html`<section class="vs-msg-painel">
    <div class="vs-msg-painel-cab"><h3>Mensagens</h3><button type="button" class="link-btn" onClick=${() => dispatchEvent(new Event('vs-abrir-mensagens'))}>Abrir caixa completa</button></div>
    ${!dados ? html`<p class="muted">Carregando mensagens…</p>` : !recentes.length ? html`<p class="muted">Nenhuma mensagem recebida.</p>` : ''}
    <div class="vs-msg-novas">
    ${recentes.map((m) => html`<button type="button" key=${m.id} class=${'vs-msg-nova' + (m.lida ? ' lida' : '')} style=${'--pc:' + (CORES_MSG[m.cor] || CORES_MSG.amarelo)} onClick=${() => abrir(m)}
      title="Clique para ler a mensagem">
      <span class="vs-msg-de">✉️ De <b>${nomePessoa(m.remetente)}</b>${m.lida ? '' : ' · nova'}</span>
      <span class="vs-msg-assunto">${m.assunto || m.texto.slice(0, 90)}</span>
      <small>${quandoBR(m.criado_em)} · clique para ler</small>
    </button>`)}
    ${aberta ? html`<${Janela} titulo=${aberta.assunto || 'Mensagem de ' + nomePessoa(aberta.remetente)} onFechar=${() => setAberta(null)}>
      <p class="muted">De <b>${nomePessoa(aberta.remetente)}</b>, ${quandoBR(aberta.criado_em)}</p>
      <div class="vs-msg-texto" style=${'--pc:' + (CORES_MSG[aberta.cor] || CORES_MSG.amarelo)}>${aberta.texto}</div>
      <label class="vs-msg-confirm"><input type="checkbox" onChange=${async () => { try { await confirmarLeitura(aberta); setAberta(null); toast('Leitura confirmada. A mensagem saiu da sua tela.'); } catch (e) { toast(msgErro(e)); } }} /> Confirmo que li; tirar da minha tela</label>
      <p class="note">Ao confirmar, ${nomePessoa(aberta.remetente)} será avisado de que você leu.</p>
    <//>` : ''}
  </section>`;
}

export function VisaoGeral() {
  return html`<div class="vs-grade vs-visao"><${Informes} /><${ResumoDia} /></div><${Postits} />`;
}

