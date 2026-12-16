/* Aba Diário Oficial: publicações do Diário Oficial de SC guardadas pela coleta. Abre mostrando só Indaial;
   dá para ver todas, procurar outra cidade ou assunto no portal e abrir o documento inteiro. */
import { html, useState, useEffect, S, q, useDados, veTudo, toast, msgErro, dataBR, hojeISO, somaDias, Janela, quandoBR, nomePessoa, esc } from './base.js?v=2';

export const PADRAO = 'Indaial';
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

function Documento({ p, palavras, onFechar }) {
  const [texto, setTexto] = useState(p.texto || ''), [erro, setErro] = useState(''), [carregando, setCarregando] = useState(!p.texto);
  useEffect(() => {
    if (p.texto) return;
    let vivo = true;
    funcao({ acao: 'doe_texto', id: p.id }).then((r) => { if (vivo) setTexto(r.texto); })
      .catch((e) => { if (vivo) setErro(msgErro(e)); }).finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [p.id]);
  return html`<${Janela} titulo=${`${p.assunto || 'Publicação'} · ${dataBR(p.data)}`} onFechar=${onFechar} larga>
    <p class="note">Diário Oficial de SC · Edição ${p.edicao} de ${dataBR(p.data)} · Publicação nº ${p.id}${p.categoria ? ' · ' + p.categoria : ''}</p>
    <div class="vs-linha" style="margin-bottom:10px">
      ${p.extrato_url ? html`<a class="vs-btn" href=${p.extrato_url} target="_blank" rel="noopener noreferrer">Abrir no portal do Diário Oficial</a>` : ''}
      ${p.pdf_url ? html`<a class="vs-btn" href=${p.pdf_url} target="_blank" rel="noopener noreferrer">PDF da edição inteira</a>` : ''}
    </div>
    ${carregando ? html`<p class="muted">Buscando o texto completo no portal…</p>` : ''}
    ${erro ? html`<p class="note">${erro} Mostrando o resumo guardado.</p>` : ''}
    <div class="vs-doe-texto" dangerouslySetInnerHTML=${{ __html: marcar(texto || p.resumo, palavras) }}></div>
  <//>`;
}

function Procurar({ de, ate, onAchou }) {
  const [termo, setTermo] = useState(''), [ocupado, setOcupado] = useState(false);
  const ir = async (e) => {
    e.preventDefault(); const t = termo.trim(); if (t.length < 3) { toast('Escreva pelo menos 3 letras.'); return; }
    setOcupado(true);
    try {
      const r = await funcao({ acao: 'doe_buscar', termo: t, de, ate: ate || hojeISO() });
      toast(r.achadas ? `${r.achadas} publicação(ões) achada(s), ${r.novas} nova(s).` : 'Nada encontrado nesse período.');
      dispatchEvent(new Event('vs-mudou')); onAchou(t);
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };
  return html`<form class="vs-linha" onSubmit=${ir}>
    <input placeholder="Outra cidade ou assunto, ex.: Timbó" value=${termo} maxlength="80" onInput=${(e) => setTermo(e.target.value)} style="width:240px" />
    <button disabled=${ocupado}>${ocupado ? 'Procurando no portal…' : 'Procurar no Diário Oficial'}</button>
  </form>`;
}

export function DiarioOficial() {
  const [termo, setTermo] = useState(PADRAO), [filtro, setFiltro] = useState(''), [busca, setBusca] = useState('');
  const [de, setDe] = useState(somaDias(hojeISO(), -30)), [ate, setAte] = useState('');
  const [aberta, setAberta] = useState(null), [ocupado, setOcupado] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBusca(filtro.trim()), 350); return () => clearTimeout(t); }, [filtro]);
  const { dados, erro } = useDados(() => q(S.sb.rpc('buscar_doe', { q: busca || null, termo: termo || null, de: de || null, ate: ate || null, limite: 300 })),
    ['doe_publicacoes'], [termo, busca, de, ate]);
  const extra = useDados(async () => {
    const [pubs, col] = await Promise.all([
      q(S.sb.from('doe_publicacoes').select('termos').order('data', { ascending: false }).limit(2000)),
      q(S.sb.from('legis_coletas').select('quando,quem').order('quando', { ascending: false }).limit(1)),
    ]);
    return { termos: [...new Set([PADRAO, ...pubs.flatMap((p) => p.termos || [])])].sort((a, b) => a.localeCompare(b)), ultima: col[0] };
  }, ['doe_publicacoes', 'legis_coletas']).dados;
  const coletar = async () => {
    setOcupado(true);
    try { const r = await funcao({ acao: 'coletar' }); toast(`Coleta feita: ${r.doe || 0} publicação(ões) nova(s) no Diário Oficial.`); dispatchEvent(new Event('vs-mudou')); }
    catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  const palavras = [termo, ...busca.split(/\s+/)];
  const lista = dados || [];
  return html`<div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Diário Oficial de SC</h2>
        <p class="note">Publicações do Diário Oficial do Estado guardadas pela coleta diária. Abre mostrando ${PADRAO}; escolha "Todas" para ver tudo o que foi guardado.
          ${extra?.ultima ? html` Última coleta: ${quandoBR(extra.ultima.quando)} (${nomePessoa(extra.ultima.quem)}).` : ''}</p></div>
        ${veTudo() ? html`<button class="primary" onClick=${coletar} disabled=${ocupado}>${ocupado ? 'Coletando…' : 'Coletar agora'}</button>` : ''}</div>
      <div class="vs-leg-filtros vs-linha">
        <label class="vs-campo"><span>Cidade ou assunto</span>
          <select value=${termo} onChange=${(e) => setTermo(e.target.value)}>
            ${(extra?.termos || [PADRAO]).map((t) => html`<option value=${t}>${t}${t === PADRAO ? ' (padrão)' : ''}</option>`)}
            <option value="">Todas</option>
          </select></label>
        <label class="vs-campo"><span>Procurar nas guardadas</span><input type="search" placeholder="Ex.: alvará, licitação, saúde" value=${filtro} onInput=${(e) => setFiltro(e.target.value)} /></label>
        <label class="vs-campo"><span>De</span><input type="date" value=${de} onInput=${(e) => setDe(e.target.value)} /></label>
        <label class="vs-campo"><span>Até</span><input type="date" value=${ate} onInput=${(e) => setAte(e.target.value)} /></label>
      </div>
      <${Procurar} de=${de} ate=${ate} onAchou=${setTermo} />
    </div>
    <div class="panel">
      <p class="note">${dados ? `${lista.length}${lista.length === 300 ? '+' : ''} publicação(ões)${termo ? ' com "' + termo + '"' : ''}.` : 'Carregando…'} ${erro ? ' ' + erro : ''}</p>
      ${dados && !lista.length ? html`<p class="vs-vazio">Nada guardado neste filtro. ${veTudo() ? 'Use "Coletar agora" ou procure no Diário Oficial.' : 'Procure no Diário Oficial ou aguarde a próxima coleta.'}</p>` : ''}
      ${lista.map((p) => html`<article class="vs-doe-item" key=${p.id}>
        <div class="vs-doe-meta"><b>${dataBR(p.data)}</b><span>Edição ${p.edicao}</span>${p.assunto ? html`<span class="vs-tag" style="--tag:#64748b">${p.assunto}</span>` : ''}<span class="muted">${p.categoria}</span></div>
        <p dangerouslySetInnerHTML=${{ __html: marcar(curto(p.resumo), palavras) }}></p>
        <div class="vs-linha"><button class="link-btn" onClick=${() => setAberta(p)}>Ver documento inteiro</button>
          ${p.pdf_url ? html`<a href=${p.pdf_url} target="_blank" rel="noopener noreferrer" class="muted">PDF da edição</a>` : ''}</div>
      </article>`)}
    </div>
    ${aberta ? html`<${Documento} p=${aberta} palavras=${palavras} onFechar=${() => setAberta(null)} />` : ''}
  </div>`;
}
