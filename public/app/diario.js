/* Aba Diário Oficial, em duas partes:
   - Diário dos Municípios (padrão): tudo o que as entidades de Indaial publicam no Diário Oficial dos Municípios de SC (DOM/SC),
     trazido pela coleta diária; busca sem acento dentro do texto, filtro por entidade e o documento inteiro ao clicar.
   - Diário do Estado: publicações do Diário Oficial de SC guardadas pela coleta. Abre mostrando só Indaial.
   Os dois guardam sempre o último ano. São milhares de publicações: a lista vem do banco em partes (50 e depois mais 100 por
   clique), só com o começo de cada texto; o texto inteiro é lido ao abrir a publicação.
     Quadro de cima curto: alertas de palavras, cidade, última atualização, baixar o PDF de qualquer edição desde 03/10/2011
     e abrir o site do Diário. Clicar numa publicação abre o documento inteiro. */
export const PRIMEIRA_EDICAO = '2011-10-03';
import { html, useState, useEffect, useRef, S, q, useDados, veTudo, toast, msgErro, dataBR, hojeISO, somaDias, Janela, quandoBR, nomePessoa, esc, souAutor, confirmar, tentar, CampoData } from './base.js?v=9';
import { DIAS_GUARDADOS, separarParte, juntarPrimeira } from './diario-regras.js?v=1';
import { IconeBaixar } from './icone-baixar.js?v=1';

export const PADRAO = 'Indaial';
const SITE_DOE = 'https://portal.doe.sea.sc.gov.br/';
const funcao = async (body) => {
  const { data, error } = await S.sb.functions.invoke('legislacao', { body });
  if (data?.erro) throw new Error(data.erro);
  if (error) throw new Error('A função de legislação não respondeu. Ela já foi publicada no Supabase?');
  return data;
};

/* Texto com as palavras procuradas marcadas (HTML seguro). */
export function marcar(texto, palavras) {
  const t = esc(texto);
  const ps = palavras.filter((p) => p && p.length >= 3).map((p) => esc(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return ps.length ? t.replace(new RegExp('(' + ps.join('|') + ')', 'gi'), '<mark>$1</mark>') : t;
}
const curto = (s, n = 420) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

/* A lista mostra as 50 primeiras e, a cada clique no fim, mais 100. */
const PRIMEIROS = 50, MAIS = 100;
/* Primeiro dia guardado. */
const inicioGuardado = () => somaDias(hojeISO(), -DIAS_GUARDADOS);

/* Lista lida do banco em partes. `funcaoBanco` recebe os filtros e o fim da parte anterior (depois_data, depois_id).
   Filtro novo começa de novo; publicação nova atualiza só a primeira parte. filtros = null: não há o que buscar. */
function usePartes(funcaoBanco, tabela, filtros) {
  const chave = JSON.stringify(filtros), vale = useRef(chave); vale.current = chave;
  const [st, set] = useState({ chave: '', lista: null, haMais: false }), [lendo, setLendo] = useState(false);
  const ler = async (tamanho, fim) => separarParte(await q(S.sb.rpc(funcaoBanco,
    { ...filtros, depois_data: fim?.data ?? null, depois_id: fim?.id ?? null, limite: tamanho + 1 })), tamanho);
  const { erro } = useDados(async () => {
    const nova = filtros ? await ler(PRIMEIROS) : { lista: [], haMais: false };
    if (vale.current === chave) set((a) => ({ chave, ...juntarPrimeira(nova, a.chave === chave ? a : null) }));
  }, [tabela], [chave]);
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
function useTexto(tabela, acao, id) {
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
  return html`<div class="vs-doe-item-topo"><span class="vs-doe-rot">Baixar</span>
    <div class="vs-linha"><${CampoData} title="Dia da edição (desde 03/10/2011)" min=${PRIMEIRA_EDICAO} max=${hojeISO()} valor=${dia} onTroca=${(v) => v && buscar(v)} />
      ${ocupado ? html`<span class="muted">Procurando…</span>` : eds && !eds.length ? html`<span class="muted">Sem edição neste dia.</span>`
      : (eds || []).map((e) => html`<a class="vs-btn" href=${e.pdf_url} target="_blank" rel="noopener noreferrer" download><${IconeBaixar} />Edição ${e.numero}${e.tipo && e.tipo !== 'Ordinária' ? ' (' + e.tipo + ')' : ''}</a>`)}</div>
  </div>`;
}

/* Alertas: palavras procuradas no Diário Oficial inteiro a cada coleta (avisam nos Informes gerais). */
function Alertas({ onVer, contagem }) {
  const [termo, setTermo] = useState(''), [ocupado, setOcupado] = useState(false);
  const { dados } = useDados(() => q(S.sb.from('doe_alertas').select('*').order('termo')), ['doe_alertas']);
  const criar = async (e) => {
    e.preventDefault(); const t = termo.trim(); if (t.length < 3) { toast('Escreva pelo menos 3 letras.'); return; }
    setOcupado(true);
    try {
      await tentar(() => q(S.sb.from('doe_alertas').insert({ termo: t })), 'Alerta criado. Procurando no último ano…');
      const r = await funcao({ acao: 'doe_buscar', termo: t, de: inicioGuardado(), ate: hojeISO() });
      toast(`"${t}": ${r.achadas} publicação(ões) no Diário do Estado no último ano.`); setTermo(''); dispatchEvent(new Event('vs-mudou')); onVer(t);
    } catch (err) { /* tentar já avisou */ } finally { setOcupado(false); }
  };
  const apagar = async (a) => { if (await confirmar(`Apagar o alerta "${a.termo}"?`, { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('doe_alertas').delete().eq('id', a.id)), 'Alerta apagado.'); };
  return html`<div class="vs-doe-item-topo vs-doe-alertas"><span class="vs-doe-rot" title="A cada coleta o app procura estas palavras no Diário Oficial inteiro. Só você vê os seus alertas.">🔔 Meus alertas <small class="muted">(só você vê)</small></span>
    <div class="vs-linha">
      ${(dados || []).map((a) => html`<span class="vs-doe-alerta">
        <a href="#" onClick=${(e) => { e.preventDefault(); onVer(a.termo); }}>${a.termo}${contagem?.[a.termo.toLowerCase()] ? html` <b class="vs-doe-num">${contagem[a.termo.toLowerCase()]}</b>` : ''}</a>
        ${souAutor(a) ? html`<button type="button" class="link-btn" title="Apagar alerta" onClick=${() => apagar(a)}>✕</button>` : ''}</span>`)}
      <form class="vs-linha" onSubmit=${criar}><input placeholder="Nova palavra" value=${termo} maxlength="80" onInput=${(e) => setTermo(e.target.value)} style="width:170px" />
        <button disabled=${ocupado}>${ocupado ? 'Criando…' : '+ Alerta'}</button></form>
    </div>
  </div>`;
}

function DiarioEstado() {
  const [termo, setTermo] = useState(PADRAO), [escrito, setEscrito] = useState(''), [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState(null), [ocupado, setOcupado] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBusca(escrito.trim()), 350); return () => clearTimeout(t); }, [escrito]);
  const partes = usePartes('listar_doe', 'doe_publicacoes', { q: busca || null, termo: termo || null });
  const { dados, erro } = partes;
  const extra = useDados(async () => {
    const [r, alertas] = await Promise.all([q(S.sb.rpc('doe_resumo')), S.sb.from('doe_alertas').select('termo').then((x) => x.data || [])]);
    // Na lista de cidades entram só Indaial e os alertas da própria pessoa (os alertas dos outros são deles).
    return { ...r, termos: [...new Set([PADRAO, ...alertas.map((a) => a.termo)])].sort((a, b) => a.localeCompare(b)) };
  }, ['doe_publicacoes', 'legis_coletas', 'doe_edicoes', 'doe_alertas']).dados;
  const coletar = async () => {
    setOcupado(true);
    try { const r = await funcao({ acao: 'coletar' }); toast(`Coleta feita: ${r.doe || 0} publicação(ões) nova(s) no Diário Oficial.`); dispatchEvent(new Event('vs-mudou')); }
    catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  const palavras = [termo, ...busca.split(/\s+/)];
  const lista = dados || [];
  return html`<div>
    <div class="panel vs-doe-topo">
      <div class="vs-cab"><h2>Diário Oficial de SC</h2>
        <div class="vs-linha">
          <a class="vs-btn" href=${SITE_DOE} target="_blank" rel="noopener noreferrer">Abrir o site do Diário ↗</a>
          ${veTudo() ? html`<button class="primary" onClick=${coletar} disabled=${ocupado}>${ocupado ? 'Coletando…' : 'Coletar agora'}</button>` : ''}
        </div></div>
      <div class="vs-doe-grade">
        <${Alertas} onVer=${setTermo} contagem=${extra?.alertas} />
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Cidade</span>
          <select value=${termo} onChange=${(e) => setTermo(e.target.value)} style="width:auto">
            ${(extra?.termos || [PADRAO]).map((t) => html`<option value=${t}>${t}${t === PADRAO ? ' (padrão)' : ''}</option>`)}
            <option value="">Todas</option>
          </select></div>
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Buscar no resumo</span>
          <input type="search" placeholder="Ex.: convênio, licitação" value=${escrito} onInput=${(e) => setEscrito(e.target.value)} style="width:180px" /></div>
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Última atualização</span>
          <span>${extra?.edicao ? html`Edição ${extra.edicao.numero} de ${dataBR(extra.edicao.data)}` : 'Nenhuma edição guardada ainda'}${extra?.coleta ? html`<br /><small class="muted">coleta ${quandoBR(extra.coleta)}</small>` : ''}${extra?.primeira ? html`<br /><small class="muted">guardado desde ${dataBR(extra.primeira)} (sempre o último ano)</small>` : ''}</span></div>
        <${Baixar} ultima=${extra?.edicao?.data} />
      </div>
    </div>
    <div class="panel">
      <p class="note">${dados ? `${lista.length}${partes.haMais ? '+' : ''} publicação(ões)${termo ? ' com "' + termo + '"' : ''}${busca ? ' e "' + busca + '"' : ''}.` : 'Carregando…'} ${erro ? ' ' + erro : ''}</p>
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

function DiarioMunicipal() {
  const [escrito, setEscrito] = useState(''), [busca, setBusca] = useState(''), [entidade, setEntidade] = useState('');
  const [aberta, setAberta] = useState(null), [ocupado, setOcupado] = useState(false);
  // Exibir: só as do dia escolhido ou contínuo (todas as datas, das mais novas para as mais antigas); a escolha fica neste aparelho.
  const [modo, setModoEst] = useState(() => { try { return localStorage.getItem('vs_dom_modo') === 'continuo' ? 'continuo' : 'dia'; } catch { return 'dia'; } });
  const setModo = (m) => { setModoEst(m); try { localStorage.setItem('vs_dom_modo', m); } catch { /* sem localStorage */ } };
  const [diaEscolhido, setDia] = useState(hojeISO());
  const dia = modo === 'dia' ? diaEscolhido : ''; // '' = todas as datas
  const [ocultos, setOcultosEst] = useState(lerOcultos), [verTipos, setVerTipos] = useState(false);
  const setOcultos = (l) => { setOcultosEst(l); try { localStorage.setItem('vs_dom_ocultos', JSON.stringify(l)); } catch { /* sem localStorage */ } };
  useEffect(() => { const t = setTimeout(() => setBusca(escrito.trim()), 350); return () => clearTimeout(t); }, [escrito]);
  const tipos = useDados(() => q(S.sb.rpc('dom_tipos')), ['dom_publicacoes']).dados || [];
  const visiveis = tipos.map((t) => t.categoria).filter((c) => !ocultos.includes(c));
  const filtrando = tipos.length > 0 && visiveis.length < tipos.length;
  const partes = usePartes('listar_dom', 'dom_publicacoes', filtrando && !visiveis.length ? null
    : { q: busca || null, de: dia || null, ate: dia || null, categorias: filtrando ? visiveis : null, quem: entidade || null });
  const { dados, erro, haMais } = partes;
  const extra = useDados(() => q(S.sb.rpc('dom_resumo', { dia: dia || null })), ['dom_publicacoes', 'dom_dias', 'doe_alertas'], [dia]).dados;
  const buscar = async () => {
    setOcupado(true);
    try {
      const r = await funcao({ acao: 'dom_coletar' });
      toast(r.recente ? 'O Diário dos Municípios foi conferido agora há pouco. Tente de novo em 2 minutos.'
        : `Pronto: ${r.novas || 0} publicação(ões) nova(s) de Indaial${r.textos ? `, texto inteiro de ${r.textos}` : ''}.`);
      dispatchEvent(new Event('vs-mudou'));
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  const alternar = (c) => setOcultos(ocultos.includes(c) ? ocultos.filter((x) => x !== c) : [...ocultos, c]);
  const lista = dados || [];
  const anterior = dia ? extra?.anterior : null;
  const diaAntigo = dia && dia < somaDias(hojeISO(), -30); // a busca do botão só confere os últimos 30 dias
  const palavras = busca.split(/\s+/);
  return html`<div>
    <div class="panel vs-doe-topo">
      <div class="vs-cab"><h2>Diário Oficial dos Municípios · Indaial</h2>
        <div class="vs-linha">
          <a class="vs-btn" href=${siteDom()} target="_blank" rel="noopener noreferrer" title="Abre o Diário dos Municípios em Indaial, no dia de hoje">Abrir o site do Diário ↗</a>
          <button class="primary" onClick=${buscar} disabled=${ocupado} title="Procura agora no site do Diário dos Municípios as publicações novas de Indaial">${ocupado ? 'Buscando… (até 2 minutos)' : 'Buscar'}</button>
        </div></div>
      <div class="vs-doe-grade">
        <${Alertas} onVer=${(t) => { setEscrito(t); setBusca(t); }} contagem=${extra?.alertas} />
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Exibir</span>
          <div class="vs-dom-modo" role="radiogroup" aria-label="Exibir">
            <label><input type="radio" name="vs-dom-modo" checked=${modo === 'dia'} onChange=${() => setModo('dia')} /> Só do dia</label>
            <label title="Todas as datas, das mais novas para as mais antigas"><input type="radio" name="vs-dom-modo" checked=${modo === 'continuo'} onChange=${() => setModo('continuo')} /> Contínuo</label>
          </div>
          ${modo === 'dia' ? html`<div class="vs-linha vs-dom-data">
            <button type="button" title="Dia anterior" aria-label="Dia anterior" disabled=${dia <= inicioGuardado()} onClick=${() => setDia(somaDias(dia || hojeISO(), -1))}>‹</button>
            <${CampoData} min=${inicioGuardado()} max=${hojeISO()} valor=${dia} onTroca=${(v) => v && setDia(v)} aria="Data das publicações" />
            <button type="button" title="Dia seguinte" aria-label="Dia seguinte" disabled=${!dia || dia >= hojeISO()} onClick=${() => setDia(somaDias(dia, 1))}>›</button>
          </div>
          <button type="button" class="link-btn" onClick=${() => setDia(hojeISO())} disabled=${dia === hojeISO()}>Hoje</button>` : ''}</div>
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Buscar no texto</span>
          <input type="search" placeholder="Ex.: alvará, vigilância" value=${escrito} onInput=${(e) => setEscrito(e.target.value)} style="width:180px" /></div>
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Quem publicou</span>
          <select value=${entidade} onChange=${(e) => setEntidade(e.target.value)} style="width:auto">
            <option value="">Todos de Indaial</option>
            ${ENTIDADES_DOM.map((t) => html`<option value=${t}>${t}</option>`)}
          </select></div>
        <div class="vs-doe-item-topo"><span class="vs-doe-rot">Última atualização</span>
          <span>${extra?.ultima ? html`Publicações de ${dataBR(extra.primeira)} a ${dataBR(extra.ultima)}` : 'Nada guardado ainda'}${extra?.conferido ? html`<br /><small class="muted">última busca ${quandoBR(extra.conferido)} · sozinha às 6h e 18h</small>` : ''}<br /><small class="muted">fica guardado sempre o último ano</small></span></div>
      </div>
      <div class="vs-dom-tipos">
        <button type="button" class="link-btn" onClick=${() => setVerTipos(!verTipos)} aria-expanded=${verTipos}>
          ${verTipos ? '▾' : '▸'} Tipos de publicação: ${filtrando ? `${visiveis.length} de ${tipos.length} marcados` : 'todos'}</button>
        ${verTipos ? html`<div class="vs-dom-tipos-lista">
          ${tipos.map((t) => html`<label key=${t.categoria}><input type="checkbox" checked=${!ocultos.includes(t.categoria)} onChange=${() => alternar(t.categoria)} />
            ${t.categoria} <small class="muted">${t.total}</small></label>`)}
          <span class="vs-linha"><button type="button" class="link-btn" onClick=${() => setOcultos([])}>Marcar todos</button>
            <button type="button" class="link-btn" onClick=${() => setOcultos(tipos.map((t) => t.categoria))}>Desmarcar todos</button></span>
        </div>` : ''}
      </div>
    </div>
    <div class="panel">
      <p class="note">${dados ? `${lista.length}${haMais ? '+' : ''} publicação(ões)${dia ? ' de ' + dataCurta(dia) : ''}${busca ? ' com "' + busca + '"' : ''}${filtrando ? ' nos tipos marcados' : ''}. Clique numa publicação para ler inteira.` : 'Carregando…'} ${erro ? ' ' + erro : ''}</p>
      ${dados && !lista.length ? html`<p class="vs-vazio">${filtrando && !visiveis.length ? 'Nenhum tipo marcado: marque pelo menos um em "Tipos de publicação".'
        : dia ? html`Nenhuma publicação de Indaial guardada em ${dataCurta(dia)}.${anterior ? html` <button type="button" class="link-btn" onClick=${() => setDia(anterior)}>Ver ${dataCurta(anterior)}, o último dia antes com publicações</button>` : ''} ${diaAntigo ? html`<a href=${siteDom(dia)} target="_blank" rel="noopener noreferrer">Ver este dia no site do Diário ↗</a>` : 'Se acabou de sair, use "Buscar".'}`
        : 'Nada guardado neste filtro. Use "Buscar" para procurar agora no site.'}</p>` : ''}
      ${lista.map((p, i) => html`<${LinhaDom} key=${p.id} p=${p} outroDia=${i > 0 && lista[i - 1].data !== p.data} palavras=${palavras} onAbrir=${setAberta} />`)}
      <${BotaoMais} partes=${partes} />
    </div>
    ${aberta ? html`<${DocumentoDom} p=${aberta} palavras=${palavras} onFechar=${() => setAberta(null)} />` : ''}
  </div>`;
}

/* A aba: Diário dos Municípios (padrão) ou Diário do Estado; a escolha fica guardada neste aparelho. */
export function DiarioOficial() {
  const [parte, setParte] = useState(() => { try { return localStorage.getItem('vs_diario_parte') || 'dom'; } catch { return 'dom'; } });
  const ir = (p) => { setParte(p); try { localStorage.setItem('vs_diario_parte', p); } catch { /* sem localStorage */ } };
  return html`<div>
    <div class="vs-abas-mini">
      <button type="button" class=${parte === 'dom' ? 'ativo' : ''} onClick=${() => ir('dom')}>Diário dos Municípios (Indaial)</button>
      <button type="button" class=${parte === 'doe' ? 'ativo' : ''} onClick=${() => ir('doe')}>Diário do Estado (SC)</button>
    </div>
    ${parte === 'dom' ? html`<${DiarioMunicipal} />` : html`<${DiarioEstado} />`}
  </div>`;
}
