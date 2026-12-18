/* Arquivos de legislação (dentro da aba Legislação): leis, decretos, RDC, portarias etc. enviados pelos usuários.
   Ficam na tabela "arquivos" com aba = 'legislacao' (armazenamento privado "arquivos", até 25 MB cada). Ao enviar, o app lê o texto do arquivo no navegador (PDF, Word, LibreOffice, texto) e sugere área, tipo e título.
   Antes de enviar, confere se já há um arquivo com o mesmo conteúdo (função arquivos_iguais no banco).
   A tabela é editável (área, tipo e título) e aceita apagar vários de uma vez. As normas (leis, decretos, RDC…)
   viram também normas da Legislação, com a busca por artigo. A busca e o filtro por área ficam no alto da aba (legislacao.js). */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, useDados, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar, semAcento, Janela, Campo } from './base.js?v=6';
import { lerArquivo, classificar, ehNorma, AREAS, TIPOS_DOC } from './ler-arquivo.js?v=2';
import { lerNorma } from './legis-texto.js?v=2';
import { gravarNorma } from './legislacao.js?v=13';

const LIMITE = 25 * 1024 * 1024;
const COLUNAS = 'id,nome,pasta,caminho,tamanho,tipo,criado_por,criado_em,area,tipo_doc,titulo,norma_id,norma:norma_id(ementa)';
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
const extensao = (nome) => { const e = String(nome).includes('.') ? String(nome).split('.').pop().toUpperCase() : ''; return e.length <= 4 ? e : ''; };
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';
/* Trecho achado, com as palavras procuradas marcadas (sem acento; HTML seguro). */
const escHTML = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function marcarTrecho(trecho, palavras) {
  const ws = semAcento(palavras || '').split(/\s+/).filter((w) => w.length >= 2);
  const base = semAcento(trecho);
  const marca = new Array(trecho.length).fill(false);
  for (const w of ws) { let i = base.indexOf(w); while (i >= 0) { for (let k = i; k < i + w.length; k++) marca[k] = true; i = base.indexOf(w, i + w.length); } }
  let out = '', dentro = false;
  for (let i = 0; i < trecho.length; i++) { if (marca[i] !== dentro) { out += marca[i] ? '<mark>' : '</mark>'; dentro = marca[i]; } out += escHTML(trecho[i]); }
  return out + (dentro ? '</mark>' : '');
}
export const areaDe = (a) => a.area || a.pasta || '';
const esferaDe = (t) => (/anvisa|minist[eé]rio|diretoria colegiada|presid[eê]ncia da rep|uni[aã]o\b|norma regulamentadora/i.test(t) ? 'federal'
  : /prefeit[oa] (municipal )?de indaial|munic[ií]pio de indaial|c[aâ]mara de vereadores/i.test(t) ? 'municipal'
  : /santa catarina|estadual|governador do estado/i.test(t) ? 'sc' : 'federal');
const faltaTabela = (e) => /areas|arquivos_iguais|PGRST20[25]|42P01|42883|schema cache/i.test(String(e?.message || e?.code || e));

/* ------------------------------------------------------------------ áreas */
/* Áreas: as de sempre (AREAS), as criadas pelos usuários (tabela "areas") e as que já estão em uso. */
export function useAreas(usadas = []) {
  const { dados } = useDados(() => q(S.sb.from('areas').select('nome').order('nome')).catch(() => []), ['areas']);
  const extras = [...(dados || []).map((a) => a.nome), ...usadas].filter((x) => x && !AREAS.some((b) => semAcento(b) === semAcento(x)));
  return [...AREAS, ...[...new Set(extras)].sort((a, b) => a.localeCompare(b, 'pt-BR'))];
}

/* Caixa de seleção de área com a opção "+ Nova área…" (a área nova fica guardada para todos). */
export function SeletorArea({ valor, onTroca, areas, primeira = '—', contar, semArea, classe, rotulo = 'Área' }) {
  const [nova, setNova] = useState(false), [nome, setNome] = useState(''), [ocupado, setOcupado] = useState(false);
  const lista = [...new Set([...areas, valor].filter((x) => x && x !== '_'))];
  const escolher = (e) => { const v = e.target.value; if (v === '+') { e.target.value = valor || ''; setNome(''); setNova(true); return; } onTroca(v); };
  const salvar = async (e) => {
    e.preventDefault();
    const n = nome.trim().replace(/\s+/g, ' ');
    if (n.length < 2) { toast('Escreva o nome da área.'); return; }
    const existe = lista.find((a) => semAcento(a) === semAcento(n));
    if (!existe) {
      setOcupado(true);
      try { await q(S.sb.from('areas').insert({ nome: n })); dispatchEvent(new Event('vs-mudou')); toast(`Área "${n}" criada. Ela aparece para todos.`); }
      catch (err) { if (!faltaTabela(err)) { toast(msgErro(err)); setOcupado(false); return; } }
      setOcupado(false);
    }
    setNova(false); onTroca(existe || n);
  };
  return html`<select class=${classe || ''} value=${valor || ''} onChange=${escolher} aria-label=${rotulo} title=${rotulo}>
      <option value="" selected=${!valor}>${primeira}</option>
      ${lista.map((x) => html`<option value=${x} selected=${valor === x}>${x}${contar ? ` (${contar(x)})` : ''}</option>`)}
      ${semArea ? html`<option value="_" selected=${valor === '_'}>Sem área${contar ? ` (${contar('_')})` : ''}</option>` : ''}
      <option value="+">+ Nova área…</option>
    </select>
    ${nova ? html`<${Janela} titulo="Nova área" onFechar=${() => setNova(false)}>
      <form class="vs-form" onSubmit=${salvar}>
        <${Campo} rotulo="Nome da área" dica="Ex.: Água para consumo humano. A área nova aparece para todos nas caixas de área."><input autofocus required minlength="2" maxlength="60" value=${nome} onInput=${(e) => setNome(e.target.value)} /><//>
        <div class="vs-acoes"><button type="button" onClick=${() => setNova(false)}>Cancelar</button><button class="primary" disabled=${ocupado}>Criar área</button></div>
      </form>
    <//>` : ''}`;
}

/* ------------------------------------------------------------------ balão com o resumo (ementa) */
const resumos = new Map();
async function resumoDe(a) {
  if (a.norma?.ementa) return a.norma.ementa;
  if (resumos.has(a.id)) return resumos.get(a.id);
  const p = (async () => {
    const r = await q(S.sb.from('arquivos').select('texto').eq('id', a.id).maybeSingle()).catch(() => null);
    const texto = String(r?.texto || '').slice(0, 20000);
    if (!texto.trim()) return '';
    const ementa = lerNorma(texto).meta.ementa;
    if (ementa) return ementa;
    const ini = texto.replace(/\s+/g, ' ').trim();
    return ini.length > 320 ? ini.slice(0, 320).replace(/\s\S*$/, '') + '…' : ini;
  })();
  resumos.set(a.id, p);
  return p;
}
/* Ao parar o mouse em cima do nome do arquivo, abre um balão com o resumo da lei (a ementa do começo). */
function ComBalao({ a, children }) {
  const [balao, setBalao] = useState(null);
  const tm = useRef(null), vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; clearTimeout(tm.current); }, []);
  const entrar = (e) => {
    const el = e.currentTarget;
    clearTimeout(tm.current);
    tm.current = setTimeout(async () => {
      const r = el.getBoundingClientRect();
      const pos = { x: Math.min(r.left, innerWidth - 440), y: r.bottom + 6, acima: r.bottom + 220 > innerHeight, topo: r.top - 6 };
      setBalao({ ...pos, texto: null });
      const texto = await resumoDe(a);
      if (vivo.current) setBalao((b) => (b ? { ...b, texto } : b));
    }, 450);
  };
  const sair = () => { clearTimeout(tm.current); setBalao(null); };
  return html`<span class="vs-com-balao" onMouseEnter=${entrar} onMouseLeave=${sair} onFocusIn=${entrar} onFocusOut=${sair}>${children}
    ${balao && balao.texto !== '' ? html`<div class=${'vs-balao' + (balao.acima ? ' acima' : '')} role="tooltip"
      style=${`left:${Math.max(8, balao.x)}px;` + (balao.acima ? `bottom:${innerHeight - balao.topo}px` : `top:${balao.y}px`)}>
      <b>Resumo</b>${balao.texto === null ? html`<span class="muted">Carregando…</span>` : html`<span>${balao.texto}</span>`}</div>` : ''}</span>`;
}

/* Guarda o arquivo como norma na aba Legislação (artigos separados para a busca). */
async function guardarNaLegislacao(texto, c) {
  let lido = lerNorma(texto);
  // Normas em itens numerados (NR, anexos de RDC: "24.1.1 ..."): lidas como anexo, item por item.
  if (lido.dispositivos.length < 5 && (texto.match(/^\s*\d{1,3}(\.\d{1,3}){1,5}\.?\s+\S/gm) || []).length >= 5) {
    const m = lido.meta; lido = lerNorma('ANEXO\n' + texto); lido.meta = { ...lido.meta, ...Object.fromEntries(Object.entries(m).filter(([, x]) => x)) };
  }
  if (lido.dispositivos.filter((d) => d.tipo === 'artigo').length < 2 && lido.dispositivos.length < 5) return null;
  const ano = Number(lido.meta.ano || (c.titulo.match(/\b(19|20)\d{2}\b/) || [])[0]) || null;
  const meta = {
    tipo: ['RDC', 'Norma Regulamentadora'].includes(c.tipo) ? c.tipo : lido.meta.tipo || c.tipo, numero: String(lido.meta.numero || (c.titulo.match(/(?:n[º°o.]*|nr|rdc)\s*(\d[\d.]*)/i) || c.titulo.match(/(\d[\d.]*)/) || [])[1] || '').replace(/\.$/, '').slice(0, 40),
    ano, data: lido.meta.data || null, esfera: esferaDe(texto.slice(0, 3000)), orgao: '', ementa: (lido.meta.ementa || c.titulo).slice(0, 4000),
    situacao: lido.meta.revogada ? 'revogada' : 'vigente', url: null, fonte: 'arquivo', area: c.area,
  };
  return gravarNorma(meta, lido);
}

/* Arquivos já guardados com o mesmo conteúdo: pelo texto (no banco) ou, sem texto, pelo mesmo nome e tamanho. */
async function acharIguais(texto, f, dados) {
  const mesmo = (dados || []).filter((a) => a.nome === f.name && Number(a.tamanho) === f.size).map((a) => ({ ...a, igual: true }));
  if (mesmo.length || texto.replace(/[^\p{L}\p{N}]+/gu, '').length < 300) return mesmo;
  try { return await q(S.sb.rpc('arquivos_iguais', { p_texto: texto.slice(0, 200000), p_aba: 'legislacao' })); }
  catch (e) { if (!faltaTabela(e)) console.warn('Conferência de arquivo igual:', msgErro(e)); return []; }
}

function Linha({ a, trecho, palavras, marcado, onMarcar, onAbrir, onBaixar, onApagar, areas }) {
  const [titulo, setTitulo] = useState(a.titulo || '');
  const mudar = (campo, valor) => tentar(() => q(S.sb.from('arquivos').update({ [campo]: valor }).eq('id', a.id))).catch(() => {});
  const pode = souAutor(a) || podeModerar();
  const ext = extensao(a.nome);
  return html`<tr class=${marcado ? 'marcado' : ''}>
    <td class="sel">${pode ? html`<input type="checkbox" checked=${marcado} onChange=${(e) => onMarcar(e.target.checked)} aria-label="Selecionar" />` : ''}</td>
    <td><${ComBalao} a=${a}><button type="button" class="link-btn vs-arq-nome" onClick=${onAbrir}>${ext ? html`<span class=${'vs-ext ' + ext.toLowerCase()}>${ext}</span>` : ''}${a.nome}</button><//>
      <input class="vs-arq-titulo" value=${titulo} maxlength="200" placeholder="Título (para achar mais fácil)" onInput=${(e) => setTitulo(e.target.value)}
        onBlur=${() => titulo !== (a.titulo || '') && mudar('titulo', titulo.trim())} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />
      ${trecho ? html`<div class="vs-arq-trecho" dangerouslySetInnerHTML=${{ __html: marcarTrecho(trecho, palavras) }}></div>` : ''}</td>
    <td><${SeletorArea} valor=${areaDe(a)} areas=${areas} onTroca=${(v) => mudar('area', v)} /></td>
    <td><select value=${a.tipo_doc || ''} onChange=${(e) => mudar('tipo_doc', e.target.value)}>
      <option value="" selected=${!a.tipo_doc}>—</option>${[...new Set([...TIPOS_DOC, a.tipo_doc].filter(Boolean))].map((x) => html`<option value=${x} selected=${a.tipo_doc === x}>${x}</option>`)}</select></td>
    <td class="num">${tamanho(Number(a.tamanho || 0))}</td>
    <td>${nomePessoa(a.criado_por)}<br /><small class="muted">${quandoBR(a.criado_em)}</small></td>
    <td class="acoes">${a.norma_id ? html`<a class="vs-ver-norma" href=${'#/legislacao/' + a.norma_id}>Ver norma</a>` : ''}
      <button onClick=${onBaixar} title="Baixar o arquivo">Baixar</button>
      ${pode ? html`<button class="danger-btn" onClick=${onApagar} title="Apagar o arquivo">Apagar</button>` : ''}</td>
  </tr>`;
}

/* busca e area vêm do alto da aba (uma busca só para as normas e os arquivos). */
export function ArquivosLegislacao({ busca = '', area = '', areas, onContar }) {
  const [tipo, setTipo] = useState(''), [noTexto, setNoTexto] = useState(null);
  const [enviando, setEnviando] = useState(''), [marcados, setMarcados] = useState(new Set());
  const entrada = useRef(null);
  const { dados, erro } = useDados(() => q(S.sb.from('arquivos').select(COLUNAS).eq('aba', 'legislacao').order('criado_em', { ascending: false }).limit(2000)), ['arquivos']);
  useEffect(() => { onContar?.(dados); }, [dados]);
  const t = semAcento(busca.trim());
  const lista = (dados || []).filter((a) => (!area || (area === '_' ? !areaDe(a) : areaDe(a) === area)) && (!tipo || a.tipo_doc === tipo)
    && (!t || semAcento(a.nome + ' ' + (a.titulo || '')).includes(t) || noTexto?.ids.has(a.id)));
  const total = (dados || []).reduce((s, a) => s + Number(a.tamanho || 0), 0);
  const apagaveis = lista.filter((a) => souAutor(a) || podeModerar());

  // Procura também dentro do texto dos arquivos (no banco, sem acento), a partir de 3 letras, enquanto a pessoa escreve.
  useEffect(() => {
    const b = busca.trim(); if (b.length < 3) { setNoTexto(null); return; }
    let vivo = true;
    const tm = setTimeout(async () => {
      try { const r = await q(S.sb.rpc('buscar_arquivos', { termo: b, p_aba: 'legislacao' })); if (vivo) setNoTexto({ termo: b, ids: new Set(r.map((x) => x.id)), trechos: Object.fromEntries(r.map((x) => [x.id, x.trecho])) }); }
      catch (e) { if (vivo) { setNoTexto(null); toast(msgErro(e)); } }
    }, 350);
    return () => { vivo = false; clearTimeout(tm); };
  }, [busca]);

  const enviar = async (arquivos) => {
    let feitos = 0, normas = 0, iguais = 0;
    const conhecidos = [...(dados || [])];
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i];
      const passo = `${i + 1} de ${arquivos.length}: `;
      if (f.size > LIMITE) { toast(`"${f.name}" passa de 25 MB e não foi enviado.`); continue; }
      setEnviando(passo + 'lendo ' + f.name);
      let texto = '';
      try { texto = (await lerArquivo(f)).texto || ''; } catch (e) { /* arquivo sem texto legível: vai mesmo assim */ }
      setEnviando(passo + 'conferindo se já existe ' + f.name);
      const ja = await acharIguais(texto, f, conhecidos);
      if (ja.length) {
        const x = ja[0];
        const ok = await confirmar(`"${f.name}" tem ${x.igual ? 'o mesmo conteúdo' : 'praticamente o mesmo conteúdo'} de "${x.titulo || x.nome}", que já está nos arquivos de legislação. Enviar mesmo assim?`,
          { ok: 'Enviar mesmo assim', cancel: 'Não enviar' });
        if (!ok) { iguais++; continue; }
      }
      const c = classificar(texto, f.name);
      if (area && area !== '_') c.area = area; // com uma área escolhida no alto, o arquivo vai para ela
      setEnviando(passo + 'enviando ' + f.name);
      const caminho = S.user.id + '/' + crypto.randomUUID() + '-' + nomeSeguro(f.name);
      try {
        const up = await S.sb.storage.from('arquivos').upload(caminho, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (up.error) throw up.error;
        const r = await S.sb.from('arquivos').insert({ aba: 'legislacao', nome: f.name.slice(0, 200), caminho, tamanho: f.size, tipo: f.type || '',
          area: c.area, tipo_doc: c.tipo, titulo: c.titulo, texto: texto.slice(0, 200000) }).select('id').single();
        if (r.error) { await S.sb.storage.from('arquivos').remove([caminho]); throw r.error; }
        feitos++; conhecidos.push({ nome: f.name, tamanho: f.size, titulo: c.titulo });
        if (ehNorma(c.tipo) && texto.length > 400) {
          setEnviando(passo + 'separando os artigos de ' + f.name);
          try { const id = await guardarNaLegislacao(texto, c); if (id) { normas++; await S.sb.from('arquivos').update({ norma_id: id }).eq('id', r.data.id); } }
          catch (e) { toast(`"${f.name}" foi guardado, mas não entrou na busca da legislação: ${msgErro(e)}`); }
        }
      } catch (e) { toast(`Não consegui enviar "${f.name}": ${msgErro(e)}`); }
    }
    setEnviando(''); dispatchEvent(new Event('vs-mudou'));
    if (entrada.current) entrada.current.value = '';
    if (feitos) toast(`${feitos} arquivo(s) enviado(s)${normas ? `, ${normas} também na busca da legislação` : ''}${iguais ? `, ${iguais} repetido(s) não enviado(s)` : ''}. Confira a área e o tipo na tabela.`);
    else if (iguais) toast(`Nenhum arquivo enviado: ${iguais} já estava(m) guardado(s).`);
  };
  const baixar = async (a) => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 120, { download: a.nome });
    if (error) { toast(msgErro(error)); return; }
    const l = document.createElement('a'); l.href = data.signedUrl; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove();
  };
  const abrir = async (a) => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 300);
    if (error) { toast(msgErro(error)); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  const apagarLista = async (itens) => {
    const msg = itens.length === 1 ? `Apagar "${itens[0].nome}"? Ele some para todos.` : `Apagar ${itens.length} arquivos? Eles somem para todos.`;
    if (!(await confirmar(msg + ' As normas que já entraram na busca da legislação continuam lá.', { ok: 'Apagar', danger: true }))) return;
    await tentar(async () => {
      const ids = itens.map((a) => a.id);
      for (let i = 0; i < ids.length; i += 100) await q(S.sb.from('arquivos').delete().in('id', ids.slice(i, i + 100)));
      const caminhos = itens.map((a) => a.caminho);
      for (let i = 0; i < caminhos.length; i += 100) await S.sb.storage.from('arquivos').remove(caminhos.slice(i, i + 100));
      setMarcados(new Set());
    }, itens.length === 1 ? 'Arquivo apagado.' : itens.length + ' arquivos apagados.').catch(() => {});
  };
  const marcar = (id, sim) => { const n = new Set(marcados); if (sim) n.add(id); else n.delete(id); setMarcados(n); };
  const selecionados = apagaveis.filter((a) => marcados.has(a.id));
  const soltar = (e) => { e.preventDefault(); e.currentTarget.classList.remove('sobre'); if (e.dataTransfer?.files?.length) enviar([...e.dataTransfer.files]); };
  const filtrando = busca.trim() || area || tipo;

  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Arquivos de legislação</h2>
      <p class="note">Leis, decretos, RDC, portarias e normas em arquivo, separados por área. Todos do app veem e baixam. Até 25 MB por arquivo. Em uso: ${tamanho(total)} de 1 GB do plano grátis (junto com os recibos da Folha).</p></div></div>
    <div class="vs-arq-envio" onDragOver=${(e) => { e.preventDefault(); e.currentTarget.classList.add('sobre'); }} onDragLeave=${(e) => e.currentTarget.classList.remove('sobre')} onDrop=${soltar}>
      <span>Arraste vários arquivos para cá ou</span>
      <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>${enviando ? 'Arquivo ' + enviando + '…' : '+ Incluir arquivos'}</button>
      <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
      <small class="muted vs-arq-dica">O app lê o texto (PDF, Word, LibreOffice, texto), sugere a área, o tipo e o título e avisa se já houver um arquivo com o mesmo conteúdo.
        ${area && area !== '_' ? html` Com a área <b>${area}</b> escolhida no alto, os arquivos vão para ela.` : ''} Leis, decretos, RDC e portarias entram também na busca, artigo por artigo.</small>
    </div>
    <div class="vs-linha" style="margin:12px 0;flex-wrap:wrap">
      <select value=${tipo} onChange=${(e) => setTipo(e.target.value)} style="width:auto"><option value="">Todos os tipos</option>${TIPOS_DOC.map((x) => html`<option value=${x} selected=${tipo === x}>${x}</option>`)}</select>
      ${dados ? html`<small class="muted">${filtrando ? `${lista.length} de ${dados.length} arquivo(s)${noTexto && noTexto.termo === busca.trim() ? ` com "${noTexto.termo}"` : ''}${area ? ` na área ${area === '_' ? 'sem área' : area}` : ''}.` : `${dados.length} arquivo(s).`}</small>` : ''}
      ${selecionados.length ? html`<button class="danger-btn esq" onClick=${() => apagarLista(selecionados)}>Apagar ${selecionados.length} selecionado(s)</button>` : ''}
    </div>
    ${erro ? html`<p class="red">${/area|titulo|tipo_doc|norma_id|column/i.test(erro) ? 'Falta rodar o arquivo supabase/rh-arquivos-areas.sql no SQL Editor do Supabase.' : erro}</p>` : ''}
    <div class="scroll" style="max-height:none"><table class=${'vs-tab vs-arq' + (selecionados.length ? ' com-marcados' : '')}>
      <thead><tr><th class="sel">${apagaveis.length ? html`<input type="checkbox" aria-label="Selecionar todos" checked=${apagaveis.length > 0 && selecionados.length === apagaveis.length}
        onChange=${(e) => setMarcados(e.target.checked ? new Set(apagaveis.map((a) => a.id)) : new Set())} />` : ''}</th>
        <th>Arquivo e título</th><th>Área</th><th>Tipo</th><th>Tamanho</th><th>Enviado por</th><th></th></tr></thead>
      <tbody>
        ${!dados ? html`<tr><td colspan="7" class="vs-vazio">Carregando…</td></tr>` : !lista.length ? html`<tr><td colspan="7" class="vs-vazio">Nenhum arquivo${filtrando ? ' aqui' : ' ainda'}.</td></tr>` : ''}
        ${lista.map((a) => html`<${Linha} key=${a.id} a=${a} areas=${areas} trecho=${noTexto?.trechos[a.id]} palavras=${busca} marcado=${marcados.has(a.id)} onMarcar=${(s) => marcar(a.id, s)}
          onAbrir=${() => abrir(a)} onBaixar=${() => baixar(a)} onApagar=${() => apagarLista([a])} />`)}
      </tbody></table></div>
  </div>`;
}
