/* Aba Arquivos: arquivos de uso comum compartilhados com todos do app (armazenamento privado "arquivos" do Supabase, até 25 MB cada),
   em pastas. Ao enviar, o app lê o texto do arquivo no navegador (PDF, Word, Excel, LibreOffice, PowerPoint, texto) e guarda junto,
   para procurar dentro dele e para a busca de vários itens no visualizador (busca-itens.js). Nome e descrição: só quem não é Fiscal muda.
   Os arquivos de legislação ficam na aba Legislação (aba = 'legislacao'). */
import { html, useState, useRef, useEffect, useMemo, S, q, tentar, confirmar, useDados, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar, veTudo, Janela, Campo } from './base.js?v=7';
import { lerArquivo, extensao } from './ler-arquivo.js?v=3';
import { itensDaBusca, buscarItens, destacar, riscoDasLinhas } from './busca-itens.js?v=2';

const LIMITE = 25 * 1024 * 1024, MAX_TEXTO = 200000;
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
/* Tipo do arquivo: emoji, cor e nome curto. */
const TIPOS = [
  [['pdf'], '📕', '#dc2626', 'PDF'],
  [['doc', 'docx', 'odt', 'rtf'], '📘', '#2563eb', 'Texto'],
  [['xls', 'xlsx', 'xlsm', 'ods', 'csv'], '📗', '#16a34a', 'Planilha'],
  [['ppt', 'pptx', 'odp'], '📙', '#ea580c', 'Apresentação'],
  [['txt', 'md', 'html', 'htm'], '📝', '#64748b', 'Texto'],
  [['zip', 'rar', '7z'], '🗜️', '#a16207', 'Compactado'],
];
const tipoDe = (nome, mime) => {
  const ext = extensao(nome);
  const t = TIPOS.find(([exts]) => exts.includes(ext));
  if (t) return { emoji: t[1], cor: t[2], nome: t[3] };
  if (/^image\//.test(mime || '')) return { emoji: '🖼️', cor: '#9333ea', nome: 'Imagem' };
  return { emoji: '📄', cor: '#475569', nome: 'Arquivo' };
};
const semAc = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';
const lerTexto = async (f) => { try { return (await lerArquivo(f)).texto.slice(0, MAX_TEXTO); } catch { return ''; } };

export function Arquivos() {
  const [pasta, setPasta] = useState(''), [busca, setBusca] = useState(''), [novaPasta, setNovaPasta] = useState(''), [enviando, setEnviando] = useState('');
  const [aberto, setAberto] = useState(null), [editando, setEditando] = useState(null), [noTexto, setNoTexto] = useState(null);
  const entrada = useRef(null);
  const { dados, erro } = useDados(() => q(S.sb.from('arquivos').select('id,nome,descricao,pasta,caminho,tamanho,tipo,criado_por,criado_em').eq('aba', 'arquivos').order('criado_em', { ascending: false }).limit(1000)), ['arquivos']);
  const pastas = [...new Set((dados || []).map((a) => a.pasta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const t = semAc(busca.trim());

  // Procura também dentro do texto dos arquivos (a partir de 3 letras).
  useEffect(() => {
    if (t.length < 3) { setNoTexto(null); return; }
    let vivo = true;
    const tm = setTimeout(async () => {
      try { const r = await q(S.sb.rpc('buscar_arquivos', { termo: busca.trim(), p_aba: 'arquivos' })); if (vivo) setNoTexto(Object.fromEntries(r.map((x) => [x.id, x.trecho]))); }
      catch { if (vivo) setNoTexto(null); }
    }, 350);
    return () => { vivo = false; clearTimeout(tm); };
  }, [busca]);

  const lista = (dados || []).filter((a) => (!pasta || a.pasta === pasta)
    && (!t || semAc(a.nome + ' ' + a.descricao).includes(t) || (noTexto && a.id in noTexto)));
  const total = (dados || []).reduce((s, a) => s + Number(a.tamanho || 0), 0);

  const enviar = async (arquivos) => {
    const destino = (novaPasta.trim() || pasta).slice(0, 80);
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i], passo = arquivos.length > 1 ? `${i + 1} de ${arquivos.length}: ` : '';
      if (f.size > LIMITE) { toast(`"${f.name}" passa de 25 MB e não foi enviado.`); continue; }
      setEnviando(passo + 'lendo ' + f.name);
      const texto = await lerTexto(f);
      setEnviando(passo + 'enviando ' + f.name);
      const caminho = S.user.id + '/' + crypto.randomUUID() + '-' + nomeSeguro(f.name);
      try {
        const up = await S.sb.storage.from('arquivos').upload(caminho, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (up.error) throw up.error;
        const r = await S.sb.from('arquivos').insert({ aba: 'arquivos', nome: f.name.slice(0, 200), pasta: destino, caminho, tamanho: f.size, tipo: f.type || '', texto });
        if (r.error) { await S.sb.storage.from('arquivos').remove([caminho]); throw r.error; }
        toast(`"${f.name}" enviado${texto ? ' e lido' : ''}.`);
      } catch (e) { toast(`Não consegui enviar "${f.name}": ${msgErro(e)}`); }
    }
    setEnviando(''); setNovaPasta(''); dispatchEvent(new Event('vs-mudou'));
    if (entrada.current) entrada.current.value = '';
  };
  const baixar = async (a) => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 120, { download: a.nome });
    if (error) { toast(msgErro(error)); return; }
    const l = document.createElement('a'); l.href = data.signedUrl; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove();
  };
  const apagar = async (a) => {
    if (!(await confirmar(`Apagar "${a.nome}"? Ele some para todos.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(async () => {
      // O arquivo guardado só sai do armazenamento quando o Administrador confirma a exclusão (exclusoes.js).
      await q(S.sb.from('arquivos').delete().eq('id', a.id));
    }, 'Arquivo apagado.').catch(() => {});
  };
  const soltar = (e) => { e.preventDefault(); e.currentTarget.classList.remove('sobre'); if (e.dataTransfer?.files?.length) enviar([...e.dataTransfer.files]); };

  return html`<div class="panel vs-arqs">
    <div class="vs-cab"><div><h2>🗂️ Arquivos da equipe</h2>
      <p class="note">Todos do app veem e baixam. Clique em um arquivo para abrir e procurar dentro dele. Até 25 MB por arquivo.</p></div>
      <div class="vs-arq-numeros"><span><b>${(dados || []).length}</b> arquivo(s)</span><span><b>${pastas.length}</b> pasta(s)</span><span><b>${tamanho(total)}</b> de 1 GB</span></div></div>
    <div class="vs-arq-envio" onDragOver=${(e) => { e.preventDefault(); e.currentTarget.classList.add('sobre'); }} onDragLeave=${(e) => e.currentTarget.classList.remove('sobre')} onDrop=${soltar}>
      <div class="vs-arq-envio-emoji">${enviando ? '⏳' : '📤'}</div>
      <div class="vs-arq-envio-txt"><b>${enviando ? enviando.charAt(0).toUpperCase() + enviando.slice(1) + '…' : 'Arraste os arquivos para cá'}</b>
        <small class="muted">PDF, Word, Excel, LibreOffice, PowerPoint, imagens… O app lê o texto para você procurar dentro.</small></div>
      <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>Escolher arquivos</button>
      <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
      <label class="vs-linha"><span class="muted">📁 Pasta:</span>
        <input list="vs-pastas" placeholder=${pasta || 'Sem pasta'} value=${novaPasta} maxlength="80" onInput=${(e) => setNovaPasta(e.target.value)} style="width:170px" />
        <datalist id="vs-pastas">${pastas.map((p) => html`<option value=${p} />`)}</datalist></label>
    </div>
    <div class="vs-linha vs-arq-filtros">
      <input type="search" placeholder="🔎 Procurar pelo nome, descrição ou dentro do arquivo" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
      <div class="vs-botoes-eq">
        <button type="button" class=${!pasta ? 'ativo' : ''} onClick=${() => setPasta('')}>🌟 Todas</button>
        ${pastas.map((p) => html`<button type="button" class=${pasta === p ? 'ativo' : ''} onClick=${() => setPasta(p)}>📁 ${p}</button>`)}
      </div>
    </div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !lista.length ? html`<div class="vs-arq-nada"><div>${busca || pasta ? '🔍' : '📭'}</div>
      <p>${busca || pasta ? 'Nenhum arquivo encontrado aqui.' : 'Nenhum arquivo ainda. Que tal enviar o primeiro?'}</p></div>` : ''}
    <div class="vs-arq-grade">
      ${lista.map((a) => {
        const tp = tipoDe(a.nome, a.tipo), trecho = noTexto?.[a.id];
        return html`<article class="vs-arq-card" key=${a.id} style=${'--tc:' + tp.cor}>
          <button type="button" class="vs-arq-abrir" onClick=${() => setAberto(a)} title="Abrir e procurar dentro">
            <span class="vs-arq-emoji">${tp.emoji}</span>
            <span class="vs-arq-tipo">${tp.nome} · ${tamanho(Number(a.tamanho || 0))}</span>
            <span class="vs-arq-titulo">${a.nome}</span>
            ${a.descricao ? html`<span class="vs-arq-desc">${a.descricao}</span>` : ''}
            ${trecho ? html`<span class="vs-arq-trecho">“${trecho}”</span>` : ''}
          </button>
          <div class="vs-arq-rodape">
            <span class="muted">${a.pasta ? '📁 ' + a.pasta + ' · ' : ''}${nomePessoa(a.criado_por)} · ${quandoBR(a.criado_em)}</span>
            <span class="vs-arq-botoes">
              <button type="button" title="Baixar" onClick=${() => baixar(a)}>⬇</button>
              ${veTudo() ? html`<button type="button" title="Mudar nome e descrição" onClick=${() => setEditando(a)}>✏️</button>` : ''}
              ${souAutor(a) || podeModerar() ? html`<button type="button" class="danger-btn" title="Apagar" onClick=${() => apagar(a)}>🗑</button>` : ''}
            </span>
          </div>
        </article>`;
      })}
    </div>
    ${aberto ? html`<${Visualizador} a=${aberto} onFechar=${() => setAberto(null)} onBaixar=${() => baixar(aberto)} />` : ''}
    ${editando ? html`<${EditarArquivo} a=${editando} pastas=${pastas} onFechar=${() => setEditando(null)} />` : ''}
  </div>`;
}

/* Nome, descrição e pasta (Administrativo, Coordenação e Administrador). */
function EditarArquivo({ a, pastas, onFechar }) {
  const [f, set] = useState({ nome: a.nome, descricao: a.descricao || '', pasta: a.pasta || '' });
  const salvar = async (e) => {
    e.preventDefault();
    if (!f.nome.trim()) { toast('Escreva o nome do arquivo.'); return; }
    await tentar(() => q(S.sb.from('arquivos').update({ nome: f.nome.trim().slice(0, 200), descricao: f.descricao.trim().slice(0, 2000), pasta: f.pasta.trim().slice(0, 80) }).eq('id', a.id).select('id').single()), 'Arquivo atualizado.')
      .then(onFechar).catch(() => {});
  };
  return html`<${Janela} titulo="✏️ Mudar arquivo" onFechar=${onFechar}>
    <form onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${f.nome} maxlength="200" onInput=${(e) => set({ ...f, nome: e.target.value })} /></${Campo}>
      <${Campo} rotulo="Descrição" dica="Para que serve, de onde veio, quando usar."><textarea rows="4" maxlength="2000" value=${f.descricao} onInput=${(e) => set({ ...f, descricao: e.target.value })}></textarea></${Campo}>
      <${Campo} rotulo="Pasta"><input list="vs-pastas-ed" value=${f.pasta} maxlength="80" onInput=${(e) => set({ ...f, pasta: e.target.value })} placeholder="Sem pasta" />
        <datalist id="vs-pastas-ed">${pastas.map((p) => html`<option value=${p} />`)}</datalist></${Campo}>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" type="submit">Salvar</button></div>
    </form>
  </${Janela}>`;
}

const CHAVE_BUSCA = 'ca_arq_busca';
const EXEMPLO = '4721.1/02.00 - PADARIA E CONFEITARIA COM PREDOMINÂNCIA DE REVENDA\n4723.7/00.00 - COMÉRCIO VAREJISTA DE BEBIDAS\nou qualquer palavra, uma por linha';

/* Abre o arquivo: texto do documento e busca de vários itens (um por linha), com todas as linhas achadas de cada item. */
function Visualizador({ a, onFechar, onBaixar }) {
  const [texto, setTexto] = useState(null), [falha, setFalha] = useState('');
  const [pedido, setPedido] = useState(() => { try { return localStorage.getItem(CHAVE_BUSCA) || ''; } catch { return ''; } });
  const [feito, setFeito] = useState(''), [aba, setAba] = useState('busca'), [linhaAlvo, setLinhaAlvo] = useState(-1);
  const doc = useRef(null);
  const tp = tipoDe(a.nome, a.tipo);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await q(S.sb.from('arquivos').select('texto').eq('id', a.id).single());
        let t = r.texto || '';
        if (!t || t.length >= MAX_TEXTO) { // arquivo antigo ainda sem texto, ou grande demais para o banco: lê o original
          const { data, error } = await S.sb.storage.from('arquivos').download(a.caminho);
          if (error) throw error;
          let lido = '';
          try { lido = (await lerArquivo(new File([data], a.nome, { type: a.tipo || data.type }))).texto; } catch { /* formato sem texto */ }
          if (!t && lido) S.sb.rpc('arquivo_guardar_texto', { p_id: a.id, p_texto: lido.slice(0, MAX_TEXTO) }).then(() => {}, () => {});
          if (lido.length > t.length) t = lido;
        }
        if (vivo) setTexto(t);
      } catch (e) { if (vivo) { setFalha(msgErro(e)); setTexto(''); } }
    })();
    return () => { vivo = false; };
  }, [a.id]);

  const linhas = useMemo(() => (texto ? texto.split('\n') : []), [texto]);
  const risco = useMemo(() => riscoDasLinhas(linhas), [linhas]);
  const resultados = useMemo(() => (feito && linhas.length ? buscarItens(linhas, itensDaBusca(feito)) : null), [feito, linhas]);
  useEffect(() => { if (texto && pedido.trim() && !feito) setFeito(pedido); }, [texto]);
  useEffect(() => {
    if (aba !== 'doc' || linhaAlvo < 0) return;
    const el = doc.current?.querySelector(`[data-n="${linhaAlvo}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  }, [aba, linhaAlvo]);

  const buscar = () => {
    const p = pedido.trim();
    if (!p) { toast('Escreva o que procurar: um item por linha.'); return; }
    try { localStorage.setItem(CHAVE_BUSCA, p); } catch { /* sem espaço */ }
    setFeito(p); setAba('busca');
  };
  const abrirOriginal = async () => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 300);
    if (error) { toast(msgErro(error)); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  const copiar = async () => {
    const t = resultados.map((r) => `${r.item.rotulo}\n` + (r.achados.length ? r.achados.map((x) => '   ' + x.linha).join('\n') : '   (nada encontrado)')).join('\n\n');
    try { await navigator.clipboard.writeText(t); toast('Resultado copiado. Cole onde quiser (Ctrl+V).'); } catch { toast('Não consegui copiar.'); }
  };
  const verNoDoc = (n) => { setLinhaAlvo(n); setAba('doc'); };
  const achadas = resultados ? resultados.reduce((s, r) => s + r.achados.length, 0) : 0;
  const comAchado = resultados ? resultados.filter((r) => r.achados.length).length : 0;

  return html`<${Janela} titulo=${html`<span style=${'color:' + tp.cor}>${tp.emoji}</span> ${a.nome}`} larga onFechar=${onFechar}>
    ${a.descricao ? html`<p class="vs-arq-vis-desc">${a.descricao}</p>` : ''}
    <div class="vs-linha" style="margin-bottom:10px">
      <button type="button" onClick=${abrirOriginal}>↗ Abrir o arquivo original</button>
      <button type="button" onClick=${onBaixar}>⬇ Baixar</button>
      <span class="muted">${texto == null ? 'Lendo o arquivo…' : linhas.length ? linhas.length + ' linha(s) de texto' : ''}</span>
    </div>
    ${texto == null ? html`<p class="vs-vazio">⏳ Lendo o arquivo…</p>`
      : !linhas.length ? html`<div class="vs-arq-nada"><div>🙈</div><p>${falha ? 'Não consegui ler: ' + falha : 'Este arquivo não tem texto para ler (imagem, arquivo compactado ou PDF escaneado). Use "Abrir o arquivo original".'}</p></div>`
      : html`
      <div class="vs-arq-busca">
        <label class="vs-campo"><span>🔎 Procurar no documento: um item por linha (pode colar uma lista de códigos CNAE)</span>
          <textarea rows="4" placeholder=${EXEMPLO} value=${pedido} onInput=${(e) => setPedido(e.target.value)}
            onKeyDown=${(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); buscar(); } }}></textarea></label>
        <div class="vs-linha"><button class="primary" type="button" onClick=${buscar}>Buscar</button>
          ${pedido ? html`<button type="button" onClick=${() => { setPedido(''); setFeito(''); }}>Limpar</button>` : ''}
          <small class="muted">Ctrl+Enter também busca. Código CNAE acha com ou sem pontos, traço e barra.</small></div>
      </div>
      <div class="vs-abas-mini">
        <button type="button" class=${aba === 'busca' ? 'ativo' : ''} onClick=${() => setAba('busca')}>🎯 Resultado${resultados ? ` (${achadas})` : ''}</button>
        <button type="button" class=${aba === 'doc' ? 'ativo' : ''} onClick=${() => setAba('doc')}>📄 Documento inteiro</button>
      </div>
      ${aba === 'busca' ? html`<div class="vs-arq-res">
        ${!resultados ? html`<p class="muted">Escreva acima o que procurar e clique em Buscar. Cada item mostra todas as linhas do documento em que aparece.</p>`
          : html`<div class="vs-linha"><b>${comAchado} de ${resultados.length} item(ns) encontrados · ${achadas} linha(s)</b><span class="vs-arq-legenda"><i class="risco-alto"></i>risco alto <i class="risco-medio"></i>risco médio</span><button type="button" onClick=${copiar}>📋 Copiar resultado</button></div>
          ${resultados.map((r, i) => html`<section class=${'vs-arq-item' + (r.achados.length ? '' : ' vazio')} key=${i}>
            <h4><span class="vs-arq-badge">${r.achados.length ? r.achados.length : '0'}</span>${r.achados.length ? '✅' : '❌'} ${r.item.rotulo}</h4>
            ${r.achados.length ? html`<ul>${r.achados.map((x) => html`<li key=${x.n} class=${risco(x.n) ? 'risco-' + risco(x.n) : ''}><button type="button" class="link-btn" title="Ver no documento" onClick=${() => verNoDoc(x.n)}>
              <small class="muted">linha ${x.n + 1}</small> ${destacar(x.linha, r.item).map((p) => (p.marca ? html`<mark>${p.t}</mark>` : p.t))}</button></li>`)}</ul>`
              : html`<p class="muted">Nada encontrado para este item.</p>`}
          </section>`)}`}
      </div>` : html`<div class="vs-arq-doc" ref=${doc}>
        ${linhas.map((l, n) => (l.startsWith('### ') ? html`<h4 key=${n} data-n=${n}>${l.slice(4)}</h4>`
          : html`<div key=${n} data-n=${n} class=${n === linhaAlvo ? 'alvo' : ''}><small>${n + 1}</small>${l}</div>`))}
      </div>`}`}
  </${Janela}>`;
}
