/* Aba Transparência: parcerias, convênios e os documentos do orçamento e das auditorias, das consultas guardadas. */
import { html, useState, dataBR, qtd } from './base.js?v=1b00bd99';
import { reais, curto, nomeIgual } from './transparencia-regras.js?v=1bb4eb46';
import { consulta } from './consultas-regras.js?v=f61e8db6';
import { colunaDe, documentosDe } from './anos-regras.js?v=75ad046a';
import { n, Quadro, Cartoes, Barras } from './transparencia-pecas.js?v=517d5e1f';
import { linhasDaTabela } from './transparencia-contratos.js?v=c29745da';
import { tabelasDe, useBusca } from './transparencia-anos.js?v=9fc59af9';
import { useBuscaAba } from './transparencia-filtro.js?v=c00ae1c3';

/* As tabelas com as linhas dentro. São pequenas: no máximo alguns milhares de linhas. */
export const comLinhas = async (slugs) => Promise.all((await tabelasDe(slugs)).map(async (t) => ({ ...t, linhas: await linhasDaTabela(t.id) })));
const Portal = ({ slug, children }) => { const c = consulta(slug); return c ? html`<a href=${c.link} target="_blank" rel="noopener noreferrer">${children || 'Abrir no portal'}</a>` : ''; };
export const Falta = ({ slug }) => html`<p class="vs-vazio">Ainda não foi buscado. Busque em <b>Buscar no portal</b> ou <${Portal} slug=${slug}>veja direto no portal<//>.</p>`;

function ListaDocumentos({ docs, grupos: comGrupo }) {
  const [mais, setMais] = useState(20), [busca, setBusca, casa] = useBuscaAba(() => setMais(20)), vistos = docs.filter((d) => casa(`${d.grupo} ${d.nome} ${d.resumo || ''} ${d.data || ''} ${dataBR(d.data) || ''}`));
  return html`<div class="vs-ruas-busca"><input type="search" placeholder="Procurar pelo nome, número ou ano" aria-label="Procurar documento" value=${busca} onInput=${(e) => setBusca(e.target.value)} /><small class="muted">${qtd(vistos.length, 'documento', 'documentos')}</small></div>
    <ul class="vs-tr-guia" data-achados=${vistos.length}>${vistos.slice(0, mais).map((d) => html`<li>${d.link ? html`<a href=${d.link} target="_blank" rel="noopener noreferrer"><b>${d.nome}</b></a>` : html`<b>${d.nome}</b>`}<p class="note">${[comGrupo && d.grupo, /^\d{4}-\d\d-\d\d/.test(d.data) ? dataBR(d.data) : d.data].filter(Boolean).join(' · ')}</p>${d.resumo ? html`<p class="note">${d.resumo}</p>` : ''}</li>`)}</ul>
    ${vistos.length > mais ? html`<p class="vs-acoes"><button type="button" onClick=${() => setMais(mais + 40)}>Mostrar mais (${n(vistos.length - mais)})</button></p>` : ''}`;
}
const maisNovos = (l) => [...l].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));

/* ---------- Parcerias ---------- */
export function Parcerias({ onAbrir }) {
  const [ts, erro] = useBusca(() => comLinhas(['transf-terceiros-convenios-com-repasse', 'convenios', 'termos-de-fomento-colaboracao'])), [ano, setAno] = useState(0);
  if (!ts) return erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`;
  const rep = ts.filter((t) => t.consulta === 'transf-terceiros-convenios-com-repasse'), anos = [...new Set(rep.map((t) => t.ano))], a1 = anos.includes(ano) ? ano : anos[0];
  const lista = rep.filter((t) => t.ano === a1).flatMap((t) => { const [nome, objeto, fim, total, emp, liq] = [/beneficiad|convenente/, /^objeto/, /final|fim/, /total da transferencia|^valor/, /empenhado/, /liquidado/].map((r) => colunaDe(t.colunas, r)), v = (l, i) => (i < 0 ? null : l[i]); return t.linhas.map((l) => ({ nome: v(l, nome) || '-', objeto: v(l, objeto) || '', fim: v(l, fim), total: Number(v(l, total)) || 0, emp: Number(v(l, emp)) || 0, liq: Number(v(l, liq)) || 0 })); }).sort((a, b) => b.total - a.total);
  const abre = (nome, somar = /total da transferencia|^valor/) => ({ fontes: [{ consulta: 'transf-terceiros-convenios-com-repasse', ano: a1, somar, filtros: nome ? [{ r: /beneficiad|convenente/, nome: [nomeIgual(nome)] }] : [] }] });
  const soma = (k) => lista.reduce((s, x) => s + x[k], 0), docs = (slug) => maisNovos(ts.filter((t) => t.consulta === slug).flatMap((t) => documentosDe(t, t.linhas)));
  const conv = docs('convenios'), termos = docs('termos-de-fomento-colaboracao');
  return html`${anos.length > 1 ? html`<div class="vs-ruas-busca"><label class="vs-linha">Ano <select value=${a1} onChange=${(e) => setAno(Number(e.target.value))}>${anos.map((a) => html`<option value=${a} selected=${a === a1}>${a}</option>`)}</select></label></div>` : ''}
    ${lista.length ? html`<${Cartoes} num=${2001} itens=${[['Combinado em ' + a1, curto(soma('total')), `${qtd(lista.length, 'repasse', 'repasses')} a associações e entidades`, '', abre()], ['Já prestado', curto(soma('liq')), 'serviço conferido, liberado para pagar', '', abre(null, /liquidado/)], ['Falta', curto(soma('total') - soma('liq')), 'do valor combinado', '', abre(null, /saldo/)]]} />
      <${Quadro} num=${2002} largo titulo="Quem recebe" nota="A barra é o valor combinado."><${Barras} itens=${lista.slice(0, 15).map((x) => ({ nome: x.nome, v: x.total, rotulo: `${curto(x.total)}, ${Math.round((x.liq / (x.total || 1)) * 100)}% prestado`, dica: x.objeto, ver: { empresa: { nome: x.nome, cnpj: null, chave: nomeIgual(x.nome) }, ...abre(x.nome) } }))} /><//>
      <${Quadro} num=${2003} largo titulo="Para que é o dinheiro"><ul class="vs-tr-guia">${lista.map((x) => html`<li><b>${x.nome}</b><p class="note">${x.objeto}</p><small>${reais(x.total)}${x.fim ? `, até ${dataBR(x.fim)}` : ''}. Já prestado: ${reais(x.liq)}.</small></li>`)}</ul><//>` : html`<${Quadro} num=${2002} largo titulo="Repasses a entidades"><${Falta} slug="transf-terceiros-convenios-com-repasse" /><//>`}
    <${Quadro} num=${2004} largo titulo="Termos de fomento e colaboração" nota="Os documentos das parcerias com associações.">${termos.length ? html`<${ListaDocumentos} docs=${termos} grupos />` : html`<${Falta} slug="termos-de-fomento-colaboracao" />`}<//>
    <${Quadro} num=${2005} largo titulo="Convênios" nota="Os documentos dos convênios firmados pela Prefeitura.">${conv.length ? html`<${ListaDocumentos} docs=${conv} grupos />` : html`<${Falta} slug="convenios" />`}<//>`;
}

/* ---------- Documentos ---------- */
const DOCS = ['lei-orcamentaria-anual-loa', 'lei-diretrizes-orcamentarias-ldo', 'plano-plurianual-ppa', 'inspecoes-e-auditorias-internas', 'prestacao-de-contas-anual', 'gestao-fiscal'];
export function DocumentosPublicos() {
  const [ts, erro] = useBusca(() => comLinhas(DOCS));
  if (!ts) return erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`;
  return html`<p class="note">O app guarda o nome, o ano ou a data e o link de cada documento. O documento inteiro abre no portal.</p>
    ${DOCS.map((slug, i) => { const c = consulta(slug), t = ts.filter((x) => x.consulta === slug), docs = maisNovos(t.flatMap((x) => documentosDe(x, x.linhas))); return html`<${Quadro} key=${slug} num=${2301 + i} largo titulo=${c?.nome || slug} nota=${c?.para}>${docs.length ? html`<${ListaDocumentos} docs=${docs} grupos />` : html`<${Falta} slug=${slug} />`}<//>`; })}`;
}
