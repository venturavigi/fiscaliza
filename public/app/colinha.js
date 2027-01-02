/* Aba Colinha: colinhas de legislação (resumo dos artigos mais usados na fiscalização) separadas por categoria.
   Qualquer pessoa liberada edita; o PDF sai sempre da versão que está na tela (colinha-pdf.js).
   O editor é um contenteditable com poucos botões; o que entra (digitado ou colado do Word) é limpo por colinha-texto.js. */
import { Icone } from './icones.js?v=43575855';
import { html, useState, useRef, useEffect, S, q, tentar, confirmar, useLeitura, adiantarLeitura, toast, msgErro, quandoBR, dataBR, nomePessoa, souAutor, veTudo, semAcento, hojeISO, useNaoSalvo, Falha } from './base.js?v=1b00bd99';
import { CORES, lerDOM, limpar, paraHTML, iguais } from './colinha-texto.js?v=dc28effc';
import { baixarColinhaPDF, nomeArquivo } from './colinha-pdf.js?v=daab2b5f';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const PALETA = ['#0ea5e9', '#16a34a', '#f59e0b', '#a855f7', '#ef4444', '#14b8a6', '#64748b'];
const corCategoria = (c) => {
  const e = S.equipes.find((x) => semAcento(x.nome) === semAcento(c));
  if (e?.cor) return e.cor;
  let h = 0; for (const ch of semAcento(c)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length];
};
const autor = (id) => (id ? nomePessoa(id) : 'arquivo importado');
const CAMPOS = 'id,categoria,titulo,texto,criado_por,criado_em,atualizado_por,atualizado_em';

async function baixar(c, linhas) {
  try {
    toast('Gerando o PDF…');
    await baixarColinhaPDF({ titulo: c.titulo, categoria: c.categoria, linhas, atualizado: dataBR(String(c.atualizado_em || hojeISO()).slice(0, 10)) }, nomeArquivo(c.titulo));
  } catch (e) { toast('Não consegui gerar o PDF: ' + msgErro(e)); }
}

const COLINHAS = ['colinhas', () => q(S.sb.from('colinhas').select(CAMPOS).order('categoria').order('titulo'))];
Colinha.adiantar = () => adiantarLeitura(COLINHAS);
export function Colinha() {
  const [cat, setCat] = useState(''), [busca, setBusca] = useState(''), [aberta, setAberta] = useState(null);
  const { dados, erro, recarregar } = useLeitura(COLINHAS, ['colinhas']);
  const todas = dados || [];
  const categorias = [...new Set([...S.equipes.map((e) => e.nome), ...todas.map((c) => c.categoria)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const usadas = categorias.filter((c) => todas.some((x) => x.categoria === c));

  if (aberta) {
    const atual = aberta.id ? todas.find((c) => c.id === aberta.id) : null;
    return html`<${Editor} key=${aberta.chave} inicial=${aberta} atual=${atual} categorias=${categorias}
      onAbrir=${(a) => setAberta({ ...a, chave: Math.random() })} onFechar=${() => setAberta(null)} />`;
  }

  const t = semAcento(busca.trim());
  const lista = todas.filter((c) => (!cat || c.categoria === cat) && (!t || t.split(/\s+/).every((p) => semAcento(c.titulo + ' ' + c.categoria + ' ' + c.texto).includes(p))));
  const trecho = (c) => {
    const linhas = String(c.texto || '').split('\n').filter((l) => l.trim());
    if (linhas.length && semAcento(linhas[0]).trim() === semAcento(c.titulo).trim()) linhas.shift(); // o texto começa com o título
    if (t) { const p = t.split(/\s+/)[0]; const achou = linhas.find((l) => semAcento(l).includes(p)); if (achou) return [achou]; }
    return linhas.slice(0, 3);
  };
  const pdfDireto = async (c) => {
    try { const r = await q(S.sb.from('colinhas').select('linhas').eq('id', c.id).single()); await baixar(c, r.linhas); } catch (e) { toast(msgErro(e)); }
  };

  return html`<div class="panel vs-colinha">
    <div class="vs-cab"><div><h2>Colinhas</h2>
      <p class="muted vs-col-sub">Resumo da legislação para consultar na fiscalização. Qualquer pessoa da equipe pode editar e gerar o PDF.</p></div>
      <button type="button" class="primary" onClick=${() => setAberta({ categoria: cat || categorias[0] || '', chave: Math.random() })}>+ Nova colinha</button></div>
    <div class="vs-linha vs-col-filtros">
      <input type="search" placeholder="Procurar no título e no texto das colinhas" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
      ${usadas.length > 1 ? html`<div class="vs-botoes-eq" role="group" aria-label="Categoria">
        <button type="button" class=${!cat ? 'ativo' : ''} onClick=${() => setCat('')}>Todas</button>
        ${usadas.map((c) => html`<button type="button" class=${cat === c ? 'ativo' : ''} style=${'--tag:' + corCategoria(c)} onClick=${() => setCat(cat === c ? '' : c)}>${c}</button>`)}
      </div>` : ''}
    </div>
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    ${!dados && erro ? '' : !dados ? html`<p class="muted">Carregando…</p>` : !lista.length ? html`<div class="vs-arq-nada"><div><${Icone} n="livro" so tam=${34} /></div>
      <p>${todas.length ? 'Nenhuma colinha com esse filtro.' : 'Ainda não há colinhas. Clique em "+ Nova colinha" para criar a primeira.'}</p></div>`
    : html`<div class="vs-col-grade">${lista.map((c) => html`<article class="vs-col-card" key=${c.id} style=${'--tc:' + corCategoria(c.categoria)}>
        <button type="button" class="vs-col-abrir" onClick=${() => setAberta({ id: c.id, chave: c.id })}>
          <span class="vs-col-cat">${c.categoria}</span>
          <span class="vs-col-titulo">${c.titulo}</span>
          <span class="vs-col-previa">${trecho(c).map((l) => html`<span>${l}</span>`)}</span>
        </button>
        <div class="vs-col-rodape"><span class="muted" title=${'Última mudança: ' + autor(c.atualizado_por || c.criado_por) + ', ' + quandoBR(c.atualizado_em)}>
          ${autor(c.atualizado_por || c.criado_por)}, ${quandoBR(c.atualizado_em)}</span>
          <button type="button" onClick=${() => pdfDireto(c)} title="Baixar o PDF desta colinha"><${IconeBaixar} />PDF</button></div>
      </article>`)}</div>`}
  </div>`;
}

/* Edição de uma colinha (nova ou existente). */
function Editor({ inicial, atual, categorias, onAbrir, onFechar }) {
  const area = useRef(null);
  const [reg, setReg] = useState(null), [titulo, setTitulo] = useState(inicial.titulo || ''), [categoria, setCategoria] = useState(inicial.categoria || '');
  const [base, setBase] = useState(inicial.linhas || []), [sujo, setSujo] = useState(false), [ocupado, setOcupado] = useState(''), [carregado, setCarregado] = useState(!inicial.id);

  const mostrar = (linhas) => { if (area.current) area.current.innerHTML = paraHTML(linhas); };
  const carregar = async () => {
    const r = await q(S.sb.from('colinhas').select('*').eq('id', inicial.id).single());
    setReg(r); setTitulo(r.titulo); setCategoria(r.categoria); setBase(r.linhas || []); mostrar(r.linhas || []); setSujo(false); setCarregado(true);
  };
  useEffect(() => {
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* navegador antigo */ }
    if (inicial.id) carregar().catch((e) => { toast(msgErro(e)); onFechar(); });
    else { mostrar(inicial.linhas || []); if (inicial.linhas) setSujo(true); }
  }, []);
  useNaoSalvo(sujo); // pergunta antes de trocar de aba ou fechar a página

  const linhasDaTela = () => limpar(area.current ? lerDOM(area.current) : []);
  const marcar = () => setSujo(!iguais(linhasDaTela(), base) || titulo !== (reg?.titulo ?? inicial.titulo ?? '') || categoria !== (reg?.categoria ?? inicial.categoria ?? ''));
  const cmd = (c, v) => (e) => {
    e.preventDefault(); area.current?.focus();
    if (c === 'cor') { document.execCommand('styleWithCSS', false, true); document.execCommand('foreColor', false, v || '#000000'); document.execCommand('styleWithCSS', false, false); }
    else if (c === 'titulo') document.execCommand('formatBlock', false, /h3/i.test(document.queryCommandValue('formatBlock')) ? 'p' : 'h3');
    else if (c === 'centro') document.execCommand(document.queryCommandState('justifyCenter') ? 'justifyLeft' : 'justifyCenter');
    else document.execCommand(c);
    setSujo(true);
  };
  const colar = (e) => {
    const d = e.clipboardData; if (!d) return;
    e.preventDefault();
    const h = d.getData('text/html'), t = d.getData('text/plain');
    const linhas = limpar(h ? lerDOM(new DOMParser().parseFromString(h, 'text/html').body) : String(t || '').split(/\r?\n/).map((l) => ({ t: 'p', p: [{ x: l }] })));
    if (!linhas.length) return;
    // Uma linha só entra no meio do parágrafo; várias entram como parágrafos.
    const codigo = linhas.length === 1 && linhas[0].t === 'p' ? paraHTML(linhas).replace(/^<p[^>]*>|<\/p>$/g, '') : paraHTML(linhas);
    document.execCommand('insertHTML', false, codigo);
    setSujo(true);
  };

  const salvar = async (porCima) => {
    const linhas = linhasDaTela();
    const dados = { titulo: titulo.trim(), categoria: categoria.trim(), linhas };
    if (!dados.titulo) return toast('Escreva o título da colinha.');
    if (!dados.categoria) return toast('Escolha ou escreva a categoria.');
    setOcupado('Salvando…');
    try {
      let r;
      if (!reg) r = await q(S.sb.from('colinhas').insert(dados).select('*').single());
      else {
        let pedido = S.sb.from('colinhas').update(dados).eq('id', reg.id);
        if (!porCima) pedido = pedido.eq('atualizado_em', reg.atualizado_em);
        const lista = await q(pedido.select('*'));
        if (!lista.length) {
          setOcupado('');
          const ok = await confirmar('Outra pessoa salvou esta colinha depois que você abriu. Quer salvar a sua versão por cima da dela? (Para ver a versão dela antes, clique em Cancelar e depois em "Carregar a versão nova".)', { ok: 'Salvar por cima' });
          if (ok) return salvar(true);
          return;
        }
        r = lista[0];
      }
      setReg(r); setBase(r.linhas || []); setTitulo(r.titulo); setCategoria(r.categoria); setSujo(false);
      toast('Colinha salva.'); dispatchEvent(new Event('vs-mudou'));
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(''); }
  };
  const pdf = async () => {
    setOcupado('Gerando o PDF…');
    try { await baixar({ titulo: titulo.trim() || 'Colinha', categoria: categoria.trim(), atualizado_em: sujo ? null : reg?.atualizado_em }, linhasDaTela()); }
    finally { setOcupado(''); }
  };
  const excluir = async () => {
    if (!(await confirmar(`Excluir a colinha "${reg.titulo}"? Ela some para todos.`, { ok: 'Excluir', danger: true }))) return;
    await tentar(() => q(S.sb.from('colinhas').delete().eq('id', reg.id)), 'Colinha excluída.');
    onFechar();
  };
  const voltar = async () => { if (sujo && !(await confirmar('Sair sem salvar as mudanças?', { ok: 'Sair sem salvar' }))) return; onFechar(); };
  const copiar = () => onAbrir({ titulo: (titulo.trim() + ' (cópia)').slice(0, 200), categoria, linhas: linhasDaTela() });

  const outraVersao = reg && atual && atual.atualizado_em !== reg.atualizado_em;
  const podeExcluir = reg && (souAutor(reg) || veTudo());

  return html`<div class="panel vs-colinha">
    <div class="vs-cab"><button type="button" onClick=${voltar}>← Voltar às colinhas</button>
      ${reg ? html`<span class="muted vs-col-quem">Criada por <b>${autor(reg.criado_por)}</b>, ${quandoBR(reg.criado_em)}${reg.atualizado_em !== reg.criado_em
        ? html` · última mudança por <b>${autor(reg.atualizado_por)}</b>, ${quandoBR(reg.atualizado_em)}` : ''}</span>` : html`<span class="muted">Colinha nova</span>`}</div>
    ${outraVersao ? html`<div class="vs-col-aviso"><${Icone} n="editar" /><b>${autor(atual.atualizado_por)}</b> salvou uma versão nova ${quandoBR(atual.atualizado_em)}.
      <button type="button" onClick=${async () => { if (!sujo || await confirmar('Trocar o que está na tela pela versão nova? O que você mudou e não salvou se perde.', { ok: 'Carregar' })) carregar().catch((e) => toast(msgErro(e))); }}>Carregar a versão nova</button></div>` : ''}
    <div class="vs-col-campos">
      <label class="vs-campo vs-col-tit"><span>Título</span><input value=${titulo} maxlength="200" placeholder="Ex.: Legislação sobre alimentos e outros"
        onInput=${(e) => { setTitulo(e.target.value); setSujo(true); }} /></label>
      <label class="vs-campo"><span>Categoria</span><input value=${categoria} maxlength="60" list="vs-col-cats" placeholder="Ex.: Alimentos"
        onInput=${(e) => { setCategoria(e.target.value); setSujo(true); }} />
        <datalist id="vs-col-cats">${categorias.map((c) => html`<option value=${c} />`)}</datalist><small class="muted">Escolha uma da lista ou escreva uma nova.</small></label>
    </div>
    <div class="vs-col-ferr" role="toolbar" aria-label="Formatação">
      <button type="button" title="Negrito (Ctrl+B)" onMouseDown=${cmd('bold')}><b>N</b></button>
      <button type="button" title="Itálico (Ctrl+I)" onMouseDown=${cmd('italic')}><i>I</i></button>
      <button type="button" title="Sublinhado (Ctrl+U)" onMouseDown=${cmd('underline')}><u>S</u></button>
      <span class="vs-col-sep"></span>
      ${CORES.map((c) => html`<button type="button" class="vs-col-cor" title=${'Cor: ' + c.nome} aria-label=${'Cor ' + c.nome} style=${'--c:' + (c.cor || '#111')} onMouseDown=${cmd('cor', c.cor)}></button>`)}
      <span class="vs-col-sep"></span>
      <button type="button" title="Transforma a linha em título de seção (ou volta ao normal)" onMouseDown=${cmd('titulo')}>Título de seção</button>
      <button type="button" title="Centraliza a linha (ou volta à esquerda)" onMouseDown=${cmd('centro')}>Centralizar</button>
      <button type="button" title="Tira negrito, cor e o resto da formatação do trecho marcado" onMouseDown=${cmd('removeFormat')}>Limpar formatação</button>
    </div>
    <div class="vs-col-papel">
      <div class="vs-col-folha" ref=${area} contenteditable=${carregado ? 'true' : 'false'} spellcheck="true" lang="pt-BR" aria-label="Texto da colinha"
        onInput=${() => setSujo(true)} onBlur=${marcar} onPaste=${colar}></div>
    </div>
    <p class="muted vs-col-dica">Dica: dá para colar direto do Word, com negrito e cores. Marque um trecho e clique numa cor para pintar.</p>
    <div class="vs-acoes vs-col-acoes">
      ${podeExcluir ? html`<button type="button" class="danger-btn" disabled=${!!ocupado} onClick=${excluir}>Excluir</button>` : ''}
      ${reg ? html`<button type="button" disabled=${!!ocupado} onClick=${copiar} title="Abre uma colinha nova com este texto (por exemplo, para outra categoria)">Fazer uma cópia</button>` : ''}
      <span style="flex:1"></span>
      <button type="button" disabled=${!!ocupado || !carregado} onClick=${pdf}><${IconeBaixar} />Baixar PDF</button>
      <button type="button" class="primary" disabled=${!!ocupado || !carregado || (reg && !sujo)} onClick=${() => salvar(false)}>${ocupado === 'Salvando…' ? ocupado : sujo || !reg ? 'Salvar' : 'Salvo'}</button>
    </div>
  </div>`;
}
