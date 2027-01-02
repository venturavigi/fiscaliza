/* Aba Diário Oficial, em duas partes:
   - Diário dos Municípios (padrão): tudo o que as entidades de Indaial publicam no Diário Oficial dos Municípios de SC (DOM/SC),
     trazido pela coleta diária; busca sem acento dentro do texto, filtro por entidade e o documento inteiro ao clicar.
   - Diário do Estado: publicações do Diário Oficial de SC guardadas pela coleta. Abre mostrando só Indaial.
   Os dois guardam sempre o último ano. São milhares de publicações: a lista vem do banco em partes (50 e depois mais 100 por
   clique), só com o começo de cada texto; o texto inteiro é lido ao abrir a publicação.
     Também baixa o PDF de qualquer edição desde 03/10/2011. Clicar numa publicação abre o documento inteiro.
   No quadro de cima das duas: a hora da última atualização ao lado do botão do site, a busca exata (a frase digitada) com os
   filtros na mesma linha e, embaixo, os alertas de palavras. */
export const PRIMEIRA_EDICAO = '2011-10-03';
import { html, useState, useEffect, useRef, S, q, useLeitura, adiantarLeitura, lembrado, veTudo, toast, msgErro, dataBR, hojeISO, somaDias, Janela, esc, souAutor, confirmar, tentar, CampoData, qtd } from './base.js?v=1b00bd99';
import { DIAS_GUARDADOS, marcarFrases, separarParte, juntarPrimeira } from './diario-regras.js?v=fed2d0b8';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

export const PADRAO = 'Indaial';
const SITE_DOE = 'https://portal.doe.sea.sc.gov.br/';
const funcao = async (body) => {
  const { data, error } = await S.sb.functions.invoke('legislacao', { body });
  if (data?.erro) throw new Error(data.erro);
  if (error) throw new Error('A função de legislação não respondeu. Ela já foi publicada no Supabase?');
  return data;
};

/* Texto com as frases procuradas marcadas (HTML seguro). */
export const marcar = (texto, frases) => marcarFrases(texto, frases).map((p) => (p.m ? `<mark>${esc(p.t)}</mark>` : esc(p.t))).join('');
const curto = (s, n = 420) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

/* A lista mostra as 50 primeiras e, a cada clique no fim, mais 100. */
const PRIMEIROS = 50, MAIS = 100;
/* Primeiro dia guardado (os alertas novos procuram desde aí). */
const inicioGuardado = () => somaDias(hojeISO(), -DIAS_GUARDADOS);

const ALERTAS = ['doe-alertas', () => q(S.sb.from('doe_alertas').select('*').order('termo'))];
/* Lista lida do banco em partes. `funcaoBanco` recebe os filtros e o fim da parte anterior (depois_data, depois_id).
   Filtro novo começa de novo; publicação nova atualiza só a primeira parte. filtros = null: não há o que buscar. */
const lerParte = async (funcaoBanco, filtros, tamanho, fim) => separarParte(await q(S.sb.rpc(funcaoBanco,
  { ...filtros, depois_data: fim?.data ?? null, depois_id: fim?.id ?? null, limite: tamanho + 1 })), tamanho);
const primeiraParte = (funcaoBanco, filtros) => [funcaoBanco + ':' + JSON.stringify(filtros), () => (filtros ? lerParte(funcaoBanco, filtros, PRIMEIROS) : { lista: [], haMais: false })];
function usePartes(funcaoBanco, tabela, filtros) {
  const [chave, lerPrimeira] = primeiraParte(funcaoBanco, filtros), vale = useRef(chave); vale.current = chave;
  const [st, set] = useState(() => ({ chave, lista: null, haMais: false, ...lembrado(chave) })), [lendo, setLendo] = useState(false);
  const ler = (tamanho, fim) => lerParte(funcaoBanco, filtros, tamanho, fim);
  const { dados: primeira, erro } = useLeitura([chave, lerPrimeira], [tabela]);
  useEffect(() => { if (primeira && lembrado(chave) === primeira) set((a) => ({ chave, ...juntarPrimeira(primeira, a.chave === chave && a.lista ? a : null) })); }, [primeira, chave]);
  const mais = async () => {
    setLendo(true);
    try {
      const parte = await ler(MAIS, st.lista[st.lista.length - 1]);
      if (vale.current === chave) set((a) => { const ja = new Set(a.lista.map((p) => p.id)); return { ...a, lista: [...a.lista, ...parte.lista.filter((p) => !ja.has(p.id))], haMais: parte.haMais }; });
    } catch (e) { toast(msgErro(e)); } finally { setLendo(false); }
  };
  return { dados: st.chave === chave ? st.lista : null, haMais: st.haMais, erro, mais, lendo };
}
const BotaoMais = ({ partes }) => partes.dados && partes.haMais ? html`<div class="vs-dom-mais"><button type="button" onClick=${partes.mais} disabled=${partes.lendo}>${partes.lendo ? 'Carregando…' : `Mostrar mais ${MAIS}`}</button>
  <small class="muted">Mostrando ${partes.dados.length}.</small></div>` : '';

/* Texto inteiro de uma publicação: o guardado no banco ou, se ainda não há, o que a função lê no site do Diário.
   Volta { texto, resumo }: sem texto, a tela mostra o resumo. */
export function useTexto(tabela, acao, id) {
  const [st, set] = useState({ texto: '', resumo: '', erro: '', carregando: true });
  useEffect(() => {
    let vivo = true;
    (async () => {
      let resumo = '';
      try {
        const [g] = await q(S.sb.from(tabela).select('texto,resumo').eq('id', id));
        resumo = g?.resumo || '';
        const texto = g?.texto || (await funcao({ acao, id })).texto;
        if (vivo) set({ texto, resumo, erro: '', carregando: false });
      } catch (e) { if (vivo) set({ texto: '', resumo, erro: msgErro(e), carregando: false }); }
    })();
    return () => { vivo = false; };
  }, [id]);
  return st;
}

function Documento({ p, palavras, onFechar }) {
  const { texto, resumo, erro, carregando } = useTexto('doe_publicacoes', 'doe_texto', p.id);
  return html`<${Janela} titulo=${`${p.assunto || 'Publicação'} · ${dataBR(p.data)}`} onFechar=${onFechar} larga>
    <p class="note">Diário Oficial de SC · Edição ${p.edicao} de ${dataBR(p.data)} · Publicação nº ${p.id}${p.categoria ? ' · ' + p.categoria : ''}</p>
    <div class="vs-linha" style="margin-bottom:10px">
      ${p.extrato_url ? html`<a class="vs-btn" href=${p.extrato_url} target="_blank" rel="noopener noreferrer">Abrir no portal do Diário Oficial</a>` : ''}
      ${p.pdf_url ? html`<a class="vs-btn" href=${p.pdf_url} target="_blank" rel="noopener noreferrer">PDF da edição inteira</a>` : ''}
    </div>
    ${carregando ? html`<p class="muted">Buscando o texto completo no portal…</p>` : ''}
    ${erro ? html`<p class="note">${erro} Mostrando o resumo guardado.</p>` : ''}
    <div class="vs-doe-texto" dangerouslySetInnerHTML=${{ __html: marcar(texto || resumo || p.resumo || p.inicio, palavras) }}></div>
  <//>`;
}

/* Hora da última atualização, ao lado do botão que abre o site do Diário. */
const Atualizado = ({ quando }) => (quando ? html`<small class="muted" title="Última atualização do Diário">Atualizado em ${dataHora(quando)}</small>` : '');
const dataHora = (q) => { const d = new Date(q); return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
/* Campo da busca exata, o primeiro do quadro. */
const CampoBusca = ({ valor, onTroca, exemplo }) => html`<label class="vs-dio-campo vs-dio-busca"><span class="vs-doe-rot">Buscar a palavra ou frase exata</span>
  <input type="search" placeholder=${exemplo} value=${valor} onInput=${(e) => onTroca(e.target.value)} /></label>`;

/* Baixar: escolhe o dia e o app lista as edições daquele dia, com o PDF oficial. */
function Baixar({ ultima }) {
  const [dia, setDia] = useState(hojeISO()), [eds, setEds] = useState(null), [ocupado, setOcupado] = useState(false);
  const buscar = async (d) => {
    setDia(d); setEds(null); if (!d) return;
    if (d < PRIMEIRA_EDICAO || d > hojeISO()) { toast('O portal tem edições de 03/10/2011 até hoje.'); return; }
    setOcupado(true);
    try {
      const guardadas = await q(S.sb.from('doe_edicoes').select('*').eq('data', d).order('numero'));
      setEds(guardadas.length ? guardadas : (await funcao({ acao: 'doe_edicoes', data: d })).edicoes);
    } catch (e) { toast(msgErro(e)); setEds([]); } finally { setOcupado(false); }
  };
  useEffect(() => { buscar(ultima || hojeISO()); }, [ultima]);
  return html`<div class="vs-dio-campo"><span class="vs-doe-rot">Baixar a edição do dia</span>
    <div class="vs-linha"><${CampoData} title="Dia da edição (desde 03/10/2011)" min=${PRIMEIRA_EDICAO} max=${hojeISO()} valor=${dia} onTroca=${(v) => v && buscar(v)} />
      ${ocupado ? html`<span class="muted">Procurando…</span>` : eds && !eds.length ? html`<span class="muted">Sem edição neste dia.</span>`
      : (eds || []).map((e) => html`<a class="vs-btn" href=${e.pdf_url} target="_blank" rel="noopener noreferrer" download><${IconeBaixar} />Edição ${e.numero}${e.tipo && e.tipo !== 'Ordinária' ? ' (' + e.tipo + ')' : ''}</a>`)}</div>
  </div>`;
}

/* Alertas: palavras procuradas no Diário Oficial inteiro a cada coleta (avisam nos Informes gerais). */
function Alertas({ onVer, contagem }) {
  const [termo, setTermo] = useState(''), [ocupado, setOcupado] = useState(false);
  const { dados } = useLeitura(ALERTAS, ['doe_alertas']);
  const criar = async (e) => {
    e.preventDefault(); const t = termo.trim(); if (t.length < 3) { toast('Escreva pelo menos 3 letras.'); return; }
    setOcupado(true);
    try {
      await tentar(() => q(S.sb.from('doe_alertas').insert({ termo: t })), 'Alerta criado. Procurando no último ano…');
      const r = await funcao({ acao: 'doe_buscar', termo: t, de: inicioGuardado(), ate: hojeISO() });
      toast(`"${t}": ${qtd(r.achadas, 'publicação', 'publicações')} no Diário do Estado no último ano.`); setTermo(''); dispatchEvent(new Event('vs-mudou')); onVer(t);
    } catch (err) { /* tentar já avisou */ } finally { setOcupado(false); }
  };
  const apagar = async (a) => { if (await confirmar(`Apagar o alerta "${a.termo}"?`, { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('doe_alertas').delete().eq('id', a.id)), 'Alerta apagado.'); };
  return html`<div class="vs-dio-alertas"><span class="vs-doe-rot" title="A cada coleta o app procura estas palavras no Diário Oficial inteiro. Só você vê os seus alertas.">Meus alertas <small class="muted">(só você vê)</small></span>
    <div class="vs-linha">
      ${(dados || []).map((a) => html`<span class="vs-doe-alerta">
        <a href="#" onClick=${(e) => { e.preventDefault(); onVer(a.termo); }}>${a.termo}${contagem?.[a.termo.toLowerCase()] ? html` <b class="vs-doe-num">${contagem[a.termo.toLowerCase()]}</b>` : ''}</a>
        ${souAutor(a) ? html`<button type="button" class="link-btn" title="Apagar alerta" onClick=${() => apagar(a)}>✕</button>` : ''}</span>`)}
      <form class="vs-linha" onSubmit=${criar}><input placeholder="Nova palavra" value=${termo} maxlength="80" onInput=${(e) => setTermo(e.target.value)} style="width:170px" />
        <button disabled=${ocupado}>${ocupado ? 'Criando…' : '+ Alerta'}</button></form>
    </div>
  </div>`;
}

const RESUMO_DOE = ['doe-resumo', async () => {
  const [r, alertas] = await Promise.all([q(S.sb.rpc('doe_resumo')), S.sb.from('doe_alertas').select('termo').then((x) => x.data || [])]);
  // Na lista de cidades entram só Indaial e os alertas da própria pessoa (os alertas dos outros são deles).
  return { ...r, termos: [...new Set([PADRAO, ...alertas.map((a) => a.termo)])].sort((a, b) => a.localeCompare(b)) };
}];
const filtrosDoe = (busca, termo) => ({ q: busca || null, termo: termo || null });
function DiarioEstado() {
  const [termo, setTermo] = useState(PADRAO), [escrito, setEscrito] = useState(''), [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState(null), [ocupado, setOcupado] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBusca(escrito.trim()), 350); return () => clearTimeout(t); }, [escrito]);
  const partes = usePartes('listar_doe', 'doe_publicacoes', filtrosDoe(busca, termo));
  const { dados, erro } = partes;
  const extra = useLeitura(RESUMO_DOE, ['doe_publicacoes', 'legis_coletas', 'doe_edicoes', 'doe_alertas']).dados;
  const coletar = async () => {
    setOcupado(true);
    try { const r = await funcao({ acao: 'coletar' }); toast(`Coleta feita: ${qtd(r.doe, 'publicação nova', 'publicações novas')} no Diário Oficial.`); dispatchEvent(new Event('vs-mudou')); }
    catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  const palavras = [termo, busca];
  const lista = dados || [];
  return html`<div>
    <div class="panel vs-doe-topo">
      <div class="vs-cab"><h2>Diário Oficial de SC</h2>
        <div class="vs-linha">
          <${Atualizado} quando=${extra?.atualizado} />
          <a class="vs-btn" href=${SITE_DOE} target="_blank" rel="noopener noreferrer">Abrir o site do Diário ↗</a>
          ${veTudo() ? html`<button class="primary" onClick=${coletar} disabled=${ocupado}>${ocupado ? 'Coletando…' : 'Coletar agora'}</button>` : ''}
        </div></div>
      <div class="vs-dio-filtros">
        <${CampoBusca} valor=${escrito} onTroca=${setEscrito} exemplo="Ex.: extrato de contrato" />
        <label class="vs-dio-campo"><span class="vs-doe-rot">Cidade ou alerta</span>
          <select value=${termo} onChange=${(e) => setTermo(e.target.value)}>
            ${(extra?.termos || [PADRAO]).map((t) => html`<option value=${t}>${t}${t === PADRAO ? ' (padrão)' : ''}</option>`)}
            <option value="">Todas</option>
          </select></label>
        <${Baixar} ultima=${extra?.edicao} />
      </div>
      <${Alertas} onVer=${setTermo} contagem=${extra?.alertas} />
    </div>
    <div class="panel">
      <p class="note">${dados ? `${partes.haMais ? `Mais de ${lista.length} publicações` : qtd(lista.length, 'publicação', 'publicações')}${termo ? ' com "' + termo + '"' : ''}${busca ? ' e "' + busca + '"' : ''}.` : 'Carregando…'} ${erro ? ' ' + erro : ''}</p>
      ${dados && !lista.length ? html`<p class="vs-vazio">Nada guardado neste filtro. ${veTudo() ? 'Use "Coletar agora".' : 'Aguarde a próxima coleta.'}</p>` : ''}
      ${lista.map((p, i) => html`<article class=${'vs-doe-item' + (i > 0 && lista[i - 1].data !== p.data ? ' outro-dia' : '')} key=${p.id}>
        <div class="vs-doe-meta"><b>${dataBR(p.data)}</b><span>Edição ${p.edicao}</span>${p.assunto ? html`<span class="vs-tag" style="--tag:#64748b">${p.assunto}</span>` : ''}<span class="muted">${p.categoria}</span></div>
        <p dangerouslySetInnerHTML=${{ __html: marcar(curto(p.resumo), palavras) }}></p>
        <div class="vs-linha"><button class="link-btn" onClick=${() => setAberta(p)}>Ver documento inteiro</button>
          ${p.pdf_url ? html`<a href=${p.pdf_url} target="_blank" rel="noopener noreferrer" class="muted">PDF da edição</a>` : ''}</div>
      </article>`)}
      <${BotaoMais} partes=${partes} />
    </div>
    ${aberta ? html`<${Documento} p=${aberta} palavras=${palavras} onFechar=${() => setAberta(null)} />` : ''}
  </div>`;
}

/* ---------- Diário Oficial dos Municípios (DOM/SC): Indaial ---------- */
/* Página do Município de Indaial no Diário dos Municípios, sempre no dia de hoje. */
const siteDom = (d = hojeISO()) => `https://diariomunicipal.sc.gov.br/?r=pesquisa/municipio&data=${d}&id=170`;
export const ENTIDADES_DOM = ['Prefeitura Municipal de Indaial', 'Câmara de Vereadores de Indaial', 'INDAPREV', 'Convênio de Trânsito'];
const nomeEntidade = (e) => /^INDAPREV/i.test(e) ? 'INDAPREV' : /^Indaial$/i.test(e) ? 'Convênio de Trânsito' : e;

function DocumentoDom({ p, palavras, onFechar }) {
  const { texto, resumo, erro, carregando } = useTexto('dom_publicacoes', 'dom_texto', p.id);
  return html`<${Janela} titulo=${`${p.titulo || 'Publicação'} · ${dataBR(p.data)}`} onFechar=${onFechar} larga>
    <p class="note">Diário Oficial dos Municípios · ${nomeEntidade(p.entidade)} · ${p.categoria} · Código do ato ${p.id}</p>
    <div class="vs-linha" style="margin-bottom:10px">
      <a class="vs-btn" href=${'https://diariomunicipal.sc.gov.br/atos/' + p.id} target="_blank" rel="noopener noreferrer">Abrir no site do Diário</a>
      ${p.original_url || p.pdf_url ? html`<a class="vs-btn" href=${p.original_url || p.pdf_url} target="_blank" rel="noopener noreferrer">Arquivo original</a>` : ''}
    </div>
    ${carregando ? html`<p class="muted">Buscando o texto completo no Diário dos Municípios…</p>` : ''}
    ${erro ? html`<p class="note">${erro} Mostrando o resumo guardado.</p>` : ''}
    <div class="vs-doe-texto" dangerouslySetInnerHTML=${{ __html: marcar(texto || resumo || p.resumo || p.inicio, palavras) }}></div>
  <//>`;
}

/* Tipos escondidos pelas caixas de seleção (guardado neste aparelho; tipo novo aparece marcado). */
const lerOcultos = () => { try { return JSON.parse(localStorage.getItem('vs_dom_ocultos') || '[]'); } catch { return []; } };
const dataCurta = (d) => d.split('-').reverse().join('/');
/* Uma publicação na lista, como no site do Diário: título, número, data, tipo e órgão, e o começo do texto. */
function LinhaDom({ p, palavras, onAbrir, outroDia }) {
  const inicio = curto(p.inicio, 520).replace(/…$/, ' ...');
  const abrir = (e) => { if (e.target.closest('a')) return; onAbrir(p); };
  return html`<article class=${'vs-dom-linha' + (outroDia ? ' outro-dia' : '')} role="button" tabindex="0" onClick=${abrir}
      onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAbrir(p); } }}>
    <h3 dangerouslySetInnerHTML=${{ __html: marcar(p.titulo || 'Publicação', palavras) }}></h3>
    <div class="vs-dom-meta">N.º ${p.id} - ${dataCurta(p.data)} - ${p.categoria} - ${p.entidade}</div>
    ${p.original_url || p.pdf_url ? html`<div class="vs-dom-links"><a href=${p.original_url || p.pdf_url} target="_blank" rel="noopener noreferrer">[Abrir/Salvar Original]</a></div>` : ''}
    <p dangerouslySetInnerHTML=${{ __html: marcar(inicio, palavras) }}></p>
  </article>`;
}

const TIPOS_DOM = ['dom-tipos', () => q(S.sb.rpc('dom_tipos'))], RESUMO_DOM = ['dom-resumo', () => q(S.sb.rpc('dom_resumo'))];
/* Os tipos marcados e os filtros da lista. null: todos os tipos foram desmarcados. */
const filtrosDom = (tipos, ocultos, busca, entidade) => {
  const visiveis = tipos.map((t) => t.categoria).filter((c) => !ocultos.includes(c)), filtrando = tipos.length > 0 && visiveis.length < tipos.length;
  return { visiveis, filtrando, filtros: filtrando && !visiveis.length ? null : { q: busca || null, categorias: filtrando ? visiveis : null, quem: entidade || null } };
};
function DiarioMunicipal() {
  const [escrito, setEscrito] = useState(''), [busca, setBusca] = useState(''), [entidade, setEntidade] = useState('');
  const [aberta, setAberta] = useState(null), [ocupado, setOcupado] = useState(false);
  const [ocultos, setOcultosEst] = useState(lerOcultos), [verTipos, setVerTipos] = useState(false);
  const setOcultos = (l) => { setOcultosEst(l); try { localStorage.setItem('vs_dom_ocultos', JSON.stringify(l)); } catch { /* sem localStorage */ } };
  useEffect(() => { const t = setTimeout(() => setBusca(escrito.trim()), 350); return () => clearTimeout(t); }, [escrito]);
  const tipos = useLeitura(TIPOS_DOM, ['dom_publicacoes']).dados || [];
  const { visiveis, filtrando, filtros } = filtrosDom(tipos, ocultos, busca, entidade);
  const partes = usePartes('listar_dom', 'dom_publicacoes', filtros);
  const { dados, erro, haMais } = partes;
  const extra = useLeitura(RESUMO_DOM, ['dom_publicacoes', 'dom_dias', 'doe_alertas']).dados;
  const buscar = async () => {
    setOcupado(true);
    try {
      const r = await funcao({ acao: 'dom_coletar' });
      toast(r.recente ? 'O Diário dos Municípios foi conferido agora há pouco. Tente de novo em 2 minutos.'
        : `Pronto: ${qtd(r.novas, 'publicação nova', 'publicações novas')} de Indaial${r.textos ? `, texto inteiro de ${r.textos}` : ''}.`);
      dispatchEvent(new Event('vs-mudou'));
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  const alternar = (c) => setOcultos(ocultos.includes(c) ? ocultos.filter((x) => x !== c) : [...ocultos, c]);
  const lista = dados || [];
  const palavras = [busca];
  return html`<div>
    <div class="panel vs-doe-topo">
      <div class="vs-cab"><h2>Diário Oficial dos Municípios · Indaial</h2>
        <div class="vs-linha">
          <${Atualizado} quando=${extra?.atualizado} />
          <a class="vs-btn" href=${siteDom()} target="_blank" rel="noopener noreferrer" title="Abre o Diário dos Municípios em Indaial, no dia de hoje">Abrir o site do Diário ↗</a>
          <button class="primary" onClick=${buscar} disabled=${ocupado} title="Procura agora no site do Diário dos Municípios as publicações novas de Indaial">${ocupado ? 'Buscando… (até 2 minutos)' : 'Buscar'}</button>
        </div></div>
      <div class="vs-dio-filtros">
        <${CampoBusca} valor=${escrito} onTroca=${setEscrito} exemplo="Ex.: alvará sanitário" />
        <label class="vs-dio-campo"><span class="vs-doe-rot">Quem publicou</span>
          <select value=${entidade} onChange=${(e) => setEntidade(e.target.value)}>
            <option value="">Todos de Indaial</option>
            ${ENTIDADES_DOM.map((t) => html`<option value=${t}>${t}</option>`)}
          </select></label>
        <div class="vs-dio-campo"><span class="vs-doe-rot">Tipos de publicação</span>
          <button type="button" class="vs-dio-tipos" onClick=${() => setVerTipos(!verTipos)} aria-expanded=${verTipos}>
            ${filtrando ? `${visiveis.length} de ${tipos.length} marcados` : 'Todos'} <span aria-hidden="true">${verTipos ? '▴' : '▾'}</span></button></div>
      </div>
      ${verTipos ? html`<div class="vs-dom-tipos vs-dom-tipos-lista">
          ${tipos.map((t) => html`<label key=${t.categoria}><input type="checkbox" checked=${!ocultos.includes(t.categoria)} onChange=${() => alternar(t.categoria)} />
            ${t.categoria} <small class="muted">${t.total}</small></label>`)}
          <span class="vs-linha"><button type="button" class="link-btn" onClick=${() => setOcultos([])}>Marcar todos</button>
            <button type="button" class="link-btn" onClick=${() => setOcultos(tipos.map((t) => t.categoria))}>Desmarcar todos</button></span>
        </div>` : ''}
      <${Alertas} onVer=${(t) => { setEscrito(t); setBusca(t); }} contagem=${extra?.alertas} />
    </div>
    <div class="panel">
      <p class="note">${dados ? `${haMais ? `Mais de ${lista.length} publicações` : qtd(lista.length, 'publicação', 'publicações')}${busca ? ' com "' + busca + '"' : ''}${filtrando ? ' nos tipos marcados' : ''}. Clique numa publicação para ler inteira.` : 'Carregando…'} ${erro ? ' ' + erro : ''}</p>
      ${dados && !lista.length ? html`<p class="vs-vazio">${filtrando && !visiveis.length ? 'Nenhum tipo marcado: marque pelo menos um em "Tipos de publicação".'
        : 'Nada guardado neste filtro. Use "Buscar" para procurar agora no site.'}</p>` : ''}
      ${lista.map((p, i) => html`<${LinhaDom} key=${p.id} p=${p} outroDia=${i > 0 && lista[i - 1].data !== p.data} palavras=${palavras} onAbrir=${setAberta} />`)}
      <${BotaoMais} partes=${partes} />
    </div>
    ${aberta ? html`<${DocumentoDom} p=${aberta} palavras=${palavras} onFechar=${() => setAberta(null)} />` : ''}
  </div>`;
}

/* A aba: Diário dos Municípios (padrão) ou Diário do Estado; a escolha fica guardada neste aparelho. */
const lerParteAberta = () => { try { return localStorage.getItem('vs_diario_parte') || 'dom'; } catch { return 'dom'; } };
DiarioOficial.adiantar = async () => {
  adiantarLeitura(ALERTAS);
  if (lerParteAberta() !== 'dom') return Promise.all([adiantarLeitura(RESUMO_DOE), adiantarLeitura(primeiraParte('listar_doe', filtrosDoe('', PADRAO)))]);
  await Promise.all([adiantarLeitura(TIPOS_DOM), adiantarLeitura(RESUMO_DOM)]);
  return adiantarLeitura(primeiraParte('listar_dom', filtrosDom(lembrado(TIPOS_DOM[0]) || [], lerOcultos(), '', '').filtros));
};
export function DiarioOficial() {
  const [parte, setParte] = useState(lerParteAberta);
  const ir = (p) => { setParte(p); try { localStorage.setItem('vs_diario_parte', p); } catch { /* sem localStorage */ } };
  return html`<div>
    <div class="vs-abas-mini">
      <button type="button" class=${parte === 'dom' ? 'ativo' : ''} onClick=${() => ir('dom')}>Diário dos Municípios (Indaial)</button>
      <button type="button" class=${parte === 'doe' ? 'ativo' : ''} onClick=${() => ir('doe')}>Diário do Estado (SC)</button>
    </div>
    ${parte === 'dom' ? html`<${DiarioMunicipal} />` : html`<${DiarioEstado} />`}
  </div>`;
}
