/* Aba Transparência: comparação entre os anos. As somas vêm prontas do banco (transp_agrupar), sem baixar as planilhas inteiras; as contas estão em anos-regras.js. */
import { html, useState, useEffect, S, q, dataBR, msgErro, toast } from './base.js?v=8e0cd57f';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { reais, curto, nomeIgual } from './transparencia-regras.js?v=1bb4eb46';
import { repetidas } from './diario-transp-regras.js?v=77fa1da4';
import { colunaDe, pareceEmpresa, cortarEm, juntarAnos, compararAnos, variacao, pctBR, contratosMexidos } from './anos-regras.js?v=75ad046a';
import { n, Quadro, Cartoes, Barras, Colunas, linhaAbre, fonteLista, baixarExcel } from './transparencia-pecas.js?v=c24a20d0';
import { contratosDoDiario } from './transparencia-contratos.js?v=a65b73cd';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { useBuscaAba } from './transparencia-filtro.js?v=1088c371';

/* As consultas guardadas, sem as cópias. → [{ id, consulta, entidade, ano, colunas, criado_em }] */
export async function tabelasDe(slugs) { const l = await q(S.sb.from('transp_tabelas').select('*').eq('publicado', true).in('consulta', slugs)), fora = repetidas(l); return l.filter((t) => !fora.has(t.id)).sort((a, b) => b.ano - a.ano); }
/* Carrega e guarda no estado: [valor, erro, tentar de novo]. Recarrega quando entra arquivo novo. */
export function useBusca(f, chave = '') {
  const [v, setV] = useState(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0);
  useEffect(() => { let vivo = true; const ir = () => f().then((x) => { if (vivo) { setV(x); setErro(''); } }, (e) => vivo && setErro(msgErro(e))); setV(null); setErro(''); ir(); addEventListener('vs-mudou', ir); return () => { vivo = false; removeEventListener('vs-mudou', ir); }; }, [chave, vez]);
  return [v, erro, () => setVez((x) => x + 1)];
}
/* As somas de uma tabela já guardada não mudam: cada envio novo tem outro id. */
const somas = new Map();
export function agrupar(t, por, somar, data = null, ate = null) {
  const k = [t.id, por, somar, data, ate].join('|');
  if (!somas.has(k)) somas.set(k, q(S.sb.rpc('transp_agrupar', { p_tabela: t.id, p_por: por, p_somar: somar, p_data: data, p_ate: ate })).then((l) => l || []).catch((e) => { somas.delete(k); throw e; }));
  return somas.get(k);
}
const Espera = ({ erro }) => (erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`);
const botaoEmpresa = (nome, onAbrir) => html`<button type="button" class="link-btn" onClick=${() => onAbrir({ nome, cnpj: null, chave: nomeIgual(nome) })}>${nome}</button>`;
const Mudou = ({ p }) => (p == null ? '' : html`<span class=${'vs-tr-mudou ' + (p > 0 ? 'sobe' : p < 0 ? 'desce' : '')}>${pctBR(p)}</span>`);

/* O que cada comparação lê: a consulta, a coluna do nome, a do valor e a da data. */
const FONTES = {
  empresas: { consulta: 'empenho-emitido', por: /^credor/, valor: /empenhado/, data: /^emissao|^data/ },
  despesas: { consulta: 'empenho-emitido', por: /^descricao despesa|^elemento/, valor: /empenhado/, data: /^emissao|^data/ },
  tributos: { consulta: 'tributos-arrecadados', por: /^descricao da conta/, valor: /valor arrecadado/, data: /^data/ },
};
async function porAnoDe(tabelas, fonte, ate) {
  const o = {};
  await Promise.all(tabelas.map(async (t) => { const [por, valor, data] = [fonte.por, fonte.valor, fonte.data].map((r) => colunaDe(t.colunas, r)); if (por < 0 || valor < 0) return; const l = await agrupar(t, [por], [valor], data < 0 ? null : data, ate); o[t.ano] = [...(o[t.ano] || []), ...l]; }));
  return o;
}
const ABAS = [['subiram', 'Cresceram'], ['cairam', 'Caíram'], ['novas', 'Novas'], ['todas', 'Todas']];

export function CompararAnos({ onAbrir }) {
  const [tabelas, erro] = useBusca(() => tabelasDe(['empenho-emitido', 'tributos-arrecadados'])), [ano, setAno] = useState(0), [contra, setContra] = useState(0), [dados, setDados] = useState(null), [falha, setFalha] = useState(''), [aba, setAba] = useState('subiram'), [so, setSo] = useState(true), [limite, setLimite] = useState(25), [busca, setBusca, casa] = useBuscaAba(() => setLimite(25));
  const emp = (tabelas || []).filter((t) => t.consulta === 'empenho-emitido'), trib = (tabelas || []).filter((t) => t.consulta === 'tributos-arrecadados'), anos = [...new Set(emp.map((t) => t.ano))].sort((a, b) => b - a), a1 = anos.includes(ano) ? ano : anos[0], a2 = anos.includes(contra) && contra !== a1 ? contra : anos.find((x) => x < a1) ?? anos.find((x) => x !== a1), ate = [cortarEm(emp, a1), a2 && cortarEm(emp, a2)].filter(Boolean).sort()[0] || null;
  useEffect(() => { if (!a1) return undefined; let vivo = true; setDados(null);
    Promise.all([porAnoDe(emp, FONTES.empresas, ate), porAnoDe(emp, FONTES.despesas, ate), porAnoDe(trib, FONTES.tributos, ate)]).then(([empresas, despesas, tributos]) => vivo && (setDados({ empresas, despesas, tributos }), setFalha('')), (e) => vivo && setFalha(msgErro(e))); return () => { vivo = false; }; }, [tabelas, ate, a1]);
  if (!tabelas || (a1 && !dados)) return html`<${Espera} erro=${erro || falha} />`;
  if (!a1) return html`<p class="vs-vazio">Nenhuma planilha de empenhos guardada. Em "Buscar no portal", busque "Empenhos emitidos" dos anos que quer comparar.</p>`;
  const todos = juntarAnos(dados.empresas), itens = so ? todos.filter((x) => pareceEmpresa(x.nome)) : todos, c = compararAnos(itens, a1, a2), geral = compararAnos(todos, a1, a2), desp = compararAnos(juntarAnos(dados.despesas), a1, a2), tr = compararAnos(juntarAnos(dados.tributos), a1, a2), temTrib = trib.some((t) => t.ano === a1) && trib.some((t) => t.ano === a2);
  const vistaAba = a2 ? aba : 'todas', textoDe = (x) => `${x.nome} ${anos.map((a) => (x.anos[a] ? reais(x.anos[a].v) : '')).join(' ')}`, lista = c[vistaAba].filter((x) => casa(textoDe(x))), crescente = [...anos].sort((a, b) => a - b), dia = ate ? `${ate.slice(3)}/${ate.slice(0, 2)}` : '';
  const excel = () => baixarExcel(`empresas-por-ano.xlsx`, [{ nome: 'Por ano', colunas: [{ t: 'Nome', l: 50 }, ...anos.map((a) => ({ t: String(a), l: 18 })), { t: `Diferença ${a1} e ${a2 || ''}`, l: 20 }, { t: 'Mudou', l: 10 }], linhas: lista.map((x) => [x.nome, ...anos.map((a) => reais(x.anos[a]?.v || 0)), a2 ? reais(x.dif) : '', pctBR(x.pct)]) }]).catch((e) => toast(msgErro(e)));
  const escolha = (v, f, aria, l) => html`<select aria-label=${aria} value=${v} onChange=${(e) => { f(Number(e.target.value)); setLimite(25); }}>${l.map((a) => html`<option value=${a} selected=${a === v}>${a}</option>`)}</select>`;
  const mudancas = (r) => [...r.subiram.slice(0, 6), ...r.cairam.slice(0, 4)];
  const abre = (k) => { const fonte = FONTES[k], corte = ate ? [{ r: fonte.data, ate }] : []; return (nome, anosDe = [a1, a2]) => ({ titulo: nome, fontes: anosDe.filter(Boolean).map((y) => ({ consulta: fonte.consulta, ano: y, somar: fonte.valor, filtros: [...(nome ? [{ r: fonte.por, nome: [nomeIgual(nome)] }] : []), ...corte] })) }); }, abreEmp = abre('empresas'), abreDesp = abre('despesas'), abreTrib = abre('tributos');
  const quadroMudou = (num, titulo, nota, r, ver) => html`<${Quadro} num=${num} titulo=${titulo} nota=${nota}><div class="scroll" style="max-height:none"><${Ordem} itens=${mudancas(r)} por=${[(x) => x.nome, (x) => x.antes, (x) => x.v, (x) => x.pct]}>${(ord, clicar) => html`<table class="vs-tab vs-tr-dados"><thead onClick=${clicar}><tr><th>Tipo</th><th class="num">${a2}</th><th class="num">${a1}</th><th class="num">Mudou</th></tr></thead><tbody>${ord.map((x) => html`<tr key=${x.chave} ...${linhaAbre({ ...ver(x.nome), valor: `${reais(x.v)} em ${a1}`, dica: `${reais(x.antes)} em ${a2}` })}><td>${x.nome}</td><td class="num" title=${reais(x.antes)}>${curto(x.antes)}</td><td class="num" title=${reais(x.v)}>${curto(x.v)}</td><td class="num"><${Mudou} p=${x.pct} /></td></tr>`)}</tbody></table>`}<//></div><//>`;
  const listaDe = (titulo, l) => ({ titulo, fontes: [fonteLista('Empenhos emitidos, somados por empresa', [{ t: 'Empresa', tipo: 'texto' }, ...(a2 ? [{ t: String(a2), tipo: 'dinheiro' }] : []), { t: String(a1), tipo: 'dinheiro' }], l.map((x) => [x.nome, ...(a2 ? [x.antes] : []), x.v]), { nota: 'Somado pelo app a partir do Portal da Transparência. Clique no nome da empresa, na tabela, para ver os empenhos.' })] });
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Comparar ${escolha(a1, setAno, 'Ano', anos)}</label>${a2 ? html`<label class="vs-linha">com ${escolha(a2, setContra, 'Comparar com', anos.filter((x) => x !== a1))}</label>` : ''}</div>
    <p class="note">Valores empenhados: o que a Prefeitura reservou para pagar.${dia ? ` Todos os anos contam só até ${dia}, para a comparação ser justa.` : ''}</p>
    ${a2 ? '' : html`<p class="vs-emp-novo">Só ${a1} está guardado. Para comparar, busque os anos anteriores em <b>Buscar no portal</b>.</p>`}
    <${Cartoes} num=${1301} itens=${[['Empenhado em ' + a1, curto(geral.total), a2 ? `${pctBR(variacao(geral.total, geral.totalAntes))} sobre ${a2}` : 'todos os credores', '', { ...abreEmp(''), titulo: 'Empenhado', valor: reais(geral.total) }], ['Empresas em ' + a1, n(c.todas.filter((x) => x.v > 0).length), so ? 'pelo nome, sem pessoas nem órgãos públicos' : 'todos os credores', '', listaDe('Empresas', c.todas)], ...(a2 ? [['Cresceram', n(c.subiram.length), `mais empenho que em ${a2}`, '', listaDe('Cresceram', c.subiram)], ['Novas', n(c.novas.length), `não apareciam em ${a2}`, '', listaDe('Novas', c.novas)]] : [])]} />
    ${anos.length > 1 ? html`<${Quadro} num=${1302} largo titulo="Total empenhado por ano"><${Colunas} aria="Total empenhado por ano" cores=${['var(--s1)']} itens=${crescente.map((a) => { const v = compararAnos(todos, a, 0).total; return { nome: String(a), v: [v], dica: `${a}: ${reais(v)}`, ver: { ...abreEmp('', [a]), titulo: `Empenhado em ${a}` } }; })} /><//>` : ''}
    <${Quadro} num=${1303} largo titulo="Empresas, ano a ano" nota="Clique na linha para ver os empenhos; no nome, para ver contratos e pagamentos."><div class="vs-ruas-busca">
        ${a2 ? html`<div class="vs-fatos-abas" role="group" aria-label="Quais empresas">${ABAS.map(([id, t]) => html`<button type="button" class=${vistaAba === id ? 'ativo' : ''} aria-pressed=${vistaAba === id} onClick=${() => { setAba(id); setLimite(25); }}>${t} (${n(c[id].length)})</button>`)}</div>` : ''}
        <input type="search" placeholder="Procurar empresa" aria-label="Procurar empresa" value=${busca} onInput=${(e) => setBusca(e.target.value)} /><label class="vs-linha"><input type="checkbox" checked=${so} onChange=${(e) => setSo(e.target.checked)} /> Só empresas</label><button type="button" disabled=${!lista.length} onClick=${excel}><${IconeBaixar} />Excel</button></div>
      ${!lista.length ? html`<p class="vs-vazio">Nenhuma encontrada.</p>` : html`<div class="scroll" data-achados=${lista.length} style="max-height:none"><${Ordem} itens=${lista} por=${[(x) => x.nome, ...crescente.map((a) => (x) => x.anos[a]?.v), (x) => x.dif, (x) => x.pct]}>${(ord, clicar) => html`<table class="vs-tab vs-tr-dados"><thead onClick=${clicar}><tr><th>Empresa</th>${crescente.map((a) => html`<th class="num">${a}</th>`)}${a2 ? html`<th class="num">Diferença</th><th class="num">Mudou</th>` : ''}</tr></thead><tbody>
        ${ord.slice(0, limite).map((x) => html`<tr key=${x.chave} ...${linhaAbre({ ...abreEmp(x.nome), valor: `${reais(x.v)} em ${a1}`, empresa: { nome: x.nome, cnpj: null, chave: nomeIgual(x.nome) } })}><td>${botaoEmpresa(x.nome, onAbrir)}</td>${crescente.map((a) => html`<td class="num" title=${reais(x.anos[a]?.v || 0)}>${x.anos[a] ? curto(x.anos[a].v) : '-'}</td>`)}${a2 ? html`<td class="num">${curto(x.dif)}</td><td class="num">${x.pct == null ? 'nova' : html`<${Mudou} p=${x.pct} />`}</td>` : ''}</tr>`)}</tbody></table>`}<//></div>
        ${lista.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(lista.length - limite)})</button></p>` : ''}`}<//>
    ${a2 ? html`<div class="vs-fatos-grade">${quadroMudou(1304, 'Em que a Prefeitura gastou mais ou menos', 'Os tipos de despesa que mais mudaram.', desp, abreDesp)}${temTrib ? quadroMudou(1305, 'Impostos e taxas que mais mudaram', 'O que entrou no caixa do município.', tr, abreTrib) : ''}</div>`
      : html`<${Quadro} num=${1306} largo titulo=${'Em que a Prefeitura gastou em ' + a1}><${Barras} itens=${desp.todas.slice(0, 12).map((x) => ({ nome: x.nome, v: x.v, rotulo: curto(x.v), dica: reais(x.v), ver: abreDesp(x.nome, [a1]) }))} /><//>`}`;
}

/* ---------- dentro de "Pagamentos": quanto cada empresa recebeu e quanto esperou, ano a ano ---------- */
async function recebidoPorEmpresa() {
  const [ts, esperas] = await Promise.all([tabelasDe(['pagamentos']), q(S.sb.rpc('transp_esperas'))]), porAno = {}, prazo = new Map(); let deTabela = false;
  for (const [nome, ano, v, qtd, dias, com] of esperas || []) { (porAno[ano] ||= []).push([nome, null, qtd, v]); if (dias != null) { const k = nomeIgual(nome) + '|' + ano, p = prazo.get(k) || { s: 0, n: 0 }; p.s += dias * com; p.n += com; prazo.set(k, p); } }
  // A consulta "Pagamentos" traz tudo o que foi pago no ano; sem ela, vale a Ordem Cronológica.
  const anosComTabela = new Set();
  await Promise.all(ts.map(async (t) => { const por = colunaDe(t.colunas, /^credor|^favorecido/), tipo = colunaDe(t.colunas, /^tipo pessoa/), valor = colunaDe(t.colunas, /valor pago|^valor/); if (por < 0 || valor < 0) return; const l = await agrupar(t, tipo < 0 ? [por] : [por, tipo], [valor]); if (!anosComTabela.has(t.ano)) porAno[t.ano] = []; anosComTabela.add(t.ano); porAno[t.ano].push(...l); deTabela = true; }));
  return { porAno, prazo, deTabela, anosComTabela, anos: Object.keys(porAno).map(Number).sort((a, b) => b - a) };
}
export function RecebidoPorEmpresa({ onAbrir }) {
  const [st, erro] = useBusca(recebidoPorEmpresa), [so, setSo] = useState(true), [ordem, setOrdem] = useState('valor'), [limite, setLimite] = useState(25), [busca, setBusca, casa] = useBuscaAba(() => setLimite(25)), [ano, setAno] = useState(0);
  if (!st) return erro ? html`<p class="red">${erro}</p>` : '';
  if (!st.anos.length) return '';
  const a1 = st.anos.includes(ano) ? ano : st.anos[0], espera = (x) => { const p = st.prazo.get(`${x.chave}|${a1}`); return p?.n ? Math.round(p.s / p.n) : null; };
  const l = juntarAnos(st.porAno, (nome, x) => !so || (/^f[ií]sica|pessoa f/i.test(x[1] || '') ? false : /jur/i.test(x[1] || '') || pareceEmpresa(nome))).map((x) => ({ ...x, v: x.anos[a1]?.v || 0, n: x.anos[a1]?.n || 0, dias: espera(x) })).filter((x) => x.v > 0 && casa(`${x.nome} ${st.anos.map((a) => (x.anos[a] ? reais(x.anos[a].v) : '')).join(' ')}`)).sort((a, b) => (ordem === 'dias' ? (b.dias ?? -1) - (a.dias ?? -1) : 0) || b.v - a.v), outros = st.anos.filter((a) => a !== a1).sort((a, b) => a - b);
  const excel = () => baixarExcel(`recebido-por-empresa.xlsx`, [{ nome: 'Recebido', colunas: [{ t: 'Nome', l: 50 }, ...st.anos.map((a) => ({ t: 'Recebido em ' + a, l: 20 })), { t: 'Pagamentos em ' + a1, l: 20 }, { t: 'Dias de espera em ' + a1, l: 22 }], linhas: l.map((x) => [x.nome, ...st.anos.map((a) => reais(x.anos[a]?.v || 0)), x.n, x.dias ?? '']) }]).catch((e) => toast(msgErro(e)));
  return html`<${Quadro} num=${707} largo titulo="Quanto cada empresa recebeu e quanto esperou" nota=${`${st.anosComTabela.has(a1) ? 'Valores da consulta "Pagamentos" do portal' : 'Valores da Ordem Cronológica: só as categorias enviadas'}. A espera é a média de dias entre a liquidação e o pagamento, pela Ordem Cronológica; "-" quando ela não traz a empresa.`}>
    <div class="vs-ruas-busca">${st.anos.length > 1 ? html`<label class="vs-linha">Ano <select value=${a1} onChange=${(e) => setAno(Number(e.target.value))}>${st.anos.map((a) => html`<option value=${a} selected=${a === a1}>${a}</option>`)}</select></label>` : ''}<input type="search" placeholder="Procurar empresa" aria-label="Procurar quem recebeu" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
      <label class="vs-linha">Ordem <select value=${ordem} onChange=${(e) => setOrdem(e.target.value)}><option value="valor">Quem mais recebeu</option><option value="dias">Quem mais esperou</option></select></label><label class="vs-linha"><input type="checkbox" checked=${so} onChange=${(e) => setSo(e.target.checked)} /> Só empresas</label><button type="button" disabled=${!l.length} onClick=${excel}><${IconeBaixar} />Excel</button></div>
    ${!l.length ? html`<p class="vs-vazio">Nenhuma encontrada.</p>` : html`<div class="scroll" data-achados=${l.length} style="max-height:none"><${Ordem} itens=${l} por=${[(x) => x.nome, ...outros.map((a) => (x) => x.anos[a]?.v), (x) => x.v, (x) => x.n, (x) => x.dias]}>${(ord, clicar) => html`<table class="vs-tab vs-tr-dados"><thead onClick=${clicar}><tr><th>Empresa</th>${outros.map((a) => html`<th class="num">${a}</th>`)}<th class="num">Recebeu em ${a1}</th><th class="num">Pagamentos</th><th class="num">Esperou</th></tr></thead><tbody>
      ${ord.slice(0, limite).map((x) => html`<tr key=${x.chave} ...${linhaAbre({ titulo: x.nome, valor: `${reais(x.v)} em ${a1}`, empresa: { nome: x.nome, cnpj: null, chave: nomeIgual(x.nome) }, fontes: [st.anosComTabela.has(a1) ? { consulta: 'pagamentos', ano: a1, somar: /valor pago|^valor/, filtros: [{ r: /^credor|^favorecido/, nome: [nomeIgual(x.nome)] }] } : { ordem: { de: 'pagos', ano: a1, nome: nomeIgual(x.nome) } }] })}><td>${botaoEmpresa(x.nome, onAbrir)}</td>${outros.map((a) => html`<td class="num" title=${reais(x.anos[a]?.v || 0)}>${x.anos[a] ? curto(x.anos[a].v) : '-'}</td>`)}<td class="num"><b>${reais(x.v)}</b></td><td class="num">${n(x.n)}</td><td class="num">${x.dias == null ? '-' : n(x.dias) + (x.dias === 1 ? ' dia' : ' dias')}</td></tr>`)}</tbody></table>`}<//></div>
      ${l.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(l.length - limite)})</button></p>` : ''}`}<//>`;
}

/* ---------- dentro de "Preços": o mesmo item por outro preço, e os contratos que mudaram ---------- */
export function PrecosQueMudaram({ onAbrir }) {
  const [l, erro] = useBusca(() => q(S.sb.rpc('transp_precos_mudaram')).then((x) => x || [])), [contratos] = useBusca(() => contratosDoDiario().then(contratosMexidos).catch(() => [])), [mais, setMais] = useState(10), [, , casa] = useBuscaAba(() => setMais(10));
  const itens = (l || []).map((x) => ({ ...x, pct: variacao(x.agora.p, x.antes.p) })), mudados = (contratos || []).filter((x) => casa(`${x.titulo} ${x.empresa} ${x.objeto} ${x.valor ? reais(x.valor) : ''} ${x.mudancas.map((y) => `${y.tipo} ${y.valor ? reais(y.valor) : ''}`).join(' ')}`)), lado = (x) => html`<b>${reais(x.p)}</b><br /><small class="muted">${dataBR(x.d)}, ${x.l}</small>`;
  return html`<${Quadro} num=${1903} largo titulo="O mesmo item por outro preço" nota="Itens com o mesmo texto e a mesma unidade em licitações diferentes, do Diário Oficial. A planilha de compras do portal não traz o preço de cada item, por isso a lista cresce conforme o Diário é lido.">${erro ? html`<p class="red">${erro}</p>` : !l ? html`<p class="vs-vazio">Carregando…</p>` : !itens.length ? html`<p class="vs-vazio">Nenhum item repetido com preço diferente ainda.</p>`
      : html`<div class="scroll" style="max-height:none"><${Ordem} itens=${itens} por=${[(x) => x.item, (x) => Number(x.antes.p), (x) => Number(x.agora.p), (x) => x.pct]}>${(ord, clicar) => html`<table class="vs-tab vs-tr-dados vs-tr-precos"><thead onClick=${clicar}><tr><th>Item</th><th class="num">Antes</th><th class="num">Agora</th><th class="num">Mudou</th></tr></thead><tbody>${ord.map((x) => html`<tr key=${x.item + x.unidade}><td title=${x.item}><span class="item">${x.item}</span><small class="muted">${x.unidade ? 'por ' + x.unidade : ''}</small></td><td class="num">${lado(x.antes)}</td><td class="num">${lado(x.agora)}</td><td class="num"><${Mudou} p=${x.pct} /></td></tr>`)}</tbody></table>`}<//></div>`}<//>
    ${contratos?.length ? html`<${Quadro} num=${1904} largo titulo="Contratos com mudança de valor ou prazo" nota='Primeiro os que tiveram "Valor Equilíbrio", que é o reajuste de preço. O portal não diz se o valor escrito no aditivo é a diferença ou o novo total: por isso o app não soma.'><ul class="vs-tr-guia" data-achados=${mudados.length}>${mudados.slice(0, mais).map((x) => html`<li key=${x.id}><b>${x.titulo}</b> ${botaoEmpresa(x.empresa, onAbrir)}${x.preco ? html` <span class="vs-tr-mudou sobe">reajuste de preço</span>` : ''}<p class="note">${x.objeto}</p><small>Contrato: ${x.valor ? reais(x.valor) : 'sem valor'}. ${x.mudancas.map((y) => `${y.tipo}${y.valor ? ' ' + reais(y.valor) : ''}`).join('; ')}.</small></li>`)}</ul>
      ${mudados.length > mais ? html`<p class="vs-acoes"><button type="button" onClick=${() => setMais(mais + 20)}>Mostrar mais (${n(mudados.length - mais)})</button></p>` : ''}<//>` : ''}`;
}
