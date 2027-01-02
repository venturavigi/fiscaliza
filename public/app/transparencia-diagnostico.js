/* Aba Transparência: "Diagnóstico", o resumo das contas do município com os maiores problemas e o que pode melhorar.
   As regras e os textos estão em diagnostico-regras.js. Os números vêm das planilhas já guardadas, do Tesouro (Siconfi) e da fila de pagamentos (supabase/transparencia-diagnostico.sql); nada novo é guardado no banco. */
import { html, useState, S, q, dataBR, hojeISO, msgErro } from './base.js?v=1b00bd99';
import { reais, curto } from './transparencia-regras.js?v=1bb4eb46';
import { resumir, orgaoBonito } from './visao-regras.js?v=c72371fd';
import { endereco, mudou, mudouTexto, ateMes } from './siconfi-regras.js?v=65e9034a';
import { n, Quadro, Cartoes, Barras, Colunas, Legenda, abrirOrigem, fonteLista } from './transparencia-pecas.js?v=517d5e1f';
import { useBusca } from './transparencia-anos.js?v=9fc59af9';
import { pedir, contasDoMunicipio, extrasDoMunicipio, dividasDoMunicipio, siconfi, Limites } from './transparencia-contas.js?v=916fe1cf';
import { fonteReceita, verCaixa } from './transparencia-visao.js?v=9e85edba';
import { problemas, frase, iptuDoAno, iptuDoPortal, ehIPTU, emprestimosNovos, parcelasEObras, pesoDaDivida, mesesParaZerar, extenso, milhoes, CIDADES, NOTICIA, POR_MES } from './diagnostico-regras.js?v=82a393e2';

const VERMELHO = '#dc2626', CINZA = 'var(--s-other)', AZUL = 'var(--s1)', PARCELAS = 'Empréstimos: parcelas e juros';
/* ---------- o que esta aba busca além do que as outras já guardam ---------- */
const iptuFechados = (hoje) => { const ano = Number(hoje.slice(0, 4)); return Promise.all([5, 4, 3, 2, 1].map((k) => pedir(`i-${ano - k}`, k === 1 ? 1 : 30, [endereco(ano - k, 6, '03')], (a3) => iptuDoAno(ano - k, a3)))).then((l) => l.filter(Boolean)); };
/* As cidades no mesmo ano: o último fechado e, enquanto alguma ainda não entregou o relatório, o anterior. */
const cidades = async (hoje) => {
  for (const ano of [Number(hoje.slice(0, 4)) - 1, Number(hoje.slice(0, 4)) - 2]) {
    const l = await Promise.all(CIDADES.map(([ibge, nome]) => pedir(`c-${ibge}-${ano}`, hoje.slice(5, 7) > '05' ? 30 : 1, [endereco(ano, 6, '01').replace(/id_ente=\d+/, `id_ente=${ibge}`)], (a1) => pesoDaDivida(ibge, nome, a1))));
    if (l.every(Boolean)) return { ano, l: l.sort((a, b) => b.pc - a.pc) };
  }
  return null;
};
let guardado = null; addEventListener('vs-mudou', () => { guardado = null; });
/* Cada fonte por si: a que não responder fica de fora, e a tela diz qual. */
const buscar = () => (guardado ||= (async () => {
  const hoje = hojeISO(), faltou = [], tentar = (nome, p) => p.catch((e) => { faltou.push([nome, msgErro(e)]); return null; });
  const [contas, extras, dividas, iptus, regiao, painel, fora] = await Promise.all([tentar('Tesouro Nacional', contasDoMunicipio(hoje)), tentar('Tesouro Nacional', extrasDoMunicipio(hoje)), tentar('Tesouro Nacional', dividasDoMunicipio(hoje)), tentar('Tesouro Nacional', iptuFechados(hoje)), tentar('Tesouro Nacional', cidades(hoje)),
    tentar('Fila de pagamentos', q(S.sb.rpc('transp_painel', { p_entidade: null, p_ano: Number(hoje.slice(0, 4)) }))), tentar('Fila de pagamentos', q(S.sb.rpc('transp_fora_da_ordem')))]);
  if (faltou.length) guardado = null; // tenta de novo na próxima vez que a aba abrir
  return { hoje, contas, extras, dividas, iptus, regiao, painel, fora, faltou };
})().catch((e) => { guardado = null; throw e; }));

/* ---------- peças ---------- */
const NIVEL = { grave: 'Grave', atencao: 'Atenção' };
const Problema = ({ i, p, ver, unidade, children }) => html`<section class=${'vs-fato largo vs-diag-item ' + p.nivel}><div class="cab"><span class="ordem">${i + 1}</span><h4><span class="t">${p.titulo}</span></h4><span class="nivel">${NIVEL[p.nivel]}</span></div>
  <div class="partes"><div><b class="valor">${p.destaque || (p.pc != null ? `${Math.round(p.pc)}% do previsto` : curto(p.valor))}</b><p>${p.texto}</p><button type="button" class="link-btn" onClick=${() => abrirOrigem({ quadro: p.titulo, titulo: p.titulo, dica: p.texto, ...ver() })}>Ver de onde vem</button></div>
    <div class="grafico">${children}<small>${unidade}</small></div>
    <div class="sugestao"><h5>O que pode melhorar</h5><p>${p.sugestao}</p>${p.efeito ? html`<p><b>${p.efeito}</b></p>` : ''}</div></div></section>`;
function EseE({ vencido }) {
  const [v, setV] = useState(POR_MES), m = mesesParaZerar(vencido, v);
  return html`<${Quadro} titulo="E se?" nota="Arraste para ver em quanto tempo as contas vencidas de hoje acabariam."><div class="vs-diag-ese"><label>Separar por mês: <b>${extenso(v)}</b><input type="range" min="250000" max="5000000" step="250000" value=${v} aria-valuetext=${extenso(v)} onInput=${(e) => setV(Number(e.target.value))} /></label><p role="status"><b>${n(m)} ${m === 1 ? 'mês' : 'meses'}</b><small>se nada novo atrasar</small></p></div><//>`;
}
const colunasFora = [{ t: 'Empresa paga', tipo: 'texto' }, { t: 'O que é', tipo: 'texto' }, { t: 'Conta de', tipo: 'data' }, { t: 'Pago em', tipo: 'data' }, { t: 'Valor', tipo: 'dinheiro' }, { t: 'Órgão', tipo: 'texto' }, { t: 'Tipo', tipo: 'texto' }, { t: 'De onde vem o dinheiro', tipo: 'texto' }, { t: 'Quem espera há mais tempo', tipo: 'texto' }, { t: 'Conta dela de', tipo: 'data' }];

export function Diagnostico({ m, irPara }) {
  const [d, erro] = useBusca(buscar), r = resumir(m, { ano: m.anos[0] });
  if (!d) return erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Lendo as contas e procurando os problemas…</p>`;
  const { contas, dividas, painel, fora, regiao } = d, corrente = iptuDoPortal(m.receitas, Number(d.hoje.slice(0, 4))), iptu = [...(d.iptus || []), ...(corrente ? [corrente] : [])], anos = contas ? [...contas.anos].reverse() : [], gastos = anos.map(parcelasEObras), caixas = dividas?.caixas || [];
  const vencido = Number(painel?.atrasado.v || 0), mais90 = Number(painel?.faixas.find((f) => f.id === 'mais90')?.v || 0), novos = emprestimosNovos(m.receitas, m.anos[0]);
  const l = problemas({ hoje: d.hoje, caixas, iptu, vencido, mais90, atraso: Number(painel?.atrasado.maior || 0), gastos, novos, fora }), a = contas?.anos[0], antes = a && (a.bimestre < 6 ? contas.mesmoPeriodo : contas.anos[1]), sobe = antes ? mudou(a.receita, antes.receita) : null, [f1, f2, f3] = frase(l, sobe > 0);
  const c = caixas.at(-1), parcelas = r.saidas.find((x) => x.nome === PARCELAS), nomeAno = (x) => (x.bimestre < 6 ? `até ${ateMes(x.bimestre)}/${String(x.ano).slice(2)}` : String(x.ano)), dataBusca = m.buscado ? dataBR(String(m.buscado).slice(0, 10)) : '';
  const verCaixas = () => ({ ...verCaixa(c), titulo: 'Dinheiro de impostos no fim de cada ano', fontes: [...verCaixa(c).fontes, siconfi([...caixas].reverse().map((x) => [`Fim de ${x.ano}`, x.saldo < 0 ? 'Faltou' : 'Sobrou', x.saldo]))] });
  const verIPTU = () => ({ fontes: [corrente && fonteReceita(m.receitas.filter((x) => x.ano === corrente.ano && ehIPTU(x))), siconfi([...(d.iptus || [])].reverse().flatMap((x) => [[String(x.ano), 'IPTU previsto', x.previsto], [String(x.ano), 'IPTU que entrou', x.v]]))] });
  const fila = (faixa) => ({ ordem: { de: 'abertos', faixa } }), verVencidas = () => ({ fontes: [fila('mais90'), fila('atrasado')] });
  const linhasGasto = (x) => [[nomeAno(x), 'Parcelas e juros', x.parcelas], [nomeAno(x), 'Obras e equipamentos', x.obras]], verParcelas = () => ({ fontes: [siconfi([...gastos].reverse().flatMap(linhasGasto))] });
  const verFora = () => ({ fontes: [fonteLista('Pagamentos com conta mais antiga esperando', colunasFora, fora.linhas.map(([credor, oque, de, em, v, orgao, tipo, fonte, quem, desde]) => [credor, oque, de, em, Number(v), orgaoBonito(orgao), String(tipo || '').replace(/^[IVX]+ - /, ''), fonte, quem, desde]), { soma: Number(fora.v), link: 'https://indaial.atende.net/transparencia/item/ordem-cronologica-para-pagamento', nota: `Pagamentos de ${dataBR(fora.desde)} a ${dataBR(fora.ate)}. A data de cada conta é a da liquidação, quando a Prefeitura confirma que recebeu. O portal não publica o motivo das exceções.` })] });
  const GRAFICOS = {
    caixa: [verCaixas, 'quanto faltou, em R$ milhões', () => html`<${Colunas} aria="Falta de dinheiro em caixa" alto=${80} rotulo=${milhoes} cores=${[VERMELHO]} itens=${caixas.map((x) => ({ nome: x.ano, v: [Math.max(0, -x.saldo)], dica: `Fim de ${x.ano}: ${x.saldo < 0 ? 'faltaram' : 'sobraram'} ${reais(Math.abs(x.saldo))}`, ver: () => verCaixa(x) }))} />`],
    iptu: [verIPTU, corrente?.ate ? `IPTU, em R$ milhões; ${corrente.ano} até ${dataBR(corrente.ate)}` : 'IPTU, em R$ milhões', () => html`<${Legenda} itens=${[['Previsto', CINZA], ['Entrou', AZUL]]} /><${Colunas} aria="IPTU previsto e recebido" alto=${76} todos rotulo=${milhoes} cores=${[CINZA, AZUL]} itens=${iptu.slice(-4).map((x) => ({ nome: x.ano, v: [x.previsto, x.v], dica: `${x.ano}\nPrevisto: ${reais(x.previsto)}\nEntrou: ${reais(x.v)}`, ver: verIPTU }))} />`],
    vencidas: [verVencidas, 'vencido, em R$ milhões', () => html`<${Colunas} aria="Contas vencidas" alto=${80} rotulo=${milhoes} cores=${[VERMELHO]} itens=${[{ nome: 'até 90 dias', cor: '#ea9a0c', v: [vencido - mais90], dica: `Até 90 dias: ${reais(vencido - mais90)}`, ver: { fontes: [fila('ate30'), fila('ate60'), fila('ate90')] } }, { nome: 'mais de 90 dias', v: [mais90], dica: `Mais de 90 dias: ${reais(mais90)}`, ver: { fontes: [fila('mais90')] } }]} />`],
    emprestimos: [verParcelas, gastos.at(-1)?.bimestre < 6 ? `em R$ milhões; ${gastos.at(-1).ano} até ${ateMes(gastos.at(-1).bimestre)}` : 'em R$ milhões', () => html`<${Legenda} itens=${[['Parcelas e juros', VERMELHO], ['Obras', AZUL]]} /><${Colunas} aria="Parcelas dos empréstimos e obras" alto=${76} todos rotulo=${milhoes} cores=${[VERMELHO, AZUL]} itens=${gastos.slice(-4).map((x) => ({ nome: x.bimestre < 6 ? `${ateMes(x.bimestre)}/${String(x.ano).slice(2)}` : x.ano, v: [x.parcelas, x.obras], dica: `${nomeAno(x)}\nParcelas e juros: ${reais(x.parcelas)}\nObras e equipamentos: ${reais(x.obras)}`, ver: { fontes: [siconfi(linhasGasto(x))] } }))} />`],
    fila: [verFora, 'pagamentos', () => html`<${Colunas} aria="Pagamentos na ordem da fila" alto=${80} rotulo=${n} cores=${['var(--s3)']} itens=${[{ nome: 'na ordem', v: [fora.n - fora.fora], dica: `${n(fora.n - fora.fora)} pagamentos sem conta mais antiga esperando`, ver: { nota: 'Todos os pagamentos com data na fila de fornecedores.', fontes: [{ ordem: { de: 'pagos' } }] } }, { nome: 'fora da ordem', cor: VERMELHO, v: [fora.fora], dica: `${n(fora.fora)} pagamentos, ${reais(fora.v)}`, ver: verFora }]} />`],
  };
  return html`<div class="vs-diag"><p class="frase">${f1}${f2 ? html`<em>${f2}</em>` : ''}${f3}</p>
    ${d.faltou.length ? html`<p class="vs-emp-novo"><b>Faltam dados.</b> ${[...new Map(d.faltou).entries()].map(([nome, e]) => `${nome}: ${e}`).join(' ')} O que depende disso não aparece abaixo.</p>` : ''}
    <${Cartoes} itens=${[c ? [`${c.saldo < 0 ? 'Faltou' : 'Sobrou'} em caixa, fim de ${c.ano}`, curto(Math.abs(c.saldo)), 'dinheiro de impostos', c.saldo < 0 ? 'red' : 'green', () => verCaixa(c)] : null, painel ? ['Contas vencidas hoje', curto(vencido), `${n(painel.atrasado.credores)} fornecedores esperando`, vencido > 0 ? 'red' : '', { fontes: [fila('atrasado')] }] : null,
      parcelas ? [`Parcelas e juros em ${r.ano}`, curto(parcelas.v), dataBusca ? `pagos até ${dataBusca}` : 'dos empréstimos', '', { fontes: [{ consulta: 'empenho-emitido', ano: r.ano, somar: /valor pago|^pago/, filtros: [{ r: /^descricao despesa/, v: [...new Set(parcelas.itens.map((x) => x.d))] }] }] }] : null,
      sobe == null ? null : [`Arrecadação em ${a.ano}`, mudouTexto(sobe), a.bimestre < 6 ? `até ${ateMes(a.bimestre)}, sobre o mesmo período de ${antes.ano}` : `sobre ${antes.ano}`, sobe > 0 ? 'green' : sobe < 0 ? 'red' : '', { fontes: [siconfi([a, antes].map((x) => [nomeAno(x), 'Arrecadado', x.receita]))] }]]} />
    <h3>${l.length ? 'Maiores problemas, do mais grave ao menos grave' : 'Maiores problemas'}</h3>
    ${l.length ? l.map((p, i) => { const [ver, unidade, grafico] = GRAFICOS[p.id]; return html`<${Problema} key=${p.id} i=${i} p=${p} ver=${ver} unidade=${unidade}>${grafico()}<//>`; }) : html`<p class="vs-vazio">Nada para mostrar com os dados de hoje.</p>`}
    <div class="vs-fatos-grade">
      ${d.extras?.limites.length ? html`<${Quadro} titulo=${d.extras.limites.every((x) => (x.minimo ? x.pc >= x.limite : x.pc <= x.limite)) ? 'O que está bem' : 'Limites da lei'} nota="Limites da lei no relatório mais novo. O traço marca o limite."><${Limites} itens=${d.extras.limites} /><//>` : ''}
      ${regiao ? html`<${Quadro} titulo="Comparada com cidades da região" nota=${`De cada R$ 100 gastos em ${regiao.ano}, quanto foi para parcelas e juros.`}><${Barras} itens=${regiao.l.map((x) => ({ nome: x.nome, v: x.pc, cor: x.nome === 'Indaial' ? AZUL : CINZA, rotulo: `R$ ${x.pc.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, dica: `${reais(x.parcelas)} de ${reais(x.total)}`, ver: { fontes: [siconfi([[`${x.nome}, ${regiao.ano}`, 'Parcelas e juros', x.parcelas], [`${x.nome}, ${regiao.ano}`, 'Gasto total', x.total]])] } }))} /><//>` : ''}
      ${vencido > 0 ? html`<${EseE} vencido=${vencido} />` : ''}
      <${Quadro} titulo="O que a Prefeitura anunciou" nota=${`Quanto o prefeito estima economizar ou receber a mais, na imprensa, em ${dataBR(NOTICIA.data)}.`}><ul class="vs-diag-medidas">${NOTICIA.medidas.map(([t, v]) => html`<li><span>${t}</span><b>${v}</b></li>`)}</ul><p class="note"><a href=${NOTICIA.link} target="_blank" rel="noopener noreferrer">Abrir a notícia</a></p><//>
    </div>
    <p class="note">Os problemas, a ordem e os textos seguem regras fixas e mudam sozinhos quando chegam dados novos. As sugestões são ideias, não um parecer técnico. ${dataBusca ? `Dados do portal buscados em ${dataBusca}. ` : ''}Mais detalhes em <button type="button" class="link-btn" onClick=${() => irPara('dividas')}>Dívidas</button> e <button type="button" class="link-btn" onClick=${() => irPara('contas')}>Contas do município</button>.</p></div>`;
}
