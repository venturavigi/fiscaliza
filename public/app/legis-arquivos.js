/* Arquivos de legislação (dentro da aba Legislação): leis, decretos, RDC, portarias etc. enviados pelos usuários.
   Ficam na tabela "arquivos" com aba = 'legislacao' (armazenamento privado "arquivos", até 25 MB cada). Ao enviar, o app lê o texto do arquivo no navegador (PDF, Word, LibreOffice, texto) e sugere área, tipo e título.
   A tabela é editável (área, tipo e título) e aceita apagar vários de uma vez. As normas (leis, decretos, RDC…)
   viram também normas da Legislação, com a busca por artigo. */
import { html, useState, useRef, S, q, tentar, confirmar, useDados, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar, semAcento } from './base.js?v=6';
import { lerArquivo, classificar, ehNorma, AREAS, TIPOS_DOC } from './ler-arquivo.js?v=1';
import { lerNorma } from './legis-texto.js?v=1';
import { gravarNorma } from './legislacao.js?v=9';

const LIMITE = 25 * 1024 * 1024;
const COLUNAS = 'id,nome,pasta,caminho,tamanho,tipo,criado_por,criado_em,area,tipo_doc,titulo,norma_id';
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
const icone = (nome, tipo) => {
  const ext = String(nome).split('.').pop().toLowerCase();
  if (ext === 'pdf') return '📕';
  if (['doc', 'docx', 'odt', 'rtf', 'txt'].includes(ext)) return '📘';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return '📗';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📙';
  if (/^image\//.test(tipo)) return '🖼️';
  if (['zip', 'rar', '7z'].includes(ext)) return '🗜️';
  return '📄';
};
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';
const areaDe = (a) => a.area || a.pasta || '';
const esferaDe = (t) => (/anvisa|minist[eé]rio|diretoria colegiada|presid[eê]ncia da rep|uni[aã]o\b|norma regulamentadora/i.test(t) ? 'federal'
  : /prefeit[oa] (municipal )?de indaial|munic[ií]pio de indaial|c[aâ]mara de vereadores/i.test(t) ? 'municipal'
  : /santa catarina|estadual|governador do estado/i.test(t) ? 'sc' : 'federal');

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

function Linha({ a, marcado, onMarcar, onAbrir, onBaixar, onApagar }) {
  const [titulo, setTitulo] = useState(a.titulo || '');
  const mudar = (campo, valor) => tentar(() => q(S.sb.from('arquivos').update({ [campo]: valor }).eq('id', a.id))).catch(() => {});
  const pode = souAutor(a) || podeModerar();
  const area = areaDe(a);
  return html`<tr class=${marcado ? 'marcado' : ''}>
    <td class="sel">${pode ? html`<input type="checkbox" checked=${marcado} onChange=${(e) => onMarcar(e.target.checked)} aria-label="Selecionar" />` : ''}</td>
    <td><button type="button" class="link-btn vs-arq-nome" onClick=${onAbrir} title="Abrir">${icone(a.nome, a.tipo)} ${a.nome}</button>
      <input class="vs-arq-titulo" value=${titulo} maxlength="200" placeholder="Título (para achar mais fácil)" onInput=${(e) => setTitulo(e.target.value)}
        onBlur=${() => titulo !== (a.titulo || '') && mudar('titulo', titulo.trim())} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />
      ${a.norma_id ? html`<a class="vs-arq-legis" href=${'#/legislacao/' + a.norma_id}>⚖️ Ver a norma</a>` : ''}</td>
    <td><select value=${area} onChange=${(e) => mudar('area', e.target.value)}>
      <option value="" selected=${!area}>—</option>${[...new Set([...AREAS, area].filter(Boolean))].map((x) => html`<option value=${x} selected=${area === x}>${x}</option>`)}</select></td>
    <td><select value=${a.tipo_doc || ''} onChange=${(e) => mudar('tipo_doc', e.target.value)}>
      <option value="" selected=${!a.tipo_doc}>—</option>${[...new Set([...TIPOS_DOC, a.tipo_doc].filter(Boolean))].map((x) => html`<option value=${x} selected=${a.tipo_doc === x}>${x}</option>`)}</select></td>
    <td class="num">${tamanho(Number(a.tamanho || 0))}</td>
    <td>${nomePessoa(a.criado_por)}<br /><small class="muted">${quandoBR(a.criado_em)}</small></td>
    <td class="acoes"><button onClick=${onBaixar} title="Baixar">⬇</button>
      ${pode ? html`<button class="danger-btn" onClick=${onApagar} title="Apagar">🗑</button>` : ''}</td>
  </tr>`;
}

export function ArquivosLegislacao() {
  const [area, setArea] = useState(''), [tipo, setTipo] = useState(''), [busca, setBusca] = useState(''), [noTexto, setNoTexto] = useState(null);
  const [enviando, setEnviando] = useState(''), [legis, setLegis] = useState(true), [marcados, setMarcados] = useState(new Set());
  const entrada = useRef(null);
  const { dados, erro } = useDados(() => q(S.sb.from('arquivos').select(COLUNAS).eq('aba', 'legislacao').order('criado_em', { ascending: false }).limit(2000)), ['arquivos']);
  const todas = [...new Set([...AREAS, ...(dados || []).map(areaDe).filter(Boolean)])];
  const conta = (x) => (dados || []).filter((a) => areaDe(a) === x).length;
  const t = semAcento(busca.trim());
  const lista = (dados || []).filter((a) => (!area || (area === '_' ? !areaDe(a) : areaDe(a) === area)) && (!tipo || a.tipo_doc === tipo)
    && (!t || semAcento(a.nome + ' ' + (a.titulo || '')).includes(t) || noTexto?.ids.has(a.id)));
  const total = (dados || []).reduce((s, a) => s + Number(a.tamanho || 0), 0);
  const apagaveis = lista.filter((a) => souAutor(a) || podeModerar());

  // Procura também dentro do texto dos arquivos (no banco), a partir de 3 letras.
  const procurarNoTexto = async () => {
    const b = busca.trim(); if (b.length < 3) return;
    try { const r = await q(S.sb.from('arquivos').select('id').eq('aba', 'legislacao').ilike('texto', '%' + b.replace(/[%_]/g, ' ') + '%').limit(500)); setNoTexto({ termo: b, ids: new Set(r.map((x) => x.id)) }); }
    catch (e) { toast(msgErro(e)); }
  };

  const enviar = async (arquivos) => {
    let feitos = 0, normas = 0;
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i];
      const passo = `${i + 1} de ${arquivos.length}: `;
      if (f.size > LIMITE) { toast(`"${f.name}" passa de 25 MB e não foi enviado.`); continue; }
      setEnviando(passo + 'lendo ' + f.name);
      let texto = '';
      try { texto = (await lerArquivo(f)).texto || ''; } catch (e) { /* arquivo sem texto legível: vai mesmo assim */ }
      const c = classificar(texto, f.name);
      if (area && area !== '_' && !texto) c.area = area; // sem texto: usa a área aberta na tela
      setEnviando(passo + 'enviando ' + f.name);
      const caminho = S.user.id + '/' + crypto.randomUUID() + '-' + nomeSeguro(f.name);
      try {
        const up = await S.sb.storage.from('arquivos').upload(caminho, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (up.error) throw up.error;
        const r = await S.sb.from('arquivos').insert({ aba: 'legislacao', nome: f.name.slice(0, 200), caminho, tamanho: f.size, tipo: f.type || '',
          area: c.area, tipo_doc: c.tipo, titulo: c.titulo, texto: texto.slice(0, 200000) }).select('id').single();
        if (r.error) { await S.sb.storage.from('arquivos').remove([caminho]); throw r.error; }
        feitos++;
        if (legis && ehNorma(c.tipo) && texto.length > 400) {
          setEnviando(passo + 'separando os artigos de ' + f.name);
          try { const id = await guardarNaLegislacao(texto, c); if (id) { normas++; await S.sb.from('arquivos').update({ norma_id: id }).eq('id', r.data.id); } }
          catch (e) { toast(`"${f.name}" foi guardado, mas não entrou na lista de normas: ${msgErro(e)}`); }
        }
      } catch (e) { toast(`Não consegui enviar "${f.name}": ${msgErro(e)}`); }
    }
    setEnviando(''); dispatchEvent(new Event('vs-mudou'));
    if (entrada.current) entrada.current.value = '';
    if (feitos) toast(`${feitos} arquivo(s) enviado(s)${normas ? `, ${normas} também na lista de normas` : ''}. Confira a área e o tipo na tabela.`);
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
    if (!(await confirmar(msg + ' As normas que já entraram na lista de normas continuam lá.', { ok: 'Apagar', danger: true }))) return;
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

  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Arquivos de legislação</h2>
      <p class="note">Leis, decretos, RDC, portarias e normas em arquivo, separados por área. Todos do app veem e baixam. Até 25 MB por arquivo. Em uso: ${tamanho(total)} de 1 GB do plano grátis (junto com os recibos da Folha).</p></div></div>
    <div class="vs-arq-envio" onDragOver=${(e) => { e.preventDefault(); e.currentTarget.classList.add('sobre'); }} onDragLeave=${(e) => e.currentTarget.classList.remove('sobre')} onDrop=${soltar}>
      <span>📤 Arraste vários arquivos para cá ou</span>
      <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>${enviando ? 'Arquivo ' + enviando + '…' : '+ Incluir arquivos'}</button>
      <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
      <label class="vs-linha"><input type="checkbox" checked=${legis} onChange=${(e) => setLegis(e.target.checked)} /> Leis, decretos, RDC e portarias também na lista de normas acima (busca por artigo)</label>
      <small class="muted vs-arq-dica">O app lê o texto (PDF, Word, LibreOffice, texto) e sugere a área, o tipo e o título. Depois é só ajustar na tabela.</small>
    </div>
    <div class="vs-botoes-eq vs-arq-areas vs-legis-arq-areas">
      <button type="button" class=${!area ? 'ativo' : ''} onClick=${() => setArea('')}>Todas (${(dados || []).length})</button>
      ${todas.map((x) => html`<button type="button" class=${area === x ? 'ativo' : ''} onClick=${() => setArea(x)}>${x} (${conta(x)})</button>`)}
      ${(dados || []).some((a) => !areaDe(a)) ? html`<button type="button" class=${area === '_' ? 'ativo' : ''} onClick=${() => setArea('_')}>Sem área (${(dados || []).filter((a) => !areaDe(a)).length})</button>` : ''}
    </div>
    <div class="vs-linha" style="margin:12px 0;flex-wrap:wrap">
      <input type="search" placeholder="Procurar pelo nome ou título" value=${busca} onInput=${(e) => { setBusca(e.target.value); setNoTexto(null); }}
        onKeyDown=${(e) => e.key === 'Enter' && procurarNoTexto()} style="width:260px" />
      <button type="button" disabled=${busca.trim().length < 3} onClick=${procurarNoTexto}>Procurar também dentro dos arquivos</button>
      <select value=${tipo} onChange=${(e) => setTipo(e.target.value)} style="width:auto"><option value="">Todos os tipos</option>${TIPOS_DOC.map((x) => html`<option value=${x} selected=${tipo === x}>${x}</option>`)}</select>
      ${noTexto ? html`<small class="muted">${noTexto.ids.size} arquivo(s) com "${noTexto.termo}" no texto.</small>` : ''}
      ${selecionados.length ? html`<button class="danger-btn esq" onClick=${() => apagarLista(selecionados)}>🗑 Apagar ${selecionados.length} selecionado(s)</button>` : ''}
    </div>
    ${erro ? html`<p class="red">${/area|titulo|tipo_doc|norma_id|column/i.test(erro) ? 'Falta rodar o arquivo supabase/rh-arquivos-areas.sql no SQL Editor do Supabase.' : erro}</p>` : ''}
    <div class="scroll" style="max-height:none"><table class="vs-tab vs-arq">
      <thead><tr><th class="sel">${apagaveis.length ? html`<input type="checkbox" aria-label="Selecionar todos" checked=${apagaveis.length > 0 && selecionados.length === apagaveis.length}
        onChange=${(e) => setMarcados(e.target.checked ? new Set(apagaveis.map((a) => a.id)) : new Set())} />` : ''}</th>
        <th>Arquivo e título</th><th>Área</th><th>Tipo</th><th>Tamanho</th><th>Enviado por</th><th></th></tr></thead>
      <tbody>
        ${!dados ? html`<tr><td colspan="7" class="vs-vazio">Carregando…</td></tr>` : !lista.length ? html`<tr><td colspan="7" class="vs-vazio">Nenhum arquivo${busca || area || tipo ? ' aqui' : ' ainda'}.</td></tr>` : ''}
        ${lista.map((a) => html`<${Linha} key=${a.id} a=${a} marcado=${marcados.has(a.id)} onMarcar=${(s) => marcar(a.id, s)}
          onAbrir=${() => abrir(a)} onBaixar=${() => baixar(a)} onApagar=${() => apagarLista([a])} />`)}
      </tbody></table></div>
  </div>`;
}
