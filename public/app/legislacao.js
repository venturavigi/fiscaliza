/* Aba Legislação: busca inteligente (sinônimos, sem acento, por radical), ficha visual da norma com linha do tempo
   de alterações e revogações, texto com o revogado riscado, inclusão de normas pelos usuários e coleta das novas. */
import { html, useState, useEffect, useRef, useMemo, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, veTudo, podeModerar, souAutor,
  dataBR, quandoBR, nomePessoa, msgErro, toast } from './base.js?v=6';
import { trechoHTML } from './regras.js?v=4';
import { lerNorma } from './legis-texto.js?v=2';
import { AREAS } from './ler-arquivo.js?v=2';
import { ArquivosLegislacao, SeletorArea, useAreas, areaDe } from './legis-arquivos.js?v=6';

const ESFERAS = { federal: 'Federal', sc: 'Santa Catarina', municipal: 'Municipal' };
export const SITUACOES = { vigente: 'Em vigor', alterada: 'Em vigor, com alterações', revogada: 'Revogada' };
const TIPOS = ['Lei', 'Lei Complementar', 'Decreto', 'Decreto-Lei', 'RDC', 'Resolução', 'Portaria', 'Instrução Normativa', 'Medida Provisória', 'Nota Técnica', 'Outro'];
export const EVENTOS = {
  publicacao: { nome: 'Publicação', cor: '#2563eb' },
  altera: { nome: 'Alteração', cor: '#d97706' },
  inclui: { nome: 'Inclusão de dispositivos', cor: '#0d9488' },
  revoga_parcial: { nome: 'Revogação parcial', cor: '#ea580c' },
  revoga: { nome: 'Revogação total', cor: '#dc2626' },
  regulamenta: { nome: 'Regulamentação', cor: '#7c3aed' },
  texto_atualizado: { nome: 'Texto atualizado na fonte', cor: '#64748b' },
  outro: { nome: 'Outro', cor: '#64748b' },
};
export const tituloNorma = (n) => `${n.tipo}${n.numero ? ' nº ' + n.numero : ''}${n.data ? ', de ' + dataBR(n.data) : n.ano ? ', de ' + n.ano : ''}`;
const sigla = (t) => ({ 'Lei Complementar': 'LC', 'Decreto-Lei': 'DL', 'Instrução Normativa': 'IN', 'Medida Provisória': 'MP', 'Nota Técnica': 'NT', Resolução: 'RES', Portaria: 'PORT', Decreto: 'DEC' }[t] || t.slice(0, 4).toUpperCase());
const podeEditar = (n) => souAutor(n) || veTudo();

/* Rota: #/legislacao/<norma>/<dispositivo>?q=busca */
function lerRota() {
  const [cam, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const p = cam.split('/');
  return { norma: p[1] || '', disp: p[2] || '', q: new URLSearchParams(qs || '').get('q') || '' };
}
function useRotaLegis() {
  const [r, set] = useState(lerRota());
  useEffect(() => { const f = () => set(lerRota()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
const ir = (norma, disp, busca) => { location.hash = '#/legislacao' + (norma ? '/' + norma + (disp ? '/' + disp : '') : '') + (busca ? '?q=' + encodeURIComponent(busca) : ''); };

/* Texto do dispositivo: escapa, risca o que está entre ~~ e destaca as palavras buscadas. */
function textoHTML(t, termos) {
  let s = juntarLinhas(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  s = s.replace(/~~([\s\S]*?)~~/g, '<s>$1</s>');
  s = s.replace(/\((Reda[çc][ãa]o dada|Inclu[íi]d[oa]|Acrescid[oa]|Revogad[oa]|Renumerad[oa]|Vide|Regulamento)([^()]*)\)/gi, '<span class="nota">($1$2)</span>');
  if (termos?.length) {
    const tira = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const alvo = termos.map((x) => tira(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter((x) => x.length >= 3);
    if (alvo.length) {
      // compara sem acento, mas marca o texto original
      const base = tira(s).toLowerCase();
      const re = new RegExp('(' + alvo.map((a) => a.length > 5 ? a.slice(0, a.length - 2) + '\\w*' : a).join('|') + ')', 'g');
      const marcas = []; let m;
      while ((m = re.exec(base))) { const antes = base.slice(0, m.index); if (antes.lastIndexOf('<') > antes.lastIndexOf('>')) continue; marcas.push([m.index, m.index + m[0].length]); }
      for (const [a, b] of marcas.reverse()) s = s.slice(0, a) + '<mark>' + s.slice(a, b) + '</mark>' + s.slice(b);
    }
  }
  return s.replace(/\n/g, '<br>');
}

/* ------------------------------------------------------------------ busca */
/* Uma busca só no alto da aba: procura nas normas (artigo por artigo) e filtra os arquivos de legislação logo abaixo. */
function Busca({ texto, setTexto, area, setArea, areas, contar }) {
  const [esfera, setEsfera] = useState(''), [sit, setSit] = useState('');
  const [res, setRes] = useState(null), [termos, setTermos] = useState([]), [carregando, setCarregando] = useState(false);
  const pedido = useRef(0);
  const buscar = async (e, t = texto) => {
    e?.preventDefault(); if (!t.trim()) { setRes(null); setTermos([]); return; }
    const meu = ++pedido.current;
    setCarregando(true);
    try {
      const [hits, sin] = await Promise.all([
        q(S.sb.rpc('buscar_normas', { q: t.trim(), f_esfera: esfera || null, f_situacao: sit || null, limite: 120 })),
        q(S.sb.rpc('termos_da_busca', { q: t.trim() })),
      ]);
      const ids = [...new Set(hits.map((h) => h.norma_id))];
      const normas = ids.length ? await q(S.sb.from('normas').select('id,tipo,numero,ano,data,esfera,situacao,ementa,area').in('id', ids)) : [];
      const porId = new Map(normas.map((n) => [n.id, { n, hits: [], nota: 0 }]));
      for (const h of hits) { const g = porId.get(h.norma_id); if (g) { g.hits.push(h); g.nota = Math.max(g.nota, h.nota) + h.nota * 0.1; } }
      if (meu !== pedido.current) return;
      setRes([...porId.values()].sort((a, b) => b.nota - a.nota));
      setTermos(sin);
    } catch (err) { toast(msgErro(err)); } finally { if (meu === pedido.current) setCarregando(false); }
  };
  // Busca enquanto a pessoa escreve (a partir de 3 letras) e quando muda um filtro.
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 3) { pedido.current++; setRes(null); setTermos([]); setCarregando(false); return; }
    const tm = setTimeout(() => buscar(null, texto), 500);
    return () => clearTimeout(tm);
  }, [texto, esfera, sit]);
  const outros = termos.filter((t) => t.toLowerCase() !== texto.trim().toLowerCase());
  const lista = (res || []).filter(({ n }) => !area || (area === '_' ? !n.area : n.area === area));
  return html`<div class="panel">
    <h2>Buscar na legislação</h2>
    <p class="note">Escreva do seu jeito: o app procura nas normas, artigo por artigo, e dentro dos arquivos de legislação logo abaixo, também com palavras de mesmo sentido (banheiro = instalação sanitária, cozinha = área de manipulação), sem acento e no plural.</p>
    <form class="vs-busca vs-busca-leg" onSubmit=${buscar} style="margin-top:10px">
      <input type="search" placeholder="Ex.: lavatório na área de manipulação" value=${texto} onInput=${(e) => setTexto(e.target.value)} aria-label="Buscar na legislação" />
      <${SeletorArea} valor=${area} onTroca=${setArea} areas=${areas} primeira="Todas as áreas" contar=${contar} semArea classe="vs-busca-area" rotulo="Filtrar por área" />
      <select value=${esfera} onChange=${(e) => setEsfera(e.target.value)} aria-label="Esfera" title="Esfera"><option value="">Federal e estadual</option>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
      <select value=${sit} onChange=${(e) => setSit(e.target.value)} aria-label="Situação" title="Situação"><option value="">Qualquer situação</option>${Object.entries(SITUACOES).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
      <button class="primary" disabled=${carregando}>${carregando ? 'Buscando…' : 'Buscar'}</button>
    </form>
    ${outros.length ? html`<p class="vs-sin">Também procurei por: ${outros.slice(0, 18).map((t) => html`<span>${t}</span>`)}</p>` : ''}
    ${res && !lista.length ? html`<p class="vs-vazio" style="margin-top:12px">Nenhuma norma encontrada${area ? ' nesta área' : ''}. Veja os arquivos abaixo, tente outras palavras ou inclua um sinônimo no fim da página.</p>` : ''}
    ${lista.map(({ n, hits }) => html`<div class="vs-res">
      <div class="vs-linha"><span class=${'vs-sit ' + n.situacao}>${SITUACOES[n.situacao]}</span><span class="vs-esf">${ESFERAS[n.esfera]}</span>${n.area ? html`<span class="vs-esf">${n.area}</span>` : ''}
        <small class="muted">${hits.filter((h) => h.dispositivo_id).length} trecho(s)</small>
        <a class="vs-ver-norma esq" href=${'#/legislacao/' + n.id + '?q=' + encodeURIComponent(texto)}>Ver norma</a></div>
      <h4 style="margin-top:6px"><a href=${'#/legislacao/' + n.id + '?q=' + encodeURIComponent(texto)}>${tituloNorma(n)}</a></h4>
      <p class="ementa">${n.ementa}</p>
      ${hits.slice(0, 4).map((h) => html`<button type="button" class=${'vs-trecho' + (h.revogado ? ' rev' : '')} onClick=${() => ir(n.id, h.dispositivo_id || '', texto)}>
        <b>${h.rotulo || 'Texto'}${h.revogado ? ' (revogado)' : ''}</b> · <span dangerouslySetInnerHTML=${{ __html: trechoHTML(h.trecho) }}></span></button>`)}
      ${hits.length > 4 ? html`<p class="note" style="margin:6px 0 0"><a href=${'#/legislacao/' + n.id + '?q=' + encodeURIComponent(texto)}>Mais ${hits.length - 4} trecho(s) nesta norma</a></p>` : ''}
    </div>`)}
  </div>`;
}

/* ------------------------------------------------------------------ lista */
function AreaNorma({ n }) {
  const pode = souAutor(n) || veTudo();
  const mudar = (e) => tentar(() => q(S.sb.from('normas').update({ area: e.target.value }).eq('id', n.id))).catch(() => {});
  if (!pode) return n.area || html`<span class="muted">—</span>`;
  return html`<select value=${n.area || ''} onChange=${mudar} class="vs-area-sel"><option value="" selected=${!n.area}>—</option>
    ${[...new Set([...AREAS, n.area].filter(Boolean))].map((x) => html`<option value=${x} selected=${n.area === x}>${x}</option>`)}</select>`;
}
function ListaNormas({ onIncluir }) {
  const [esfera, setEsfera] = useState(''), [filtro, setFiltro] = useState(''), [area, setArea] = useState('');
  const { dados, erro } = useDados(() => q(S.sb.from('normas').select('id,tipo,numero,ano,data,esfera,situacao,ementa,area,criado_por,criado_em,atualizado_em').order('ano', { ascending: false, nullsFirst: false }).limit(2000)), ['normas']);
  const f = filtro.toLowerCase();
  const lista = (dados || []).filter((n) => (!esfera || n.esfera === esfera) && (!area || (area === '_' ? !n.area : n.area === area)) && (!f || (tituloNorma(n) + ' ' + n.ementa).toLowerCase().includes(f)));
  const areas = [...new Set([...AREAS, ...(dados || []).map((n) => n.area).filter(Boolean)])];
  const conta = (x) => (dados || []).filter((n) => n.area === x).length;
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Normas guardadas</h2><p class="note">${dados ? dados.length + ' norma(s). ' : ''}Qualquer usuário pode incluir uma norma. A área pode ser ajustada na tabela. Para enviar vários arquivos de uma vez, use "Arquivos de legislação" logo abaixo.</p></div>
      <div class="vs-linha">
        <input type="search" placeholder="Filtrar por número ou ementa" value=${filtro} onInput=${(e) => setFiltro(e.target.value)} style="width:220px" />
        <select value=${esfera} onChange=${(e) => setEsfera(e.target.value)}><option value="">Todas as esferas</option>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
        <button class="primary" onClick=${onIncluir}>+ Incluir norma</button></div></div>
    <div class="vs-botoes-eq vs-arq-areas">
      <button type="button" class=${!area ? 'ativo' : ''} onClick=${() => setArea('')}>Todas as áreas</button>
      ${areas.map((x) => html`<button type="button" class=${area === x ? 'ativo' : ''} onClick=${() => setArea(x)}>${x} (${conta(x)})</button>`)}
      ${(dados || []).some((n) => !n.area) ? html`<button type="button" class=${area === '_' ? 'ativo' : ''} onClick=${() => setArea('_')}>Sem área</button>` : ''}
    </div>
    ${erro ? html`<p class="red">${/area/.test(erro) ? 'Falta rodar o arquivo supabase/rh-arquivos-areas.sql no SQL Editor do Supabase.' : erro}</p>` : ''}
    <div class="scroll" style="max-height:520px"><table class="vs-tab vs-lista-normas">
      <thead><tr><th>Norma</th><th>Área</th><th>Esfera</th><th>Situação</th><th>Ementa</th><th>Incluída por</th></tr></thead>
      <tbody>${!dados ? html`<tr><td colspan="6">Carregando…</td></tr>` : !lista.length ? html`<tr><td colspan="6" class="vs-vazio">Nenhuma norma aqui. Use "+ Incluir norma".</td></tr>` : ''}
        ${lista.map((n) => html`<tr key=${n.id}><td><a href=${'#/legislacao/' + n.id}>${tituloNorma(n)}</a></td><td><${AreaNorma} n=${n} /></td><td>${ESFERAS[n.esfera]}</td>
          <td><span class=${'vs-sit ' + n.situacao}>${SITUACOES[n.situacao]}</span></td><td style="max-width:460px">${n.ementa}</td><td class="vs-autor">${nomePessoa(n.criado_por)}</td></tr>`)}</tbody>
    </table></div>
  </div>`;
}

/* ------------------------------------------------------------------ incluir norma */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
let pdfjs = null;
async function textoDoPDF(arquivo) {
  pdfjs ??= import(PDFJS + 'pdf.min.mjs').then((lib) => {
    try {
      const src = URL.createObjectURL(new Blob([`import "${PDFJS}pdf.worker.min.mjs";`], { type: 'text/javascript' }));
      lib.GlobalWorkerOptions.workerPort = new Worker(src, { type: 'module' });
    } catch (e) { lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs'; }
    return lib;
  });
  const lib = await pdfjs;
  const doc = await lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) }).promise;
  const linhas = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      let r = rows.find((x) => Math.abs(x.y - y) < 2.5); if (!r) { r = { y, itens: [] }; rows.push(r); }
      r.itens.push({ x: it.transform[4], s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) linhas.push(r.itens.sort((a, b) => a.x - b.x).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim());
  }
  return linhas.join('\n');
}

export async function gravarNorma(meta, lido, extra = {}) {
  const n = await q(S.sb.from('normas').insert({ ...meta, texto_hash: lido.hash, texto_conferido_em: new Date().toISOString(), ...extra }).select('id').single());
  await gravarTexto(n.id, lido);
  return n.id;
}
async function gravarTexto(id, lido) {
  await q(S.sb.from('norma_dispositivos').delete().eq('norma_id', id));
  for (let i = 0; i < lido.dispositivos.length; i += 400) {
    await q(S.sb.from('norma_dispositivos').insert(lido.dispositivos.slice(i, i + 400).map((d) => ({ norma_id: id, ordem: d.ordem, tipo: d.tipo, rotulo: d.rotulo, texto: d.texto, revogado: d.revogado }))));
  }
  if (lido.eventos.length) await q(S.sb.from('norma_eventos').insert(lido.eventos.map((e) => ({ norma_id: id, ...e }))));
}

function IncluirNorma({ onFechar }) {
  const [modo, setModo] = useState('url'), [url, setUrl] = useState(''), [texto, setTexto] = useState(''), [lido, setLido] = useState(null);
  const [meta, setMeta] = useState({ tipo: 'Lei', numero: '', ano: '', data: '', esfera: 'federal', orgao: '', ementa: '', situacao: 'vigente', url: '', area: '' });
  const [ocupado, setOcupado] = useState('');
  const analisar = (t) => {
    const r = lerNorma(t); setLido(r);
    setMeta((m) => ({ ...m, tipo: r.meta.tipo || m.tipo, numero: r.meta.numero || m.numero, ano: r.meta.ano || m.ano, data: r.meta.data || m.data,
      ementa: r.meta.ementa || m.ementa, situacao: r.meta.revogada ? 'revogada' : r.eventos.length ? 'alterada' : m.situacao }));
  };
  const pdf = async (e) => {
    const a = e.target.files?.[0]; if (!a) return;
    setOcupado('Lendo o PDF…');
    try { const t = await textoDoPDF(a); setTexto(t); analisar(t); } catch (err) { toast('Não foi possível ler este PDF.'); } finally { setOcupado(''); }
  };
  const importarUrl = async (e) => {
    e.preventDefault(); setOcupado('Baixando e lendo a norma…');
    try {
      const { data, error } = await S.sb.functions.invoke('legislacao', { body: { acao: 'importar', url: url.trim(), esfera: meta.esfera } });
      if (error) throw new Error((await error.context?.json?.().catch(() => null))?.erro || 'A função de legislação não respondeu. Ela já foi publicada no Supabase?');
      if (data?.erro) throw new Error(data.erro);
      toast(data.nova ? 'Norma incluída: ' + data.titulo : 'Essa norma já estava guardada.'); onFechar(); ir(data.id);
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(''); }
  };
  const salvar = async (e) => {
    e.preventDefault(); setOcupado('Gravando…');
    try {
      const m = { ...meta, ano: meta.ano ? Number(meta.ano) : null, data: meta.data || null, url: meta.url.trim() || null, numero: String(meta.numero).trim(), ementa: meta.ementa.trim(), fonte: modo === 'pdf' ? 'pdf' : 'texto colado' };
      const id = await gravarNorma(m, lido || lerNorma(texto));
      toast('Norma incluída.'); onFechar(); ir(id);
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(''); }
  };
  const M = (k) => (e) => setMeta({ ...meta, [k]: e.target.value });
  return html`<${Janela} larga titulo="Incluir norma" onFechar=${onFechar}>
    <div class="vs-escolha" style="margin-bottom:12px">
      ${[['url', 'Pelo endereço (Planalto, Anvisa, ALESC…)'], ['texto', 'Colar o texto'], ['pdf', 'Arquivo PDF']].map(([k, v]) => html`<label><input type="radio" name="modo" checked=${modo === k} onChange=${() => { setModo(k); setLido(null); }} /> ${v}</label>`)}
    </div>
    ${modo === 'url' ? html`<form class="vs-form" onSubmit=${importarUrl}>
      <${Campo} rotulo="Endereço da norma" dica="Cole o link da página oficial com o texto (de preferência o texto compilado do Planalto). O servidor baixa, separa os artigos e acha as alterações e revogações citadas."><input type="url" required placeholder="https://www.planalto.gov.br/ccivil_03/leis/l9782.htm" value=${url} onInput=${(e) => setUrl(e.target.value)} /><//>
      <${Campo} rotulo="Esfera"><select value=${meta.esfera} onChange=${M('esfera')}>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
      <div class="vs-acoes"><span class="muted esq">${ocupado}</span><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${!!ocupado}>Incluir</button></div>
    </form>` : html`<form class="vs-form" onSubmit=${salvar}>
      ${modo === 'pdf' ? html`<${Campo} rotulo="Arquivo PDF da norma" dica="O texto é lido no seu navegador. PDF escaneado (foto) não tem texto para ler."><input type="file" accept="application/pdf" onChange=${pdf} /><//>`
        : html`<${Campo} rotulo="Texto da norma" dica="Cole o texto inteiro, do título até o fim. Os artigos são separados sozinhos."><textarea rows="8" value=${texto} onInput=${(e) => setTexto(e.target.value)} onBlur=${() => texto.trim() && analisar(texto)}></textarea><//>`}
      ${lido ? html`<p class=${lido.dispositivos.length > 1 ? 'green' : 'red'}>${lido.dispositivos.filter((d) => d.tipo === 'artigo').length} artigo(s) ou item(ns) encontrados${lido.eventos.length ? ' · ' + lido.eventos.length + ' alteração(ões) citada(s) no texto' : ''}. Confira os dados abaixo.</p>` : ''}
      <div class="vs-2c">
        <${Campo} rotulo="Tipo"><select value=${meta.tipo} onChange=${M('tipo')}>${TIPOS.map((t) => html`<option value=${t}>${t}</option>`)}</select><//>
        <${Campo} rotulo="Número"><input value=${meta.numero} maxlength="40" onInput=${M('numero')} /><//>
        <${Campo} rotulo="Data"><input type="date" value=${meta.data} onInput=${(e) => setMeta({ ...meta, data: e.target.value, ano: e.target.value ? e.target.value.slice(0, 4) : meta.ano })} /><//>
        <${Campo} rotulo="Ano"><input type="number" min="1800" max="2200" value=${meta.ano} onInput=${M('ano')} /><//>
        <${Campo} rotulo="Esfera"><select value=${meta.esfera} onChange=${M('esfera')}>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Situação"><select value=${meta.situacao} onChange=${M('situacao')}>${Object.entries(SITUACOES).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Órgão (opcional)"><input value=${meta.orgao} maxlength="120" placeholder="Ex.: Anvisa, Presidência, Governo de SC" onInput=${M('orgao')} /><//>
        <${Campo} rotulo="Endereço original (opcional)"><input type="url" value=${meta.url} onInput=${M('url')} /><//>
        <${Campo} rotulo="Área"><select value=${meta.area} onChange=${M('area')}><option value="">—</option>${AREAS.map((x) => html`<option value=${x}>${x}</option>`)}</select><//>
      </div>
      <${Campo} rotulo="Ementa"><textarea rows="3" maxlength="4000" value=${meta.ementa} onInput=${M('ementa')}></textarea><//>
      <div class="vs-acoes"><span class="muted esq">${ocupado}</span><button type="button" onClick=${onFechar}>Cancelar</button>
        <button class="primary" disabled=${!!ocupado || !(texto.trim() || lido)}>Incluir</button></div>
    </form>`}
  <//>`;
}

/* ------------------------------------------------------------------ ficha da norma */
function FormEvento({ norma, ev, onFechar }) {
  const [f, set] = useState({ tipo: ev?.tipo || 'altera', ato: ev?.ato || '', data: ev?.data || '', ano: ev?.ano || '', dispositivos: ev?.dispositivos || '', descricao: ev?.descricao || '', ato_url: ev?.ato_url || '', norma_relacionada_id: ev?.norma_relacionada_id || '' });
  const { dados: normas } = useDados(() => q(S.sb.from('normas').select('id,tipo,numero,ano,data').neq('id', norma.id).order('ano', { ascending: false }).limit(1000)), []);
  const salvar = async (e) => {
    e.preventDefault();
    const d = { ...f, norma_id: norma.id, data: f.data || null, ano: f.data ? Number(f.data.slice(0, 4)) : f.ano ? Number(f.ano) : null, ato_url: f.ato_url.trim() || null, norma_relacionada_id: f.norma_relacionada_id || null };
    await tentar(() => q(ev ? S.sb.from('norma_eventos').update(d).eq('id', ev.id) : S.sb.from('norma_eventos').insert(d)), 'Linha do tempo atualizada.');
    onFechar();
  };
  const apagar = async () => { if (await confirmar('Apagar este acontecimento da linha do tempo?', { ok: 'Apagar', danger: true })) { await tentar(() => q(S.sb.from('norma_eventos').delete().eq('id', ev.id)), 'Apagado.'); onFechar(); } };
  const M = (k) => (e) => set({ ...f, [k]: e.target.value });
  return html`<${Janela} titulo=${ev ? 'Acontecimento' : 'Incluir alteração, revogação…'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="O que aconteceu"><select value=${f.tipo} onChange=${M('tipo')}>${Object.entries(EVENTOS).map(([k, v]) => html`<option value=${k}>${v.nome}</option>`)}</select><//>
      ${f.tipo === 'revoga' ? html`<p class="note red">Revogação total marca a norma como Revogada.</p>` : ''}
      <${Campo} rotulo="Por qual norma" dica="Ex.: Lei nº 13.097, de 2015"><input value=${f.ato} maxlength="300" required onInput=${M('ato')} /><//>
      <${Campo} rotulo="Ligar a uma norma guardada (opcional)"><select value=${f.norma_relacionada_id} onChange=${M('norma_relacionada_id')}><option value="">—</option>${(normas || []).map((n) => html`<option value=${n.id}>${tituloNorma(n)}</option>`)}</select><//>
      <div class="vs-2c">
        <${Campo} rotulo="Data"><input type="date" value=${f.data} onInput=${M('data')} /><//>
        <${Campo} rotulo="Quais artigos (opcional)"><input value=${f.dispositivos} maxlength="2000" placeholder="Ex.: Art. 5º, Art. 7º" onInput=${M('dispositivos')} /><//>
      </div>
      <${Campo} rotulo="Observação (opcional)"><textarea rows="2" maxlength="2000" value=${f.descricao} onInput=${M('descricao')}></textarea><//>
      <${Campo} rotulo="Endereço da norma que alterou (opcional)"><input type="url" value=${f.ato_url} onInput=${M('ato_url')} /><//>
      ${ev ? html`<p class="note"><${Autor} r=${ev} /></p>` : ''}
      <div class="vs-acoes">${ev ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

function EditarNorma({ n, onFechar }) {
  const [f, set] = useState({ tipo: n.tipo, numero: n.numero, ano: n.ano || '', data: n.data || '', esfera: n.esfera, orgao: n.orgao, ementa: n.ementa, situacao: n.situacao, url: n.url || '', assuntos: (n.assuntos || []).join(', ') });
  const M = (k) => (e) => set({ ...f, [k]: e.target.value });
  const salvar = async (e) => {
    e.preventDefault();
    await tentar(() => q(S.sb.from('normas').update({ ...f, ano: f.ano ? Number(f.ano) : null, data: f.data || null, url: f.url.trim() || null, assuntos: f.assuntos.split(',').map((x) => x.trim()).filter(Boolean) }).eq('id', n.id)), 'Dados salvos.');
    onFechar();
  };
  const apagar = async () => {
    if (!(await confirmar('Apagar a norma ' + tituloNorma(n) + ' e todo o texto dela?', { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('normas').delete().eq('id', n.id)), 'Norma apagada.'); onFechar(); ir('');
  };
  return html`<${Janela} larga titulo="Dados da norma" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <div class="vs-2c">
        <${Campo} rotulo="Tipo"><select value=${f.tipo} onChange=${M('tipo')}>${[...new Set([f.tipo, ...TIPOS])].map((t) => html`<option value=${t}>${t}</option>`)}</select><//>
        <${Campo} rotulo="Número"><input value=${f.numero} maxlength="40" onInput=${M('numero')} /><//>
        <${Campo} rotulo="Data"><input type="date" value=${f.data} onInput=${M('data')} /><//>
        <${Campo} rotulo="Ano"><input type="number" value=${f.ano} onInput=${M('ano')} /><//>
        <${Campo} rotulo="Esfera"><select value=${f.esfera} onChange=${M('esfera')}>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Situação"><select value=${f.situacao} onChange=${M('situacao')}>${Object.entries(SITUACOES).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Órgão"><input value=${f.orgao} maxlength="120" onInput=${M('orgao')} /><//>
        <${Campo} rotulo="Endereço original"><input type="url" value=${f.url} onInput=${M('url')} /><//>
      </div>
      <${Campo} rotulo="Ementa"><textarea rows="3" maxlength="4000" value=${f.ementa} onInput=${M('ementa')}></textarea><//>
      <${Campo} rotulo="Assuntos (separados por vírgula)"><input value=${f.assuntos} placeholder="Ex.: alimentos, boas práticas" onInput=${M('assuntos')} /><//>
      <div class="vs-acoes">${podeModerar() ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar norma</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

/* Linha do tempo de uma norma: publicação, alterações e revogações dela e o que ela mudou em outras, em ordem de data. */
export function montarLinhaDoTempo(n, evs, citada) {
  const lista = (evs || []).map((e) => ({ ...e, quando: e.data || (e.ano ? e.ano + '-12-31' : '9999') }));
  if (!lista.some((e) => e.tipo === 'publicacao')) lista.push({ id: 'pub', tipo: 'publicacao', ato: tituloNorma(n), data: n.data, ano: n.ano, quando: n.data || (n.ano ? n.ano + '-01-01' : '0000'), auto: true });
  for (const c of citada || []) lista.push({ ...c, id: 'c' + c.id, cita: c.alvo, quando: c.data || (c.ano ? c.ano + '-12-31' : '9999') });
  return lista.filter((e) => EVENTOS[e.tipo]).sort((a, b) => String(a.quando).localeCompare(String(b.quando)));
}

/* Texto lido de PDF vem com uma quebra no fim de cada linha da página: junta as linhas de um mesmo parágrafo
   (a quebra só fica antes de parágrafo, inciso, alínea, item, título ou assinatura) para o texto sair justificado como no documento. */
export function juntarLinhas(t) {
  const ls = String(t || '').split('\n');
  const out = [];
  const NOVO = /^\s*(~~)?\s*(art\.?\s*\d|§|par[áa]grafo|[IVXLC]+\s*[-–—.)]|[a-z]\)|\d{1,3}(\.\d{1,3})*[.)]?\s|[-•*]\s|anexo\b|cap[íi]tulo\b|se[çc][ãa]o\b|t[íi]tulo\b|\()/i;
  for (const l of ls) {
    const s = l.trim();
    if (!s) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    const ant = out[out.length - 1];
    const maiusc = s.length < 90 && s === s.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(s);
    const antMaiusc = ant && ant.length < 90 && ant === ant.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(ant);
    if (!ant || NOVO.test(s) || maiusc || antMaiusc || (/[.:;]$/.test(ant) && /^[A-ZÀ-Ú"“]/.test(s))) out.push(s);
    else out[out.length - 1] = /[a-zà-ú]-$/.test(ant) && /^[a-zà-ú]/.test(s) ? ant.slice(0, -1) + s : ant + ' ' + s;
  }
  return out.join('\n').replace(/\n{2,}/g, '\n').trim();
}

function Ficha({ id, disp, busca }) {
  const [filtroIdx, setFiltroIdx] = useState(''), [evForm, setEvForm] = useState(null), [editar, setEditar] = useState(false), [ocupado, setOcupado] = useState(false);
  const { dados, erro, recarregar } = useDados(async () => {
    const [n, ds, evs] = await Promise.all([
      q(S.sb.from('normas').select('*').eq('id', id).maybeSingle()),
      q(S.sb.from('norma_dispositivos').select('id,ordem,tipo,rotulo,texto,revogado').eq('norma_id', id).order('ordem').limit(20000)),
      q(S.sb.from('norma_eventos').select('*').eq('norma_id', id)),
    ]);
    const rel = evs.filter((e) => e.norma_relacionada_id).map((e) => e.norma_relacionada_id);
    const citada = await q(S.sb.from('norma_eventos').select('*, alvo:norma_id(id,tipo,numero,ano,data)').eq('norma_relacionada_id', id));
    const normasRel = rel.length ? await q(S.sb.from('normas').select('id,tipo,numero,ano,data').in('id', rel)) : [];
    return { n, ds, evs, citada, normasRel };
  }, ['normas', 'norma_eventos'], [id]);
  const [termos, setTermos] = useState([]);
  useEffect(() => { if (busca) S.sb.rpc('termos_da_busca', { q: busca }).then(({ data }) => setTermos([...busca.split(/\s+/), ...(data || [])])); else setTermos([]); }, [busca]);
  const alvo = useRef(null);
  useEffect(() => { if (dados && disp) setTimeout(() => document.getElementById('d-' + disp)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60); }, [dados, disp]);

  const linhaDoTempo = useMemo(() => (dados?.n ? montarLinhaDoTempo(dados.n, dados.evs, dados.citada) : []), [dados]);

  if (erro) return html`<div class="panel"><p class="red">${erro}</p></div>`;
  if (!dados) return html`<div class="panel"><p class="vs-vazio">Carregando a norma…</p></div>`;
  if (!dados.n) return html`<div class="panel"><p>Norma não encontrada.</p><a href="#/legislacao">Voltar</a></div>`;
  const n = dados.n, ds = dados.ds;
  const f = filtroIdx.toLowerCase();
  const indice = ds.filter((d) => d.tipo !== 'preambulo' && d.tipo !== 'texto' && (!f || (d.rotulo + ' ' + d.texto).toLowerCase().includes(f)));
  const nArt = ds.filter((d) => d.tipo === 'artigo').length, nRev = ds.filter((d) => d.revogado).length;
  const relNome = (rid) => { const r = dados.normasRel.find((x) => x.id === rid); return r ? tituloNorma(r) : ''; };
  const atualizar = async () => {
    setOcupado(true);
    try {
      const { data, error } = await S.sb.functions.invoke('legislacao', { body: { acao: 'atualizar', id: n.id } });
      if (error || data?.erro) throw new Error(data?.erro || 'A função de legislação não respondeu.');
      toast(data.mudou ? 'O texto mudou na fonte e foi atualizado.' : 'O texto continua igual ao da fonte.'); recarregar();
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };

  return html`<div>
    <p style="margin:0 0 12px"><a href=${'#/legislacao' + (busca ? '?q=' + encodeURIComponent(busca) : '')} class="link-btn">← ${busca ? 'Voltar à busca' : 'Todas as normas'}</a></p>
    <div class="panel">
      <div class="vs-norma-cab">
        <div class="vs-norma-ico">${sigla(n.tipo)}<br />${n.ano || ''}</div>
        <div>
          <div class="vs-linha"><span class=${'vs-sit ' + n.situacao}>${SITUACOES[n.situacao]}</span><span class="vs-esf">${ESFERAS[n.esfera]}</span>${n.orgao ? html`<span class="vs-esf">${n.orgao}</span>` : ''}
            ${(n.assuntos || []).map((a) => html`<span class="vs-esf">${a}</span>`)}</div>
          <h2 style="margin-top:8px">${tituloNorma(n)}</h2>
          <p class="ementa">${n.ementa}</p>
          <p class="note" style="margin-top:8px">${nArt} artigo(s) ou item(ns)${nRev ? ' · ' + nRev + ' revogado(s)' : ''} · incluída <${Autor} r=${n} />${n.texto_conferido_em ? ' · texto conferido ' + quandoBR(n.texto_conferido_em) : ''}</p>
          ${n.vigencia ? html`<p class="note" style="margin-top:4px"><b>Vigência conferida ${quandoBR(n.vigencia_em)}:</b> ${n.vigencia_nota}${n.vigencia_fonte ? html` <a href=${n.vigencia_fonte} target="_blank" rel="noopener noreferrer">Ver texto oficial ↗</a>` : ''}</p>` : ''}
        </div>
        <div class="vs-linha" style="flex-direction:column;align-items:stretch">
          ${n.url ? html`<a class="link-btn" href=${n.url} target="_blank" rel="noopener noreferrer">Abrir original ↗</a>` : ''}
          ${podeEditar(n) ? html`<button onClick=${() => setEditar(true)}>Editar dados</button>` : ''}
          ${n.url && podeEditar(n) ? html`<button onClick=${atualizar} disabled=${ocupado}>${ocupado ? 'Conferindo…' : 'Conferir texto na fonte'}</button>` : ''}
        </div>
      </div>
    </div>
    <div class="vs-norma-corpo">
      <div>
        <div class="panel vs-indice">
          <h3>Linha do tempo</h3>
          <div class="vs-tempo">${linhaDoTempo.map((e) => html`<div class="vs-ev" style=${'--cor:' + EVENTOS[e.tipo].cor}>
            <b>${EVENTOS[e.tipo].nome}${e.cita ? ' de outra norma' : ''}</b>
            <small>${e.data ? dataBR(e.data) : e.ano || 'sem data'}</small>
            <p>${e.cita ? html`Esta norma ${e.tipo.startsWith('revoga') ? 'revogou' : 'alterou'} <a href=${'#/legislacao/' + e.cita.id}>${tituloNorma(e.cita)}</a>`
              : e.auto ? '' : e.norma_relacionada_id ? html`<a href=${'#/legislacao/' + e.norma_relacionada_id}>${relNome(e.norma_relacionada_id) || e.ato}</a>` : e.ato_url ? html`<a href=${e.ato_url} target="_blank" rel="noopener noreferrer">${e.ato}</a>` : e.ato}</p>
            ${e.dispositivos ? html`<p class="muted">${e.dispositivos.length > 140 ? e.dispositivos.slice(0, 140) + '…' : e.dispositivos}</p>` : ''}
            ${e.descricao ? html`<p>${e.descricao}</p>` : ''}
            ${!e.auto && !e.cita ? html`<p><span class="vs-autor">por ${nomePessoa(e.criado_por)}</span> <button class="link-btn" style="padding:0 4px" onClick=${() => setEvForm(e)}>editar</button></p>` : ''}
          </div>`)}</div>
          <button style="width:100%" onClick=${() => setEvForm({})}>+ Incluir alteração ou revogação</button>
          <h3 style="margin-top:18px">Índice</h3>
          <input type="search" placeholder="Filtrar artigos" value=${filtroIdx} onInput=${(e) => setFiltroIdx(e.target.value)} />
          ${indice.slice(0, 600).map((d) => html`<a href=${'#/legislacao/' + n.id + '/' + d.id + (busca ? '?q=' + encodeURIComponent(busca) : '')} class=${(d.tipo === 'artigo' ? '' : 'grupo') + (d.revogado ? ' rev' : '')}>
            ${d.tipo === 'artigo' ? d.rotulo : d.texto.replace(/~~/g, '').split('\n').join(' · ').slice(0, 80)}</a>`)}
        </div>
      </div>
      <div class="panel vs-texto">
        ${!ds.length ? html`<p class="vs-vazio">Esta norma não tem o texto guardado. ${podeEditar(n) ? 'Use "Conferir texto na fonte" ou inclua a norma de novo com o texto.' : ''}</p>` : ''}
        ${ds.map((d) => html`<div id=${'d-' + d.id} ref=${d.id === disp ? alvo : null}
          class=${'vs-disp' + (['titulo', 'capitulo', 'secao', 'anexo'].includes(d.tipo) ? ' grupo' : '') + (d.revogado ? ' rev' : '') + (d.id === disp ? ' alvo' : '')}
          dangerouslySetInnerHTML=${{ __html: textoHTML(d.texto, termos) }}></div>`)}
      </div>
    </div>
    ${evForm ? html`<${FormEvento} norma=${n} ev=${evForm.id ? evForm : null} onFechar=${() => setEvForm(null)} />` : ''}
    ${editar ? html`<${EditarNorma} n=${n} onFechar=${() => { setEditar(false); recarregar(); }} />` : ''}
  </div>`;
}

/* ------------------------------------------------------------------ sinônimos e coleta */
function Sinonimos() {
  const [aberto, setAberto] = useState(false), [novo, setNovo] = useState('');
  const { dados, recarregar } = useDados(() => q(S.sb.from('sinonimos').select('*').order('criado_em')), []);
  const incluir = async (e) => {
    e.preventDefault();
    const termos = novo.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
    if (termos.length < 2) { toast('Escreva pelo menos duas palavras separadas por vírgula.'); return; }
    await tentar(() => q(S.sb.from('sinonimos').insert({ termos })), 'Sinônimos incluídos.'); setNovo(''); recarregar();
  };
  const apagar = async (s) => { if (await confirmar('Apagar o grupo "' + s.termos.join(', ') + '"?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('sinonimos').delete().eq('id', s.id)), 'Grupo apagado.'); recarregar(); };
  return html`<div class="panel">
    <div class="vs-cab"><div><h3>Palavras de mesmo sentido</h3><p class="note">A busca troca uma pela outra. ${dados ? dados.length + ' grupos.' : ''}</p></div>
      <button onClick=${() => setAberto(!aberto)}>${aberto ? 'Esconder' : 'Ver e incluir'}</button></div>
    ${aberto ? html`<form class="vs-linha" onSubmit=${incluir} style="margin-bottom:10px"><input style="flex:1" placeholder="Ex.: pia, lavatório, cuba" value=${novo} onInput=${(e) => setNovo(e.target.value)} /><button class="primary">Incluir grupo</button></form>
      ${(dados || []).map((s) => html`<div class="vs-dia"><span style="flex:1">${s.termos.join(' · ')}</span>${souAutor(s) || veTudo() ? html`<button class="link-btn danger-btn" onClick=${() => apagar(s)}>Apagar</button>` : ''}</div>`)}` : ''}
  </div>`;
}

const LEITORES = { pagina: 'Página com links', senado: 'Senado (Dados Abertos)', alesc: 'ALESC (exportação CSV)', anvisa: 'Anvisa (Extrato DOU)', doe: 'Diário Oficial de SC' };

function Coleta() {
  const [aberto, setAberto] = useState(false), [ocupado, setOcupado] = useState(false), [fonte, setFonte] = useState(null), [teste, setTeste] = useState(null);
  const testar = async () => {
    setTeste({ carregando: true });
    try {
      const { data, error } = await S.sb.functions.invoke('legislacao', { body: { acao: 'testar' } });
      if (data?.erro) throw new Error(data.erro);
      if (error) throw new Error('A função de legislação não respondeu. Ela já foi publicada no Supabase?');
      setTeste(data); setAberto(true);
    } catch (err) { setTeste(null); toast(msgErro(err)); }
  };
  const { dados, recarregar } = useDados(async () => ({
    coletas: await q(S.sb.from('legis_coletas').select('*').order('quando', { ascending: false }).limit(5)),
    fontes: await q(S.sb.from('legis_fontes').select('*').order('nome')),
  }), []);
  const agora = async () => {
    setOcupado(true);
    try {
      const { data, error } = await S.sb.functions.invoke('legislacao', { body: { acao: 'coletar' } });
      if (error || data?.erro) throw new Error(data?.erro || 'A função de legislação não respondeu. Ela já foi publicada no Supabase?');
      toast(`Coleta feita: ${data.novas} norma(s) nova(s), ${data.atualizadas} atualizada(s), ${data.doe || 0} publicação(ões) no Diário Oficial.`); recarregar();
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };
  const ult = dados?.coletas?.[0];
  return html`<div class="panel">
    <div class="vs-cab"><div><h3>Coleta de normas novas</h3>
      <p class="note">O servidor confere as fontes abaixo e baixa só as normas sanitárias que ainda não estão guardadas. Também confere se o texto das guardadas mudou.
        ${ult ? html` Última coleta: ${quandoBR(ult.quando)} (${ult.novas} nova(s), ${ult.atualizadas} atualizada(s)).` : ' Nenhuma coleta feita ainda.'}</p></div>
      <div class="vs-linha"><button onClick=${() => setAberto(!aberto)}>${aberto ? 'Esconder' : 'Fontes e histórico'}</button>
        ${veTudo() ? html`<button onClick=${testar} disabled=${teste?.carregando}>${teste?.carregando ? 'Testando…' : 'Testar acesso às fontes'}</button>
          <button class="primary" onClick=${agora} disabled=${ocupado}>${ocupado ? 'Procurando…' : 'Procurar agora'}</button>` : ''}</div></div>
    ${teste?.fontes ? html`<div class="vs-dia" style="display:block"><b>Teste de acesso (pelo servidor do Supabase)</b>
      ${teste.fontes.map((t) => html`<div><span class=${t.ok ? 'vs-teste-ok' : 'vs-teste-erro'}>${t.ok ? '✓ abriu' : '✗ não abriu'}</span> ${t.nome}: ${t.detalhe} <span class="muted">(${(t.ms / 1000).toFixed(1)} s)</span></div>`)}</div>` : ''}
    ${aberto ? html`
      <table class="vs-tab"><thead><tr><th>Fonte</th><th>Como lê</th><th>Esfera</th><th>Endereço</th><th>Ativa</th><th></th></tr></thead><tbody>
        ${(dados?.fontes || []).map((f) => html`<tr><td>${f.nome}${f.termos ? html`<br /><small class="muted">Procura: ${f.termos}</small>` : ''}</td><td>${LEITORES[f.leitor] || LEITORES.pagina}</td><td>${ESFERAS[f.esfera]}</td><td style="word-break:break-all"><a href=${f.url} target="_blank" rel="noopener noreferrer">${f.url}</a></td><td>${f.ativa ? 'sim' : 'não'}</td>
          <td>${veTudo() ? html`<button class="link-btn" onClick=${() => setFonte(f)}>Editar</button>` : ''}</td></tr>`)}
        ${!dados?.fontes?.length ? html`<tr><td colspan="6" class="vs-vazio">Nenhuma fonte cadastrada.</td></tr>` : ''}
      </tbody></table>
      ${veTudo() ? html`<p><button onClick=${() => setFonte({})}>+ Incluir fonte</button></p>` : ''}
      ${(dados?.coletas || []).map((c) => html`<div class="vs-dia"><b style="min-width:150px">${quandoBR(c.quando)}</b><span style="flex:1;white-space:pre-wrap">${c.novas} nova(s), ${c.atualizadas} atualizada(s). ${c.resumo}</span><span class="vs-autor">${nomePessoa(c.quem)}</span></div>`)}` : ''}
    ${fonte ? html`<${FormFonte} f=${fonte} onFechar=${() => { setFonte(null); recarregar(); }} />` : ''}
  </div>`;
}

function FormFonte({ f: fonte, onFechar }) {
  const [f, set] = useState({ nome: fonte.nome || '', url: fonte.url || '', esfera: fonte.esfera || 'federal', tipo_padrao: fonte.tipo_padrao || 'Lei', filtro_links: fonte.filtro_links || '', ativa: fonte.ativa ?? true,
    leitor: fonte.leitor || 'pagina', termos: fonte.termos || '' });
  const M = (k) => (e) => set({ ...f, [k]: e.target.value });
  const salvar = async (e) => { e.preventDefault(); await tentar(() => q(fonte.id ? S.sb.from('legis_fontes').update(f).eq('id', fonte.id) : S.sb.from('legis_fontes').insert(f)), 'Fonte salva.'); onFechar(); };
  const apagar = async () => { if (await confirmar('Apagar esta fonte?', { ok: 'Apagar', danger: true })) { await tentar(() => q(S.sb.from('legis_fontes').delete().eq('id', fonte.id)), 'Fonte apagada.'); onFechar(); } };
  return html`<${Janela} titulo="Fonte da coleta" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${f.nome} required maxlength="120" placeholder="Ex.: Planalto: leis de 2027" onInput=${M('nome')} /><//>
      <${Campo} rotulo="Endereço da página com a lista de normas" dica="Uma página oficial que lista as normas publicadas, com um link para cada uma."><input type="url" required value=${f.url} onInput=${M('url')} /><//>
      <div class="vs-2c">
        <${Campo} rotulo="Esfera"><select value=${f.esfera} onChange=${M('esfera')}>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Tipo das normas"><select value=${f.tipo_padrao} onChange=${M('tipo_padrao')}>${TIPOS.map((t) => html`<option value=${t}>${t}</option>`)}</select><//>
      </div>
      <${Campo} rotulo="Como ler esta fonte"><select value=${f.leitor} onChange=${M('leitor')}>${Object.entries(LEITORES).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
      ${f.leitor === 'doe' ? html`<${Campo} rotulo="Palavras procuradas no Diário Oficial" dica="Cidades ou assuntos separados por vírgula. Ex.: Indaial, Timbó"><input value=${f.termos} maxlength="500" onInput=${M('termos')} /><//>` : ''}
      ${f.leitor === 'pagina' ? html`<${Campo} rotulo="Só links que contêm (opcional)" dica="Ex.: /lei/ ou _ato2023. Deixe vazio para todos os links da página."><input value=${f.filtro_links} onInput=${M('filtro_links')} /><//>` : ''}
      <label class="vs-linha"><input type="checkbox" checked=${f.ativa} onChange=${(e) => set({ ...f, ativa: e.target.checked })} /> Ativa</label>
      <div class="vs-acoes">${fonte.id ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

export function Legislacao() {
  const r = useRotaLegis();
  const [texto, setTexto] = useState(r.q || ''), [area, setArea] = useState(''), [arquivos, setArquivos] = useState(null);
  useEffect(() => { if (r.q && !r.norma) setTexto(r.q); }, [r.q, r.norma]);
  const areas = useAreas((arquivos || []).map(areaDe));
  const contar = (x) => (arquivos || []).filter((a) => (x === '_' ? !areaDe(a) : areaDe(a) === x)).length;
  if (r.norma) return html`<${Ficha} key=${r.norma} id=${r.norma} disp=${r.disp} busca=${r.q} />`;
  return html`<div>
    <${Busca} texto=${texto} setTexto=${setTexto} area=${area} setArea=${setArea} areas=${areas} contar=${arquivos ? contar : null} />
    <${ArquivosLegislacao} busca=${texto} area=${area} areas=${areas} onContar=${setArquivos} />
    <${Sinonimos} />
  </div>`;
}
