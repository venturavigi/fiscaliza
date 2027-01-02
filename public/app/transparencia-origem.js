/* Aba Transparência: a janela "De onde vem". Clicar em qualquer indicador, barra, coluna ou linha abre aqui os lançamentos que formam o valor, com a fonte,
   o ano, o dia em que foi buscada e o endereço da publicação. As linhas vêm do banco em partes (supabase/transparencia-lancamentos.sql). */
import { html, useState, useEffect, S, q, dataBR, quandoBR, msgErro, toast, Janela, comProgresso } from './base.js?v=b4540978';
import { useOrdem } from './ordenar.js?v=1ef02d99';
import { reais, nomeIgual, TIPOS } from './transparencia-regras.js?v=1bb4eb46';
import { consulta, PORTAL } from './consultas-regras.js?v=f61e8db6';
import { colunaDe } from './anos-regras.js?v=75ad046a';
import { regraDe, origem, CHEGADAS } from './origens-regras.js?v=72bb0b63';
import { tabelasDe } from './transparencia-anos.js?v=edbad226';
import { n, baixarExcel, mostrar, linhaAbre } from './transparencia-pecas.js?v=e0c6429f';
import { resolver, Publicacao, ehDom, listaDoDiario, COLUNAS_DIARIO } from './transparencia-ficha.js?v=5159105e';
import { Campos } from './ficha.js?v=2e035e53';
import { palavras, casaTexto, colunaDaSoma } from './filtro-regras.js?v=7a55444a';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const POR_VEZ = 25, linhasDiario = (l) => ({ linhas: l.map((x) => [x.data, x.titulo, x.categoria]), links: l.map((x) => x.original_url || x.pdf_url) });
/* Uma fonte vira { nome, nota, link, colunas: [{ t, tipo }], pedir(limite) → { n, soma, linhas, links } }, uma por tabela guardada. */
async function preparar(f) {
  if (f.consulta) {
    const c = consulta(f.consulta), ts = (await tabelasDe([f.consulta])).filter((t) => !f.ano || t.ano === f.ano);
    if (!ts.length) return f.some ? [] : [{ nome: f.nome || c?.nome || f.consulta, vazia: f.semNada || `A consulta "${c?.nome || f.consulta}"${f.ano ? ` de ${f.ano}` : ''} não está guardada.` }];
    return ts.map((t) => {
      const filtros = (f.filtros || []).map(({ r, ...x }) => ({ c: colunaDe(t.colunas, r), ...x })), somar = f.somar ? colunaDe(t.colunas, f.somar) : -1;
      return { nome: `${f.nome || c?.nome || f.consulta}, ${t.ano}`, slug: f.consulta, ano: t.ano, semNada: f.semNada, some: f.some, nota: `Portal da Transparência de Indaial, ${t.entidade}. Buscado ${quandoBR(t.criado_em)}.`, link: c?.link, colunas: t.colunas, erro: filtros.some((x) => x.c < 0),
        paginas: true, pedir: (lim, pular = 0) => q(S.sb.rpc('transp_linhas', { p_tabela: t.id, p_filtros: filtros, p_somar: somar < 0 ? null : somar, p_limite: lim, p_pular: pular })) };
    });
  }
  if (f.ordem) {
    const pagos = f.ordem.de === 'pagos', cols = [['credor', 'Credor'], ['descricao', 'O que é'], ['empenho', 'Empenho'], ['liquidacao', 'Liquidação'], ['liquidado_em', 'Liquidado em', 'data'], ['vence_em', 'Vencimento', 'data'], ['pago_em', 'Pago em', 'data'], ['v', pagos || f.ordem.de === 'sem_data' ? 'Pago' : 'A receber', 'dinheiro'], ['vinculo', 'De onde vem o dinheiro'], ['categoria', 'Categoria'], ['entidade', 'Entidade']];
    const envios = await q(S.sb.from('transp_envios').select('*').eq('publicado', true)), em = envios.filter((e) => !f.ordem.entidade || e.entidade === f.ordem.entidade).map((e) => e.criado_em).sort();
    return [{ fila: true, nome: `${TIPOS.ordem}${pagos ? ' e Pagamentos' : ''}`, nota: `Portal da Transparência de Indaial.${em.length ? ` Buscado de ${dataBR(em[0])} a ${dataBR(em.at(-1))}.` : ''}`, link: PORTAL + 'ordem-cronologica-para-pagamento', colunas: cols.map(([, t, tipo]) => ({ t, tipo: tipo || 'texto' })),
      paginas: true, pedir: async (lim, pular = 0) => { const r = await q(S.sb.rpc('transp_lancamentos', { p: f.ordem, p_limite: lim, p_pular: pular })); return r && { ...r, linhas: r.linhas.map((l) => cols.map(([k]) => l[k])) }; } }];
  }
  if (f.diario) return [{ nome: 'No Diário Oficial dos Municípios', nota: `Publicações que trazem "${f.diario}".`, some: f.some, colunas: COLUNAS_DIARIO, pedir: async () => { const l = await listaDoDiario(f.diario); return { n: l.length, ...linhasDiario(l) }; } }];
  if (f.atos) return [{ nome: 'Diário Oficial dos Municípios', nota: 'Portarias e decretos de pessoal que o app leu. O título abre a publicação.', colunas: [{ t: 'Data', tipo: 'data' }, { t: 'Publicação', tipo: 'texto' }, { t: 'Entrada ou saída', tipo: 'texto' }, { t: 'Cargo', tipo: 'texto' }, { t: 'Área', tipo: 'texto' }],
    pedir: async () => { const l = (await q(S.sb.rpc('transp_atos_pessoal', { p: f.atos }))) || []; return { n: l.length, linhas: l.map((x) => [x.d, x.titulo, x.ato === 'entrada' ? 'Entrada' : 'Saída', x.cargo || '-', x.area]), links: l.map((x) => x.u) }; } }];
  return [{ ...f, nota: f.nota || '', pedir: async () => ({ n: f.linhas.length, soma: f.soma ?? null, linhas: f.linhas, links: f.links }) }];
}
const eNumero = (t) => t === 'dinheiro' || t === 'numero';

/* Todas as linhas da fonte, para ordenar ou procurar. As de `paginas` vêm até 20 mil por vez; as outras, de uma vez só. */
async function todas(f) {
  const r = await f.pedir(20000), linhas = [...(r?.linhas || [])];
  if (!f.paginas) return r && r.linhas.length < r.n ? f.pedir(r.n) : r;
  while (r && linhas.length < r.n) { const x = await f.pedir(20000, linhas.length); if (!x?.linhas.length) break; linhas.push(...x.linhas); }
  return r && { ...r, linhas };
}
/* Uma fonte com as linhas em tabela, o Excel e "Mostrar mais". busca: o que foi digitado na caixa da janela, procurado em todas as linhas, não só nas que já apareceram; aoTer: avisa que há mais de uma linha. A busca da Visão geral usa a mesma (transparencia-procurar.js). */
export function Fonte({ f, busca = '', aoTer }) {
  const [r, setR] = useState(null), [erro, setErro] = useState(''), [limite, setLimite] = useState(f.porVez || POR_VEZ), { ordem, ordenar, clicar } = useOrdem(), ps = palavras(busca), tudo = ordem.k != null || ps.length > 0;
  useEffect(() => { let vivo = true; if (f.pedir && !f.erro) (tudo ? comProgresso(todas(f), ps.length ? 'Procurando nos lançamentos…' : 'Ordenando os lançamentos…') : f.pedir(limite)).then((x) => vivo && setR(x), (e) => vivo && setErro(/transp_/.test(e.message) ? 'Falta preparar o banco para esta parte (arquivo supabase/transparencia-lancamentos.sql).' : msgErro(e))); return () => { vivo = false; }; }, [f, tudo || limite]);
  useEffect(() => { if (r?.n > 1) aoTer?.(); }, [r]);
  if (f.vazia || f.erro) return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">${f.vazia || 'Esta planilha não tem as colunas para separar os lançamentos deste valor.'}</p></section>`;
  if (!r) return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4>${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Buscando os lançamentos…</p>`}</section>`;
  if (!r.n) return f.some ? '' : html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">${f.semNada || 'Nenhum lançamento nesta fonte.'}</p></section>`;
  // Coluna vazia ou com o mesmo texto em todas as linhas não ajuda: a repetida vira uma frase só. Contam todas as linhas que já vieram, para a ordem escolhida não esconder a coluna.
  const valor = (x, k) => (k === 'link' ? null : f.porValor?.(x.j, k) ?? x.l[k]), achadas = r.linhas.map((l, j) => ({ l, j, link: r.links?.[j] })).filter((x) => casaTexto(x.l.map((v, i) => mostrar(v, f.colunas[i]?.tipo)).join(' '), ps)), quantas = ps.length ? achadas.length : r.n, falta = ps.length > 0 && r.linhas.length < r.n, iSoma = ps.length ? colunaDaSoma(f.colunas, r.linhas, r.soma) : -1, soma = !ps.length ? r.soma : iSoma < 0 ? null : achadas.reduce((s, x) => s + Number(x.l[iSoma] || 0), 0), pares = ordenar(achadas, valor).slice(0, limite), linhas = pares.map((x) => x.l), cols = f.colunas.map((c, i) => ({ ...c, i, vals: new Set(r.linhas.map((l) => l[i])) })).filter((c) => [...c.vals].some((v) => v != null && v !== '')), iguais = r.linhas.length > 3 ? cols.filter((c) => c.vals.size === 1 && !eNumero(c.tipo)) : [], vis = cols.filter((c) => !iguais.includes(c));
  const excel = async () => { try { const x = ps.length ? { linhas: ordenar(achadas, valor).map((y) => y.l) } : r.n > r.linhas.length ? await comProgresso(todas(f), 'Montando o Excel…') : r; await baixarExcel('lancamentos.xlsx', [{ nome: 'Lançamentos', colunas: f.colunas.map((c) => ({ t: c.t, l: c.tipo === 'texto' ? 34 : 18 })), linhas: x.linhas.map((l) => l.map((v, i) => (v == null ? '' : mostrar(v, f.colunas[i].tipo)))) }]); } catch (e) { toast(msgErro(e)); } };
  return html`<section class="vs-tr-fonte"><h4>${f.nome}</h4><p class="note">${f.nota} ${f.link ? html`<a href=${f.link} target="_blank" rel="noopener noreferrer">Abrir a fonte</a>` : ''}</p>
    <div class="vs-ruas-busca">${falta ? html`<b>Procurando em ${n(r.n)} lançamentos…</b>` : html`<b>${n(quantas)} ${ps.length ? `de ${n(r.n)} ` : ''}${(ps.length ? r.n : quantas) === 1 ? 'lançamento' : 'lançamentos'}</b>${soma != null ? html`<span>Soma${ps.length ? ' do que foi achado' : ''}: <b>${reais(soma)}</b></span>` : ''}`}<button type="button" disabled=${!quantas || falta} onClick=${excel}><${IconeBaixar} />Excel</button></div>
    ${iguais.length ? html`<p class="note">Em todos: ${iguais.map((c) => `${c.t}: ${mostrar(r.linhas[0][c.i], c.tipo)}`).join(' · ')}.</p>` : ''}
    ${linhas.length && vis.length ? html`<div class="scroll"><table class="vs-tab vs-tr-dados vs-tr-lanc"><thead onClick=${clicar(pares, valor, vis.map((c) => c.i))}><tr>${vis.map((c) => html`<th class=${eNumero(c.tipo) ? 'num' : ''}>${c.t}</th>`)}${r.links ? html`<th>Origem</th>` : ''}</tr></thead><tbody>
      ${pares.map(({ l, j, link }) => html`<tr ...${f.simples ? {} : linhaAbre(() => f.cada?.(j) || { linha: { f, l, link } }, 'Ver tudo desta linha')}>${vis.map((c) => { const t = mostrar(l[c.i], c.tipo); return html`<td class=${eNumero(c.tipo) ? 'num' : c.tipo === 'data' ? 'junto' : ''} title=${t.length > 90 ? t : null}><span class="corta">${t}</span></td>`; })}${r.links ? html`<td class="junto">${link ? html`<a data-original=${ehDom(link) ? null : ''} href=${link} target="_blank" rel="noopener noreferrer">Abrir</a>` : '-'}</td>` : ''}</tr>`)}</tbody></table></div>` : !linhas.length && !falta ? html`<p class="vs-vazio">${ps.length ? 'Nada com essa busca nesta lista.' : 'Nenhum lançamento.'}</p>` : ''}
    ${!falta && quantas > linhas.length ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite * 2 + 50)}>Mostrar mais (${n(quantas - linhas.length)})</button></p>` : ''}</section>`;
}
const LINKS = { dom: ['https://www.diariomunicipal.sc.gov.br/', 'Diário Oficial dos Municípios'], siconfi: ['https://siconfi.tesouro.gov.br/', 'Siconfi'], pncp: ['https://pncp.gov.br/app/contratos?q=indaial', 'PNCP'], transferegov: ['https://www.gov.br/transferegov/pt-br', 'TransfereGov'], fns: ['https://consultafns.saude.gov.br/', 'Fundo Nacional de Saúde'], portal: ['https://indaial.atende.net/transparencia', 'Portal da Transparência'] };
/* bruto: o que foi clicado (ver `abrirOrigem` em transparencia-pecas.js) · parte: o nome da parte aberta · onVoltar: só quando há outra janela por baixo. */
export function Origem({ o: bruto, parte, onFechar, onVoltar, onEmpresa }) {
  const [o] = useState(() => resolver(bruto)), [fontes, setFontes] = useState(o.fontes ? null : []), [mais, setMais] = useState({}), [erro, setErro] = useState(''), [tem, setTem] = useState(false), [escrito, setEscrito] = useState(''), [busca, setBusca] = useState('');
  useEffect(() => { const t = setTimeout(() => setBusca(escrito), escrito ? 250 : 0); return () => clearTimeout(t); }, [escrito]);
  // `montar` busca o que falta da ficha (as outras publicações, a licitação, os empenhos) e pode completar os campos.
  useEffect(() => { let vivo = true, l = o.fontes; (async () => {
    if (o.montar) { const x = await o.montar(); if (!vivo) return; setMais(x); l = [...(l || []), ...(x.fontes || [])]; }
    if (l) { const y = await Promise.all(l.filter(Boolean).map(preparar)); if (vivo) setFontes(y.flat()); }
  })().catch((e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [o]);
  const v = { ...o, ...mais }, el = (classe, titulo) => ({ e: (s) => s.split(',').includes(classe), titulo: () => titulo || '', texto: () => '', coluna: () => '' }), r = regraDe('transparencia', parte, [el('.vs-fato', o.quadro), el('.vs-tr'), el('.vs-view')])?.regra, de = r?.o.map(origem) || [], campos = v.campos?.filter((x) => x && x[1] != null && x[1] !== '' && x[1] !== '-');
  return html`<${Janela} titulo=${v.titulo || 'De onde vem'} larga onFechar=${onFechar}>
    ${onVoltar ? html`<p class="vs-tr-volta"><button type="button" onClick=${onVoltar}>← Voltar</button></p>` : ''}
    ${v.valor != null && v.valor !== '' ? html`<p class="vs-tr-valor">${v.valor}</p>` : ''}${v.dica && v.dica !== v.valor ? html`<p class="note" style="white-space:pre-line">${v.dica}</p>` : ''}${v.nota ? html`<p class="note">${v.nota}</p>` : ''}
    ${campos?.length ? html`<${Campos} campos=${campos} />` : ''}
    ${v.empresa?.nome ? html`<p><button type="button" onClick=${() => onEmpresa(v.empresa)}>Ver tudo de ${v.empresa.nome}</button></p>` : ''}
    ${v.publicacao ? html`<${Publicacao} key=${v.publicacao} url=${v.publicacao} />` : ''}
    ${tem ? html`<div class="vs-tr-procura" role="search"><input type="search" placeholder="Procurar nesta janela: assunto, nome, valor, número ou data" aria-label="Procurar nesta janela" value=${escrito} onInput=${(e) => setEscrito(e.target.value)} /></div>` : ''}
    ${erro ? html`<p class="red">${erro}</p>` : !fontes ? html`<p class="vs-vazio">Buscando os lançamentos…</p>` : fontes.map((f, i) => html`<${Fonte} key=${f.nome + i} f=${f} busca=${busca} aoTer=${() => setTem(true)} />`)}
    ${r && !onVoltar && !v.campos ? html`<section class="vs-tr-fonte de"><h4>De onde vem</h4>${de.map((x) => html`<p><b>${x.nome}</b> <span class="muted">${CHEGADAS[x.chega]}. ${x.quando}</span>${LINKS[x.id] ? html` <a href=${LINKS[x.id][0]} target="_blank" rel="noopener noreferrer">Abrir ${LINKS[x.id][1]}</a>` : ''}</p>`)}<p class="note">${r.d}</p></section>` : ''}<//>`;
}
/* Os empenhos de um credor em um ano, a fonte mais usada. */
export const empenhosDe = (nome, ano, ate, mais = []) => ({ consulta: 'empenho-emitido', ano, somar: /empenhado/, filtros: [{ r: /^credor/, nome: [nomeIgual(nome)] }, ...(ate ? [{ r: /^emissao|^data/, ate }] : []), ...mais] });
