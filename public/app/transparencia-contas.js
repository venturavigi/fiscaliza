/* Aba Transparência: "Contas do município" e "Saúde". Tudo vem sozinho do Siconfi (Tesouro Nacional), direto no navegador e sem usar o banco; contas em siconfi-regras.js. */
import { html, useState, useEffect, toast, msgErro, hojeISO, comProgresso } from './base.js?v=b4540978';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { reais, curto, mesCurto } from './transparencia-regras.js?v=1bb4eb46';
import { ultimoBimestre, endereco, ateMes, resumir, mudou, mudouTexto, enderecoGestao, ultimoQuadrimestre, limites, mesAMes, dividaLonga, caixaDosImpostos } from './siconfi-regras.js?v=65e9034a';
import { Quadro, Cartoes, Barras, Legenda, Colunas, linhaAbre, fonteLista, baixarExcel } from './transparencia-pecas.js?v=e0c6429f';
import { porEmpresa } from './contratos-regras.js?v=84f8955a';
import { contratosDoDiario, fontePublicacoes } from './transparencia-contratos.js?v=2cb476f9';
import { NovidadesSaude } from './transparencia-diario.js?v=86994364';
import { RepassesDaSaude } from './transparencia-repasses.js?v=5d448f99';
import { GUIA } from './consultas-regras.js?v=f61e8db6';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const GUARDA = 'vs_siconfi_1', ANOS = 6;
/* Os anos fechados quase não mudam: o resumo fica no aparelho por 30 dias, e o do ano corrente por 1 dia. */
/* Um pedido ao Siconfi, com o resumo guardado no aparelho; sem resposta, vale o que estava guardado. */
export async function pedir(chave, dias, enderecos, resumo) {
  let guarda = {}; try { guarda = JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch { /* sem armazenamento: busca de novo */ }
  const g = guarda[chave]; if (g && Date.now() - g.em < dias * 864e5) return g.r;
  const baixar = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('O site do Tesouro Nacional (Siconfi) não respondeu. Tente de novo mais tarde.'); return (await r.json()).items || []; };
  try {
    const r = resumo(...await Promise.all(enderecos.map(baixar)));
    try { guarda = JSON.parse(localStorage.getItem(GUARDA)) || {}; localStorage.setItem(GUARDA, JSON.stringify({ ...guarda, [chave]: { em: Date.now(), r } })); } catch { /* cheio: só não guarda */ }
    return r;
  } catch (e) { if (g) return g.r; throw e instanceof TypeError ? new Error('Não consegui abrir o site do Tesouro Nacional (Siconfi). Confira a internet; no trabalho, a rede pode estar bloqueando.') : e; }
}
export async function contasDoMunicipio(hoje) {
  const pegar = (ano, b, dias) => pedir(ano + '-' + b, dias, [endereco(ano, b, '01'), endereco(ano, b, '02')], (a1, a2) => resumir(ano, b, a1, a2));
  let { ano, bimestre } = ultimoBimestre(hoje), atual = null;
  for (let i = 0; i < 4 && !atual; i++) { atual = await pegar(ano, bimestre, 1); if (!atual && --bimestre < 1) { ano--; bimestre = 6; } } // relatório ainda não entregue: usa o anterior
  if (!atual) throw new Error('O Siconfi não tem relatório recente de Indaial.');
  const anos = [atual];
  for (let a = ano - 1; a > ano - ANOS; a--) { const r = await pegar(a, 6, 30); if (r) anos.push(r); }
  const mesmoPeriodo = bimestre < 6 ? await pegar(ano - 1, bimestre, 30) : null;
  return { anos, mesmoPeriodo };
}
/* Limites da lei, dívida e os últimos 12 meses. Se um dos relatórios ainda não foi entregue, usa o anterior. */
export async function extrasDoMunicipio(hoje) {
  let { ano, bimestre } = ultimoBimestre(hoje), meses = null, a14 = [], g1 = [], g2 = [], q = ultimoQuadrimestre(hoje);
  for (let i = 0; i < 4 && !meses; i++) { const [a, b] = [ano, bimestre], x = await pedir(`x-${a}-${b}`, 1, [endereco(a, b, '03'), endereco(a, b, '14')], (a3, l) => ({ meses: mesAMes(a3, a, b), l: l.filter((y) => /AcoesEServicosPublicosDeSaude|ManutencaoEDesenvolvimentoDoEnsino/.test(y.cod_conta)).map(({ cod_conta, coluna, valor }) => ({ cod_conta, coluna, valor })) })); meses = x.meses; a14 = x.l; if (!meses && --bimestre < 1) { ano--; bimestre = 6; } }
  for (let i = 0; i < 3 && !g1.length; i++) { const { ano: a, quadrimestre: b } = q; ({ g1, g2 } = await pedir(`g-${a}-${b}`, 1, [enderecoGestao(a, b, '01'), enderecoGestao(a, b, '02')], (x, y) => { const m = (l, r) => l.filter((z) => r.test(z.cod_conta)).map(({ cod_conta, coluna, valor }) => ({ cod_conta, coluna, valor })); return { g1: m(x, /^(DespesaComPessoalTotal|PercentualLimiteMaximo)$/), g2: m(y, /^(PercentualDaDCLSobreARCL|DividaConsolidadaLiquida)$/) }; })); if (!g1.length) q = b > 1 ? { ano: a, quadrimestre: b - 1 } : { ano: a - 1, quadrimestre: 3 }; }
  return { meses, limites: limites(a14, g1, g2) };
}
/* Empréstimos, aposentadorias futuras e o dinheiro de impostos no fim de cada ano: o relatório mais novo e os 4 últimos anos fechados. */
export async function dividasDoMunicipio(hoje) {
  let q = ultimoQuadrimestre(hoje), atual = null; const deste = Number(hoje.slice(0, 4));
  for (let i = 0; i < 3 && !atual; i++) { const { ano, quadrimestre: b } = q; atual = await pedir(`d-${ano}-${b}`, 1, [enderecoGestao(ano, b, '02')], (l) => dividaLonga(ano, l)); q = b > 1 ? { ano, quadrimestre: b - 1 } : { ano: ano - 1, quadrimestre: 3 }; }
  const anos = await Promise.all([4, 3, 2, 1].map((k) => pedir(`df-${deste - k}`, k === 1 ? 1 : 30, [enderecoGestao(deste - k, 3, '02'), enderecoGestao(deste - k, 3, '05')], (a, b) => ({ divida: dividaLonga(deste - k, a), caixa: caixaDosImpostos(deste - k, b) }))));
  return { atual, dividas: anos.map((x) => x.divida).filter(Boolean), caixas: anos.map((x) => x.caixa).filter(Boolean) };
}
/* Carrega ao abrir, com a mesma mensagem e o mesmo "Tentar de novo" nas duas telas. */
export function useSiconfi(carregar) {
  const [st, setSt] = useState(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0);
  useEffect(() => { let vivo = true; setErro(''); comProgresso(carregar(hojeISO()), 'Lendo as contas no Siconfi…').then((x) => vivo && setSt(x), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [vez]);
  return [st, st ? '' : erro ? html`<p class="red">${erro}</p><p><button type="button" onClick=${() => setVez(vez + 1)}>Tentar de novo</button></p>` : html`<p class="vs-vazio">Lendo as contas do município no Tesouro Nacional…</p>`];
}
const pct = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
/* Uma barra por limite, com a marca de onde ele fica. */
export const siconfi = (linhas) => fonteLista('Relatórios entregues ao Tesouro Nacional (Siconfi)', [{ t: 'Período', tipo: 'texto' }, { t: 'O que é', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }], linhas, { link: 'https://siconfi.tesouro.gov.br/', nota: 'A Prefeitura entrega o total pronto, sem cada lançamento. Os lançamentos da Prefeitura estão em "Impostos", "Receitas", "Pagamentos" e "Caminho do dinheiro".' });
export const Limites = ({ itens }) => html`<ul class="vs-tr-limites">${itens.map((x) => { const ok = x.minimo ? x.pc >= x.limite : x.pc <= x.limite, max = Math.max(x.pc, x.limite) * 1.15; return html`<li ...${linhaAbre({ titulo: x.nome, valor: pct(x.pc), fontes: [siconfi([['Relatório mais novo', x.nome, x.valor]])] }, reais(x.valor))}><span class="nome">${x.nome}</span><span class=${'valor' + (ok ? '' : ' red')}>${pct(x.pc)}</span>
    <span class="trilho"><i style=${`width:${(x.pc / max) * 100}%;background:${ok ? 'var(--s3)' : '#dc2626'}`}></i><em style=${`left:${(x.limite / max) * 100}%`}></em></span><small>${x.minimo ? `A lei exige pelo menos ${pct(x.limite)}` : `A lei permite até ${pct(x.limite)}`}${ok ? '' : x.minimo ? '. Ainda abaixo do mínimo' : '. Acima do limite'}</small></li>`; })}</ul>`;
export function Contas() {
  const [st, espera] = useSiconfi(contasDoMunicipio), [mais] = useSiconfi(extrasDoMunicipio), [ano, setAno] = useState(null);
  if (!st) return espera;
  const { anos } = st, r = anos.find((x) => x.ano === ano) || anos[0], parcial = r.bimestre < 6, antes = parcial ? st.mesmoPeriodo : anos.find((x) => x.ano === r.ano - 1), nomeAno = (x) => x.ano + (x.bimestre < 6 ? ` até ${ateMes(x.bimestre)}` : '');
  const periodo = parcial ? `janeiro a ${{ fev: 'fevereiro', abr: 'abril', jun: 'junho', ago: 'agosto', out: 'outubro' }[ateMes(r.bimestre)]} de ${r.ano}` : String(r.ano), contra = antes ? (parcial ? `mesmo período de ${antes.ano}` : String(antes.ano)) : '';
  const nota = (a, b) => (antes && b > 0 ? `${mudouTexto(mudou(a, b))} sobre ${contra}` : ''), saldo = r.receita - r.despesa, velhos = [...anos].reverse(), cores = ['var(--s1)', 'var(--s-other)'];
  const NOMES = { receita: 'Arrecadado', despesa: 'Gasto (liquidado)', pago: 'Pago', vigilancia: 'Vigilância Sanitária' }, abre = (campos, y = [r, antes]) => ({ fontes: [siconfi(y.filter(Boolean).flatMap((x) => campos.map((k) => [nomeAno(x), NOMES[k], x[k]])))] }), abreItem = (campo, nome) => ({ fontes: [siconfi([...velhos, ...(parcial && antes ? [antes] : [])].map((x) => [nomeAno(x), nome, x[campo].find((z) => z.nome === nome)?.v ?? null]).filter((x) => x[2] != null))] });
  const barras = (campo) => [...r[campo]].sort((a, b) => b.v - a.v).map((x) => { const y = antes?.[campo].find((z) => z.nome === x.nome)?.v, m = y ? mudouTexto(mudou(x.v, y)) : ''; return { nome: x.nome, v: x.v, rotulo: `${curto(x.v)}${m ? ` (${m})` : ''}`, dica: reais(x.v) + (y ? `\n${contra}: ${reais(y)}` : ''), cor: x.nome === 'Vigilância Sanitária' ? 'var(--s3)' : null, ver: () => abreItem(campo, x.nome) }; });
  const excel = () => baixarExcel('contas-do-municipio.xlsx', [{ nome: 'Ano a ano', colunas: [{ t: 'Período', l: 16 }, { t: 'Arrecadado', l: 20 }, { t: 'Gasto', l: 20 }, { t: 'Diferença', l: 20 }, { t: 'Pago', l: 20 }, { t: 'Vigilância Sanitária', l: 20 }], linhas: anos.map((x) => [nomeAno(x), reais(x.receita), reais(x.despesa), reais(x.receita - x.despesa), reais(x.pago), x.vigilancia == null ? '' : reais(x.vigilancia)]) },
    ...[['Receita', 'fontes'], ['Despesa', 'gastos'], ['Áreas', 'areas'], ['Saúde', 'saude']].filter(([, c]) => r[c].length).map(([nome, c]) => ({ nome: `${nome} ${r.ano}`, colunas: [{ t: 'Item', l: 44 }, { t: nomeAno(r), l: 20 }, { t: contra || 'Antes', l: 24 }], linhas: r[c].map((x) => [x.nome, reais(x.v), reais(antes?.[c].find((z) => z.nome === x.nome)?.v)]) }))]).catch((e) => toast(msgErro(e)));
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Período <select value=${r.ano} onChange=${(e) => setAno(Number(e.target.value))}>${anos.map((x) => html`<option value=${x.ano} selected=${x === r}>${nomeAno(x)}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <p class="note">Relatório que o município entrega ao Tesouro Nacional a cada dois meses (Siconfi). Aqui: ${periodo}${contra ? `, comparado com ${parcial ? 'o ' : ''}${contra}` : ''}, sem descontar a inflação.</p>
    <${Cartoes} num=${601} itens=${[['Arrecadado', curto(r.receita), nota(r.receita, antes?.receita), '', abre(['receita'])], ['Gasto', curto(r.despesa), nota(r.despesa, antes?.despesa), '', abre(['despesa'])], [saldo < 0 ? 'Faltou' : 'Sobrou', curto(Math.abs(saldo)), 'arrecadado menos gasto', saldo < 0 ? 'red' : '', abre(['receita', 'despesa'], [r])],
      ['Gasto e ainda não pago', curto(r.despesa - r.pago), 'no fim do período', '', abre(['despesa', 'pago'], [r])], r.vigilancia == null ? null : ['Vigilância Sanitária', curto(r.vigilancia), nota(r.vigilancia, antes?.vigilancia), '', abre(['vigilancia'], velhos)]]} />
    <${Quadro} num=${602} largo titulo="Arrecadado e gasto por ano"><${Legenda} itens=${[['Arrecadado', cores[0]], ['Gasto', cores[1]]]} /><${Colunas} aria="Arrecadado e gasto por ano" cores=${cores} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [x.receita, x.despesa], dica: `${nomeAno(x)}\nArrecadado: ${reais(x.receita)}\nGasto: ${reais(x.despesa)}`, ver: () => abre(['receita', 'despesa', 'pago'], [x]) }))} /><//>
    <div class="vs-fatos-grade">
      <${Quadro} num=${603} titulo="De onde veio o dinheiro"><${Barras} itens=${barras('fontes')} /><//>
      <${Quadro} num=${604} titulo="Em que foi gasto"><${Barras} itens=${barras('gastos')} /><//>
      ${r.areas.length ? html`<${Quadro} num=${605} titulo="Gasto por área"><${Barras} itens=${barras('areas')} /><//>` : ''}
      <div>${r.saude.length ? html`<${Quadro} num=${606} titulo="Dentro da Saúde"><${Barras} itens=${barras('saude')} /><//>` : ''}
        ${velhos.some((x) => x.vigilancia) ? html`<${Quadro} num=${607} largo titulo="Vigilância Sanitária por ano"><${Colunas} aria="Gasto com Vigilância Sanitária por ano" cores=${['var(--s3)']} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [x.vigilancia || 0], dica: `${nomeAno(x)}: ${reais(x.vigilancia)}`, ver: { fontes: [siconfi([[nomeAno(x), 'Vigilância Sanitária', x.vigilancia]])] } }))} /><//>` : ''}</div>
    </div>
    ${mais?.limites.length ? html`<${Quadro} num=${608} largo titulo="Limites da lei" nota="Saúde e Educação têm um mínimo; pessoal e dívida, um máximo. O traço marca o limite. Vale o relatório mais novo."><${Limites} itens=${mais.limites} /><//>` : ''}
    ${mais?.meses ? html`<${Quadro} num=${609} largo titulo="Arrecadação dos últimos 12 meses" nota="Só as receitas correntes: impostos, taxas e repasses."><${Colunas} aria="Arrecadação por mês" cores=${['var(--s1)']} itens=${mais.meses.meses.map((m) => ({ nome: mesCurto(m.mes), v: [m.v], dica: `${mesCurto(m.mes)}: ${reais(m.v)}`, ver: { fontes: [siconfi([[mesCurto(m.mes), 'Receitas correntes', m.v]])] } }))} /><//>
      <${Quadro} num=${610} largo titulo="Impostos e repasses em 12 meses"><${Barras} itens=${mais.meses.impostos.map((x) => ({ ...x, dica: reais(x.v), rotulo: curto(x.v), ver: { fontes: [siconfi([['Últimos 12 meses', x.nome, x.v]])] } }))} /><//>` : ''}
    <${Quadro} num=${611} largo titulo="Ano a ano"><div class="scroll"><${Ordem} itens=${anos} por=${[(x) => x.ano, (x) => x.receita, (x) => x.despesa, (x) => x.receita - x.despesa, (x) => x.vigilancia]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Período</th><th class="num">Arrecadado</th><th class="num">Gasto</th><th class="num">Diferença</th><th class="num">Vigilância Sanitária</th></tr></thead><tbody>
      ${ord.map((x) => html`<tr><td>${nomeAno(x)}</td><td class="num">${reais(x.receita)}</td><td class="num">${reais(x.despesa)}</td><td class=${'num' + (x.receita < x.despesa ? ' red' : '')}>${reais(x.receita - x.despesa)}</td><td class="num">${x.vigilancia == null ? '-' : reais(x.vigilancia)}</td></tr>`)}</tbody></table>`}<//></div><//>
    <p class="note">"Gasto" é a despesa liquidada: o serviço foi feito ou o material foi entregue, mesmo que ainda não tenha sido pago. Os totais incluem o que um órgão do município paga a outro, como a previdência dos servidores.</p>`;
}

/* ---------- Saúde ---------- */
export function Saude({ onAbrir }) {
  const [st, espera] = useSiconfi(contasDoMunicipio), [mais] = useSiconfi(extrasDoMunicipio), [pub, setPub] = useState(null);
  useEffect(() => { let vivo = true; contratosDoDiario().then((l) => vivo && setPub(l.filter((x) => x.saude)), () => vivo && setPub([])); return () => { vivo = false; }; }, []);
  if (!st) return espera;
  const r = st.anos[0], antes = r.bimestre < 6 ? st.mesmoPeriodo : st.anos[1], area = (x) => x?.areas.find((a) => a.nome === 'Saúde')?.v || 0, nomeAno = (x) => x.ano + (x.bimestre < 6 ? ` até ${ateMes(x.bimestre)}` : ''), velhos = [...st.anos].reverse(), lim = mais?.limites.find((x) => x.nome === 'Saúde');
  const contra = antes ? `sobre ${r.bimestre < 6 ? 'mesmo período de ' : ''}${antes.ano}` : '', m = (a, b) => (b > 0 ? `${mudouTexto(mudou(a, b))} ${contra}` : ''), empresas = porEmpresa(pub || []).slice(0, 10), abre = (linhas) => ({ fontes: [siconfi(linhas)] });
  return html`<p class="note">Gastos: Siconfi, do Tesouro Nacional, ${nomeAno(r)}. Contratos: Diário Oficial dos Municípios. Os dois são buscados sozinhos.</p>
    <${NovidadesSaude} />
    <${Cartoes} num=${2202} itens=${[['Gasto com Saúde', curto(area(r)), m(area(r), area(antes)), '', abre(st.anos.map((x) => [nomeAno(x), 'Saúde', area(x)]))], ['Parte do gasto total', pct((area(r) / r.despesa) * 100), 'de tudo o que o município gastou', '', abre([[nomeAno(r), 'Saúde', area(r)], [nomeAno(r), 'Gasto total', r.despesa]])], lim ? ['Impostos aplicados em Saúde', pct(lim.pc), `a lei exige ${pct(lim.limite)}`, lim.pc < lim.limite ? 'red' : '', abre([['Relatório mais novo', 'Aplicado em Saúde', lim.valor]])] : null, ...(r.vigilancia == null ? [] : [['Vigilância Sanitária', curto(r.vigilancia), m(r.vigilancia, antes?.vigilancia), '', abre(st.anos.map((x) => [nomeAno(x), 'Vigilância Sanitária', x.vigilancia]))], ['Vigilância na Saúde', pct((r.vigilancia / area(r)) * 100), 'do gasto com Saúde', '', abre([[nomeAno(r), 'Vigilância Sanitária', r.vigilancia], [nomeAno(r), 'Saúde', area(r)]])]])]} />
    <div class="vs-fatos-grade">
      <${Quadro} num=${2203} titulo="Gasto com Saúde por ano"><${Colunas} aria="Gasto com Saúde por ano" cores=${['var(--s1)']} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [area(x)], dica: `${nomeAno(x)}: ${reais(area(x))}`, ver: abre([[nomeAno(x), 'Saúde', area(x)]]) }))} /><//>
      <${Quadro} num=${2204} titulo="Vigilância Sanitária por ano"><${Colunas} aria="Gasto com Vigilância Sanitária por ano" cores=${['var(--s3)']} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [x.vigilancia || 0], dica: `${nomeAno(x)}: ${reais(x.vigilancia)}`, ver: { fontes: [siconfi([[nomeAno(x), 'Vigilância Sanitária', x.vigilancia]])] } }))} /><//>
      ${r.saude.length ? html`<${Quadro} num=${2205} titulo="Onde o dinheiro da Saúde foi gasto"><${Barras} itens=${r.saude.map((x) => { const y = antes?.saude.find((z) => z.nome === x.nome)?.v; return { nome: x.nome, v: x.v, rotulo: curto(x.v) + (y ? ` (${mudouTexto(mudou(x.v, y))})` : ''), dica: reais(x.v), cor: x.nome === 'Vigilância Sanitária' ? 'var(--s3)' : null, ver: abre(st.anos.map((z) => [nomeAno(z), x.nome, z.saude.find((k) => k.nome === x.nome)?.v ?? null])) }; })} /><//>` : ''}
      <${RepassesDaSaude} />
      <${Quadro} num=${2207} titulo="Empresas com contrato na Saúde" nota="Contratos e registros de preços publicados no Diário Oficial."><${Barras} itens=${empresas.map((x) => ({ nome: x.nome, v: x.n, rotulo: `${x.n} ${x.n > 1 ? 'publicações' : 'publicação'}`, ver: () => ({ empresa: x, fontes: [fontePublicacoes((pub || []).filter((y) => (x.cnpj && y.cnpj ? y.cnpj === x.cnpj : y.empresa === x.nome)))] }) }))} /><//>
    </div>
    <${Quadro} num=${2208} largo titulo="Consultar no portal"><ul class="vs-tr-links">${GUIA.find((g) => g.grupo === 'Saúde').itens.map((x) => html`<li><a href=${x.link} target="_blank" rel="noopener noreferrer">${x.nome}</a> <span class="muted">${x.para}</span></li>`)}</ul><//>`;
}
