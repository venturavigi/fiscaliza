/* Aba Transparência: "Últimos lançamentos", na Visão geral. Tudo o que tem o dia, de qualquer tipo, em uma lista só: portal, fila de fornecedores e Diário Oficial dos Municípios.
   As linhas vêm do banco (transp_ultimos, supabase/transparencia-ultimos.sql); a lista é montada em ultimos-regras.js. */
import { html, useState, S, q, dataBR, hojeISO } from './base.js?v=70645680';
import { reais } from './transparencia-regras.js?v=6abe74c9';
import { colunaDe } from './anos-regras.js?v=d36f419f';
import { orgaoBonito } from './visao-regras.js?v=78cb6dd6';
import { consertar } from './conferencia-regras.js?v=9c823c64';
import { COM_DIA, tabelasComDia, juntarUltimos } from './ultimos-regras.js?v=340e85f9';
import { Quadro } from './transparencia-pecas.js?v=b21fcdfd';
import { tabelasDe, useBusca } from './transparencia-anos.js?v=440a226f';
import { contratosDoDiario } from './transparencia-contratos.js?v=1faf093b';
import { Lista } from './transparencia-novas.js?v=b4dbe823';

const DIAS = [7, 15, 30], PREFEITURA = /^municipio de indaial/i;
async function buscar(dias) {
  const hoje = hojeISO(), ts = tabelasComDia(await tabelasDe(Object.keys(COM_DIA)), hoje);
  const [r, contratos] = await Promise.all([q(S.sb.rpc('transp_ultimos', { p_tabelas: ts.map((t) => ({ tabela: t.id, c: colunaDe(t.colunas, COM_DIA[t.consulta].data) })), p_dias: dias })), contratosDoDiario().catch(() => [])]), porId = new Map(contratos.filter((x) => !x.portal).map((x) => [x.id, x]));
  // O contrato do Diário já lido pela parte "Contratos" traz a empresa e, às vezes, o valor.
  const l = juntarUltimos(r, ts, hoje).map((x) => { const c = x.tipo === 'Contrato' && porId.get(x.diario.id); return c ? { ...x, contrato: c, nome: c.empresa || x.nome, v: c.valor || x.v } : x; });
  return { l, desde: r?.desde, portal: r?.portal };
}
/* Clicar na linha abre a ficha dela, igual às outras partes da aba. */
function abrir(x) {
  if (x.contrato) return { contrato: x.contrato };
  if (x.fila) return { fila: x.fila };
  if (x.diario) return { titulo: x.diario.titulo, valor: x.v ? reais(x.v) : '', campos: [['Publicado em', dataBR(x.d)], ['Tipo', x.tipo]], publicacao: x.diario.u };
  if (COM_DIA[x.slug].juntar) return { titulo: x.oque, valor: reais(x.v), dica: `Entrou em ${dataBR(x.d)}`, fontes: [{ consulta: x.slug, ano: x.ano, somar: COM_DIA[x.slug].v, filtros: [{ r: COM_DIA[x.slug].data, comeca: x.d }, { r: COM_DIA[x.slug].oque, v: [x.oque] }, { r: COM_DIA[x.slug].entidade, v: [x.entidade] }] }] };
  const link = x.linha.find((v) => /^https:\/\//.test(v || ''));
  return { linha: { f: { slug: x.slug, ano: x.ano, nome: x.tipo, colunas: x.tabela.colunas }, l: x.linha, link } };
}
export function Ultimos({ entidade }) {
  const [dias, setDias] = useState(DIAS[0]), [tipo, setTipo] = useState(''), [r, erro] = useBusca(() => buscar(dias), dias);
  const doOrgao = (r?.l || []).filter((x) => !entidade || x.entidade === entidade || (x.diario && PREFEITURA.test(entidade))), quantos = new Map(); for (const x of doOrgao) quantos.set(x.tipo, (quantos.get(x.tipo) || 0) + 1);
  const itens = doOrgao.filter((x) => !tipo || x.tipo === tipo);
  return html`<${Quadro} largo titulo="Últimos lançamentos" nota=${`Todos os tipos juntos, do mais novo para o mais antigo, seja qual for o ano escolhido no alto.${r?.portal ? ` O portal vai até ${dataBR(r.portal)}, pela última busca; o Diário Oficial chega sozinho.` : ''} O mesmo gasto pode aparecer como empenho, conta a pagar e pagamento: não some a lista.`}>
    ${erro ? html`<p class="red">${/transp_ultimos/.test(erro) ? 'Falta preparar o banco para esta parte (arquivo supabase/transparencia-ultimos.sql).' : erro}</p>` : ''}
    ${!r ? (erro ? '' : html`<p class="vs-vazio">Buscando os últimos lançamentos…</p>`) : html`<${Lista} key=${tipo + dias + entidade} arquivo="ultimos-lancamentos" limite=${10} rotulo="Procurar nestes lançamentos" itens=${itens} ver=${abrir}
      filtros=${html`<label class="vs-linha">Mostrar <select value=${tipo} onChange=${(e) => setTipo(e.target.value)}><option value="" selected=${!tipo}>Todos os tipos</option>${[...quantos].sort((a, b) => a[0].localeCompare(b[0])).map(([t, k]) => html`<option value=${t} selected=${t === tipo}>${t} (${k})</option>`)}${tipo && !quantos.has(tipo) ? html`<option value=${tipo} selected>${tipo} (0)</option>` : ''}</select></label>
        <label class="vs-linha">Período <select value=${dias} onChange=${(e) => setDias(Number(e.target.value))}>${DIAS.map((d) => html`<option value=${d} selected=${d === dias}>Últimos ${d} dias</option>`)}</select></label>`}
      colunas=${[{ t: 'Data', de: (x) => x.d, tipo: 'data' }, { t: 'Tipo', de: (x) => x.tipo }, { t: 'Empresa ou pessoa', de: (x) => consertar(x.nome) }, { t: 'O que é', de: (x) => consertar(x.oque), ver: (x) => html`<span class="vs-tr-corta">${consertar(x.oque) || '-'}</span>` }, { t: 'Valor', de: (x) => x.v || null, tipo: 'dinheiro' }, { t: 'Órgão', de: (x) => (x.entidade ? orgaoBonito(x.entidade) : '') }]} />`}<//>`;
}
