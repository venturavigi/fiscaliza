/* Aba Legislação: busca inteligente (sinônimos, sem acento, por radical) nas normas, artigo por artigo, e nos arquivos de legislação;
   balão com a ementa ao parar o mouse no nome da lei; ficha da norma com o texto, o índice e a busca dentro do texto
   (anterior / próxima e caixa para mudar a busca). As normas entram pelos arquivos de legislação (legis-arquivos.js). */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, veTudo, podeModerar, souAutor,
  dataBR, msgErro, toast } from './base.js?v=8';
import { trechoHTML } from './regras.js?v=4';
import { ArquivosLegislacao, SeletorArea, useAreas, areaDe, useBalao, resumoNorma, resumoDe, marcarTrecho } from './legis-arquivos.js?v=12';

const ESFERAS = { federal: 'Federal', sc: 'Santa Catarina', municipal: 'Municipal' };
const TIPOS = ['Lei', 'Lei Complementar', 'Decreto', 'Decreto-Lei', 'RDC', 'Resolução', 'Portaria', 'Instrução Normativa', 'Medida Provisória', 'Nota Técnica', 'Outro'];
export const tituloNorma = (n) => `${n.tipo}${n.numero ? ' nº ' + n.numero : ''}${n.data ? ', de ' + dataBR(n.data) : n.ano ? ', de ' + n.ano : ''}`;
const sigla = (t) => ({ 'Lei Complementar': 'LC', 'Decreto-Lei': 'DL', 'Instrução Normativa': 'IN', 'Medida Provisória': 'MP', 'Nota Técnica': 'NT', Resolução: 'RES', Portaria: 'PORT', Decreto: 'DEC' }[t] || t.slice(0, 4).toUpperCase());
const podeEditar = (n) => souAutor(n) || veTudo();

/* Rota: #/legislacao/<norma>/<dispositivo>?q=busca */
function lerRota() {
  const [cam, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const p = cam.split('/');
  const u = new URLSearchParams(qs || '');
  return { norma: p[1] || '', disp: p[2] || '', q: u.get('q') || '', exata: u.get('m') === 'exata' };
}
function useRotaLegis() {
  const [r, set] = useState(lerRota());
  useEffect(() => { const f = () => set(lerRota()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
const sufixo = (busca, exata) => (busca ? '?q=' + encodeURIComponent(busca) + (exata ? '&m=exata' : '') : '');
const ir = (norma, disp, busca, exata) => { location.hash = '#/legislacao' + (norma ? '/' + norma + (disp ? '/' + disp : '') : '') + sufixo(busca, exata); };

/* Modo da busca: "Com sinônimos" (padrão: sinônimos, sem acento e pelo radical) ou "Palavra exata" (só as palavras escritas, inteiras). Guardado no aparelho. */
const CHAVE_MODO = 'vs_legis_modo';
const lerModo = () => { try { return localStorage.getItem(CHAVE_MODO) === 'exata'; } catch { return false; } };
const gravarModo = (exata) => { try { localStorage.setItem(CHAVE_MODO, exata ? 'exata' : 'sinonimos'); } catch { /* sem espaço */ } };
function ModoBusca({ exata, onTroca }) {
  return html`<div class="vs-modo" role="radiogroup" aria-label="Modo da busca">
    <button type="button" role="radio" aria-checked=${!exata} class=${!exata ? 'ativo' : ''} onClick=${() => onTroca(false)} title="Acha também palavras de mesmo sentido e outras formas da palavra">Com sinônimos</button>
    <button type="button" role="radio" aria-checked=${exata} class=${exata ? 'ativo' : ''} onClick=${() => onTroca(true)} title="Acha só as palavras escritas, inteiras">Palavra exata</button>
  </div>`;
}
/* Palavras da busca sem acento, para conferir a palavra exata. */
const semAc = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palavrasDe = (t) => semAc(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const temPalavra = (base, w) => new RegExp('(^|[^a-z0-9])' + w + '($|[^a-z0-9])').test(base);
/* Trecho (com as marcas \x01 \x02 que o trechoHTML entende) em volta da primeira palavra achada, marcando todas. */
function trechoExato(texto, ws) {
  const t = String(texto || '').replace(/~~/g, '').replace(/\s+/g, ' ').trim(), base = semAc(t);
  const re = new RegExp('(^|[^a-z0-9])(' + ws.join('|') + ')(?=$|[^a-z0-9])', 'g');
  const marcas = []; let m;
  while ((m = re.exec(base))) marcas.push([m.index + m[1].length, m.index + m[1].length + m[2].length]);
  const ini = Math.max(0, (marcas[0]?.[0] || 0) - 90), fim = Math.min(t.length, ini + 260);
  let out = '', pos = ini;
  for (const [a, b] of marcas) { if (a < ini || b > fim) continue; out += t.slice(pos, a) + '\x01' + t.slice(a, b) + '\x02'; pos = b; }
  return (ini ? '…' : '') + out + t.slice(pos, fim) + (fim < t.length ? '…' : '');
}

/* Texto do dispositivo: escapa, risca o que está entre ~~ e destaca as palavras buscadas. */
function textoHTML(t, termos, exata) {
  let s = juntarLinhas(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  s = s.replace(/~~([\s\S]*?)~~/g, '<s>$1</s>');
  s = s.replace(/\((Reda[çc][ãa]o dada|Inclu[íi]d[oa]|Acrescid[oa]|Revogad[oa]|Renumerad[oa]|Vide|Regulamento)([^()]*)\)/gi, '<span class="nota">($1$2)</span>');
  if (termos?.length) {
    const tira = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '');
    const alvo = termos.map((x) => tira(x).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter((x) => x.length >= 3);
    if (alvo.length) {
      // compara sem acento, mas marca o texto original
      const base = tira(s).toLowerCase();
      const re = exata ? new RegExp('(?<![a-z0-9])(' + alvo.join('|') + ')(?![a-z0-9])', 'g')
        : new RegExp('(' + alvo.map((a) => a.length > 5 ? a.slice(0, a.length - 2) + '\\w*' : a).join('|') + ')', 'g');
      const marcas = []; let m;
      while ((m = re.exec(base))) { const antes = base.slice(0, m.index); if (antes.lastIndexOf('<') > antes.lastIndexOf('>')) continue; marcas.push([m.index, m.index + m[0].length]); }
      for (const [a, b] of marcas.reverse()) s = s.slice(0, a) + '<mark>' + s.slice(a, b) + '</mark>' + s.slice(b);
    }
  }
  return s.replace(/\n/g, '<br>');
}

/* ------------------------------------------------------------------ busca */
/* Uma busca só no alto da aba: procura nas normas (artigo por artigo) e filtra os arquivos de legislação logo abaixo. */
function Busca({ texto, setTexto, area, setArea, areas, contar, exata, setExata }) {
  const [res, setRes] = useState(null), [termos, setTermos] = useState([]), [carregando, setCarregando] = useState(false);
  const pedido = useRef(0);
  const buscar = async (e, t = texto) => {
    e?.preventDefault(); if (!t.trim()) { setRes(null); setTermos([]); return; }
    const meu = ++pedido.current, b = t.trim();
    setCarregando(true);
    try {
      const [hits0, sin] = await Promise.all([
        q(S.sb.rpc('buscar_normas', { q: b, f_esfera: null, f_situacao: null, limite: exata ? 300 : 120 })),
        exata ? Promise.resolve([]) : q(S.sb.rpc('termos_da_busca', { q: b })).catch(() => []),
      ]);
      let hits = hits0;
      const ws = palavrasDe(b);
      if (exata) {
        // Palavra exata: só os artigos que têm todas as palavras escritas, inteiras (sem sinônimo nem outra forma da palavra).
        const dids = [...new Set(hits.map((h) => h.dispositivo_id).filter(Boolean))];
        const textos = new Map();
        for (let i = 0; i < dids.length; i += 150) for (const d of await q(S.sb.from('norma_dispositivos').select('id,texto').in('id', dids.slice(i, i + 150)))) textos.set(d.id, d.texto);
        hits = hits.filter((h) => { const tx = semAc(textos.get(h.dispositivo_id)); return tx && ws.every((w) => temPalavra(tx, w)); })
          .map((h) => ({ ...h, trecho: trechoExato(textos.get(h.dispositivo_id), ws) }));
      }
      // Arquivos de legislação com as palavras no nome ou no texto (com sinônimos: também com cada sinônimo).
      const procurar = exata ? [b] : [...new Set([b, ...sin.filter((x) => semAc(x) !== semAc(b))])].slice(0, 6);
      const achados = new Map();
      for (const r of await Promise.all(procurar.map((p) => q(S.sb.rpc('buscar_arquivos', { termo: p, p_aba: 'legislacao' })).catch(() => []))))
        for (const x of r) if (!achados.has(x.id)) achados.set(x.id, x);
      const arqs = achados.size ? await q(S.sb.from('arquivos').select('id,nome,titulo,area,pasta,tipo_doc,caminho,norma_id').in('id', [...achados.keys()])) : [];
      let docs = arqs.map((a) => ({ a, trecho: achados.get(a.id)?.trecho || '' }));
      if (exata) docs = docs.filter(({ a, trecho }) => { const tx = semAc(a.nome + ' ' + (a.titulo || '') + ' ' + trecho); return ws.every((w) => temPalavra(tx, w)); });
      // Normas: as achadas artigo por artigo e as dos arquivos achados.
      const ids = [...new Set([...hits.map((h) => h.norma_id), ...docs.map((d) => d.a.norma_id).filter(Boolean)])];
      const normas = ids.length ? await q(S.sb.from('normas').select('id,tipo,numero,ano,data,esfera,ementa,area').in('id', ids)) : [];
      const porId = new Map(normas.map((n) => [n.id, { n, hits: [], nota: 0 }]));
      for (const h of hits) { const g = porId.get(h.norma_id); if (g) { g.hits.push(h); g.nota = Math.max(g.nota, h.nota) + h.nota * 0.1; } }
      const soArquivo = [];
      for (const d of docs) {
        const g = d.a.norma_id && porId.get(d.a.norma_id);
        if (g) { if (!g.hits.length) { g.hits.push({ rotulo: 'No arquivo', trecho: d.trecho, sem: true }); g.nota = 0.05; } g.arquivo = d.a; }
        else soArquivo.push({ arquivo: d.a, hits: [{ rotulo: 'No arquivo', trecho: d.trecho, sem: true }], nota: 0.01 });
      }
      if (meu !== pedido.current) return;
      setRes([...[...porId.values()].filter((g) => g.hits.length), ...soArquivo].sort((x, y) => y.nota - x.nota));
      setTermos(sin);
    } catch (err) { toast(msgErro(err)); } finally { if (meu === pedido.current) setCarregando(false); }
  };
  // Busca enquanto a pessoa escreve (a partir de 3 letras) e quando muda o modo.
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 3) { pedido.current++; setRes(null); setTermos([]); setCarregando(false); return; }
    const tm = setTimeout(() => buscar(null, texto), 500);
    return () => clearTimeout(tm);
  }, [texto, exata]);
  const outros = exata ? [] : termos.filter((t) => t.toLowerCase() !== texto.trim().toLowerCase());
  const areaDoRes = (g) => (g.n ? g.n.area || areaDe(g.arquivo || {}) : areaDe(g.arquivo));
  const lista = (res || []).filter((g) => !area || (area === '_' ? !areaDoRes(g) : areaDoRes(g) === area));
  return html`<div class="panel">
    <h2>Buscar na legislação</h2>
    <form class="vs-busca vs-busca-leg" onSubmit=${buscar} style="margin-top:10px">
      <input type="search" placeholder="Ex.: lavatório na área de manipulação" value=${texto} onInput=${(e) => setTexto(e.target.value)} aria-label="Buscar na legislação" />
      <${SeletorArea} valor=${area} onTroca=${setArea} areas=${areas} primeira="Todas as áreas" contar=${contar} semArea classe="vs-busca-area" rotulo="Filtrar por área" />
      <button class="primary" disabled=${carregando}>${carregando ? 'Buscando…' : 'Buscar'}</button>
    </form>
    <div class="vs-linha vs-modo-linha"><span class="muted">Mostrar:</span><${ModoBusca} exata=${exata} onTroca=${setExata} />
      ${res && lista.length ? html`<small class="muted">${lista.length} resultado(s)${exata ? ' com a palavra exata' : ' com sinônimos'}</small>` : ''}</div>
    ${outros.length ? html`<p class="vs-sin">Também procurei por: ${outros.slice(0, 18).map((t) => html`<span>${t}</span>`)}</p>` : ''}
    ${res && !lista.length ? html`<p class="vs-vazio" style="margin-top:12px">Nada encontrado${area ? ' nesta área' : ''}${exata ? ' com a palavra exata. Experimente "Com sinônimos"' : '. Tente outras palavras ou inclua um sinônimo no fim da página'}.</p>` : ''}
    ${lista.map((g) => html`<${Resultado} key=${g.n ? g.n.id : g.arquivo.id} n=${g.n} arquivo=${g.arquivo} hits=${g.hits} texto=${texto} exata=${exata} />`)}
  </div>`;
}

/* Uma norma (ou um arquivo de legislação que não virou norma) achada na busca, no mesmo modelo nos dois modos.
   Parar o mouse no nome da lei abre o balão com a ementa completa. */
async function abrirArquivo(a) {
  const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 300);
  if (error) { toast(msgErro(error)); return; }
  window.open(data.signedUrl, '_blank', 'noopener');
}
function Resultado({ n, arquivo, hits, texto, exata }) {
  const balao = useBalao(() => (n ? resumoNorma(n) : resumoDe(arquivo)));
  const link = n ? '#/legislacao/' + n.id + sufixo(texto, exata) : null;
  const abrir = (h) => (n ? ir(n.id, h.dispositivo_id || '', texto, exata) : abrirArquivo(arquivo));
  const area = n ? n.area || areaDe(arquivo || {}) : areaDe(arquivo);
  const nArt = hits.filter((h) => h.dispositivo_id).length;
  return html`<div class="vs-res">
    <div class="vs-linha">${n ? html`<span class="vs-esf">${ESFERAS[n.esfera]}</span>` : html`<span class="vs-esf">${arquivo.tipo_doc || 'Arquivo'}</span>`}${area ? html`<span class="vs-esf">${area}</span>` : ''}
      <small class="muted">${nArt ? nArt + ' trecho(s)' : 'achado no arquivo'}</small>
      ${n ? html`<a class="vs-ver-norma esq" href=${link}>Ver norma</a>` : html`<button type="button" class="vs-ver-norma esq" onClick=${() => abrirArquivo(arquivo)}>Abrir arquivo</button>`}</div>
    <h4 style="margin-top:6px">${n ? html`<a href=${link} onMouseEnter=${balao.entrar} onMouseLeave=${balao.sair} onClick=${balao.sair}>${tituloNorma(n)}</a>`
      : html`<a href="#" onClick=${(e) => { e.preventDefault(); abrirArquivo(arquivo); }}>${arquivo.titulo || arquivo.nome}</a>`}${balao.el}</h4>
    ${n ? html`<p class="ementa">${n.ementa}</p>` : arquivo.titulo ? html`<p class="ementa">${arquivo.nome}</p>` : ''}
    ${hits.slice(0, 4).map((h) => html`<button type="button" class="vs-trecho" onClick=${() => abrir(h)}>
      <b>${h.rotulo || 'Texto'}</b> · <span dangerouslySetInnerHTML=${{ __html: h.sem ? marcarTrecho(h.trecho || '', texto) : trechoHTML(h.trecho) }}></span></button>`)}
    ${hits.length > 4 ? html`<p class="note" style="margin:6px 0 0"><a href=${link}>Mais ${hits.length - 4} trecho(s) nesta norma</a></p>` : ''}
  </div>`;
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

/* ------------------------------------------------------------------ ficha da norma */
function EditarNorma({ n, onFechar }) {
  const [f, set] = useState({ tipo: n.tipo, numero: n.numero, ano: n.ano || '', data: n.data || '', esfera: n.esfera, orgao: n.orgao, ementa: n.ementa, url: n.url || '', assuntos: (n.assuntos || []).join(', ') });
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
        <${Campo} rotulo="Data"><${CampoData} valor=${f.data} onTroca=${(v) => M('data')({ target: { value: v } })} /><//>
        <${Campo} rotulo="Ano"><input type="number" value=${f.ano} onInput=${M('ano')} /><//>
        <${Campo} rotulo="Esfera"><select value=${f.esfera} onChange=${M('esfera')}>${Object.entries(ESFERAS).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select><//>
        <${Campo} rotulo="Órgão"><input value=${f.orgao} maxlength="120" onInput=${M('orgao')} /><//>
        <${Campo} rotulo="Endereço original"><input type="url" value=${f.url} onInput=${M('url')} /><//>
      </div>
      <${Campo} rotulo="Ementa"><textarea rows="3" maxlength="4000" value=${f.ementa} onInput=${M('ementa')}></textarea><//>
      <${Campo} rotulo="Assuntos (separados por vírgula)"><input value=${f.assuntos} placeholder="Ex.: alimentos, boas práticas" onInput=${M('assuntos')} /><//>
      <div class="vs-acoes">${podeModerar() ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar norma</button>` : ''}<button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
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

/* Busca dentro do texto da norma: as palavras (e os sinônimos) marcadas no texto, com anterior / próxima. */
function useBuscaNoTexto(inicial, exata) {
  const [escrito, setEscrito] = useState(inicial || ''), [termos, setTermos] = useState([]);
  useEffect(() => {
    const b = escrito.trim();
    if (b.length < 3) { setTermos([]); return; }
    let vivo = true;
    const palavras = b.split(/\s+/);
    setTermos(palavras); // marca já as palavras escritas; os sinônimos chegam logo depois
    if (exata) return () => { vivo = false; };
    const tm = setTimeout(() => S.sb.rpc('termos_da_busca', { q: b }).then(({ data }) => { if (vivo) setTermos([...new Set([...palavras, ...(data || [])])]); }), 350);
    return () => { vivo = false; clearTimeout(tm); };
  }, [escrito, exata]);
  return { escrito, setEscrito, termos };
}

function Ficha({ id, disp, busca, exata: exata0 }) {
  const [exata, setExata] = useState(exata0);
  const trocarModo = (x) => { gravarModo(x); setExata(x); };
  const [filtroIdx, setFiltroIdx] = useState(''), [editar, setEditar] = useState(false), [ocupado, setOcupado] = useState(false);
  const { dados, erro, recarregar } = useDados(async () => {
    const [n, ds] = await Promise.all([
      q(S.sb.from('normas').select('*').eq('id', id).maybeSingle()),
      q(S.sb.from('norma_dispositivos').select('id,ordem,tipo,rotulo,texto,revogado').eq('norma_id', id).order('ordem').limit(20000)),
    ]);
    return { n, ds };
  }, ['normas'], [id]);
  const { escrito, setEscrito, termos } = useBuscaNoTexto(busca, exata);
  const [atual, setAtual] = useState(-1), [total, setTotal] = useState(0);
  const texto = useRef(null), ancora = useRef(disp || '');
  const marcas = () => [...(texto.current?.querySelectorAll('mark') || [])];
  const mostrar = (k, suave = true) => {
    const ms = marcas(); if (!ms.length) { setAtual(-1); return; }
    const i = ((k % ms.length) + ms.length) % ms.length;
    ms.forEach((m, x) => m.classList.toggle('atual', x === i));
    ms[i].scrollIntoView({ block: 'center', behavior: suave ? 'smooth' : 'auto' });
    setAtual(i);
  };
  // Depois de marcar o texto: conta as ocorrências e vai à primeira. Ao abrir pelo trecho da busca, vai à primeira daquele artigo
  // (ou ao artigo, se nada foi marcado nele); quando a pessoa muda a busca na caixa, volta à primeira do texto.
  useEffect(() => {
    if (!dados?.n) return;
    const ms = marcas(); setTotal(ms.length);
    const el = ancora.current ? document.getElementById('d-' + ancora.current) : null;
    if (el) {
      const k = ms.findIndex((m) => el.contains(m) || (el.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING));
      setTimeout(() => (k >= 0 && el.contains(ms[k]) ? mostrar(k) : (el.scrollIntoView({ block: 'center', behavior: 'smooth' }), k >= 0 && setAtual(k - 1))), 60);
      return;
    }
    if (ms.length && termos.length) mostrar(0, false); else setAtual(-1);
  }, [dados, termos]);
  const escrever = (v) => { ancora.current = ''; setEscrito(v); };
  // Clicar num artigo do índice depois de abrir.
  useEffect(() => { if (dados && disp && disp !== ancora.current) { ancora.current = disp; document.getElementById('d-' + disp)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, [disp]);

  if (erro) return html`<div class="panel"><p class="red">${erro}</p></div>`;
  if (!dados) return html`<div class="panel"><p class="vs-vazio">Carregando a norma…</p></div>`;
  if (!dados.n) return html`<div class="panel"><p>Norma não encontrada.</p><a href="#/legislacao">Voltar</a></div>`;
  const n = dados.n, ds = dados.ds;
  const f = filtroIdx.toLowerCase();
  const indice = ds.filter((d) => d.tipo !== 'preambulo' && d.tipo !== 'texto' && (!f || (d.rotulo + ' ' + d.texto).toLowerCase().includes(f)));
  const nArt = ds.filter((d) => d.tipo === 'artigo').length;
  const voltar = escrito.trim() || busca;
  const atualizar = async () => {
    setOcupado(true);
    try {
      const { data, error } = await S.sb.functions.invoke('legislacao', { body: { acao: 'atualizar', id: n.id } });
      if (error || data?.erro) throw new Error(data?.erro || 'A função de legislação não respondeu.');
      toast(data.mudou ? 'O texto mudou na fonte e foi atualizado.' : 'O texto continua igual ao da fonte.'); recarregar();
    } catch (err) { toast(msgErro(err)); } finally { setOcupado(false); }
  };
  const teclas = (e) => { if (e.key === 'Enter') { e.preventDefault(); mostrar(atual + (e.shiftKey ? -1 : 1)); } };

  return html`<div>
    <p style="margin:0 0 12px"><a href=${'#/legislacao' + sufixo(voltar, exata)} class="link-btn">← ${busca ? 'Voltar à busca' : 'Voltar à Legislação'}</a></p>
    <div class="panel">
      <div class="vs-norma-cab">
        <div class="vs-norma-ico">${sigla(n.tipo)}<br />${n.ano || ''}</div>
        <div>
          <div class="vs-linha"><span class="vs-esf">${ESFERAS[n.esfera]}</span>${n.orgao ? html`<span class="vs-esf">${n.orgao}</span>` : ''}
            ${(n.assuntos || []).map((a) => html`<span class="vs-esf">${a}</span>`)}</div>
          <h2 style="margin-top:8px">${tituloNorma(n)}</h2>
          <p class="ementa">${n.ementa}</p>
          <p class="note" style="margin-top:8px">${nArt} artigo(s) ou item(ns) · incluída <${Autor} r=${n} /></p>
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
          <h3>Índice</h3>
          <input type="search" placeholder="Filtrar artigos" value=${filtroIdx} onInput=${(e) => setFiltroIdx(e.target.value)} />
          ${indice.slice(0, 600).map((d) => html`<a href=${'#/legislacao/' + n.id + '/' + d.id + sufixo(voltar, exata)} class=${(d.tipo === 'artigo' ? '' : 'grupo') + (d.revogado ? ' rev' : '')}>
            ${d.tipo === 'artigo' ? d.rotulo : d.texto.replace(/~~/g, '').split('\n').join(' · ').slice(0, 80)}</a>`)}
        </div>
      </div>
      <div class="panel vs-texto">
        ${ds.length ? html`<div class="vs-acha" role="search">
          <input type="search" placeholder="Procurar neste texto" aria-label="Procurar neste texto" value=${escrito} onInput=${(e) => escrever(e.target.value)} onKeyDown=${teclas} />
          <${ModoBusca} exata=${exata} onTroca=${trocarModo} />
          <span class="vs-acha-conta" aria-live="polite">${escrito.trim().length < 3 ? '' : total ? `${atual + 1} de ${total}` : 'nada encontrado'}</span>
          <button type="button" disabled=${!total} onClick=${() => mostrar(atual - 1)} title="Ocorrência anterior (Shift+Enter)" aria-label="Ocorrência anterior">▲ Anterior</button>
          <button type="button" disabled=${!total} onClick=${() => mostrar(atual + 1)} title="Próxima ocorrência (Enter)" aria-label="Próxima ocorrência">▼ Próxima</button>
        </div>` : ''}
        <div ref=${texto}>
          ${!ds.length ? html`<p class="vs-vazio">Esta norma não tem o texto guardado. ${podeEditar(n) && n.url ? 'Use "Conferir texto na fonte".' : ''}</p>` : ''}
          ${ds.map((d) => html`<div id=${'d-' + d.id} key=${d.id}
            class=${'vs-disp' + (['titulo', 'capitulo', 'secao', 'anexo'].includes(d.tipo) ? ' grupo' : '') + (d.revogado ? ' rev' : '') + (d.id === disp ? ' alvo' : '')}
            dangerouslySetInnerHTML=${{ __html: textoHTML(d.texto, termos, exata) }}></div>`)}
        </div>
      </div>
    </div>
    ${editar ? html`<${EditarNorma} n=${n} onFechar=${() => { setEditar(false); recarregar(); }} />` : ''}
  </div>`;
}

/* ------------------------------------------------------------------ sinônimos */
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

export function Legislacao() {
  const r = useRotaLegis();
  const [texto, setTexto] = useState(r.q || ''), [area, setArea] = useState(''), [arquivos, setArquivos] = useState(null);
  const [exata, setExata] = useState(() => (r.q ? r.exata : lerModo()));
  const trocarModo = (x) => { gravarModo(x); setExata(x); };
  useEffect(() => { if (r.q && !r.norma) setTexto(r.q); if (!r.norma) setExata(r.q ? r.exata : lerModo()); }, [r.q, r.norma, r.exata]);
  const buscando = texto.trim().length >= 3;
  const areas = useAreas((arquivos || []).map(areaDe));
  const contar = (x) => (arquivos || []).filter((a) => (x === '_' ? !areaDe(a) : areaDe(a) === x)).length;
  if (r.norma) return html`<${Ficha} key=${r.norma} id=${r.norma} disp=${r.disp} busca=${r.q} exata=${r.q ? r.exata : lerModo()} />`;
  return html`<div>
    <${Busca} texto=${texto} setTexto=${setTexto} area=${area} setArea=${setArea} areas=${areas} contar=${arquivos ? contar : null} exata=${exata} setExata=${trocarModo} />
    <${ArquivosLegislacao} busca=${buscando ? '' : texto} escondido=${buscando} area=${area} areas=${areas} onContar=${setArquivos} />
    <${Sinonimos} />
  </div>`;
}
