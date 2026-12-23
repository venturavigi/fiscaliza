/* Aba Transparência: "Buscar no portal". O guia das consultas que o portal não deixa buscar sozinho (link de cada uma e o passo a passo), o envio da planilha e a tabela com gráfico
   de cada uma. Leitura e guia em consultas-regras.js; banco em supabase/transparencia-consultas.sql. */
import { html, useState, useEffect, useMemo, S, q, tentar, confirmar, toast, msgErro, quandoBR, dataBR, hojeISO, Janela, Campo, comProgresso } from './base.js?v=9';
import { reais, curto, nomeIgual } from './transparencia-regras.js?v=3';
import { PORTAL, GUIA, consulta, lerConsulta, sugerirGrafico, agrupar, reconhecer, filtroDoArquivo } from './consultas-regras.js?v=6';
import { conferirDocumentos, envioRepetido, repetidas } from './diario-transp-regras.js?v=4';
import { doDiario } from './transparencia-diario.js?v=6';
import { contasDoMunicipio } from './transparencia-contas.js?v=8';
import { linhasDaTabela } from './transparencia-contratos.js?v=7';
import { n, administrador, marcaDe, Quadro, Cartoes, Barras, baixarExcel } from './transparencia-pecas.js?v=5';
import { IconeBaixar } from './icone-baixar.js?v=1';
import { gravarTabela, chaveTabela } from './transparencia-gravar.js?v=2';

const TODAS = 'TODAS AS ENTIDADES', ENTIDADES = ['MUNICIPIO DE INDAIAL', 'FUNDO MUNICIPAL DE SAUDE'];
const mostrar = (v, tipo) => (v == null ? '-' : tipo === 'dinheiro' ? reais(v) : tipo === 'data' ? dataBR(v) : tipo === 'numero' ? n(v) : v);

const nomeTabela = (t) => `${consulta(t.consulta)?.nome || t.consulta}, ${t.entidade}, ${t.ano}`;
/* A planilha lida, antes de salvar. O app reconhece de qual consulta ela é; se não for a que a pessoa clicou, ou na dúvida, pergunta. brutas: as linhas do arquivo; clicado: a consulta do botão, ou nada. */
export function ConferirConsulta({ arquivo, brutas, clicado, vez, tabelas, onFechar }) {
  const [{ rec, filtro }] = useState(() => ({ rec: reconhecer(brutas, arquivo.name), filtro: filtroDoArquivo(brutas) })), errado = !!(clicado && rec.slug && rec.slug !== clicado), duvida = !rec.slug && (!clicado || (rec.opcoes.length > 0 && !rec.opcoes.includes(clicado)));
  const [slug, setSlug] = useState(errado || duvida ? '' : rec.slug || clicado), item = consulta(slug), [ano, setAno] = useState(String(filtro.ano || new Date().getFullYear())), [ent, setEnt] = useState(filtro.entidade), [ocupado, setOcupado] = useState(false), [marca, setMarca] = useState(null);
  const entidade = ent ?? '', sugerida = entidade || (item ? (/^(relacao-de|resumo)-funcionario/.test(slug) ? ENTIDADES[0] : TODAS) : ''); // o portal já abre em todas as entidades; só estas duas pedem uma
  const { r, erro } = useMemo(() => { try { return { r: lerConsulta(brutas) }; } catch (e) { return { erro: msgErro(e) }; } }, []);
  useEffect(() => { let vivo = true; setMarca(null); if (r) marcaDe([r.colunas, r.linhas]).then((m) => vivo && setMarca(m), () => vivo && setMarca('')); return () => { vivo = false; }; }, [r]);
  const guardadas = tabelas.map((t) => ({ ...t, chave: chaveTabela(t) })), { igual, outro, antes } = slug && marca ? envioRepetido({ chave: chaveTabela({ consulta: slug, entidade: sugerida, ano }), marca }, guardadas) : {}, serve = r && marca != null && slug && sugerida.trim() && Number(ano) >= 2000 && Number(ano) <= 2100 && !igual && !outro;
  const salvar = async () => {
    if (antes && r.linhas.length < antes.linhas && !(await confirmar(`Este arquivo tem menos linhas (${n(r.linhas.length)}) do que o guardado (${n(antes.linhas)}). Pode ter sido salvo com algum filtro. Trocar mesmo assim?`, { ok: 'Trocar' }))) return;
    setOcupado(true);
    try {
      await comProgresso(async () => {
        await gravarTabela({ consulta: slug, entidade: antes?.entidade || sugerida.trim(), ano, arquivo: arquivo.name, r, marca });
      }, 'Salvando a tabela…');
      toast(`Salva em "${item.nome}".`); dispatchEvent(new Event('vs-mudou')); onFechar();
    } catch (e) { toast(msgErro(e)); setOcupado(false); }
  };
  const opcao = (s, nota) => html`<label><input type="radio" name="vs-tr-qual" checked=${slug === s} onChange=${() => setSlug(s)} /> <span><b>${consulta(s).nome}</b> <small class="muted">${nota}</small></span></label>`;
  return html`<${Janela} titulo=${(vez ? `Arquivo ${vez}. ` : '') + (item ? 'Conferir: ' + item.nome : 'De qual consulta é este arquivo?')} larga onFechar=${onFechar}>
    ${errado || duvida ? html`<div class="vs-tr-qual"><p>${errado ? html`Você clicou em <b>${consulta(clicado).nome}</b>, mas este arquivo ${rec.certeza === 'certa' ? 'é' : 'parece ser'} de <b>${consulta(rec.slug).nome}</b>. Escolha onde guardar:` : 'O app não tem certeza de qual consulta do portal é este arquivo. Escolha onde guardar:'}</p>
        ${errado ? opcao(rec.slug, rec.certeza === 'certa' ? 'é o que está escrito no arquivo' : 'as colunas são desta consulta') : rec.opcoes.filter((s) => s !== clicado).slice(0, 3).map((s) => opcao(s, 'tem colunas parecidas'))}${clicado ? opcao(clicado, 'onde você clicou') : ''}
        <label class="outra">Outra: <select value=${slug} onChange=${(e) => setSlug(e.target.value)}><option value="">Escolha…</option>${GUIA.map((g) => { const l = g.itens.filter((x) => x.so !== 'link'); return l.length ? html`<optgroup label=${g.grupo}>${l.map((x) => html`<option value=${x.slug} selected=${x.slug === slug}>${x.nome}</option>`)}</optgroup>` : ''; })}</select></label></div>`
      : html`<p class="note">${rec.slug ? `✓ O app reconheceu este arquivo: ${item.nome}.` : `O app não reconheceu de qual consulta é este arquivo. Confira se é mesmo ${item.nome}.`}</p>`}
    ${erro ? html`<p class="red">${erro}</p>` : html`<p class="note">${arquivo.name}: ${n(r.linhas.length)} linha(s) e ${n(r.colunas.length)} coluna(s). CPF não é guardado. Veja se as primeiras linhas estão certas.</p>
    ${brutas.pdf ? html`<p class=${brutas.pdf.conferido ? 'green' : 'vs-emp-novo'}>${brutas.pdf.conferido ? '✓ O número de linhas é o mesmo que o portal escreveu no PDF.' : 'Este PDF não diz quantas linhas tem, então o app não consegue conferir se leu todas. Veja se as linhas abaixo estão certas; se não estiverem, envie em XLSX ou CSV.'}</p>` : ''}
    <div class="scroll"><table class="vs-tab vs-tr-dados"><thead><tr>${r.colunas.map((c) => html`<th class=${c.tipo === 'dinheiro' || c.tipo === 'numero' ? 'num' : ''}>${c.t}</th>`)}</tr></thead><tbody>${r.linhas.slice(0, 5).map((l) => html`<tr>${l.map((v, i) => html`<td class=${r.colunas[i].tipo === 'texto' ? '' : 'junto'}>${mostrar(v, r.colunas[i].tipo)}</td>`)}</tr>`)}</tbody></table></div>
    <div class="vs-linha"><${Campo} rotulo="Entidade escolhida no portal"><input list="vs-tr-entidades" value=${sugerida} maxlength="160" onInput=${(e) => setEnt(e.target.value)} /><datalist id="vs-tr-entidades">${[...new Set([TODAS, ...ENTIDADES, ...tabelas.map((t) => t.entidade)])].map((e) => html`<option value=${e} />`)}</datalist><//><${Campo} rotulo="Ano"><input inputmode="numeric" maxlength="4" value=${ano} onInput=${(e) => setAno(e.target.value.replace(/\D/g, ''))} /><//></div>
    ${igual ? html`<p class="vs-emp-novo"><b>Este arquivo já está guardado</b>, igual, desde ${quandoBR(igual.criado_em)}. Não precisa enviar de novo.</p>` : outro ? html`<p class="vs-emp-novo"><b>O mesmo conteúdo já está guardado</b> como "${nomeTabela(outro)}". Confira a consulta, a entidade e o ano. Se o guardado é que está errado, apague ele antes.</p>` : antes ? html`<p class="note">Entra no lugar do que foi enviado ${quandoBR(antes.criado_em)} (${n(antes.linhas)} linhas).</p>` : ''}`}
    <p class="vs-acoes"><button type="button" onClick=${onFechar}>${igual ? 'Fechar' : 'Cancelar'}</button>${igual || erro ? '' : html`<button type="button" class="primary" disabled=${ocupado || !serve} onClick=${salvar}>Salvar no banco</button>`}</p><//>`;
}

/* ---------- o que o app tem e o que falta ---------- */
const SITUACAO = { tem: ['baixo', 'Tem'], velho: ['medio', 'Atualizar'], falta: ['alto', 'Falta'] };
export function Documentos({ envios, tabelas, onEnviar }) {
  const [auto, setAuto] = useState({}), adm = administrador();
  useEffect(() => { let vivo = true; const por = (k) => [(v) => vivo && setAuto((a) => ({ ...a, [k]: v })), () => vivo && setAuto((a) => ({ ...a, [k]: false }))];
    doDiario().then(...por('diario')); contasDoMunicipio(hojeISO()).then(...por('contas')); return () => { vivo = false; }; }, [tabelas]);
  const d = conferirDocumentos({ envios, tabelas, hoje: hojeISO() }), Selo = ({ s, em }) => html`<span class=${'vs-risco ' + SITUACAO[s][0]} title=${em ? 'Enviado ' + quandoBR(em) : null}>${SITUACAO[s][1]}</span>`;
  const s = auto.diario ? auto.diario.situacao : null, semTexto = s?.tipos.reduce((x, t) => x + t.sem_texto, 0) || 0, espera = s?.tipos.reduce((x, t) => x + t.esperando, 0) || 0, r = auto.contas ? auto.contas.anos[0] : null;
  const linha = (nome, ok, texto) => html`<li><span class=${'vs-risco ' + (ok == null ? 'nada' : ok ? 'baixo' : 'medio')}>${ok == null ? 'Conferindo' : ok ? 'Em dia' : 'Incompleto'}</span><div><b>${nome}</b><p class="note">${texto}</p></div></li>`;
  const pendentes = d.velhos + d.faltam, pagamentos = d.arquivos.some((x) => x.categoria && x.situacao !== 'tem');
  return html`<${Quadro} num=${2404} largo titulo="Arquivos para enviar">
      <div class="vs-fato-medidor"><b>${n(d.tem)}</b> <span>de ${n(d.total)} em dia. ${pendentes ? `${pendentes === 1 ? 'Falta 1 arquivo' : `Faltam ${n(pendentes)} arquivos`}.` : 'Nada para enviar agora.'}</span><span class="trilho"><i style=${`width:${(d.tem / d.total) * 100}%`}></i></span></div>
      ${pendentes ? html`<ol class="vs-tr-passos"><li>Na linha que falta, clique em <b>Abrir no portal</b> e escolha exatamente o que está escrito nela.</li>
        <li>Clique em <b>Consultar</b> e <b>espere a tabela mudar</b>. Em pagamentos, deixe "Listar apenas a Pagar" desmarcado.</li>
        <li>Clique na <b>impressora</b>, embaixo da tabela, e salve. O app lê PDF, XLSX, XLS, CSV, ODS e Word; o melhor formato está em cada linha.</li>
        ${adm ? html`<li>Volte aqui e clique em <b>Enviar arquivo</b>. Pode enviar vários de uma vez.</li>` : html`<li>Entregue o arquivo ao Administrador, que é quem envia.</li>`}</ol>
      ${pagamentos ? html`<p class="vs-emp-novo">Os pagamentos são <b>4 arquivos diferentes, da mesma página do portal</b>. Para cada um, troque a entidade ou a categoria e clique em <b>Consultar</b> de novo antes da impressora. Sem isso, o portal gera o mesmo arquivo outra vez.</p>` : ''}` : ''}
      <ul class="vs-tr-docs">${d.arquivos.map((x) => html`<li><${Selo} s=${x.situacao} em=${x.em} /><div><b>${x.nome}</b>${x.em ? html` <small class="muted">enviado ${quandoBR(x.em)}</small>` : ''}<p class="note">${x.para}</p>${x.situacao === 'tem' ? '' : html`<p class="escolher">${x.escolher.map(([k, v]) => html`<span>${k}: <b>${v}</b></span>`)}<span>Melhor formato: <b>${x.formato}</b></span></p><span class="acoes"><a href=${PORTAL + x.slug} target="_blank" rel="noopener noreferrer">Abrir no portal</a>${adm ? html`<button type="button" class="link-btn" onClick=${() => onEnviar(x.categoria ? '' : x.slug, x)}>Enviar arquivo</button>` : ''}</span>`}</div></li>`)}</ul><//>
    <${Quadro} num=${2405} largo titulo="O app busca sozinho" nota="Não precisa enviar nada: contas do município, repasses da União e do Estado, emendas federais, Saúde, orçamento, pessoal, licitações, preços e a lista de contratos."><ul class="vs-tr-docs">
        ${linha('Contas do município (Tesouro Nacional)', auto.contas === undefined ? null : !!auto.contas, r ? `Até o ${r.bimestre}º bimestre de ${r.ano}, o relatório mais novo. ${auto.contas.anos.length} anos.` : auto.contas === false ? 'O site do Tesouro não respondeu agora.' : '')}
        ${linha('Diário Oficial dos Municípios', auto.diario === undefined ? null : !!s && s.dias >= 360 && !espera && !semTexto, s ? `${s.desde ? `De ${dataBR(s.desde)} a ${dataBR(s.ate)}, ${n(s.dias)} de 365 dias.` : 'Nenhum dia guardado ainda.'} ${s.tipos.map((t) => `${t.nome}: ${n(t.n)}`).join(', ')}.${espera ? ` ${n(espera)} ainda não lida(s).` : ''}${semTexto ? ` ${n(semTexto)} sem texto: o arquivo não abriu.` : ''}` : auto.diario === false ? 'Não deu para ler agora.' : '')}</ul><//>`;
}

/* Endereço de um documento do portal vira link. */
const celula = (v, tipo) => (typeof v === 'string' && /^https:\/\/\S+$/.test(v) ? html`<a href=${v} target="_blank" rel="noopener noreferrer">Abrir</a>` : mostrar(v, tipo));
/* Uma tabela guardada: somas, gráfico à escolha, busca, ordem e Excel. */
export function Tabela({ t, onFechar }) {
  const [linhas, setLinhas] = useState(null), [erro, setErro] = useState(''), [busca, setBusca] = useState(''), [ordem, setOrdem] = useState([-1, 1]), [limite, setLimite] = useState(50), [g, setG] = useState(null), cols = t.colunas;
  useEffect(() => { let vivo = true; linhasDaTabela(t.id).then((l) => { if (vivo) { setLinhas(l); setG(sugerirGrafico({ colunas: cols, linhas: l })); } }, (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [t.id]);
  const item = consulta(t.consulta), titulo = `${item?.nome || t.consulta}, ${t.ano}`;
  if (!linhas) return html`<${Janela} titulo=${titulo} larga onFechar=${onFechar}>${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`}<//>`;
  const termo = busca.trim().toLowerCase(), vistas = linhas.filter((l) => !termo || l.some((v, i) => String(mostrar(v, cols[i].tipo)).toLowerCase().includes(termo))), [k, sentido] = ordem;
  if (k >= 0) vistas.sort((a, b) => (a[k] == null) - (b[k] == null) || sentido * (typeof a[k] === 'number' && typeof b[k] === 'number' ? a[k] - b[k] : String(a[k]).localeCompare(String(b[k]), 'pt-BR', { numeric: true })));
  const dinheiros = cols.map((c, i) => [c, i]).filter(([c]) => c.tipo === 'dinheiro'), textos = cols.map((c, i) => [c, i]).filter(([c]) => c.tipo === 'texto');
  const excel = () => baixarExcel(`${t.consulta}-${t.ano}.xlsx`, [{ nome: 'Dados', colunas: cols.map((c) => ({ t: c.t, l: c.tipo === 'texto' ? 34 : 18 })), linhas: vistas.map((l) => l.map((v, i) => (v == null ? '' : mostrar(v, cols[i].tipo)))) }]).catch((e) => toast(msgErro(e)));
  return html`<${Janela} titulo=${titulo} larga onFechar=${onFechar}><p class="note">${t.entidade}. Enviado ${quandoBR(t.criado_em)}. ${item ? html`<a href=${item.link} target="_blank" rel="noopener noreferrer">Abrir no portal</a>` : ''}</p>
    <${Cartoes} itens=${[['Linhas', n(vistas.length), termo ? `de ${n(linhas.length)}` : 'na tabela'], ...dinheiros.slice(0, 3).map(([c, i]) => [c.t, reais(vistas.reduce((s, l) => s + (l[i] || 0), 0)), 'soma'])]} />
    ${g ? html`<${Quadro} largo titulo="Gráfico"><div class="vs-ruas-busca"><label class="vs-linha">Por <select value=${g.por} onChange=${(e) => setG({ ...g, por: Number(e.target.value) })}>${textos.map(([c, i]) => html`<option value=${i} selected=${i === g.por}>${c.t}</option>`)}</select></label>
      <label class="vs-linha">Mostrar <select value=${g.soma} onChange=${(e) => setG({ ...g, soma: Number(e.target.value) })}><option value="-1" selected=${g.soma < 0}>Quantidade</option>${dinheiros.map(([c, i]) => html`<option value=${i} selected=${i === g.soma}>${c.t}</option>`)}</select></label></div>
      <${Barras} itens=${agrupar(vistas, g.por, g.soma).map((x) => ({ nome: x.nome, v: x.v, rotulo: g.soma < 0 ? n(x.v) : curto(x.v), dica: `${g.soma < 0 ? '' : reais(x.v) + ', '}${n(x.n)} linha(s)`, ir: () => setBusca(x.nome) }))} /><//>` : ''}
    <div class="vs-ruas-busca"><input type="search" placeholder="Procurar na tabela" aria-label="Procurar na tabela" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(50); }} /><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <div class="scroll"><table class="vs-tab vs-tr-dados"><thead><tr>${cols.map((c, i) => html`<th class=${c.tipo === 'dinheiro' || c.tipo === 'numero' ? 'num' : ''} aria-sort=${i === k ? (sentido > 0 ? 'ascending' : 'descending') : null}><button type="button" onClick=${() => setOrdem([i, i === k ? -sentido : 1])}>${c.t}${i === k ? (sentido > 0 ? ' ↑' : ' ↓') : ''}</button></th>`)}</tr></thead>
      <tbody>${vistas.slice(0, limite).map((l) => html`<tr>${l.map((v, i) => html`<td class=${cols[i].tipo === 'dinheiro' || cols[i].tipo === 'numero' ? 'num' : cols[i].tipo === 'data' ? 'junto' : ''}>${celula(v, cols[i].tipo)}</td>`)}</tr>`)}</tbody></table></div>
    ${vistas.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 100)}>Mostrar mais (${n(vistas.length - limite)})</button></p>` : ''}<//>`;
}

/* Os servidores, com nome, dentro da parte "Pessoal". A tabela que foi guardada antes só com somas (coluna "Linhas") avisa que precisa ser buscada de novo. */
const DE_PESSOAL = ['relacao-de-funcionarios', 'despesas-com-diarias', 'agentes-publicos-terceirizados', 'despesas-com-pessoal', 'resumo-funcionario-por-regime'], COM_NOMES = DE_PESSOAL.slice(0, 3);
export const soSomas = (t) => COM_NOMES.includes(t.consulta) && t.colunas.some((c) => c.t === 'Linhas');
export function ServidoresDoPortal() {
  const [l, setL] = useState(null), [erro, setErro] = useState(''), [aberta, setAberta] = useState(null);
  useEffect(() => { let vivo = true; const f = () => q(S.sb.from('transp_tabelas').select('*').eq('publicado', true).in('consulta', DE_PESSOAL).order('ano', { ascending: false }).order('entidade')).then((x) => vivo && setL(x), (e) => vivo && setErro(msgErro(e))); f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); }; }, []);
  if (!l) return erro ? html`<p class="red">${erro}</p>` : '';
  const fora = repetidas(l), vale = l.filter((t) => !fora.has(t.id)).sort((a, b) => DE_PESSOAL.indexOf(a.consulta) - DE_PESSOAL.indexOf(b.consulta) || b.ano - a.ano), refazer = vale.some(soSomas);
  return html`<${Quadro} num=${2101} largo titulo="Servidores no portal" nota="Com os nomes, como o Portal da Transparência publica. CPF não é guardado. Só o Administrador vê.">
    ${refazer || !vale.length ? html`<p class="vs-emp-novo">${refazer ? 'Há listas guardadas do jeito antigo, só com somas e sem nomes.' : 'Nenhuma lista de servidores guardada.'} Em <b>Buscar no portal</b>, use o favorito e marque o grupo <b>Servidores</b>.</p>` : ''}
    <ul class="vs-tr-guia">${vale.map((t) => html`<li key=${t.id}><b>${consulta(t.consulta).nome}, ${t.ano}</b><p class="note">${soSomas(t) ? 'Só somas, sem nomes.' : consulta(t.consulta).para}</p><div class="enviada"><button type="button" onClick=${() => setAberta(t)}>Ver e procurar</button><small class="muted">${n(t.linhas)} linha(s), ${quandoBR(t.criado_em)}</small></div></li>`)}</ul><//>
    ${aberta ? html`<${Tabela} t=${aberta} onFechar=${() => setAberta(null)} />` : ''}`;
}

/* tabelas: as já enviadas. onEnviar(consulta) abre a escolha do arquivo. */
export function Guia({ tabelas, erro, onEnviar }) {
  const [aberta, setAberta] = useState(null), adm = administrador(), fora = repetidas(tabelas || []);
  const apagar = async (t) => { if (await confirmar(`Apagar do banco "${consulta(t.consulta)?.nome || t.consulta}, ${t.ano}, ${t.entidade}"?`, { ok: 'Apagar', danger: true })) tentar(() => q(S.sb.rpc('transp_tabela_apagar', { p_tabela: t.id })), 'Tabela apagada.').catch(() => {}); };
  return html`<${Quadro} num=${2406} largo titulo="Todas as consultas, uma por uma" nota="O favorito já faz isto sozinho. Use se ele não conseguir alguma.">
      <ol class="vs-tr-passos"><li>Clique em <b>Abrir no portal</b>, na consulta que você quer.</li><li>Escolha a entidade e o ano e clique em <b>Consultar</b>. Se aparecer a verificação, marque a caixa.</li><li>Clique no desenho da <b>impressora</b>, embaixo da tabela, e escolha o formato. <b>XLSX</b> ou <b>CSV</b> são os melhores; PDF, XLS, ODS e Word também servem.</li>${adm ? html`<li>Volte aqui e clique em <b>Enviar planilha</b>, na mesma consulta. O app confere de qual consulta é o arquivo e mostra as primeiras linhas antes de salvar.</li>` : html`<li>Entregue o arquivo ao Administrador, que é quem envia.</li>`}</ol>
      ${erro ? html`<p class="red">${erro}</p>` : ''}<//>
    <div class="vs-fatos-grade">${GUIA.map((g, i) => html`<${Quadro} num=${2410 + i} titulo=${g.grupo}><ul class="vs-tr-guia">${g.itens.map((x) => { const l = (tabelas || []).filter((t) => t.consulta === x.slug); return html`<li><b>${x.nome}</b><p class="note">${x.para}</p>
        <div class="acoes"><a href=${x.link} target="_blank" rel="noopener noreferrer">Abrir no portal</a>${adm && x.so !== 'link' && tabelas ? html`<button type="button" class="link-btn" onClick=${() => onEnviar(x.slug)}>Enviar planilha</button>` : ''}</div>
        ${l.map((t) => html`<div class="enviada"><button type="button" onClick=${() => setAberta(t)}>Ver ${t.ano}${l.some((y) => y.entidade !== t.entidade) ? ', ' + t.entidade : ''}</button><small class="muted">${n(t.linhas)} linha(s), ${quandoBR(t.criado_em)}${fora.has(t.id) ? '. Repetida: já está dentro de TODAS AS ENTIDADES e não entra nas contas. Pode apagar.' : soSomas(t) ? '. Só somas: busque de novo para ter os nomes.' : ''}</small>${adm ? html`<button type="button" class="link-btn" onClick=${() => apagar(t)}>Apagar</button>` : ''}</div>`)}</li>`; })}</ul><//>`)}</div>
    ${aberta ? html`<${Tabela} t=${aberta} onFechar=${() => setAberta(null)} />` : ''}`;
}
