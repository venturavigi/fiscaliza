/* Arquivos de legislação (dentro da aba Legislação): leis, decretos, RDC, portarias etc. enviados pelos usuários.
   Ficam na tabela "arquivos" com aba = 'legislacao' (armazenamento privado "arquivos", até 2 MB cada, 25 MB para o Administrador: arquivo-limite.js). Ao enviar, o app lê o texto do arquivo no navegador (PDF, Word, LibreOffice, texto) e sugere área, tipo e título.
   Antes de enviar, confere se já há um arquivo com o mesmo conteúdo (função arquivos_iguais no banco).
   A tabela é editável (área, tipo e título) e aceita apagar vários de uma vez. Clicar na linha abre a norma (ou o arquivo). As normas (leis, decretos, RDC…)
   viram também normas da Legislação, com a busca por artigo. A busca e o filtro por área ficam no alto da aba (legislacao.js). */
import { html, abrirDoArmazenamento, useState, useEffect, useRef, S, q, tentar, confirmar, useLeitura, adiantarLeitura, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar, semAcento, Janela, Campo, qtd } from './base.js?v=1b00bd99';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { lerArquivo, classificar, ehNorma, AREAS, TIPOS_DOC } from './ler-arquivo.js?v=1936c664';
import { ajustes } from './ajustes.js?v=edf74e60';
import { lerNorma, decodificar } from './legis-texto.js?v=8dc44351';
import { gravarNorma } from './legis-gravar.js?v=8e612c0f';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { separarPorTamanho } from './arquivo-limite.js?v=40f5d993';

const COLUNAS = 'id,nome,pasta,caminho,tamanho,tipo,criado_por,criado_em,area,tipo_doc,titulo,norma_id,norma:norma_id(id,tipo,numero,ano,data,ementa)';
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
const extensao = (nome) => { const e = String(nome).includes('.') ? String(nome).split('.').pop().toUpperCase() : ''; return e.length <= 4 ? e : ''; };
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';
/* Trecho achado, com as palavras procuradas marcadas (sem acento; HTML seguro). */
const escHTML = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function marcarTrecho(trecho, palavras) {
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
const AREAS_CRIADAS = ['areas', () => q(S.sb.from('areas').select('nome').order('nome')).catch(() => [])];
export function useAreas(usadas = []) {
  const { dados } = useLeitura(AREAS_CRIADAS, ['areas']);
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
export async function resumoDe(a) {
  if (resumos.has(a.id)) return resumos.get(a.id);
  const p = (async () => {
    const r = await q(S.sb.from('arquivos').select('texto').eq('id', a.id).maybeSingle()).catch(() => null);
    const texto = String(r?.texto || '').slice(0, 20000);
    // A ementa lida do próprio arquivo; sem ementa no arquivo, o subtítulo (NR) ou o que o Art. 1º determina.
    const m = texto.trim() ? lerNorma(decodificar(texto)).meta : { ementa: '', resumo: '' };
    if (m.ementa || m.resumo || a.norma?.ementa) return m.ementa || m.resumo || a.norma.ementa;
    if (!texto.trim()) return '';
    const ini = texto.replace(/\s+/g, ' ').trim();
    return ini.length > 320 ? ini.slice(0, 320).replace(/\s\S*$/, '') + '…' : ini;
  })();
  resumos.set(a.id, p);
  return p;
}
/* Resumo de uma norma da busca: a ementa guardada na hora; se a norma veio de um arquivo, a ementa lida do arquivo (às vezes mais completa). */
const doArquivo = new Map();
export function resumoNorma(n) {
  if (!doArquivo.has(n.id)) doArquivo.set(n.id, q(S.sb.from('arquivos').select('id').eq('norma_id', n.id).limit(1)).then((r) => (r[0] ? resumoDe({ ...r[0], norma: n }) : '')).catch(() => ''));
  return { agora: n.ementa || '', depois: doArquivo.get(n.id) };
}
/* Balão com o resumo ao parar o mouse: abre bem rápido (o resumo começa a ser lido assim que o mouse entra).
   carregar() devolve { agora, depois } (texto já conhecido e uma promessa com o texto completo) ou só a promessa. */
const ESPERA_BALAO = 200;
export function useBalao(carregar, seletor) {
  const [b, setB] = useState(null);
  const tm = useRef(null), vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; clearTimeout(tm.current); }, []);
  const entrar = (e) => {
    const el = e.currentTarget;
    clearTimeout(tm.current);
    const r0 = carregar();
    const { agora = null, depois = null } = r0 && typeof r0.then === 'function' ? { depois: r0 } : r0 || {};
    tm.current = setTimeout(() => {
      const cel = (seletor && el.querySelector(seletor)) || el;
      const r = cel.getBoundingClientRect(), acima = r.bottom + 220 > innerHeight;
      setB({ x: Math.max(8, Math.min(r.left, innerWidth - 470)), y: acima ? innerHeight - r.top + 6 : r.bottom + 6, acima, texto: agora || null });
      depois?.then((texto) => { if (vivo.current) setB((x) => (x ? { ...x, texto: texto && texto.length >= (x.texto || '').length ? texto : x.texto ?? texto } : x)); });
    }, ESPERA_BALAO);
  };
  const sair = () => { clearTimeout(tm.current); setB(null); };
  const el = b && b.texto !== '' ? html`<div class="vs-balao" role="tooltip" style=${`left:${b.x}px;` + (b.acima ? `bottom:${b.y}px` : `top:${b.y}px`)}>
    <b>Ementa</b>${b.texto === null ? html`<span class="muted">Carregando…</span>` : html`<span>${b.texto}</span>`}</div>` : '';
  return { entrar, sair, el };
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
    ano, data: lido.meta.data || null, esfera: esferaDe(texto.slice(0, 3000)), orgao: '', ementa: (lido.meta.ementa || lido.meta.resumo || c.titulo).slice(0, 4000),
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
  const balao = useBalao(() => resumoDe(a), 'td:nth-child(2)');
  const mudar = (campo, valor) => tentar(() => q(S.sb.from('arquivos').update({ [campo]: valor }).eq('id', a.id))).catch(() => {});
  const pode = souAutor(a) || podeModerar();
  const ext = extensao(a.nome);
  const clicar = (e) => {
    if (e.target.closest('a,button,input,select,textarea,label,.vs-balao')) return;
    balao.sair();
    if (a.norma_id) location.hash = '#/legislacao/' + a.norma_id + (palavras?.trim() ? '?q=' + encodeURIComponent(palavras.trim()) : ''); else onAbrir();
  };
  return html`<tr class=${'clicavel' + (marcado ? ' marcado' : '')} onClick=${clicar} onMouseEnter=${balao.entrar} onMouseLeave=${balao.sair}
      title=${a.norma_id ? 'Clique para abrir a norma' : 'Clique para abrir o arquivo'}>
    <td class="sel">${pode ? html`<input type="checkbox" checked=${marcado} onChange=${(e) => onMarcar(e.target.checked)} aria-label=${'Selecionar ' + a.nome} />` : ''}</td>
    <td><button type="button" class="link-btn vs-arq-nome" onClick=${onAbrir} title="Abrir o arquivo">${ext ? html`<span class=${'vs-ext ' + ext.toLowerCase()}>${ext}</span>` : ''}${a.nome}</button>
      <input class="vs-arq-titulo" aria-label=${'Título de ' + a.nome} value=${titulo} maxlength="200" placeholder="Título (para achar mais fácil)" onInput=${(e) => setTitulo(e.target.value)}
        onBlur=${() => titulo !== (a.titulo || '') && mudar('titulo', titulo.trim())} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />
      ${trecho ? html`<div class="vs-arq-trecho" dangerouslySetInnerHTML=${{ __html: marcarTrecho(trecho, palavras) }}></div>` : ''}${balao.el}</td>
    <td><${SeletorArea} rotulo=${'Área de ' + a.nome} valor=${areaDe(a)} areas=${areas} onTroca=${(v) => mudar('area', v)} /></td>
    <td><select aria-label=${'Tipo de ' + a.nome} value=${a.tipo_doc || ''} onChange=${(e) => mudar('tipo_doc', e.target.value)}>
      <option value="" selected=${!a.tipo_doc}>—</option>${[...new Set([...(ajustes().tipos || TIPOS_DOC), a.tipo_doc].filter(Boolean))].map((x) => html`<option value=${x} selected=${a.tipo_doc === x}>${x}</option>`)}</select></td>
    <td class="num">${tamanho(Number(a.tamanho || 0))}</td>
    <td>${nomePessoa(a.criado_por)}<br /><small class="muted">${quandoBR(a.criado_em)}</small></td>
    <td class="acoes">${a.norma_id ? html`<a class="vs-ver-norma" href=${'#/legislacao/' + a.norma_id + (palavras?.trim() ? '?q=' + encodeURIComponent(palavras.trim()) : '')}>Ver norma</a>` : ''}
      <button onClick=${onBaixar} title="Baixar o arquivo"><${IconeBaixar} />Baixar</button>
      ${pode ? html`<button class="danger-btn" onClick=${onApagar} title="Apagar o arquivo">Apagar</button>` : ''}</td>
  </tr>`;
}

/* busca e area vêm do alto da aba (uma busca só para as normas e os arquivos). */
/* escondido: com uma busca no alto, os arquivos achados aparecem nos resultados da busca (mesmo modelo das normas) e a tabela fica escondida. */
const ler = (cols) => q(S.sb.from('arquivos').select(cols).eq('aba', 'legislacao').order('criado_em', { ascending: false }).limit(2000));
const LISTA = ['legis-arquivos', () => ler(COLUNAS)];
export const adiantarArquivos = () => Promise.all([AREAS_CRIADAS, LISTA].map(adiantarLeitura));
export function ArquivosLegislacao({ busca = '', area = '', areas, onContar, escondido }) {
  const [noTexto, setNoTexto] = useState(null);
  const [enviando, setEnviando] = useState(''), [marcados, setMarcados] = useState(new Set()), [soltando, setSoltando] = useState(false);
  const entrada = useRef(null);
  const { dados, erro, recarregar } = useLeitura(LISTA, ['arquivos', 'normas']);
  useEffect(() => { onContar?.(dados); }, [dados]);
  const t = semAcento(busca.trim());
  const lista = (dados || []).filter((a) => (!area || (area === '_' ? !areaDe(a) : areaDe(a) === area))
    && (!t || semAcento(a.nome + ' ' + (a.titulo || '')).includes(t) || noTexto?.ids.has(a.id)));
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

  const enviar = async (escolhidos) => {
    const { cabem: arquivos, aviso } = separarPorTamanho(escolhidos, S.perfil?.nivel);
    let feitos = 0, normas = 0, iguais = 0;
    const conhecidos = [...(dados || [])];
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i];
      const passo = `${i + 1} de ${arquivos.length}: `;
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
    if (aviso) confirmar(aviso, { ok: 'Entendi', cancel: false });
    if (feitos) toast(`${qtd(feitos, 'arquivo enviado', 'arquivos enviados')}${normas ? `, ${normas} também na busca da legislação` : ''}${iguais ? `, ${qtd(iguais, 'repetido não enviado', 'repetidos não enviados')}` : ''}. Confira a área e o tipo na tabela.`);
    else if (iguais) toast(`Nenhum arquivo enviado: ${qtd(iguais, 'já estava guardado', 'já estavam guardados')}.`);
  };
  const baixar = (a) => abrirDoArmazenamento(a.caminho, a.nome, { baixar: true });
  const abrir = (a) => abrirDoArmazenamento(a.caminho, a.nome);
  const apagarLista = async (itens) => {
    const msg = itens.length === 1 ? `Apagar "${itens[0].nome}"? Ele some para todos.` : `Apagar ${itens.length} arquivos? Eles somem para todos.`;
    if (!(await confirmar(msg + ' As normas que já entraram na busca da legislação continuam lá.', { ok: 'Apagar', danger: true }))) return;
    await tentar(async () => {
      const ids = itens.map((a) => a.id);
      for (let i = 0; i < ids.length; i += 100) await q(S.sb.from('arquivos').delete().in('id', ids.slice(i, i + 100)));
      // Os arquivos guardados só saem do armazenamento quando o Administrador confirma a exclusão (exclusoes.js).
      setMarcados(new Set());
    }, itens.length === 1 ? 'Arquivo apagado.' : itens.length + ' arquivos apagados.').catch(() => {});
  };
  const marcar = (id, sim) => { const n = new Set(marcados); if (sim) n.add(id); else n.delete(id); setMarcados(n); };
  const selecionados = apagaveis.filter((a) => marcados.has(a.id));
  // Arrastar arquivos para o quadro inclui direto.
  const temArquivos = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const sobre = (e) => { if (!temArquivos(e)) return; e.preventDefault(); if (!soltando) setSoltando(true); };
  const saiu = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSoltando(false); };
  const soltar = (e) => { if (!temArquivos(e)) return; e.preventDefault(); setSoltando(false); if (!enviando && e.dataTransfer.files.length) enviar([...e.dataTransfer.files]); };
  const filtrando = busca.trim() || area;

  return html`<div class=${'panel vs-arq-painel' + (soltando ? ' soltando' : '')} onDragOver=${sobre} onDragEnter=${sobre} onDragLeave=${saiu} onDrop=${soltar}>
    <div class="vs-cab vs-arq-topo">
      ${escondido ? html`<small class="muted">Os arquivos encontrados aparecem nos resultados da busca, acima. Apague a busca para ver a tabela de todos os arquivos.</small>`
        : dados ? html`<small class="muted">${filtrando ? `${lista.length} de ${qtd(dados.length, 'arquivo', 'arquivos')}${noTexto && noTexto.termo === busca.trim() ? ` com "${noTexto.termo}"` : ''}${area ? ` na área ${area === '_' ? 'sem área' : area}` : ''}.` : `${qtd(dados.length, 'arquivo', 'arquivos')}.`}</small>` : html`<span></span>`}
      <div class="vs-linha vs-arq-botoes">
        <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>${enviando ? 'Arquivo ' + enviando + '…' : '+ Incluir arquivos'}</button>
        <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
      </div></div>
    ${selecionados.length ? html`<div class="vs-linha" style="margin:0 0 12px"><button class="danger-btn" onClick=${() => apagarLista(selecionados)}>Apagar ${qtd(selecionados.length, 'selecionado', 'selecionados')}</button></div>` : ''}
    ${erro ? html`<p class="red">${/area|titulo|tipo_doc|norma_id|column/i.test(erro) ? 'Falta rodar o arquivo supabase/rh-arquivos-areas.sql no SQL Editor do Supabase.' : erro} <button type="button" onClick=${recarregar}>Tentar de novo</button></p>` : ''}
    ${escondido ? '' : html`<div class="scroll" style="max-height:none"><${Ordem} itens=${lista} por=${[null, (a) => a.titulo || a.nome, (a) => a.area, (a) => a.tipo_doc, (a) => a.tamanho, (a) => nomePessoa(a.criado_por), null]}>${(ord, clicar) => html`<table class=${'vs-tab vs-arq' + (selecionados.length ? ' com-marcados' : '')}>
      <thead onClick=${clicar}><tr><th class="sel">${apagaveis.length ? html`<input type="checkbox" aria-label="Selecionar todos" checked=${apagaveis.length > 0 && selecionados.length === apagaveis.length}
        onChange=${(e) => setMarcados(e.target.checked ? new Set(apagaveis.map((a) => a.id)) : new Set())} />` : ''}</th>
        <th>Arquivo e título</th><th>Área</th><th>Tipo</th><th>Tamanho</th><th>Enviado por</th><th aria-label="Ações"></th></tr></thead>
      <tbody>
        ${!dados ? html`<tr><td colspan="7" class="vs-vazio">${erro ? 'A lista não pôde ser lida.' : 'Carregando…'}</td></tr>` : !lista.length ? html`<tr><td colspan="7" class="vs-vazio">Nenhum arquivo${filtrando ? ' aqui' : ' ainda'}.</td></tr>` : ''}
        ${ord.map((a) => html`<${Linha} key=${a.id} a=${a} areas=${areas} trecho=${noTexto?.trechos[a.id]} palavras=${busca} marcado=${marcados.has(a.id)} onMarcar=${(s) => marcar(a.id, s)}
          onAbrir=${() => abrir(a)} onBaixar=${() => baixar(a)} onApagar=${() => apagarLista([a])} />`)}
      </tbody></table>`}<//></div>`}
  </div>`;
}
