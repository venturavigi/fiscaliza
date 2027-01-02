/* Aba Documentos: a pessoa escolhe o documento, confere os campos (já preenchidos com os dados dela) e baixa o PDF pronto.
   Os dados pessoais (CPF, endereço, cargo…) ficam na tabela dados_pessoais, que só a própria pessoa vê; a pessoa preenche em Meu perfil (perfil.js).
   O que a pessoa escrever num documento e ainda não estava nos dados dela é guardado para os próximos.
   Cada PDF gerado fica em "Meus documentos" (tabela rh_documentos, só a pessoa vê): baixar de novo, editar ou excluir.
   Administrativo, Coordenação e Administrador incluem modelos novos a partir de um arquivo Word/LibreOffice (rh_modelos). */
import { html, useState, useEffect, useMemo, useRef, S, q, tentar, confirmar, Campo, Janela, hojeISO, useLeitura, adiantarLeitura, toast, msgErro, veTudo, quandoBR, CampoData, Falha, qtd } from './base.js?v=1b00bd99';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { linhaQueAbre } from './ficha.js?v=35c19b71';
import { gravarParte } from './ajustes.js?v=edf74e60';
import { MODELOS, ajustarModelo, camposComPadrao, problemaNoTexto, CAMPOS_PERFIL, valoresIniciais, partes } from './rh-modelos.js?v=730e0829';
import { IMAGENS, baixarPDF } from './rh-pdf.js?v=845ca475';
import { baixarDOCX } from './rh-docx.js?v=209f30cd';
import { textoDoModelo, modeloDeTexto } from './rh-importar.js?v=3dae8dd5';
import { lerArquivo, extensao } from './ler-arquivo.js?v=1936c664';
import { useMeusDados, adiantarMeusDados, guardarDados, mascara } from './perfil.js?v=1d134b1f';
import { Icone, iconeDoModelo, DE_DOCUMENTO } from './icones.js?v=43575855';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const tipoInput = (c) => (c.tipo === 'data' ? 'date' : c.tipo === 'hora' ? 'time' : c.tipo === 'numero' ? 'number' : 'text');
const CABECALHOS = { saude: 'Secretaria de Saúde (com rodapé da Vigilância)', prefeitura: 'Prefeitura de Indaial (brasão)', nenhum: 'Sem cabeçalho' };
const nomeArquivo = (modelo, v) => (modelo.nome + ' - ' + (v.nome_completo || 'documento')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, '').replace(/\s+/g, ' ').trim() + '.pdf';

/* Modelos prontos + os enviados pela equipe. Se a tabela rh_modelos ainda não existir, ficam só os prontos. */
const ENVIADOS = ['rh-modelos', async () => {
  const { data, error } = await S.sb.from('rh_modelos').select('*').order('nome');
  return error ? [] : data;
}];
// Os originais, com os textos que a equipe mudou (configuracoes.rh_modelos_ajustes).
const MUDADOS = ['rh-modelos-ajustes', async () => {
  const { data } = await S.sb.from('configuracoes').select('valor').eq('chave', 'rh_modelos_ajustes').maybeSingle();
  return data?.valor || {};
}];
const MEUS = ['rh-documentos', () => q(S.sb.from('rh_documentos').select('*').order('atualizado_em', { ascending: false }).limit(300))];
DocumentosRH.adiantar = () => Promise.all([adiantarMeusDados(), ...[ENVIADOS, MUDADOS, MEUS].map(adiantarLeitura)]);
function useModelos() {
  const { dados, recarregar } = useLeitura(ENVIADOS, ['rh_modelos']);
  const extras = useMemo(() => (dados || []).map((r) => { try { return { ...modeloDeTexto(r), registro: r }; } catch (e) { return null; } }).filter(Boolean), [dados]);
  const { dados: mudados } = useLeitura(MUDADOS, ['configuracoes']);
  const originais = useMemo(() => MODELOS.map((m) => (mudados?.[m.id] ? ajustarModelo(m, mudados[m.id]) : m)), [mudados]);
  return { modelos: [...originais, ...extras], extras, mudados: mudados || {}, recarregar };
}

/* Tabela editável (horas extras, dias de folga, horários). */
function Linhas({ campo, valor, onTroca }) {
  const vazia = () => Object.fromEntries(campo.colunas.map((c) => [c.k, c.padrao || '']));
  const lista = Array.isArray(valor) && valor.length ? valor : [vazia()];
  const mudar = (i, k, x) => onTroca(lista.map((l, j) => (j === i ? { ...l, [k]: x } : l)));
  return html`<div class="vs-campo"><span>${campo.rotulo}</span>
    <div class="vs-rh-linhas">
      ${lista.map((l, i) => html`<div class="vs-rh-linha">
        ${campo.colunas.map((c) => html`<label class="vs-campo"><small>${c.rotulo}</small>${c.opcoes
          ? html`<select value=${l[c.k] || ''} onChange=${(e) => mudar(i, c.k, e.target.value)}>${c.opcoes.map((o) => html`<option value=${o} selected=${l[c.k] === o}>${o}</option>`)}</select>`
          : c.tipo === 'data' ? html`<${CampoData} valor=${l[c.k] || ''} aria=${c.rotulo} onTroca=${(x) => mudar(i, c.k, x)} />`
          : html`<input type=${tipoInput(c)} value=${l[c.k] || ''} placeholder=${c.dica || ''} onInput=${(e) => mudar(i, c.k, e.target.value)} />`}</label>`)}
        <button type="button" class="link-btn danger-btn" title="Tirar esta linha" disabled=${lista.length < 2} onClick=${() => onTroca(lista.filter((_, j) => j !== i))}>✕</button>
      </div>`)}
      <button type="button" class="vs-rh-mais" onClick=${() => onTroca([...lista, vazia()])}>+ Mais uma linha</button>
    </div></div>`;
}

/* Prévia na tela, com os mesmos blocos do PDF. */
const Rico = ({ texto }) => partes(texto).map((p) => (p.negrito ? html`<b>${p.texto}</b>` : p.texto));
function Previa({ cabecalho, blocos }) {
  const img = IMAGENS[cabecalho] || IMAGENS.saude;
  return html`<div class="vs-doc-folha" aria-label="Prévia do documento">
    ${img.topo ? html`<img class=${'vs-doc-topo ' + cabecalho} src=${img.topo} alt="" />` : ''}
    ${blocos.map((b) => {
      if (b.t === 'espaco') return html`<div style=${'height:' + b.h + 'px'}></div>`;
      if (b.t === 'esq') return html`<div class="vs-doc-esq">${b.linhas.map((l) => html`<div><${Rico} texto=${l} /></div>`)}</div>`;
      if (b.t === 'titulo') return html`<h3 class=${'vs-doc-tit' + (b.centro ? ' centro' : '') + (b.sublinhado ? ' sub' : '')}>${b.texto}</h3>`;
      if (b.t === 'p') return html`<p class=${(b.recuo ? 'recuo ' : '') + (b.italico ? 'ital' : '')}><${Rico} texto=${b.texto} /></p>`;
      if (b.t === 'direita') return html`<p style="text-align:right"><${Rico} texto=${b.texto} /></p>`;
      if (b.t === 'opcoes') return html`<p style="text-align:center;white-space:pre">${b.texto}</p>`;
      if (b.t === 'nota') return html`<p class="vs-doc-nota">${b.texto}</p>`;
      if (b.t === 'assinatura') return html`<div class="vs-doc-ass"><span></span>${b.texto}</div>`;
      if (b.t === 'tabela') return html`<table class="vs-doc-tab"><thead><tr>${b.colunas.map((c) => html`<th>${c}</th>`)}</tr></thead>
        <tbody>${b.linhas.map((l) => html`<tr>${l.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table>`;
      return null;
    })}
    ${img.rodape ? html`<img class="vs-doc-rodape" src=${img.rodape} alt="" />` : ''}
  </div>`;
}

function Formulario({ modelo, v, set }) {
  const campos = modelo.campos.filter((c) => !c.se || c.se(v));
  return html`<div class="vs-form">
    ${campos.map((c) => c.tipo === 'linhas' ? html`<${Linhas} campo=${c} valor=${v[c.k]} onTroca=${(x) => set({ ...v, [c.k]: x })} />`
      : html`<${Campo} rotulo=${c.perfil ? html`<${Icone} n="pessoa" />${c.rotulo}` : c.rotulo} dica=${c.dica}>${c.opcoes
        ? html`<select value=${v[c.k] || ''} onChange=${(e) => set({ ...v, [c.k]: e.target.value })}>${c.opcoes.map((o) => html`<option value=${o} selected=${v[c.k] === o}>${o || '—'}</option>`)}</select>`
        : c.tipo === 'data' ? html`<${CampoData} valor=${v[c.k] || ''} aria=${c.rotulo} onTroca=${(x) => set({ ...v, [c.k]: x })} />`
        : html`<input type=${tipoInput(c)} min=${c.tipo === 'numero' ? 0 : undefined} value=${v[c.k] || ''} onInput=${(e) => set({ ...v, [c.k]: mascara(c.k, e.target.value) })} />`}<//>`)}
  </div>`;
}

/* Preencher um documento (novo ou do histórico) e gerar o PDF. */
function Documento({ modelo, dados, salvo, onVoltar, onDadosMudaram }) {
  const [v, set] = useState(() => (salvo ? { ...valoresIniciais(modelo, dados, hojeISO()), ...salvo.valores } : valoresIniciais(modelo, dados, hojeISO())));
  const [ocupado, setOcupado] = useState(false), [docId, setDocId] = useState(salvo?.id || null);
  const blocos = modelo.montar(v);
  const gerar = async (formato) => {
    setOcupado(formato);
    try {
      if (formato === 'word') await baixarDOCX(modelo, blocos, nomeArquivo(modelo, v));
      else await baixarPDF(modelo, blocos, nomeArquivo(modelo, v));
      // Fica no histórico ("Meus documentos").
      const reg = { modelo: String(modelo.id), modelo_nome: modelo.nome, cabecalho: modelo.cabecalho, valores: v, blocos };
      const r = docId ? await S.sb.from('rh_documentos').update(reg).eq('id', docId).select('id').single() : await S.sb.from('rh_documentos').insert(reg).select('id').single();
      if (!r.error) setDocId(r.data.id);
      // Guarda nos dados da pessoa o que foi escrito e ainda não estava lá (CPF, cargo, telefone…).
      const novos = {};
      for (const c of modelo.campos) if (c.perfil && String(v[c.k] || '').trim() && !String(dados[c.k] || '').trim()) novos[c.k] = v[c.k];
      if (Object.keys(novos).length) { await guardarDados({ ...dados, ...novos }); onDadosMudaram?.(); }
      toast((formato === 'word' ? 'Documento do Word gerado' : 'PDF gerado') + (r.error ? '.' : docId ? ' e documento atualizado em Meus documentos.' : ' e guardado em Meus documentos.') + (Object.keys(novos).length ? ' Os dados novos foram guardados para os próximos documentos.' : ''));
      dispatchEvent(new Event('vs-mudou'));
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  return html`<div class="vs-grade vs-rh-doc">
    <div class="panel">
      <div class="vs-cab"><h2><${Icone} n=${iconeDoModelo(modelo)} tam=${22} />${modelo.nome}</h2><button class="link-btn" onClick=${onVoltar}>← Outros documentos</button></div>
      <p class="note">${docId ? 'Editando um documento de Meus documentos. ' : ''}Os campos com <${Icone} n="pessoa" so /> vêm dos seus dados. Confira, complete e clique em Gerar PDF. Para mudar o texto à mão, baixe em Word (.docx), que abre no Word, no LibreOffice e no Google Docs.</p>
      <${Formulario} modelo=${modelo} v=${v} set=${set} />
      <div class="vs-acoes"><button disabled=${!!ocupado} onClick=${() => gerar('word')} title="Baixa o documento em Word (.docx) para editar">${ocupado === 'word' ? 'Gerando…' : html`<${IconeBaixar} />Baixar em Word (editável)`}</button>
        <button class="primary" disabled=${!!ocupado} onClick=${() => gerar('pdf')}>${ocupado === 'pdf' ? 'Gerando…' : html`<${IconeBaixar} />${docId ? 'Gerar PDF de novo' : 'Gerar PDF'}`}</button></div>
    </div>
    <${Previa} cabecalho=${modelo.cabecalho} blocos=${blocos} />
  </div>`;
}

/* Novo modelo a partir de um arquivo (ou edição de um modelo enviado antes). */
const AJUDA = `Como funciona o texto do modelo: cada parágrafo fica separado por uma linha em branco. {{Nome do campo}} é o que será preenchido
(os campos com o mesmo nome de "Meus dados", como {{Nome completo}}, {{CPF}} e {{Cargo}}, vêm sozinhos). Tipos: {{Início:data}}, {{Horário:hora}},
{{Dias:numero}} e {{Dias:extenso}} (o número por extenso). {{hoje}} é a data do documento. # TÍTULO, ## TÍTULO CENTRALIZADO, >> texto à direita,
[assinatura: Chefia Imediata], [tabela: Data | Horário | Motivo] e [nota: texto pequeno].`;
function ParagrafosDeTexto(t) { return String(t || '').split('\n').map((texto) => ({ texto, alinhar: '' })); }

/* Campos que a pessoa pode escolher ao marcar um trecho do texto. */
const CAMPOS_MARCAR = [...CAMPOS_PERFIL.map(([, l]) => l), 'Data:data', 'Início:data', 'Término:data', 'Horário:hora', 'Dias:numero', 'Motivo'];

function ImportarModelo({ registro, dados, onFechar }) {
  const [f, set] = useState(() => (registro ? { nome: registro.nome, icone: iconeDoModelo(registro), descricao: registro.descricao, cabecalho: registro.cabecalho, texto: registro.texto, arquivo_nome: registro.arquivo_nome }
    : { nome: '', icone: 'texto', descricao: '', cabecalho: 'saude', texto: '', arquivo_nome: '' }));
  const [lendo, setLendo] = useState(''), [ocupado, setOcupado] = useState(false);
  const modelo = useMemo(() => { try { return modeloDeTexto({ id: 'previa', ...f }); } catch (e) { return null; } }, [f.texto, f.cabecalho, f.nome]);
  const [v, setV] = useState({});
  useEffect(() => { if (modelo) setV((x) => ({ ...valoresIniciais(modelo, dados || {}, hojeISO()), ...x })); }, [modelo]);
  const arquivo = async (e) => {
    const a = e.target.files?.[0]; if (!a) return;
    setLendo('Lendo ' + a.name + '…');
    try {
      const r = await lerArquivo(a);
      const ps = r.paragrafos || ParagrafosDeTexto(r.texto);
      const texto = textoDoModelo(ps, dados);
      if (!texto.trim()) throw new Error('Não achei texto neste arquivo. Salve como .docx, .odt ou PDF com texto e tente de novo.');
      const primeiro = (texto.match(/^#{1,2}\s+(.+)$/m) || [])[1];
      set({ ...f, texto, arquivo_nome: a.name, cabecalho: r.cabecalhoImagem === false && extensao(a.name) !== 'pdf' ? 'nenhum' : f.cabecalho,
        nome: f.nome || (primeiro ? primeiro.charAt(0) + primeiro.slice(1).toLowerCase() : a.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()).slice(0, 120) });
      const n = (texto.match(/\{\{[^}]+\}\}/g) || []).length;
      toast(n ? 'Arquivo lido. Achei ' + n + ' lugares para preencher. Confira os campos achados e o texto do modelo.' : 'Arquivo lido, mas não achei campos. Selecione no texto o que muda de pessoa para pessoa e use "Virar campo".');
    } catch (err) { toast(msgErro(err)); } finally { setLendo(''); e.target.value = ''; }
  };
  const salvar = async (e) => {
    e.preventDefault(); setOcupado(true);
    try {
      const reg = { nome: f.nome.trim(), icone: f.icone, descricao: f.descricao.trim().slice(0, 300), cabecalho: f.cabecalho, texto: f.texto.trim(), arquivo_nome: f.arquivo_nome || '' };
      await q(registro ? S.sb.from('rh_modelos').update(reg).eq('id', registro.id) : S.sb.from('rh_modelos').insert(reg));
      toast(registro ? 'Modelo salvo.' : 'Modelo incluído. Todos já podem usar.'); dispatchEvent(new Event('vs-mudou')); onFechar();
    } catch (err) { toast(/rh_modelos/.test(msgErro(err)) ? 'Falta rodar o arquivo supabase/rh-arquivos-areas.sql no SQL Editor do Supabase.' : msgErro(err)); } finally { setOcupado(false); }
  };
  const campos = modelo?.campos || [];
  // Virar campo: troca o trecho selecionado no texto do modelo por {{Campo}}.
  const caixa = useRef(null);
  const [marca, setMarca] = useState('Nome completo'), [outro, setOutro] = useState('');
  const virarCampo = () => {
    const el = caixa.current; if (!el) return;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    const nome = (marca === 'outro' ? outro.trim().replace(/[{}:]/g, '') : marca);
    if (!nome) { toast('Escreva o nome do campo.'); return; }
    if (a === b) { toast('Primeiro selecione no texto do modelo o trecho que muda de pessoa para pessoa (por exemplo, o nome ou o CPF de alguém).'); return; }
    const sel = f.texto.slice(a, b), lim = sel.match(/^(\s*)[\s\S]*?(\s*)$/);
    const novo = f.texto.slice(0, a) + lim[1] + '{{' + nome + '}}' + lim[2] + f.texto.slice(b);
    set({ ...f, texto: novo });
    requestAnimationFrame(() => { el.focus(); const p = a + lim[1].length + nome.length + 4; el.setSelectionRange(p, p); });
  };
  return html`<${Janela} larga titulo=${registro ? 'Editar modelo' : 'Novo modelo de documento'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Arquivo do modelo (Word .docx, LibreOffice .odt, .doc, PDF ou texto)" dica="O app lê o arquivo e acha sozinho o que muda de pessoa para pessoa: linhas em branco (____), rótulos como CPF: e Cargo:, e também nome, CPF, RG, datas, cargo, telefone e endereço já escritos de alguém (pode enviar um documento preenchido). Confira e corrija abaixo.">
        <input type="file" accept=".docx,.odt,.doc,.pdf,.txt,.rtf" onChange=${arquivo} /><//>
      ${lendo ? html`<p class="muted">${lendo}</p>` : ''}
      <div class="vs-2c">
        <${Campo} rotulo="Nome do documento"><input required minlength="2" maxlength="120" value=${f.nome} onInput=${(e) => set({ ...f, nome: e.target.value })} /><//>
        <${Campo} rotulo="Cabeçalho do PDF"><select value=${f.cabecalho} onChange=${(e) => set({ ...f, cabecalho: e.target.value })}>
          ${Object.entries(CABECALHOS).map(([k, t]) => html`<option value=${k} selected=${f.cabecalho === k}>${t}</option>`)}</select><//>
        <div class="vs-campo"><span>Desenho</span><div class="vs-escolha vs-rh-icones" role="radiogroup" aria-label="Desenho do documento">${DE_DOCUMENTO.map(([k, nome]) => html`<button type="button" role="radio" aria-checked=${f.icone === k} title=${nome} aria-label=${nome} class=${f.icone === k ? 'ativo' : ''} onClick=${() => set({ ...f, icone: k })}><${Icone} n=${k} so tam=${20} /></button>`)}</div></div>
        <${Campo} rotulo="Descrição curta (opcional)"><input maxlength="300" value=${f.descricao} onInput=${(e) => set({ ...f, descricao: e.target.value })} /><//>
      </div>
      ${campos.length ? html`<div class="vs-campo"><span>Campos achados (${campos.length})</span><div class="vs-rh-chips">
        ${campos.map((c) => html`<span class=${'vs-rh-chip' + (c.perfil ? ' perfil' : '')} title=${c.perfil ? 'Vem sozinho dos dados de cada pessoa (Meu perfil)' : 'A pessoa preenche na hora'}>${c.perfil ? html`<${Icone} n="pessoa" />` : ''}${c.rotulo}${c.tipo && c.tipo !== 'linhas' ? ' · ' + c.tipo : ''}</span>`)}
      </div></div>` : ''}
      <div class="vs-grade vs-rh-imp">
        <${Campo} rotulo="Texto do modelo" dica=${AJUDA}><textarea ref=${caixa} rows="22" required value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })} class="vs-rh-texto"></textarea>
          <div class="vs-rh-marcar" title="Selecione no texto acima o trecho que muda de pessoa para pessoa, escolha o campo e clique em Virar campo">
            <span class="muted">Faltou algum? Selecione o trecho no texto e</span>
            <select value=${marca} onChange=${(e) => setMarca(e.target.value)} aria-label="Campo">
              ${CAMPOS_MARCAR.map((c) => html`<option value=${c} selected=${marca === c}>${c.split(':')[0]}</option>`)}<option value="outro" selected=${marca === 'outro'}>Outro…</option></select>
            ${marca === 'outro' ? html`<input placeholder="Nome do campo" value=${outro} onInput=${(e) => setOutro(e.target.value)} maxlength="40" style="width:150px" />` : ''}
            <button type="button" onMouseDown=${(e) => e.preventDefault()} onClick=${virarCampo}>Virar campo</button>
          </div><//>
        <div>${modelo ? html`<${Formulario} modelo=${modelo} v=${v} set=${setV} /><${Previa} cabecalho=${f.cabecalho} blocos=${modelo.montar(v)} />` : ''}</div>
      </div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${ocupado || !f.texto.trim()}>${ocupado ? 'Salvando…' : 'Salvar modelo'}</button></div>
    </form>
  <//>`;
}

/* Mudar os textos de um dos modelos originais. As contas (dias, datas, tabelas) continuam as do app; só o texto muda. */
const NOME_BLOCO = { esq: 'Destinatário ou lista', titulo: 'Título', p: 'Parágrafo', direita: 'Linha à direita', opcoes: 'Opções para marcar', nota: 'Nota no rodapé', assinatura: 'Assinatura', tabela: 'Títulos das colunas, separados por |' };
function EditarOriginal({ modelo, mudado, dados, onFechar }) {
  const base = MODELOS.find((m) => m.id === modelo.id), blocos = base.blocos.filter((b) => b.i), comPadrao = camposComPadrao(base);
  const [f, set] = useState(() => ({ nome: modelo.nome, descricao: modelo.descricao, textos: { ...Object.fromEntries(blocos.map((b) => [b.i, b.texto])), ...(mudado?.textos || {}) },
    padroes: { ...Object.fromEntries(comPadrao.map((c) => [c.k, c.padrao])), ...(mudado?.padroes || {}) } }));
  const [ocupado, setOcupado] = useState(false);
  const problemas = Object.fromEntries(blocos.map((b) => [b.i, problemaNoTexto(base, b, f.textos[b.i])])), ruim = Object.values(problemas).some(Boolean);
  // Guarda só o que ficou diferente do original.
  const difere = (o, de) => Object.fromEntries(Object.entries(o).filter(([k, x]) => x !== de(k)));
  const reg = { ...(f.nome.trim() !== base.nome ? { nome: f.nome.trim() } : {}), ...(f.descricao.trim() !== base.descricao ? { descricao: f.descricao.trim() } : {}),
    textos: difere(f.textos, (k) => blocos.find((b) => b.i === k)?.texto), padroes: difere(f.padroes, (k) => comPadrao.find((c) => c.k === k)?.padrao) };
  const previa = ajustarModelo(base, reg);
  const gravar = async (v, ok) => { setOcupado(true); try { await tentar(() => gravarParte('rh_modelos_ajustes', base.id, v), ok); onFechar(); } catch (e) { /* o aviso já apareceu */ } finally { setOcupado(false); } };
  const voltar = async () => { if (await confirmar(`Voltar "${base.nome}" ao texto original do app?`, { ok: 'Voltar ao original' })) gravar(null, 'O documento voltou ao texto original.'); };
  return html`<${Janela} larga titulo=${'Editar: ' + modelo.nome} onFechar=${onFechar}><form class="vs-form" onSubmit=${(e) => { e.preventDefault(); if (!ruim) gravar(reg, 'Textos salvos. Valem para todos nos próximos documentos.'); }}>
    <p class="note">Mude o texto à vontade e veja o resultado ao lado. O que está entre chaves, como {{Cargo}}, é preenchido pelo app: pode mudar de lugar ou tirar, mas não mude o nome. Dois asteriscos de cada lado deixam em **negrito**. Texto apagado sai do documento.</p>
    <div class="vs-grade vs-rh-imp"><div class="vs-form">
      <${Campo} rotulo="Nome do documento"><input required minlength="2" maxlength="120" value=${f.nome} onInput=${(e) => set({ ...f, nome: e.target.value })} /><//>
      <${Campo} rotulo="Descrição curta"><input maxlength="300" value=${f.descricao} onInput=${(e) => set({ ...f, descricao: e.target.value })} /><//>
      ${comPadrao.map((c) => html`<${Campo} rotulo=${c.rotulo + ': o que já vem escrito'}><input maxlength="200" value=${f.padroes[c.k]} onInput=${(e) => set({ ...f, padroes: { ...f.padroes, [c.k]: e.target.value } })} /><//>`)}
      ${blocos.map((b) => html`<div class="vs-rh-bloco" key=${b.i}><${Campo} rotulo=${NOME_BLOCO[b.t]}><textarea rows=${Math.min(9, Math.max(b.t === 'esq' ? b.texto.split('\n').length : 1, Math.ceil(b.texto.length / 62)))} maxlength="5000"
        value=${f.textos[b.i]} onInput=${(e) => set({ ...f, textos: { ...f.textos, [b.i]: e.target.value } })}></textarea><//>
        ${problemas[b.i] ? html`<p class="red">${problemas[b.i]}</p>` : ''}</div>`)}
    </div><${Previa} cabecalho=${base.cabecalho} blocos=${previa.montar(valoresIniciais(previa, dados || {}, hojeISO()))} /></div>
    <div class="vs-acoes">${mudado ? html`<button type="button" class="esq" disabled=${ocupado} onClick=${voltar}>Voltar ao original</button>` : ''}
      <button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${ocupado || ruim}>${ocupado ? 'Salvando…' : 'Salvar textos'}</button></div>
  </form><//>`;
}

/* Histórico: documentos que a pessoa gerou. */
function MeusDocumentos({ modelos, onEditar }) {
  const { dados, erro, recarregar } = useLeitura(MEUS, ['rh_documentos']);
  const [filtro, setFiltro] = useState('');
  if (erro && !dados) return html`<${Falha} erro=${erro} tentar=${recarregar} />`;
  if (!dados) return html`<p class="vs-vazio">Carregando…</p>`;
  if (!dados.length) return html`<p class="vs-vazio">Nenhum documento gerado ainda. Os PDFs que você gerar ficam aqui.</p>`;
  const lista = dados.filter((d) => !filtro || d.modelo === filtro);
  const baixarWord = (d) => baixarDOCX({ nome: d.modelo_nome, cabecalho: d.cabecalho }, d.blocos, nomeArquivo({ nome: d.modelo_nome }, d.valores || {})).catch((e) => toast(msgErro(e)));
  const baixar = (d) => baixarPDF({ nome: d.modelo_nome, cabecalho: d.cabecalho }, d.blocos, nomeArquivo({ nome: d.modelo_nome }, d.valores || {})).catch((e) => toast(msgErro(e)));
  const apagar = async (d) => { if (await confirmar(`Excluir "${d.modelo_nome}" de ${quandoBR(d.criado_em)} do seu histórico?`, { ok: 'Excluir', danger: true })) await tentar(() => q(S.sb.from('rh_documentos').delete().eq('id', d.id)), 'Documento excluído.').catch(() => {}); };
  const resumo = (d) => { const x = d.valores || {}; return [x.c_inicio || x.inicio || x.dia, x.dias ? x.dias + ' dias' : '', x.motivo || x.c_motivo].filter(Boolean).map(String).join(' · '); };
  const usados = [...new Set(dados.map((d) => d.modelo))];
  return html`<div>
    ${usados.length > 1 ? html`<div class="vs-botoes-eq" style="margin-bottom:10px"><button type="button" class=${!filtro ? 'ativo' : ''} onClick=${() => setFiltro('')}>Todos (${dados.length})</button>
      ${usados.map((m) => html`<button type="button" class=${filtro === m ? 'ativo' : ''} onClick=${() => setFiltro(m)}>${dados.find((d) => d.modelo === m).modelo_nome}</button>`)}</div>` : ''}
    <${Ordem} itens=${lista} por=${[(d) => d.modelo_nome, resumo, (d) => d.criado_em, null]}>${(ord, clicar) => html`<table class="vs-tab vs-rh-hist"><thead onClick=${clicar}><tr><th>Documento</th><th>Detalhes</th><th>Gerado</th><th></th></tr></thead>
    <tbody>${ord.map((d) => { const m = modelos.find((x) => String(x.id) === d.modelo);
      return html`<tr ...${m ? linhaQueAbre(() => onEditar(m, d), 'Abrir o documento') : {}}><td><b><${Icone} n=${iconeDoModelo(m)} />${d.modelo_nome}</b></td><td class="muted">${resumo(d) || '—'}</td>
        <td>${quandoBR(d.criado_em)}${d.atualizado_em && d.atualizado_em.slice(0, 16) !== d.criado_em.slice(0, 16) ? html`<br /><small class="muted">mudado ${quandoBR(d.atualizado_em)}</small>` : ''}</td>
        <td class="acoes"><button onClick=${() => baixar(d)} title="Baixar o PDF"><${IconeBaixar} />PDF</button>
          <button onClick=${() => baixarWord(d)} title="Baixar em Word (.docx), para editar"><${IconeBaixar} />Word</button>
          <button disabled=${!m} title=${m ? 'Abrir para mudar e gerar de novo' : 'O modelo deste documento foi apagado'} onClick=${() => onEditar(m, d)}><${Icone} n="editar" />Editar</button>
          <button class="danger-btn" onClick=${() => apagar(d)}>Excluir</button></td></tr>`; })}</tbody></table>`}<//>
  </div>`;
}

export function DocumentosRH() {
  const { dados, erro, recarregar } = useMeusDados();
  const { modelos, extras, mudados } = useModelos();
  const [aberto, setAberto] = useState(null), [importar, setImportar] = useState(null), [original, setOriginal] = useState(null);
  if (!dados) return html`<div class="panel">${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : html`<p class="vs-vazio">Carregando…</p>`}</div>`;
  if (aberto) return html`<${Documento} key=${aberto.salvo?.id || aberto.modelo.id} modelo=${aberto.modelo} salvo=${aberto.salvo} dados=${dados} onVoltar=${() => setAberto(null)} onDadosMudaram=${recarregar} />`;
  const faltam = CAMPOS_PERFIL.filter(([k]) => !dados[k]).length;
  const apagarModelo = async (m) => { if (await confirmar(`Apagar o modelo "${m.nome}"? Os documentos já gerados continuam em Meus documentos de cada pessoa.`, { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('rh_modelos').delete().eq('id', m.id)), 'Modelo apagado.').catch(() => {}); };
  return html`<div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Documentos</h2><p class="note">Escolha o documento. O app preenche com os seus dados e gera o PDF com o cabeçalho oficial, pronto para assinar.</p></div>
        ${veTudo() ? html`<button class="primary" onClick=${() => setImportar({})}>+ Novo modelo a partir de arquivo</button>` : ''}</div>
      <div class="vs-rh-lista">${modelos.map((m) => html`<div class="vs-rh-card-caixa">
        <button type="button" class="vs-rh-card" onClick=${() => setAberto({ modelo: m })}>
          <span class="vs-rh-ic"><${Icone} n=${iconeDoModelo(m)} so /></span><b>${m.nome}</b><small class="muted">${m.descricao || (m.personalizado ? 'Modelo enviado pela equipe.' : '')}</small></button>
        ${m.personalizado && veTudo() ? html`<div class="vs-rh-card-acoes"><button type="button" class="link-btn" onClick=${() => setImportar({ registro: m.registro })}>Editar</button>
          <button type="button" class="link-btn danger-btn" onClick=${() => apagarModelo(m)}>Apagar</button></div>`
          : veTudo() ? html`<div class="vs-rh-card-acoes"><button type="button" class="link-btn" onClick=${() => setOriginal(m)}>Editar${m.ajustado ? ' (mudado)' : ''}</button></div>` : ''}
      </div>`)}</div>
      ${extras.length ? '' : veTudo() ? html`<p class="note">Para incluir outro documento que hoje é feito no Word, clique em "+ Novo modelo a partir de arquivo" e escolha o arquivo.</p>` : ''}
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus documentos</h2><p class="note"><${Icone} n="cadeado" />Só você vê. Baixe de novo, edite ou exclua os documentos que já gerou.</p></div></div>
      <${MeusDocumentos} modelos=${modelos} onEditar=${(m, d) => setAberto({ modelo: m, salvo: d })} />
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus dados para documentos</h2>
        <p class="note"><${Icone} n="cadeado" />Só você vê estes dados. ${faltam ? qtd(faltam, 'campo em branco.', 'campos em branco.') : 'Tudo preenchido.'} O que você escrever num documento também fica guardado no seu perfil.</p></div>
        <a class="vs-btn" href="#/perfil">Preencher no Meu perfil</a></div>
    </div>
    ${original ? html`<${EditarOriginal} modelo=${original} mudado=${mudados[original.id]} dados=${dados} onFechar=${() => setOriginal(null)} />` : ''}
    ${importar ? html`<${ImportarModelo} registro=${importar.registro} dados=${dados} onFechar=${() => setImportar(null)} />` : ''}
  </div>`;
}
