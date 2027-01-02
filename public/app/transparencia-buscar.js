/* Aba Transparência, parte "Buscar no portal". Primeiro a busca com o favorito e o que já está guardado, ano por ano; o envio à mão fica fechado, no fim.
   Só o Administrador. A leitura dos arquivos está em transparencia-regras.js e consultas-regras.js; o favorito, em public/ipm/transparencia.js. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, toast, msgErro, quandoBR, dataBR, hojeISO, nomePessoa, Janela, Campo, comProgresso, qtd } from './base.js?v=8e0cd57f';
import { Ordem, useOrdem } from './ordenar.js?v=1ef02d99';
import { TIPOS, CATEGORIAS, nomeIgual, lerTabela, interpretar, reais } from './transparencia-regras.js?v=1bb4eb46';
import { n, mb, administrador, marcaDe, Quadro } from './transparencia-pecas.js?v=c24a20d0';
import { Guia, Documentos, ConferirConsulta, Tabela } from './transparencia-consultas.js?v=6f3bd5b0';
import { GUIA, reconhecer } from './consultas-regras.js?v=f61e8db6';
import { conferirDocumentos, linhaDoEnvio, envioRepetido } from './diario-transp-regras.js?v=77fa1da4';
import { guardadoPorAno } from './busca-regras.js?v=bdf55d3f';
import { gravarEnvio, chaveEnvio } from './transparencia-gravar.js?v=ddbac364';
import { ComoBuscar, DoFavorito } from './transparencia-favorito.js?v=3bcb573a';

const POR_LINHA = 300; // bytes por registro no banco: 281 medidos com um PDF real de 3.375 linhas, com folga

/* ---------- o que já está guardado ---------- */
function Resumo({ envios, tabelas }) {
  const { emDia, total, ultima } = guardadoPorAno({ envios, tabelas, hoje: hojeISO() });
  return html`<p class="vs-tr-resumo"><b>${n(emDia)} de ${n(total)}</b> consultas em dia neste ano. ${ultima ? `Última busca ${quandoBR(ultima)}.` : 'Nada foi buscado ainda.'}</p>`;
}
function Guardado({ envios, tabelas }) {
  const [aberta, setAberta] = useState(null), g = guardadoPorAno({ envios, tabelas, hoje: hojeISO() }), { ordenar, clicar } = useOrdem(), valor = (l, k) => (k ? (l.unica ? l.unica.c : l.anos[k - 1])?.em : l.nome), curta = (em) => dataBR(String(em).slice(0, 10)).slice(0, 5), so = GUIA.flatMap((x) => x.itens).filter((x) => x.so === 'link');
  const Celula = ({ c, nome, larga }) => { if (!c) return html`<span class="falta" title="Ainda não buscado">-</span>`; const texto = html`${larga ? `Lista única, ${n(c.linhas)} linhas, buscada em ${dataBR(String(c.em).slice(0, 10))}` : curta(c.em)}`, dica = `${nome}: ${n(c.linhas)} linhas, buscado ${quandoBR(c.em)}${c.velho ? '. Vale buscar de novo.' : ''}`, classe = 'guardado' + (c.velho ? ' velho' : '');
    return c.tabela ? html`<button type="button" class=${classe} title=${dica} onClick=${() => setAberta(c.tabela)}>${texto}</button>` : html`<span class=${classe} title=${dica}>${texto}</span>`; };
  return html`<${Quadro} num=${2401} largo titulo="O que já está no app" nota="A data em que cada consulta foi buscada. Em amarelo, vale buscar de novo. Clique para ver a tabela.">
    <div class="scroll" style="max-height:none"><table class="vs-tab vs-tr-anos"><thead onClick=${clicar(g.grupos.flatMap((x) => x.linhas), valor)}><tr><th>Consulta</th>${g.anos.map((a) => html`<th>${a}</th>`)}</tr></thead>
      ${g.grupos.map((x) => html`<tbody><tr class="grupo"><th colspan=${g.anos.length + 1} scope="rowgroup">${x.grupo}</th></tr>${ordenar(x.linhas, valor).map((l) => html`<tr key=${l.id}><td>${l.nome}</td>${l.unica ? html`<td colspan=${g.anos.length} class="unica"><${Celula} c=${l.unica.c} nome=${l.nome} larga /></td>` : l.anos.map((c, i) => html`<td><${Celula} c=${c} nome=${`${l.nome}, ${g.anos[i]}`} /></td>`)}</tr>`)}</tbody>`)}</table></div>
    <p class="note">Ficam só no site de cada uma: ${so.map((x, i) => html`${i ? ', ' : ''}<a href=${x.link} target="_blank" rel="noopener noreferrer">${x.nome}</a>`)}.</p><//>
    ${aberta ? html`<${Tabela} t=${aberta} onFechar=${() => setAberta(null)} />` : ''}`;
}

/* ---------- o envio à mão ---------- */
const nomeEnvio = (e) => `${TIPOS[e.tipo]}, ${e.entidade}, ${e.ano}${e.categoria ? ', ' + e.categoria : ''}`;
/* Os arquivos lidos, um por linha, antes de salvar. O PDF do portal já diz a entidade, o ano e a categoria; nos outros formatos a pessoa escolhe. */
/* A planilha não diz a entidade nem a categoria: o nome do arquivo ajuda a preencher ("Fornecimento de Bens saude"), e a pessoa confere. */
const palpite = (nome) => { const t = nomeIgual(nome.replace(/\.\w+$/, '')), k = [/\bBENS\b/, /LOCAC/, /SERVICO/, /\bOBRAS?\b/].findIndex((r) => r.test(t)); return { entidade: /SAUDE|\bFMS\b/.test(t) ? 'FUNDO MUNICIPAL DE SAUDE' : /MUNICIPIO|PREFEITURA/.test(t) ? 'MUNICIPIO DE INDAIAL' : '', categoria: CATEGORIAS[k] || '' }; };
/* tabelas: as outras consultas guardadas. esperado: a linha da lista em que a pessoa clicou, ou nada. */
function Conferir({ lidos, envios, tabelas, esperado, uso, onFechar }) {
  const [l, setL] = useState(() => lidos.map(({ arquivo, r, erro, marca }) => ({ arquivo, r, erro, marca, tipo: r?.tipo, entidade: r?.entidades.length === 1 ? r.entidades[0] : r && !r.entidades.length ? palpite(arquivo.name).entidade : '', ano: String(r?.anos[0] || new Date().getFullYear()), categoria: r?.categoria || palpite(arquivo.name).categoria, fixo: !!r?.conferido }))), [ocupado, setOcupado] = useState(false);
  const guardados = envios.map((e) => ({ ...e, chave: chaveEnvio(e) })), repetido = (x) => envioRepetido({ chave: chaveEnvio(x), marca: x.marca }, guardados), mudar = (i, o) => setL(l.map((x, k) => (k === i ? { ...x, ...o } : x))), bons = l.filter((x) => x.r);
  const hoje = hojeISO(), docs = conferirDocumentos({ envios, tabelas, hoje }).arquivos, linhaDe = (x) => linhaDoEnvio(docs, x, hoje), faltam = docs.filter((d) => d.situacao !== 'tem');
  const jaTem = (x, e) => { const d = linhaDe(x), quando = quandoBR(e.criado_em); return d && d.situacao !== 'tem' ? `Já está guardado, igual, desde ${quando}. Para atualizar "${d.nome}", faça a consulta de novo no portal e salve um PDF novo.`
    : `Já está guardado, igual, desde ${quando}. ${d ? `Ele é o de "${d.nome}", que está em dia.` : 'Não precisa enviar de novo.'}${faltam.length ? ` Ainda ${faltam.length > 1 ? 'faltam' : 'falta'}: ${faltam.map((f) => f.nome).join('; ')}.` : ''}`; };
  // Clicou numa linha e nenhum arquivo é dela: diz o que era esperado e o que veio.
  const trocado = esperado?.categoria && bons.length > 0 && !bons.some((x) => linhaDe(x)?.nome === esperado.nome) && bons.every((x) => x.fixo) && html`<p class="vs-emp-novo">Você clicou em <b>${esperado.nome}</b>, mas ${bons.length > 1 ? 'nenhum destes arquivos é dessa linha' : html`este arquivo é de <b>${linhaDe(bons[0])?.nome || nomeEnvio(bons[0])}</b>`}. Para o que falta, escolha no portal ${esperado.escolher.map(([k, v]) => `${k}: ${v}`).join(', ')}, clique em <b>Consultar</b>, espere a tabela mudar e só então clique na impressora.</p>`;
  const problema = (x, i) => (x.erro ? x.erro : x.r.entidades.length > 1 ? 'Mistura mais de uma entidade. Salve no portal um arquivo para cada.' : x.tipo === 'pagamento' && x.r.anos.length > 1 ? 'Mistura mais de um ano. Salve no portal um arquivo por ano.'
    : l.findIndex((y) => y.r && (chaveEnvio(y) === chaveEnvio(x) || y.marca === x.marca)) !== i ? 'Igual a outro arquivo desta lista.' : repetido(x).igual ? jaTem(x, repetido(x).igual)
    : repetido(x).outro ? `O mesmo conteúdo já está guardado como "${nomeEnvio(repetido(x).outro)}". Confira a entidade, o ano e a categoria.` : '');
  const falta = bons.some((x) => !x.entidade.trim() || !(Number(x.ano) >= 2013) || (x.tipo === 'ordem' && !x.categoria)), linhas = bons.reduce((s, x) => s + x.r.itens.length, 0), cabe = !uso || uso.bytes + linhas * POR_LINHA < uso.limite;
  const nomes = [...new Set([...envios.map((e) => e.entidade), 'MUNICIPIO DE INDAIAL'])], salvaveis = l.filter((x, i) => !problema(x, i));
  const salvar = async (ev) => {
    ev.preventDefault();
    const menores = salvaveis.map((x) => [x, envios.find((e) => chaveEnvio(e) === chaveEnvio(x))]).filter(([x, e]) => e && x.r.itens.length < e.linhas);
    if (menores.length && !(await confirmar('Há menos linhas do que o guardado em: ' + menores.map(([x, e]) => `${nomeEnvio(x)} (${n(x.r.itens.length)} em vez de ${n(e.linhas)})`).join('; ') + '. Isso acontece quando a consulta foi feita com "Listar apenas a Pagar" ou com outro filtro. Trocar mesmo assim?', { ok: 'Trocar' }))) return;
    setOcupado(true); let feitos = 0;
    try {
      await comProgresso(async ({ signal, texto } = {}) => {
        for (const x of salvaveis) {
          await gravarEnvio({ ...x, entidade: guardados.find((e) => e.chave === chaveEnvio(x))?.entidade || x.entidade, arquivo: x.arquivo.name }, (p) => { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Salvando ${feitos + 1} de ${salvaveis.length}: ${p}%`); }); feitos++;
        }
      }, 'Salvando os dados do portal…');
      toast(feitos === 1 ? 'Dados do portal salvos.' : feitos + ' arquivos do portal salvos.'); onFechar();
    } catch (e) { toast(msgErro(e) + (feitos ? ` ${qtd(feitos, 'arquivo já tinha sido salvo', 'arquivos já tinham sido salvos')}.` : '')); setOcupado(false); setL(l.filter((x) => !salvaveis.slice(0, feitos).includes(x))); }
    dispatchEvent(new Event('vs-mudou'));
  };
  return html`<${Janela} titulo="Conferir antes de salvar" larga onFechar=${onFechar}><form class="vs-form" onSubmit=${salvar}>${trocado || ''}
    ${l.map((x, i) => { const p = problema(x, i), antes = x.r && !repetido(x).igual && envios.find((e) => chaveEnvio(e) === chaveEnvio(x)), pagos = x.tipo === 'pagamento'; return html`<section class="vs-tr-lido" key=${x.arquivo.name + i}>
      ${!x.r ? html`<b>${x.arquivo.name}</b>` : html`<b>${TIPOS[x.tipo]}${x.fixo ? `: ${x.entidade}, ${x.ano}` : ''}${x.fixo && x.categoria ? html`<br />${x.categoria}` : ''}</b>
        ${x.fixo ? '' : html`<div class="vs-2c"><${Campo} rotulo="Entidade escolhida no portal"><input list="vs-tr-ent" required maxlength="160" value=${x.entidade} onInput=${(e) => mudar(i, { entidade: e.target.value })} /><//>
          <${Campo} rotulo="Ano escolhido no portal"><input type="number" required min="2013" max="2099" value=${x.ano} onInput=${(e) => mudar(i, { ano: e.target.value })} /><//></div>
          ${x.tipo === 'ordem' ? html`<${Campo} rotulo="Categoria escolhida no portal"><select required value=${x.categoria} onChange=${(e) => mudar(i, { categoria: e.target.value })}><option value="">Escolha…</option>${CATEGORIAS.map((c) => html`<option value=${c}>${c}</option>`)}</select><//>` : ''}`}
        <span>${n(x.r.itens.length)} linhas, <b>${reais(x.r.soma)}</b> ${pagos ? 'pagos' : 'a pagar'}. ${x.r.conferido ? html`<span class="green">✓ Bate com os totais do portal.</span>` : 'Confira se este total é o mesmo do portal.'}</span>
        <small class="muted">${x.arquivo.name}${x.r.ignoradas ? ` · ${qtd(x.r.ignoradas, 'linha sem credor ou valor ficou', 'linhas sem credor ou valor ficaram')} de fora` : ''}${x.r.semVencimento ? ` · ${n(x.r.semVencimento)} em aberto sem vencimento` : ''}${antes ? ` · entra no lugar do enviado ${quandoBR(antes.criado_em)} (${n(antes.linhas)} linhas)` : ''}</small>`}
      ${p ? html`<span class=${/^Já está/.test(p) ? 'green' : 'red'}>${p}${l.length > 1 && !/^Já está/.test(p) ? ' Este arquivo não será salvo.' : ''}</span>` : ''}</section>`; })}
    <datalist id="vs-tr-ent">${nomes.map((x) => html`<option value=${x} />`)}</datalist>
    ${salvaveis.length ? html`<p class="note">Vai ocupar cerca de ${mb(linhas * POR_LINHA)} no banco. CPF de pessoa física não é guardado.</p>` : ''}
    ${cabe ? '' : html`<p class="red">Não cabe no limite de ${mb(uso.limite)}. Apague um envio antigo antes.</p>`}
    <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button>${salvaveis.length ? html`<button class="primary" disabled=${ocupado || !cabe || falta}>${ocupado ? 'Salvando…' : salvaveis.length > 1 ? `Salvar os ${salvaveis.length} no banco` : 'Salvar no banco'}</button>` : ''}</div></form><//>`;
}

/* "Buscar no portal". Qualquer arquivo do portal entra por qualquer botão: o app olha o conteúdo e leva cada um para o lugar dele (pagamentos ou uma das outras consultas); na dúvida, pergunta. */
export function Arquivos({ envios, uso }) {
  const campo = useRef(null), clicado = useRef(''), linha = useRef(null), [lidos, setLidos] = useState(null), [fila, setFila] = useState([]), [sobre, setSobre] = useState(false), [tabelas, setTabelas] = useState(null), [erro, setErro] = useState(''), adm = administrador();
  useEffect(() => { let vivo = true; const f = () => q(S.sb.from('transp_tabelas').select('*').eq('publicado', true).order('ano', { ascending: false }).order('entidade')).then((l) => vivo && (setTabelas(l), setErro('')), (e) => vivo && (setTabelas([]), setErro(msgErro(e)))); f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); }; }, []);
  const escolher = (consulta, doc = null) => { clicado.current = consulta; linha.current = doc; campo.current.click(); };
  const abrir = async (fs, consulta = '') => {
    const l = [], outras = []; if (!fs.length) return;
    try {
      await comProgresso(async ({ signal, texto } = {}) => { for (const [i, f] of fs.entries()) { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Lendo ${i + 1} de ${fs.length}: ${f.name}…`);
        try {
          if (f.size > 60 * 1048576) throw new Error('Este arquivo passa de 60 MB.');
          const brutas = await lerTabela(f), pdf = !!brutas.meta; // meta: o PDF da Ordem Cronológica, conferido pelas somas dele
          const rec = pdf ? null : reconhecer(brutas, f.name); let r = null, falha = null;
          if (!rec || (rec.certeza !== 'certa' && rec.slug !== 'restos-a-pagar')) try { r = interpretar(brutas); } catch (e) { falha = e; }
          if (r && consulta && !pdf && rec.slug === consulta) r = null; // as colunas servem para as duas: vale onde a pessoa clicou
          if (r) l.push({ arquivo: f, r, marca: await marcaDe(r.itens) }); else if (pdf) throw falha; else outras.push({ arquivo: f, brutas, clicado: fs.length > 1 && rec.slug !== consulta && !rec.opcoes.includes(consulta) ? '' : consulta }); // vieram vários: a linha clicada só vale para o arquivo que combina com ela
        } catch (e) { l.push({ arquivo: f, erro: msgErro(e) }); } } }, 'Lendo os arquivos…');
      if (consulta && fs.length === 1 && l.some((x) => x.r)) toast('Este arquivo é de pagamentos, e não da consulta em que você clicou. Vai para "A receber" e "Pagamentos".');
      if (l.length) setLidos(l); setFila(outras.map((x, i) => ({ ...x, vez: outras.length > 1 ? `${i + 1} de ${outras.length}` : '' })));
    } catch (e) { toast(msgErro(e)); }
  };
  const apagar = async (e) => { if (await confirmar(`Apagar do banco "${nomeEnvio(e)}"? Para ter de novo, será preciso enviar o arquivo outra vez.`, { ok: 'Apagar', danger: true })) tentar(() => q(S.sb.rpc('transp_apagar', { p_envio: e.id })), 'Dados apagados.').catch(() => {}); };
  if (!tabelas) return html`<p class="vs-vazio">Carregando…</p>`;
  if (!adm) return html`<p class="vs-vazio">Só o Administrador busca os arquivos do portal.</p>`;
  const pc = uso ? Math.min(100, (uso.bytes / uso.limite) * 100) : 0;
  return html`${erro ? html`<p class="red">${erro}</p>` : ''}
    <input ref=${campo} type="file" multiple hidden accept=".pdf,.csv,.txt,.xlsx,.ods,.xls,.docx,.odt,.json,.html,.htm" onChange=${(e) => { const fs = [...e.target.files]; e.target.value = ''; abrir(fs, clicado.current); }} />
    <${ComoBuscar} jaUsou=${envios.length + tabelas.length > 0} resumo=${html`<${Resumo} envios=${envios} tabelas=${tabelas} />`} /><${DoFavorito} envios=${envios} tabelas=${tabelas} uso=${uso} />
    <${Guardado} envios=${envios} tabelas=${tabelas} />
    ${uso ? html`<${Quadro} num=${2402} largo titulo="Espaço usado"><div class="vs-fato-medidor"><b>${mb(uso.bytes)}</b> <span>de ${mb(uso.limite)}</span><span class="trilho"><i style=${`width:${pc}%${pc > 85 ? ';background:#dc2626' : ''}`}></i></span><small>${pc > 85 ? 'Está perto do limite. Ao chegar nele, o app não aceita mais arquivos até você apagar algum.' : 'Ao chegar no limite, o app avisa e não salva mais nada, sem apagar o que já está guardado.'}</small></div><//>` : ''}
    <details class="vs-tr-opcionais"><summary>Enviar arquivos à mão, sem o favorito</summary>
      <div class=${'vs-tr-solta' + (sobre ? ' sobre' : '')} onDragOver=${(e) => { e.preventDefault(); setSobre(true); }} onDragLeave=${() => setSobre(false)} onDrop=${(e) => { e.preventDefault(); setSobre(false); linha.current = null; abrir([...e.dataTransfer.files]); }}>
        <button type="button" onClick=${() => escolher('')}>Enviar arquivos do portal</button> <span class="muted">ou arraste para cá. Pode enviar vários de uma vez, em PDF, XLSX, XLS, CSV, ODS ou Word: o app reconhece cada um e põe no lugar certo.</span></div>
      <${Documentos} envios=${envios} tabelas=${tabelas} onEnviar=${escolher} />
      <${Quadro} num=${2403} largo titulo="Arquivos de pagamentos enviados">${!envios.length ? html`<p class="vs-vazio">Nenhum arquivo enviado.</p>` : html`<div class="scroll"><${Ordem} itens=${envios} por=${[(e) => TIPOS[e.tipo], (e) => e.entidade, (e) => Number(e.ano), (e) => e.categoria, (e) => Number(e.linhas), (e) => e.criado_em, null]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Tela do portal</th><th>Entidade</th><th>Ano</th><th>Categoria</th><th class="num">Linhas</th><th>Enviado</th><th></th></tr></thead><tbody>
        ${ord.map((e) => html`<tr key=${e.id}><td>${TIPOS[e.tipo]}</td><td>${e.entidade}</td><td>${e.ano}</td><td>${e.categoria || '-'}</td><td class="num">${n(e.linhas)}</td><td>${quandoBR(e.criado_em)}, por ${nomePessoa(e.criado_por)}</td><td><button type="button" class="link-btn" onClick=${() => apagar(e)}>Apagar</button></td></tr>`)}</tbody></table>`}<//></div>`}<//>
      <${Guia} tabelas=${tabelas} erro="" onEnviar=${escolher} /></details>
    ${lidos ? html`<${Conferir} lidos=${lidos} envios=${envios} tabelas=${tabelas} esperado=${linha.current} uso=${uso} onFechar=${() => setLidos(null)} />` : fila.length ? html`<${ConferirConsulta} key=${fila.length + fila[0].arquivo.name} ...${fila[0]} tabelas=${tabelas} onFechar=${() => setFila(fila.slice(1))} />` : ''}`;
}
