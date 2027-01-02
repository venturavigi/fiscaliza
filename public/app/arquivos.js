/* Aba Arquivos: arquivos de uso comum compartilhados com todos do app (armazenamento privado "arquivos" do Supabase, até 2 MB cada, 25 MB para o Administrador: arquivo-limite.js),
   em pastas. Ao enviar, o app lê o texto do arquivo no navegador (PDF, Word, Excel, LibreOffice, PowerPoint, texto) e guarda junto,
   para procurar dentro dele e para a busca de vários itens no visualizador (busca-itens.js). Nome e descrição: só quem não é Fiscal muda.
   Os arquivos de legislação ficam na aba Legislação (aba = 'legislacao'). */
import { html, abrirDoArmazenamento, useState, useRef, useEffect, useMemo, S, q, tentar, confirmar, useLeitura, adiantarLeitura, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar, veTudo, Janela, Campo, useSalvar, BotaoSalvar, Falha, Ajuda, qtd } from './base.js?v=4dce7c72';
import { lerArquivo, extensao } from './ler-arquivo.js?v=1936c664';
import { itensDaBusca, buscarItens, destacar, riscoDasLinhas, sugestoesDoItem, cnaeDaLinha, linkIBGE } from './busca-itens.js?v=fdfa1cf9';
import { Colinha } from './colinha.js?v=46ba7f2f';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { Icone } from './icones.js?v=43575855';
import { separarPorTamanho, limiteTexto } from './arquivo-limite.js?v=40f5d993';

const MAX_TEXTO = 200000;
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
/* Tipo do arquivo: desenho, cor e nome curto. */
const TIPOS = [
  [['pdf'], 'arquivo', '#dc2626', 'PDF'],
  [['doc', 'docx', 'odt', 'rtf'], 'texto', '#2563eb', 'Texto'],
  [['xls', 'xlsx', 'xlsm', 'ods', 'csv'], 'planilha', '#16a34a', 'Planilha'],
  [['ppt', 'pptx', 'odp'], 'slides', '#ea580c', 'Apresentação'],
  [['txt', 'md', 'html', 'htm'], 'texto', '#64748b', 'Texto'],
  [['zip', 'rar', '7z'], 'zip', '#a16207', 'Compactado'],
];
const tipoDe = (nome, mime) => {
  const ext = extensao(nome);
  const t = TIPOS.find(([exts]) => exts.includes(ext));
  if (t) return { icone: t[1], cor: t[2], nome: t[3] };
  if (/^image\//.test(mime || '')) return { icone: 'imagem', cor: '#9333ea', nome: 'Imagem' };
  return { icone: 'arquivo', cor: '#475569', nome: 'Arquivo' };
};
const semAc = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';
const lerTexto = async (f) => { try { return (await lerArquivo(f)).texto.slice(0, MAX_TEXTO); } catch { return ''; } };

/* Pasta aberta: #/arquivos/<pasta>. A pasta "Colinhas" é a antiga aba Colinha (colinha.js). */
export const PASTA_COLINHAS = 'colinhas';
const pastaDaRota = () => { const p = location.hash.replace(/^#\/?/, '').split('?')[0].split('/'); return p[0] === 'arquivos' && p[1] ? decodeURIComponent(p[1]) : ''; };
const abrirPasta = (p) => { location.hash = '#/arquivos' + (p ? '/' + encodeURIComponent(p) : ''); };
const faltaTabela = (e) => /arquivo_pastas|renomear_pasta|PGRST20[25]|42P01|42883|schema cache/i.test(String(e?.message || e?.code || e));

const ARQUIVOS = ['arquivos', () => q(S.sb.from('arquivos').select('id,nome,descricao,pasta,caminho,tamanho,tipo,criado_por,criado_em').eq('aba', 'arquivos').order('criado_em', { ascending: false }).limit(1000))];
const PASTAS = ['pastas', () => q(S.sb.from('arquivo_pastas').select('nome,criado_por')).catch(() => [])];
Arquivos.adiantar = () => Promise.all([adiantarLeitura(ARQUIVOS), adiantarLeitura(PASTAS), Colinha.adiantar()]);
export function Arquivos() {
  const [pasta, setPasta] = useState(pastaDaRota()), [busca, setBusca] = useState(''), [enviando, setEnviando] = useState('');
  const [aberto, setAberto] = useState(null), [editando, setEditando] = useState(null), [noTexto, setNoTexto] = useState(null), [janelaPasta, setJanelaPasta] = useState(null);
  const entrada = useRef(null);
  useEffect(() => { const f = () => setPasta(pastaDaRota()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const { dados, erro, recarregar } = useLeitura(ARQUIVOS, ['arquivos']);
  // Pastas criadas (também as vazias). Sem o supabase/arquivo-pastas.sql no banco, ficam só as pastas que já têm arquivos.
  const { dados: criadas } = useLeitura(PASTAS, ['arquivo_pastas']);
  const pastas = [...new Set([...(criadas || []).map((p) => p.nome), ...(dados || []).map((a) => a.pasta)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const naColinha = pasta === PASTA_COLINHAS;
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

  // Com busca, procura em todas as pastas; sem busca, mostra só o que está na pasta aberta (no Início, os arquivos sem pasta).
  const lista = (dados || []).filter((a) => (t ? (semAc(a.nome + ' ' + a.descricao).includes(t) || (noTexto && a.id in noTexto)) : (a.pasta || '') === pasta));
  const total = (dados || []).reduce((s, a) => s + Number(a.tamanho || 0), 0);
  const quantos = (p) => (dados || []).filter((a) => a.pasta === p).length;
  const criadaPor = (p) => (criadas || []).find((x) => x.nome === p);
  const podeApagarPasta = (p) => !quantos(p) && (veTudo() || souAutor(criadaPor(p)));

  const enviar = async (escolhidos) => {
    const { cabem: arquivos, aviso } = separarPorTamanho(escolhidos, S.perfil?.nivel);
    const destino = pasta.slice(0, 80);
    for (let i = 0; i < arquivos.length; i++) {
      const f = arquivos[i], passo = arquivos.length > 1 ? `${i + 1} de ${arquivos.length}: ` : '';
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
    setEnviando(''); dispatchEvent(new Event('vs-mudou'));
    if (entrada.current) entrada.current.value = '';
    if (aviso) confirmar(aviso, { ok: 'Entendi', cancel: false });
  };
  const baixar = (a) => abrirDoArmazenamento(a.caminho, a.nome, { baixar: true });
  const apagar = async (a) => {
    if (!(await confirmar(`Apagar "${a.nome}"? Ele some para todos.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(async () => {
      // O arquivo guardado só sai do armazenamento quando o Administrador confirma a exclusão (exclusoes.js).
      await q(S.sb.from('arquivos').delete().eq('id', a.id));
    }, 'Arquivo apagado.').catch(() => {});
  };
  const apagarPasta = async (p) => {
    if (!(await confirmar(`Apagar a pasta "${p}"? Ela está vazia e some para todos.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('arquivo_pastas').delete().eq('nome', p)), 'Pasta apagada.').then(() => abrirPasta('')).catch(() => {});
  };
  const soltar = (e) => { e.preventDefault(); e.currentTarget.classList.remove('sobre'); if (e.dataTransfer?.files?.length) enviar([...e.dataTransfer.files]); };
  const chip = (p, rotulo) => html`<button type="button" class=${pasta === p && !t ? 'ativo' : ''} onClick=${() => { setBusca(''); abrirPasta(p); }}>${rotulo}</button>`;

  const cabeca = html`<div class="vs-cab"><div><h2>Arquivos da equipe <${Ajuda} sobre="arquivos da equipe"><ul>
        <li>Todos do app veem e baixam.</li><li>Clique em um arquivo para abrir e procurar dentro dele.</li><li>A busca procura em todas as pastas: no nome, na descrição e dentro do arquivo.</li><li>Cada arquivo pode ter até ${limiteTexto(S.perfil?.nivel)}.</li></ul><//></h2></div>
      <div class="vs-arq-numeros"><span>${qtd((dados || []).length, 'arquivo', 'arquivos')}</span><span>${qtd(pastas.length + 1, 'pasta', 'pastas')}</span><span><b>${tamanho(total)}</b> de 1 GB</span>
        <button type="button" onClick=${() => setJanelaPasta({})}><${Icone} n="pasta" />+ Nova pasta</button></div></div>
    <div class="vs-linha vs-arq-filtros">
      ${!naColinha ? html`<input type="search" placeholder="Procurar em todas as pastas: nome, descrição ou dentro do arquivo" value=${busca} onInput=${(e) => setBusca(e.target.value)} />` : ''}
      <div class="vs-botoes-eq">${chip('', 'Início')}${chip(PASTA_COLINHAS, 'Colinhas')}${pastas.map((p) => chip(p, p))}</div>
    </div>`;

  if (naColinha) return html`<div class="vs-arq-com-colinha"><div class="panel vs-arqs">${cabeca}</div><${Colinha} />
    ${janelaPasta ? html`<${JanelaPasta} antigo=${janelaPasta.nome} pastas=${pastas} onFechar=${(p) => { setJanelaPasta(null); if (p) abrirPasta(p); }} />` : ''}</div>`;

  const raiz = !pasta && !t;
  return html`<div class="panel vs-arqs">
    ${cabeca}
    ${pasta && !t ? html`<div class="vs-arq-pasta-cab"><button type="button" class="link-btn" onClick=${() => abrirPasta('')}>← Início</button>
      <h3><${Icone} n="pasta" />${pasta}</h3><span class="muted">${qtd(lista.length, 'arquivo', 'arquivos')}</span>
      ${veTudo() ? html`<button type="button" onClick=${() => setJanelaPasta({ nome: pasta })}><${Icone} n="editar" />Renomear</button>` : ''}
      ${podeApagarPasta(pasta) && criadaPor(pasta) ? html`<button type="button" class="danger-btn" onClick=${() => apagarPasta(pasta)}><${Icone} n="apagar" />Apagar pasta</button>` : ''}</div>` : ''}
    ${!t ? html`<div class="vs-arq-envio" onDragOver=${(e) => { e.preventDefault(); e.currentTarget.classList.add('sobre'); }} onDragLeave=${(e) => e.currentTarget.classList.remove('sobre')} onDrop=${soltar}>
      <div class="vs-arq-envio-emoji"><${Icone} n=${enviando ? 'espera' : 'enviar'} so tam=${30} /></div>
      <div class="vs-arq-envio-txt"><b>${enviando ? enviando.charAt(0).toUpperCase() + enviando.slice(1) + '…' : 'Arraste os arquivos para cá'}</b>
        <small class="muted">${pasta ? `Eles entram na pasta "${pasta}".` : 'Eles ficam no Início, fora das pastas.'} PDF, Word, Excel, LibreOffice, PowerPoint, imagens… O app lê o texto para você procurar dentro.</small></div>
      <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>Escolher arquivos</button>
      <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
    </div>` : ''}
    ${raiz ? html`<div class="vs-arq-pastas">
      <button type="button" class="vs-arq-pasta colinha" onClick=${() => abrirPasta(PASTA_COLINHAS)}><span class="vs-arq-pasta-ico"><${Icone} n="livro" so /></span><b>Colinhas</b><small class="muted">Resumos da legislação</small></button>
      ${pastas.map((p) => html`<button type="button" class="vs-arq-pasta" key=${p} onClick=${() => abrirPasta(p)}><span class="vs-arq-pasta-ico"><${Icone} n="pasta" so /></span><b>${p}</b><small class="muted">${quantos(p) ? qtd(quantos(p), 'arquivo', 'arquivos') : 'vazia'}</small></button>`)}
      <button type="button" class="vs-arq-pasta nova" onClick=${() => setJanelaPasta({})}><span class="vs-arq-pasta-ico"><${Icone} n="mais" so /></span><b>Nova pasta</b><small class="muted">Para organizar os arquivos</small></button>
    </div>` : ''}
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    ${!dados && erro ? '' : !dados ? html`<p class="vs-vazio">Carregando…</p>` : !lista.length ? (raiz ? '' : html`<div class="vs-arq-nada"><div><${Icone} n=${t ? 'lupa' : 'vazio'} so tam=${34} /></div>
      <p>${t ? 'Nenhum arquivo encontrado.' : 'Esta pasta ainda está vazia. Arraste arquivos para o quadro acima.'}</p></div>`) : ''}
    ${t && lista.length ? html`<p class="muted" style="margin:10px 0 0">${qtd(lista.length, 'arquivo encontrado', 'arquivos encontrados')} em todas as pastas.</p>` : ''}
    <div class="vs-arq-grade">
      ${lista.map((a) => {
        const tp = tipoDe(a.nome, a.tipo), trecho = noTexto?.[a.id];
        return html`<article class="vs-arq-card" key=${a.id} style=${'--tc:' + tp.cor}>
          <button type="button" class="vs-arq-abrir" onClick=${() => setAberto(a)} title="Abrir e procurar dentro">
            <span class="vs-arq-emoji"><${Icone} n=${tp.icone} so /></span>
            <span class="vs-arq-tipo">${tp.nome} · ${tamanho(Number(a.tamanho || 0))}</span>
            <span class="vs-arq-titulo">${a.nome}</span>
            ${a.descricao ? html`<span class="vs-arq-desc">${a.descricao}</span>` : ''}
            ${trecho ? html`<span class="vs-arq-trecho">“${trecho}”</span>` : ''}
          </button>
          <div class="vs-arq-rodape">
            <span class="muted">${a.pasta && (t || a.pasta !== pasta) ? 'Pasta ' + a.pasta + ' · ' : ''}${nomePessoa(a.criado_por)} · ${quandoBR(a.criado_em)}</span>
            <span class="vs-arq-botoes">
              <button type="button" title="Baixar" aria-label="Baixar" onClick=${() => baixar(a)}><${IconeBaixar} so /></button>
              ${veTudo() ? html`<button type="button" title="Mudar nome, descrição e pasta" aria-label=${'Mudar ' + a.nome} onClick=${() => setEditando(a)}><${Icone} n="editar" so /></button>` : ''}
              ${souAutor(a) || podeModerar() ? html`<button type="button" class="danger-btn" title="Apagar" aria-label=${'Apagar ' + a.nome} onClick=${() => apagar(a)}><${Icone} n="apagar" so /></button>` : ''}
            </span>
          </div>
        </article>`;
      })}
    </div>
    ${aberto ? html`<${Visualizador} a=${aberto} onFechar=${() => setAberto(null)} onBaixar=${() => baixar(aberto)} />` : ''}
    ${editando ? html`<${EditarArquivo} a=${editando} pastas=${pastas} onFechar=${() => setEditando(null)} />` : ''}
    ${janelaPasta ? html`<${JanelaPasta} antigo=${janelaPasta.nome} pastas=${pastas} onFechar=${(p) => { setJanelaPasta(null); if (p) abrirPasta(p); }} />` : ''}
  </div>`;
}

/* Criar pasta (qualquer pessoa liberada) ou renomear (quem vê tudo: muda também a pasta dos arquivos que estão nela). */
function JanelaPasta({ antigo, pastas, onFechar }) {
  const [nome, setNome] = useState(antigo || ''), [ocupado, setOcupado] = useState(false);
  const salvar = async (e) => {
    e.preventDefault();
    const n = nome.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (n.length < 2) { toast('Escreva o nome da pasta.'); return; }
    if (semAc(n) === PASTA_COLINHAS) { toast('Já existe a pasta Colinhas. Escolha outro nome.'); return; }
    const existe = pastas.find((p) => semAc(p) === semAc(n) && p !== antigo);
    if (existe && !antigo) { toast(`A pasta "${existe}" já existe.`); onFechar(existe); return; }
    if (existe) { toast(`Já existe uma pasta "${existe}".`); return; }
    setOcupado(true);
    try {
      if (antigo) await q(S.sb.rpc('renomear_pasta', { p_antigo: antigo, p_novo: n }));
      else await q(S.sb.from('arquivo_pastas').insert({ nome: n }));
      dispatchEvent(new Event('vs-mudou'));
      toast(antigo ? 'Pasta renomeada.' : `Pasta "${n}" criada. Ela aparece para todos.`);
      onFechar(n);
    } catch (err) {
      toast(faltaTabela(err) ? 'As pastas ainda não foram ligadas no banco. Peça ao Administrador para publicar a atualização.' : msgErro(err));
    } finally { setOcupado(false); }
  };
  return html`<${Janela} titulo=${antigo ? 'Renomear pasta' : 'Nova pasta'} onFechar=${() => onFechar(null)}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Nome da pasta" dica=${antigo ? 'Os arquivos que estão nela continuam nela.' : 'Ex.: Roteiros de inspeção. A pasta aparece para todos.'}>
        <input autofocus required minlength="2" maxlength="80" value=${nome} onInput=${(e) => setNome(e.target.value)} /><//>
      <div class="vs-acoes"><button type="button" onClick=${() => onFechar(null)}>Cancelar</button><button class="primary" disabled=${ocupado}>${antigo ? 'Renomear' : 'Criar pasta'}</button></div>
    </form>
  <//>`;
}

/* Nome, descrição e pasta (Administrativo, Coordenação e Administrador). */
function EditarArquivo({ a, pastas, onFechar }) {
  const [f, set] = useState({ nome: a.nome, descricao: a.descricao || '', pasta: a.pasta || '' });
  const [salvar, salvando] = useSalvar(async () => {
    if (!f.nome.trim()) { toast('Escreva o nome do arquivo.'); return; }
    await tentar(() => q(S.sb.from('arquivos').update({ nome: f.nome.trim().slice(0, 200), descricao: f.descricao.trim().slice(0, 2000), pasta: f.pasta.trim().slice(0, 80) }).eq('id', a.id).select('id').single()), 'Arquivo atualizado.')
      .then(onFechar);
  });
  return html`<${Janela} titulo="Mudar arquivo" onFechar=${onFechar}>
    <form onSubmit=${salvar}>
      <${Campo} rotulo="Nome"><input value=${f.nome} maxlength="200" onInput=${(e) => set({ ...f, nome: e.target.value })} /></${Campo}>
      <${Campo} rotulo="Descrição" dica="Para que serve, de onde veio, quando usar."><textarea rows="4" maxlength="2000" value=${f.descricao} onInput=${(e) => set({ ...f, descricao: e.target.value })}></textarea></${Campo}>
      <${Campo} rotulo="Pasta"><input list="vs-pastas-ed" value=${f.pasta} maxlength="80" onInput=${(e) => set({ ...f, pasta: e.target.value })} placeholder="Sem pasta" />
        <datalist id="vs-pastas-ed">${pastas.map((p) => html`<option value=${p} />`)}</datalist></${Campo}>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} /></div>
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
  const [sug, setSug] = useState({ itens: [], i: -1 });
  const doc = useRef(null), caixa = useRef(null);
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
  const cnaes = useMemo(() => linhas.map(cnaeDaLinha), [linhas]);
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
  /* Sugestões do próprio documento para a linha em que está o cursor (a partir do 3º caractere). */
  const linhaDoCursor = (el) => {
    const v = el.value, c = el.selectionStart ?? v.length;
    const ini = v.lastIndexOf('\n', c - 1) + 1, fimN = v.indexOf('\n', c), fim = fimN < 0 ? v.length : fimN;
    return { ini, fim, texto: v.slice(ini, fim) };
  };
  const sugerir = (el) => {
    const l = linhaDoCursor(el);
    setSug({ itens: linhas.length ? sugestoesDoItem(linhas, l.texto, 8) : [], i: -1 });
  };
  const escolher = (x) => {
    const el = caixa.current; if (!el) return;
    const l = linhaDoCursor(el), texto = x.texto.replace(/^…|…$/g, '');
    const novo = el.value.slice(0, l.ini) + texto + el.value.slice(l.fim);
    setPedido(novo); setSug({ itens: [], i: -1 });
    requestAnimationFrame(() => { el.focus(); const pos = l.ini + texto.length; el.setSelectionRange(pos, pos); });
  };
  const teclas = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setSug({ itens: [], i: -1 }); buscar(); return; }
    if (!sug.itens.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSug({ ...sug, i: (sug.i + 1) % sug.itens.length }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSug({ ...sug, i: sug.i <= 0 ? sug.itens.length - 1 : sug.i - 1 }); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && sug.i >= 0) { e.preventDefault(); escolher(sug.itens[sug.i]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSug({ itens: [], i: -1 }); }
  };
  const abrirOriginal = () => abrirDoArmazenamento(a.caminho, a.nome);
  const copiar = async () => {
    const t = resultados.map((r) => `${r.item.rotulo}\n` + (r.achados.length ? r.achados.map((x) => '   ' + x.linha).join('\n') : '   (nada encontrado)')).join('\n\n');
    try { await navigator.clipboard.writeText(t); toast('Resultado copiado. Cole onde quiser (Ctrl+V).'); } catch { toast('Não consegui copiar.'); }
  };
  /* Documento inteiro: a linha com código CNAE abre a atividade no site do IBGE (sem abrir quando a pessoa só está selecionando texto). */
  const abrirCnae = (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter') return;
    const n = e.target.closest?.('[data-n]')?.dataset.n;
    if (n == null || !cnaes[n] || (e.type === 'click' && String(getSelection() || ''))) return;
    window.open(linkIBGE(cnaes[n]), '_blank', 'noopener');
  };
  const verNoDoc = (n) => { setLinhaAlvo(n); setAba('doc'); };
  const achadas = resultados ? resultados.reduce((s, r) => s + r.achados.length, 0) : 0;
  const comAchado = resultados ? resultados.filter((r) => r.achados.length).length : 0;

  return html`<${Janela} titulo=${html`<span style=${'color:' + tp.cor}><${Icone} n=${tp.icone} /></span>${a.nome}`} larga onFechar=${onFechar}>
    ${a.descricao ? html`<p class="vs-arq-vis-desc">${a.descricao}</p>` : ''}
    <div class="vs-linha" style="margin-bottom:10px">
      <button type="button" onClick=${abrirOriginal}><${Icone} n="abrir" />Abrir o arquivo original</button>
      <button type="button" onClick=${onBaixar}><${IconeBaixar} />Baixar</button>
      <span class="muted">${texto == null ? 'Lendo o arquivo…' : linhas.length ? qtd(linhas.length, 'linha', 'linhas') + ' de texto' : ''}</span>
    </div>
    ${texto == null ? html`<p class="vs-vazio">Lendo o arquivo…</p>`
      : !linhas.length ? html`<div class="vs-arq-nada"><div><${Icone} n="vazio" so tam=${34} /></div><p>${falha ? 'Não consegui ler: ' + falha : 'Este arquivo não tem texto para ler (imagem, arquivo compactado ou PDF escaneado). Use "Abrir o arquivo original".'}</p></div>`
      : html`
      <div class="vs-arq-busca">
        <div class="vs-campo"><span>Procurar no documento: um item por linha (pode colar uma lista de códigos CNAE)</span>
          <div class="vs-sug-caixa">
            <textarea ref=${caixa} rows="4" placeholder=${EXEMPLO} value=${pedido} autocomplete="off"
              onInput=${(e) => { setPedido(e.target.value); sugerir(e.target); }} onKeyDown=${teclas}
              onClick=${(e) => sugerir(e.target)} onBlur=${() => setTimeout(() => setSug({ itens: [], i: -1 }), 150)}></textarea>
            ${sug.itens.length ? html`<ul class="vs-sug" role="listbox" aria-label="Sugestões do documento">
              <li class="vs-sug-dica muted">Sugestões do documento: clique ou use as setas e Enter</li>
              ${sug.itens.map((x, i) => html`<li key=${x.n + ':' + i} role="option" aria-selected=${i === sug.i} class=${(i === sug.i ? 'ativo ' : '') + (risco(x.n) ? 'risco-' + risco(x.n) : '')}
                onMouseDown=${(e) => { e.preventDefault(); escolher(x); }}>${x.texto}${risco(x.n) ? html`<small> · risco ${risco(x.n) === 'alto' ? 'alto' : 'médio'}</small>` : ''}</li>`)}
            </ul>` : ''}
          </div></div>
        <div class="vs-linha"><button class="primary" type="button" onClick=${buscar}>Buscar</button>
          ${pedido ? html`<button type="button" onClick=${() => { setPedido(''); setFeito(''); }}>Limpar</button>` : ''}
          <small class="muted">A partir da 3ª letra o app sugere o que existe no documento. Ctrl+Enter também busca. Código CNAE acha com ou sem pontos, traço e barra.</small></div>
      </div>
      <div class="vs-abas-mini">
        <button type="button" class=${aba === 'busca' ? 'ativo' : ''} onClick=${() => setAba('busca')}>Resultado${resultados ? ` (${achadas})` : ''}</button>
        <button type="button" class=${aba === 'doc' ? 'ativo' : ''} onClick=${() => setAba('doc')}>Documento inteiro</button>
      </div>
      ${aba === 'busca' ? html`<div class="vs-arq-res">
        ${!resultados ? html`<p class="muted">Escreva acima o que procurar e clique em Buscar. Cada item mostra todas as linhas do documento em que aparece.</p>`
          : html`<div class="vs-linha"><b>${comAchado} de ${qtd(resultados.length, 'item encontrado', 'itens encontrados')}, em ${qtd(achadas, 'linha', 'linhas')}</b><span class="vs-arq-legenda"><i class="risco-alto"></i>risco alto <i class="risco-medio"></i>risco médio</span><button type="button" onClick=${copiar}><${Icone} n="copiar" />Copiar resultado</button></div>
          ${resultados.map((r, i) => html`<section class=${'vs-arq-item' + (r.achados.length ? '' : ' vazio')} key=${i}>
            <h4><span class="vs-arq-badge">${r.achados.length ? r.achados.length : '0'}</span><${Icone} n=${r.achados.length ? 'certo' : 'errado'} />${r.item.rotulo}</h4>
            ${r.achados.length ? html`<ul>${r.achados.map((x) => html`<li key=${x.n} class=${risco(x.n) ? 'risco-' + risco(x.n) : ''}><button type="button" class="link-btn" title="Ver no documento" onClick=${() => verNoDoc(x.n)}>
              <small class="muted">linha ${x.n + 1}</small> ${destacar(x.linha, r.item).map((p) => (p.marca ? html`<mark>${p.t}</mark>` : p.t))}</button></li>`)}</ul>`
              : html`<p class="muted">Nada encontrado para este item.</p>`}
          </section>`)}`}
      </div>` : html`${cnaes.some(Boolean) ? html`<p class="note">Clique numa linha com código CNAE para abrir a atividade no site do IBGE.</p>` : ''}
      <div class="vs-arq-doc" ref=${doc} onClick=${abrirCnae} onKeyDown=${abrirCnae}>
        ${linhas.map((l, n) => (l.startsWith('### ') ? html`<h4 key=${n} data-n=${n}>${l.slice(4)}</h4>`
          : html`<div key=${n} data-n=${n} class=${(n === linhaAlvo ? 'alvo' : '') + (cnaes[n] ? ' cnae' : '')} role=${cnaes[n] ? 'link' : null} tabindex=${cnaes[n] ? 0 : null}
            title=${cnaes[n] ? 'Abrir a atividade ' + cnaes[n] + ' no site do IBGE' : null}><small>${n + 1}</small>${l}</div>`))}
      </div>`}`}
  </${Janela}>`;
}
