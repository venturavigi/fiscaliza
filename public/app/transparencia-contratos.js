/* Aba Transparência: "Contratos". Do Diário Oficial dos Municípios, que a coleta do app já traz todo dia, e do PNCP. Nada é digitado nem enviado. */
import { html, useState, useEffect, S, q, dataBR, hojeISO, msgErro, toast, comProgresso, Janela } from './base.js?v=9';
import { reais, curto, mesCurto, nomeIgual } from './transparencia-regras.js?v=3';
import { lerPublicacoes, porEmpresa, contar, pedidosContratos, pedidosLicitacoes, lerContrato, lerLicitacao, vencendo } from './contratos-regras.js?v=3';
import { empresas, Ficha } from './empresas-dados.js?v=6';
import { juntarContratos, contratosDaPlanilha, repetidas } from './diario-transp-regras.js?v=4';
import { n, cnpjBR, Quadro, Cartoes, Barras, Colunas, linhaAbre, fonteLista, baixarExcel } from './transparencia-pecas.js?v=5';
import { IconeBaixar } from './icone-baixar.js?v=1';

let guardado = null;
addEventListener('vs-mudou', () => { guardado = null; });
export async function linhasDaTabela(id) { const tudo = []; for (let de = 0; ; de += 20) { const p = await q(S.sb.from('transp_tabela_partes').select('n,linhas').eq('tabela', id).order('n').range(de, de + 19)); for (const x of p) tudo.push(...x.linhas); if (p.length < 20) return tudo; } }
/* As publicações já lidas, com a planilha "Contratos e aditivos" do portal junto, quando foi enviada: o contrato que está nas duas conta uma vez. Fica na memória até algo mudar.
   A lista leva também `juntos`, `soPortal` e `repetidos`. */
export const publicacoesDoDiario = async () => lerPublicacoes(await q(S.sb.rpc('transp_contratos')));
export const contratosDoDiario = () => (guardado ||= (async () => {
  const pubs = await publicacoesDoDiario(); let portal = [];
  try { const ts = await q(S.sb.from('transp_tabelas').select('*').eq('consulta', 'contratos-e-seus-aditivos').eq('publicado', true)), fora = repetidas(ts); for (const t of ts.filter((x) => !fora.has(x.id))) portal.push(...contratosDaPlanilha({ ...t, linhas: await linhasDaTabela(t.id) })); } catch { portal = []; }
  const { lista, ...contas } = juntarContratos(pubs, portal); return Object.assign(lista, contas);
})().catch((e) => { guardado = null; throw e; }));

/* As publicações na janela "De onde vem". */
export const fontePublicacoes = (l) => fonteLista('Contratos do Diário Oficial e do portal', [{ t: 'Data', tipo: 'data' }, { t: 'Tipo', tipo: 'texto' }, { t: 'Número', tipo: 'texto' }, { t: 'Empresa', tipo: 'texto' }, { t: 'Secretaria', tipo: 'texto' }, { t: 'Objeto', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }, { t: 'Está em', tipo: 'texto' }], l.map((x) => [x.semData ? null : x.data, x.tipo, x.numero, x.empresa, x.secretaria, x.objeto || x.titulo, x.valor, x.portal ? 'Só no portal' : x.noPortal ? 'Diário e portal' : 'Diário']), { links: l.map((x) => x.original), nota: 'Extratos do Diário Oficial dos Municípios, juntos com a planilha do portal.' });
/* Pede ao PNCP direto e, se o navegador não puder, pelo repasse do próprio site (functions/pncp). */
let direto = true;
async function pncp(pedido) {
  const tudo = [];
  for (let pagina = 1; pagina <= 20; pagina++) {
    const caminho = `${pedido}&pagina=${pagina}`; let r;
    if (direto) try { r = await fetch('https://pncp.gov.br/api/consulta/v1/' + caminho); } catch { direto = false; }
    if (!r) r = await fetch('/pncp/' + caminho);
    if (r.status === 204) break;
    if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) throw new Error('O PNCP não respondeu.');
    const d = await r.json(); tudo.push(...(d.data || [])); if (pagina >= (d.totalPaginas || 1)) break;
  }
  return tudo;
}
let doPncp = null;
export const buscarPncp = () => (doPncp ||= (async () => {
  const hoje = hojeISO(), contratos = [], licitacoes = [];
  for (const p of pedidosContratos(hoje)) contratos.push(...(await pncp(p)).map(lerContrato));
  for (const p of pedidosLicitacoes(hoje)) licitacoes.push(...(await pncp(p)).map(lerLicitacao));
  return { contratos, licitacoes: licitacoes.filter((x) => x.encerra && x.encerra.slice(0, 10) >= hoje).sort((a, b) => (a.encerra < b.encerra ? -1 : 1)) };
})().catch((e) => { doPncp = null; throw e; }));

export function ListaPublicacoes({ itens, limite: inicial = 25, onAbrir }) {
  const [limite, setLimite] = useState(inicial); useEffect(() => setLimite(inicial), [itens]);
  if (!itens.length) return html`<p class="vs-vazio">Nada encontrado.</p>`;
  return html`<ul class="vs-tr-pubs">${itens.slice(0, limite).map((x) => html`<li key=${x.id}><div class="topo"><span class="vs-tr-tipo">${x.tipo}${x.numero ? ' ' + x.numero : ''}</span><small class="muted">${x.semData ? x.data.slice(0, 4) : dataBR(x.data)}${x.secretaria ? ' · ' + x.secretaria : ''}${x.portal ? ' · só no portal' : x.noPortal ? ' · Diário e portal' : ''}</small></div>
      ${x.empresa && !onAbrir ? (x.valor ? html`<b>${reais(x.valor)}</b>` : '') : x.empresa ? html`<button type="button" class="link-btn" onClick=${() => onAbrir({ nome: x.empresa, cnpj: x.cnpj, chave: x.cnpj || nomeIgual(x.empresa) })}>${x.empresa}</button> ${x.cnpj ? html`<small class="muted">${cnpjBR(x.cnpj)}</small>` : ''}${x.valor ? html` <b>${reais(x.valor)}</b>` : ''}` : ''}
      <p>${x.objeto || x.titulo}</p>${x.fim ? html`<small class="muted">Até ${dataBR(x.fim)}. </small>` : ''}${x.original ? html`<a href=${x.original} target="_blank" rel="noopener noreferrer">Abrir a publicação</a>` : ''}</li>`)}</ul>
    ${itens.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(itens.length - limite)})</button></p>` : ''}`;
}

/* Uma empresa: o que ela tem com a Prefeitura no Diário Oficial e nos pagamentos guardados, e a ficha da Receita, se for de Indaial. e: { nome, cnpj, chave }. */
export function EmpresaContratada({ e, onFechar }) {
  const [emp, setEmp] = useState(null), [ficha, setFicha] = useState(false), [pubs, setPubs] = useState([]), [d, setD] = useState(null), minha = (x) => (e.cnpj && x.cnpj ? x.cnpj === e.cnpj : nomeIgual(x.empresa) === nomeIgual(e.nome));
  useEffect(() => { let vivo = true, nada = () => {};
    contratosDoDiario().then((l) => vivo && setPubs(l.filter((x) => x.empresa && minha(x))), nada); q(S.sb.rpc('transp_credor', { p_chave: e.chave, p_nomes: [e.nome] })).then((x) => vivo && setD(x), nada);
    empresas().then((b) => { const r = e.cnpj ? b.lista.find((y) => y.id === e.cnpj) : b.lista.filter((y) => nomeIgual(y.razao) === nomeIgual(e.nome)).sort((a, c) => c.ativa - a.ativa)[0]; if (vivo) setEmp({ r, b }); }, nada); return () => { vivo = false; }; }, [e.chave]);
  if (ficha) return html`<${Ficha} r=${emp.r} codigos=${emp.b.base.codigos} risco=${emp.b.risco} onFechar=${() => setFicha(false)} />`;
  return html`<${Janela} titulo=${e.nome} larga onFechar=${onFechar}><p class="note">${e.cnpj ? 'CNPJ ' + cnpjBR(e.cnpj) + '. ' : ''}${emp?.r ? html`<button type="button" class="link-btn" onClick=${() => setFicha(true)}>Abrir a ficha da empresa</button>` : emp?.b.lista.length ? 'Não está na lista das empresas de Indaial.' : ''}</p>
    ${d && (d.n_abertos || d.n_pagos) ? html`<${Cartoes} itens=${[['A receber', reais(d.a_pagar), n(d.n_abertos) + ' conta(s)'], ['Já vencido', reais(d.atrasado), '', Number(d.atrasado) > 0 ? 'red' : ''], ['Já recebeu', reais(d.pago), n(d.n_pagos) + ' pagamento(s) guardado(s)']]} />` : ''}
    <h4>No Diário Oficial</h4><${ListaPublicacoes} itens=${pubs} /><//>`;
}

/* O que só o PNCP tem: o valor e quando o contrato acaba, e as licitações que ainda recebem proposta. */
export function DoPncp({ onAbrir, licitacoes, jaTem }) {
  const [st, setSt] = useState(null), [falhou, setFalhou] = useState(false), [vez, setVez] = useState(0), [limite, setLimite] = useState(15);
  useEffect(() => { let vivo = true; setFalhou(false); comProgresso(buscarPncp(), 'Buscando contratos no PNCP…').then((x) => vivo && setSt(x), () => vivo && setFalhou(true)); return () => { vivo = false; }; }, [vez]);
  if (falhou) return html`<${Quadro} num=${licitacoes ? 1702 : 1602} largo titulo=${licitacoes ? 'No PNCP' : 'Valor e vencimento dos contratos'}><p class="note">O PNCP (Portal Nacional de Contratações Públicas) não respondeu agora. As publicações abaixo não dependem dele.</p>
    <p class="vs-linha"><button type="button" onClick=${() => setVez(vez + 1)}>Tentar de novo</button> <a href="https://pncp.gov.br/app/contratos?q=indaial" target="_blank" rel="noopener noreferrer">Abrir o PNCP</a></p><//>`;
  if (!st) return html`<${Quadro} num=${licitacoes ? 1702 : 1602} largo titulo=${licitacoes ? 'No PNCP' : 'Valor e vencimento dos contratos'}><p class="vs-vazio">Buscando no PNCP…</p><//>`;
  if (licitacoes) { const l = st.licitacoes.filter((x) => !jaTem(x)); return l.length ? html`<${Quadro} num=${1702} largo titulo="Abertas só no PNCP" nota="Recebem propostas e ainda não foram achadas no Diário Oficial."><ul class="vs-tr-pubs">${l.map((x) => html`<li key=${x.id}><div class="topo"><span class="vs-tr-tipo">${x.modalidade} ${x.numero}</span><small class="muted">propostas até ${dataBR(x.encerra.slice(0, 10))}, ${x.encerra.slice(11)}${x.valor ? ' · ' + reais(x.valor) : ''}</small></div><p>${x.objeto}</p><a href=${x.link} target="_blank" rel="noopener noreferrer">Abrir no PNCP</a></li>`)}</ul><//>` : null; }
  const { vigentes, faixas } = vencendo(st.contratos, hojeISO()), abre = (l) => ({ fontes: [fonteLista('PNCP', [{ t: 'Fim', tipo: 'data' }, { t: 'Empresa', tipo: 'texto' }, { t: 'Objeto', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }], l.map((x) => [x.fim, x.empresa, x.objeto, x.valor]), { links: l.map((x) => x.link), nota: 'Portal Nacional de Contratações Públicas.' })] }), LIM = [[-1, 30], [30, 60], [60, 90], [90, Infinity]], cores = ['#dc2626', '#ea580c', '#eab308', 'var(--s1)'];
  return html`${vigentes.length ? html`<div class="vs-fatos-grade"><${Quadro} num=${1602} titulo="Quando os contratos acabam" nota=${`${n(vigentes.length)} contratos em vigor no PNCP.`}><${Barras} itens=${faixas.map((f, i) => ({ nome: f.nome, v: f.n, cor: cores[i], rotulo: `${n(f.n)} (${curto(f.v)})`, ver: () => abre(vigentes.filter((x) => x.falta > LIM[i][0] && x.falta <= LIM[i][1])) }))} /><//>
      <${Quadro} num=${1603} titulo="Maiores contratos em vigor"><${Barras} itens=${[...vigentes].sort((a, b) => b.valor - a.valor).slice(0, 8).map((x) => ({ nome: x.empresa, v: x.valor, rotulo: curto(x.valor), dica: x.objeto, ver: { empresa: { nome: x.empresa, cnpj: x.cnpj, chave: x.cnpj || nomeIgual(x.empresa) }, ...abre([x]) } }))} /><//></div>
    <${Quadro} num=${1604} largo titulo="Contratos que acabam primeiro"><div class="scroll" style="max-height:none"><table class="vs-tab vs-tr-dados"><thead><tr><th>Acaba em</th><th>Faltam</th><th>Empresa</th><th>Objeto</th><th class="num">Valor</th></tr></thead><tbody>
      ${vigentes.slice(0, limite).map((x) => html`<tr key=${x.id} ...${linhaAbre({ titulo: x.empresa, valor: reais(x.valor), ...abre([x]) })}><td class="junto">${dataBR(x.fim)}</td><td class="junto">${n(x.falta)} dia(s)</td><td>${x.empresa}</td><td><a href=${x.link} target="_blank" rel="noopener noreferrer">${x.objeto.slice(0, 160)}</a></td><td class="num">${reais(x.valor)}</td></tr>`)}</tbody></table></div>
      ${vigentes.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(vigentes.length - limite)})</button></p>` : ''}<//>` : html`<${Quadro} num=${1602} largo titulo="Valor e vencimento dos contratos"><p class="vs-vazio">O PNCP não tem contratos em vigor da Prefeitura.</p><//>`}`;
}

export function Contratos({ onAbrir }) {
  let [l, setL] = useState(null); const [erro, setErro] = useState(''), [busca, setBusca] = useState(''), [tipo, setTipo] = useState(''), [sec, setSec] = useState('');
  useEffect(() => { let vivo = true; contratosDoDiario().then((x) => vivo && setL(x), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, []);
  if (!l) return erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`;
  const todos = l; l = todos.filter((x) => !x.licitacao); const firmados = l, ha30 = new Date(Date.parse(hojeISO()) - 30 * 864e5).toISOString().slice(0, 10), novos = l.filter((x) => x.data >= ha30), empresas = porEmpresa(firmados), chave = nomeIgual(busca), so = busca.replace(/\D/g, '');
  const vistos = l.filter((x) => (!tipo || x.tipo === tipo) && (!sec || x.secretaria === sec) && (!busca.trim() || nomeIgual(`${x.empresa} ${x.objeto} ${x.titulo}`).includes(chave) || (so.length > 2 && x.cnpj?.includes(so))));
  const pubs = l.filter((x) => !x.portal), meses = {}; for (const x of firmados) if (!x.semData) meses[x.data.slice(0, 7)] = (meses[x.data.slice(0, 7)] || 0) + 1;
  const abre = (f) => () => ({ fontes: [fontePublicacoes(l.filter(f))] });
  const excel = () => baixarExcel('contratos.xlsx', [{ nome: 'Publicações', colunas: [{ t: 'Data', l: 12 }, { t: 'Tipo', l: 20 }, { t: 'Número', l: 12 }, { t: 'Secretaria', l: 26 }, { t: 'Empresa', l: 40 }, { t: 'CNPJ', l: 20 }, { t: 'Valor', l: 18 }, { t: 'Objeto', l: 80 }], linhas: vistos.map((x) => [dataBR(x.data), x.tipo, x.numero, x.secretaria, x.empresa, cnpjBR(x.cnpj), x.valor ? reais(x.valor) : '', x.objeto || x.titulo]) }]).catch((e) => toast(msgErro(e)));
  return html`<p class="note">Buscado sozinho no Diário Oficial dos Municípios${pubs.length ? `, de ${dataBR(pubs.at(-1).data)} a ${dataBR(pubs[0].data)}` : ''}, e no PNCP.${todos.juntos || todos.soPortal ? ` A planilha do portal foi juntada: contratos que estão nas duas fontes e contam uma vez, ${n(todos.juntos)}; só no portal, ${n(todos.soPortal)}.` : ' O extrato do Diário quase nunca traz o valor; a planilha "Contratos e aditivos" do portal completa.'}${todos.repetidos ? ` Publicações repetidas ou corrigidas, que contam uma vez: ${n(todos.repetidos)}.` : ''}</p>
    <${Cartoes} num=${1601} itens=${[['Contratos', n(firmados.filter((x) => x.tipo === 'Contrato').length), 'no período', '', abre((x) => x.tipo === 'Contrato')], ['Registros de preços', n(firmados.filter((x) => x.tipo === 'Registro de preços').length), 'preço combinado para comprar depois', '', abre((x) => x.tipo === 'Registro de preços')], ['Aditivos e rescisões', n(firmados.filter((x) => /Aditivo|Rescis/.test(x.tipo)).length), 'mudanças em contratos e atas', '', abre((x) => /Aditivo|Rescis/.test(x.tipo))], ['Últimos 30 dias', n(novos.length), 'publicações', '', abre((x) => x.data >= ha30)]]} />
    <${DoPncp} onAbrir=${onAbrir} />
    <div class="vs-fatos-grade"><${Quadro} num=${1605} titulo="Empresas que mais aparecem" nota="Contratos, aditivos e registros de preços."><${Barras} itens=${empresas.slice(0, 10).map((x) => ({ nome: x.nome, v: x.n, rotulo: n(x.n), ver: { empresa: x, ...abre((y) => (x.cnpj && y.cnpj ? y.cnpj === x.cnpj : nomeIgual(y.empresa) === nomeIgual(x.nome)))() } }))} /><//>
      <${Quadro} num=${1606} titulo="Por secretaria"><${Barras} itens=${contar(firmados, (x) => x.secretaria).slice(0, 10).map((x) => ({ ...x, rotulo: n(x.v), ver: abre((y) => y.secretaria === x.nome) }))} /><//></div>
    ${Object.keys(meses).length > 1 ? html`<${Quadro} num=${1607} largo titulo="Contratos e registros por mês"><${Colunas} aria="Publicações por mês" cores=${['var(--s1)']} rotulo=${n} itens=${Object.keys(meses).sort().slice(-13).map((m) => ({ nome: m.slice(5) + '/' + m.slice(2, 4), v: [meses[m]], dica: `${mesCurto(m)}: ${n(meses[m])}`, ver: abre((x) => !x.semData && x.data.startsWith(m)) }))} /><//>` : ''}
    <${Quadro} num=${1608} largo titulo="Publicações"><div class="vs-ruas-busca"><input type="search" placeholder="Empresa, CNPJ ou assunto" aria-label="Procurar nas publicações" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
        <select aria-label="Tipo" value=${tipo} onChange=${(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>${contar(l, (x) => x.tipo).map((x) => html`<option value=${x.nome}>${x.nome}</option>`)}</select>
        <select aria-label="Secretaria" value=${sec} onChange=${(e) => setSec(e.target.value)}><option value="">Todas as secretarias</option>${contar(l, (x) => x.secretaria).map((x) => html`<option value=${x.nome} selected=${x.nome === sec}>${x.nome}</option>`)}</select>
        <button type="button" onClick=${excel}><${IconeBaixar} />Excel</button><small class="muted">${n(vistos.length)} publicação(ões)</small></div><${ListaPublicacoes} itens=${vistos} onAbrir=${onAbrir} /><//>`;
}
