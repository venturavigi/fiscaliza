/* Aba Transparência: a janela "De onde vem". Clicar em qualquer indicador, barra, coluna ou linha abre aqui os lançamentos que formam o valor, com a fonte,
   o ano, o dia em que foi buscada e o endereço da publicação. As linhas vêm do banco em partes (supabase/transparencia-lancamentos.sql). */
import { html, useState, useEffect, S, q, dataBR, quandoBR, msgErro, toast, Janela, comProgresso } from './base.js?v=9';
import { useOrdem } from './ordenar.js?v=1';
import { reais, nomeIgual, TIPOS } from './transparencia-regras.js?v=3';
import { consulta, PORTAL } from './consultas-regras.js?v=6';
import { colunaDe } from './anos-regras.js?v=1';
import { regraDe, origem, CHEGADAS } from './origens-regras.js?v=6';
import { tabelasDe } from './transparencia-anos.js?v=4';
import { n, baixarExcel } from './transparencia-pecas.js?v=6';
import { IconeBaixar } from './icone-baixar.js?v=1';

const POR_VEZ = 25;
/* Uma fonte vira { nome, nota, link, colunas: [{ t, tipo }], pedir(limite) → { n, soma, linhas, links } }, uma por tabela guardada. */
async function preparar(f) {
  if (f.consulta) {
    const c = consulta(f.consulta), ts = (await tabelasDe([f.consulta])).filter((t) => !f.ano || t.ano === f.ano);
    if (!ts.length) return [{ nome: c?.nome || f.consulta, vazia: `A consulta "${c?.nome || f.consulta}"${f.ano ? ` de ${f.ano}` : ''} não está guardada.` }];
    return ts.map((t) => {
      const filtros = (f.filtros || []).map(({ r, ...x }) => ({ c: colunaDe(t.colunas, r), ...x })), somar = f.somar ? colunaDe(t.colunas, f.somar) : -1;
      return { nome: `${c?.nome || f.consulta}, ${t.ano}`, nota: `Portal da Transparência de Indaial, ${t.entidade}. Buscado ${quandoBR(t.criado_em)}.`, link: c?.link, colunas: t.colunas, erro: filtros.some((x) => x.c < 0),
        paginas: true, pedir: (lim, pular = 0) => q(S.sb.rpc('transp_linhas', { p_tabela: t.id, p_filtros: filtros, p_somar: somar < 0 ? null : somar, p_limite: lim, p_pular: pular })) };
    });
  }
  if (f.ordem) {
    const pagos = f.ordem.de === 'pagos', cols = [['credor', 'Credor'], ['descricao', 'O que é'], ['empenho', 'Empenho'], ['liquidacao', 'Liquidação'], ['liquidado_em', 'Liquidado em', 'data'], ['vence_em', 'Vencimento', 'data'], ['pago_em', 'Pago em', 'data'], ['v', pagos || f.ordem.de === 'sem_data' ? 'Pago' : 'A receber', 'dinheiro'], ['vinculo', 'De onde vem o dinheiro'], ['categoria', 'Categoria'], ['entidade', 'Entidade']];
    const envios = await q(S.sb.from('transp_envios').select('*').eq('publicado', true)), em = envios.filter((e) => !f.ordem.entidade || e.entidade === f.ordem.entidade).map((e) => e.criado_em).sort();
    return [{ nome: `${TIPOS.ordem}${pagos ? ' e Pagamentos' : ''}`, nota: `Portal da Transparência de Indaial.${em.length ? ` Buscado de ${dataBR(em[0])} a ${dataBR(em.at(-1))}.` : ''}`, link: PORTAL + 'ordem-cronologica-para-pagamento', colunas: cols.map(([, t, tipo]) => ({ t, tipo: tipo || 'texto' })),
      paginas: true, pedir: async (lim, pular = 0) => { const r = await q(S.sb.rpc('transp_lancamentos', { p: f.ordem, p_limite: lim, p_pular: pular })); return r && { ...r, linhas: r.linhas.map((l) => cols.map(([k]) => l[k])) }; } }];
  }
  if (f.atos) return [{ nome: 'Diário Oficial dos Municípios', nota: 'Portarias e decretos de pessoal que o app leu. O título abre a publicação.', colunas: [{ t: 'Data', tipo: 'data' }, { t: 'Publicação', tipo: 'texto' }, { t: 'Entrada ou saída', tipo: 'texto' }, { t: 'Cargo', tipo: 'texto' }, { t: 'Área', tipo: 'texto' }],
    pedir: async () => { const l = (await q(S.sb.rpc('transp_atos_pessoal', { p: f.atos }))) || []; return { n: l.length, linhas: l.map((x) => [x.d, x.titulo, x.ato === 'entrada' ? 'Entrada' : 'Saída', x.cargo || '-', x.area]), links: l.map((x) => x.u) }; } }];
  return [{ nome: f.nome, nota: f.nota || '', link: f.link, colunas: f.colunas, pedir: async () => ({ n: f.linhas.length, soma: f.soma ?? null, linhas: f.linhas, links: f.links }) }];
}
const mostrar = (v, tipo) => (v == null || v === '' ? '-' : tipo === 'dinheiro' && typeof v === 'number' ? reais(v) : tipo === 'data' ? dataBR(v) || v : typeof v === 'number' && Math.abs(v) < 1e9 ? n(v) : String(v));
const eNumero = (t) => t === 'dinheiro' || t === 'numero';

/* Todas as linhas da fonte, para ordenar. As de `paginas` vêm até 20 mil por vez; as outras, de uma vez só. */
async function todas(f) {
  const r = await f.pedir(20000), linhas = [...(r?.linhas || [])];
  if (!f.paginas) return r && r.linhas.length < r.n ? f.pedir(r.n) : r;
  while (r && linhas.length < r.n) { const x = await f.pedir(20000, linhas.length); if (!x?.linhas.length) break; linhas.push(...x.linhas); }
  return r && { ...r, linhas };
}
/* Uma fonte com as linhas em tabela, o Excel e "Mostrar mais". A busca da Visão geral usa a mesma (transparencia-procurar.js). */
export function Fonte({ f }) {
  const [r, setR] = useState(null), [erro, setErro] = useState(''), [limite, setLimite] = useState(f.porVez || POR_VEZ), { ordem, ordenar, clicar } = useOrdem(), tudo = ordem.k != null;
  useEffect(() => { let vivo = true; if (f.pedir && !f.erro) (tudo ? comProgresso(todas(f), 'Ordenando os lançamentos…') : f.pedir(limite)).then((x) => vivo && setR(x), (e) => vivo && setErro(/transp_/.test(e.message) ? 'Falta preparar o banco para esta parte (arquivo supabase/transparencia-lancamentos.sql).' : msgErro(e))); return () => { vivo = false; }; }, [f, tudo || limite]);
  if (f.vazia || f.erro) return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">${f.vazia || 'Esta planilha não tem as colunas para separar os lançamentos deste valor.'}</p></section>`;
  if (!r) return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4>${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Buscando os lançamentos…</p>`}</section>`;
  if (!r.n) return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">Nenhum lançamento nesta fonte.</p></section>`;
  // Coluna vazia ou com o mesmo texto em todas as linhas não ajuda: a repetida vira uma frase só. Contam todas as linhas que já vieram, para a ordem escolhida não esconder a coluna.
  const valor = (x, k) => (k === 'link' ? null : x.l[k]), pares = ordenar(r.linhas.map((l, j) => ({ l, link: r.links?.[j] })), valor).slice(0, limite), linhas = pares.map((x) => x.l), cols = f.colunas.map((c, i) => ({ ...c, i, vals: new Set(r.linhas.map((l) => l[i])) })).filter((c) => [...c.vals].some((v) => v != null && v !== '')), iguais = r.linhas.length > 3 ? cols.filter((c) => c.vals.size === 1 && !eNumero(c.tipo)) : [], vis = cols.filter((c) => !iguais.includes(c));
  const excel = async () => { try { const x = r.n > r.linhas.length ? await comProgresso(todas(f), 'Montando o Excel…') : r; await baixarExcel('lancamentos.xlsx', [{ nome: 'Lançamentos', colunas: f.colunas.map((c) => ({ t: c.t, l: c.tipo === 'texto' ? 34 : 18 })), linhas: x.linhas.map((l) => l.map((v, i) => (v == null ? '' : mostrar(v, f.colunas[i].tipo)))) }]); } catch (e) { toast(msgErro(e)); } };
  return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">${f.nota} ${f.link ? html`<a href=${f.link} target="_blank" rel="noopener noreferrer">Abrir a fonte</a>` : ''}</p>
    <div class="vs-ruas-busca"><b>${n(r.n)} ${r.n === 1 ? 'lançamento' : 'lançamentos'}</b>${r.soma != null ? html`<span>Soma: <b>${reais(r.soma)}</b></span>` : ''}<button type="button" disabled=${!r.n} onClick=${excel}><${IconeBaixar} />Excel</button></div>
    ${iguais.length ? html`<p class="note">Em todos: ${iguais.map((c) => `${c.t}: ${mostrar(linhas[0][c.i], c.tipo)}`).join(' · ')}.</p>` : ''}
    ${linhas.length && vis.length ? html`<div class="scroll"><table class="vs-tab vs-tr-dados vs-tr-lanc"><thead onClick=${clicar(pares, valor, vis.map((c) => c.i))}><tr>${vis.map((c) => html`<th class=${eNumero(c.tipo) ? 'num' : ''}>${c.t}</th>`)}${r.links ? html`<th>Publicação</th>` : ''}</tr></thead><tbody>
      ${pares.map(({ l, link }) => html`<tr>${vis.map((c) => { const t = mostrar(l[c.i], c.tipo); return html`<td class=${eNumero(c.tipo) ? 'num' : c.tipo === 'data' ? 'junto' : ''} title=${t.length > 90 ? t : null}><span class="corta">${t}</span></td>`; })}${r.links ? html`<td class="junto">${link ? html`<a href=${link} target="_blank" rel="noopener noreferrer">Abrir</a>` : '-'}</td>` : ''}</tr>`)}</tbody></table></div>` : !linhas.length ? html`<p class="vs-vazio">Nenhum lançamento.</p>` : ''}
    ${r.n > linhas.length ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite * 2 + 50)}>Mostrar mais (${n(r.n - linhas.length)})</button></p>` : ''}</section>`;
}
const LINKS = { dom: ['https://www.diariomunicipal.sc.gov.br/', 'Diário Oficial dos Municípios'], siconfi: ['https://siconfi.tesouro.gov.br/', 'Siconfi'], pncp: ['https://pncp.gov.br/app/contratos?q=indaial', 'PNCP'], transferegov: ['https://www.gov.br/transferegov/pt-br', 'TransfereGov'], portal: ['https://indaial.atende.net/transparencia', 'Portal da Transparência'] };
/* o: o que foi clicado (ver `clicou` em transparencia-pecas.js) · parte: o nome da parte aberta. */
export function Origem({ o, parte, onFechar, onEmpresa }) {
  const [fontes, setFontes] = useState(o.fontes ? null : []), [erro, setErro] = useState('');
  useEffect(() => { let vivo = true; if (o.fontes) Promise.all(o.fontes.filter(Boolean).map(preparar)).then((l) => vivo && setFontes(l.flat()), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [o]);
  const el = (classe, titulo) => ({ e: (s) => s.split(',').includes(classe), titulo: () => titulo || '', texto: () => '', coluna: () => '' }), r = regraDe('transparencia', parte, [el('.vs-fato', o.quadro), el('.vs-tr'), el('.vs-view')])?.regra, de = r?.o.map(origem) || [];
  return html`<${Janela} titulo=${o.titulo || 'De onde vem'} larga onFechar=${onFechar}>
    ${o.valor != null && o.valor !== '' ? html`<p class="vs-tr-valor">${o.valor}</p>` : ''}${o.dica && o.dica !== o.valor ? html`<p class="note" style="white-space:pre-line">${o.dica}</p>` : ''}${o.nota ? html`<p class="note">${o.nota}</p>` : ''}
    ${o.empresa ? html`<p><button type="button" onClick=${() => onEmpresa(o.empresa)}>Ver tudo de ${o.empresa.nome}</button></p>` : ''}
    ${erro ? html`<p class="red">${erro}</p>` : !fontes ? html`<p class="vs-vazio">Buscando os lançamentos…</p>` : fontes.map((f) => html`<${Fonte} key=${f.nome} f=${f} />`)}
    ${r ? html`<section class="vs-tr-fonte de"><h4>De onde vem</h4>${de.map((x) => html`<p><b>${x.nome}</b> <span class="muted">${CHEGADAS[x.chega]}. ${x.quando}</span>${LINKS[x.id] ? html` <a href=${LINKS[x.id][0]} target="_blank" rel="noopener noreferrer">Abrir ${LINKS[x.id][1]}</a>` : ''}</p>`)}<p class="note">${r.d}</p></section>` : ''}<//>`;
}
/* Os empenhos de um credor em um ano, a fonte mais usada. */
export const empenhosDe = (nome, ano, ate, mais = []) => ({ consulta: 'empenho-emitido', ano, somar: /empenhado/, filtros: [{ r: /^credor/, nome: [nomeIgual(nome)] }, ...(ate ? [{ r: /^emissao|^data/, ate }] : []), ...mais] });
