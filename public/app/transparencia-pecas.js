/* Peças que as partes da aba Transparência dividem: quadros, cartões, gráficos em HTML e o Excel. */
import { html, S, dataBR } from './base.js?v=1b00bd99';
import { semaforo, reais, curto } from './transparencia-regras.js?v=1bb4eb46';

export const n = (x) => Number(x || 0).toLocaleString('pt-BR'), mb = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
export const administrador = () => S.perfil?.nivel === 'administrador';
export const cnpjBR = (c) => (c ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : '');
/* PROVISÓRIO: um número em cada elemento, para o dono dizer qual tirar ("apague o 305"). Cada número é fixo: não muda quando outro sai, e número tirado não volta a ser usado.
   A centena é a parte da aba; os cartões ganham .1, .2… Para sumir com todos de uma vez: NUMERADOS = false. tests/conferencia.test.mjs confere que nenhum se repete. */
export const NUMERADOS = false;
export const Num = ({ n: x }) => (NUMERADOS && x ? html`<span class="vs-tr-n">${x}</span>` : '');
/* Todo indicador abre a janela "De onde vem" (transparencia-origem.js) com os lançamentos que formam o valor. ver: o que abrir, ou uma função que devolve isso:
   { titulo, valor, nota, campos: [[nome, valor, endereço]], publicacao: endereço no Diário, empresa: { nome, cnpj, chave }, fontes: [{ consulta, ano, filtros, somar } | { ordem: {…} } | { atos: {…} } | { nome, colunas, linhas, links, link, cada }] },
   ou só { contrato }, { fila }, { receita } ou { linha }: a ficha é montada em transparencia-ficha.js. Toda linha da janela abre a ficha dela, e assim por diante; `cada(i)` diz o que a linha i abre.
   Aberta de dentro da janela, a nova entra por cima, com "Voltar". */
export const abrirOrigem = (o) => dispatchEvent(new CustomEvent('vs-tr-origem', { detail: o }));
export function clicou(e, { ver, ir, titulo, valor, dica }, i = 0) {
  if (ir) { ir(e); return; }
  abrirOrigem({ quadro: e.currentTarget.closest('.vs-fato')?.querySelector('h4 .t')?.textContent || '', titulo, valor, dica, ...(typeof ver === 'function' ? ver(i) : ver) });
}
export const Quadro = ({ num, titulo, nota, largo, linha, children }) => html`<section class=${'vs-fato' + (largo ? ' largo' : '') + (linha ? ' linha' : '')}><h4><${Num} n=${num} /><span class="t">${titulo}</span></h4>${nota ? html`<p class="note">${nota}</p>` : ''}${children}</section>`;
/* itens: [[título, valor, explicação, cor, ver]]; null guarda o lugar de um cartão que hoje não aparece, para os números não mudarem. */
export const Cartoes = ({ num, itens }) => html`<div class="vs-emp-cartoes vs-tr-cartoes">${itens.map((x, i) => { if (!x) return ''; const [t, v, s, cor, ver] = x; return html`<button type="button" class="cartao" title="Ver de onde vem" onClick=${(e) => clicou(e, { ver, titulo: t, valor: v, dica: s })}><small><${Num} n=${num && `${num}.${i + 1}`} />${t}</small><b class=${cor || ''}>${v}</b><small>${s}</small></button>`; })}</div>`;
/* Barras deitadas. Com `parte`, o pedaço vencido aparece em vermelho dentro da barra. */
export function Barras({ itens, cor = 'var(--s1)' }) {
  const max = Math.max(1, ...itens.map((x) => x.v));
  if (!itens.length) return html`<p class="vs-vazio">Nada para mostrar.</p>`;
  return html`<ul class="vs-barras">${itens.map((x) => { const l = (v) => (v > 0 ? Math.max(0.6, (v / max) * 100) : 0) + '%';
    return html`<li title=${x.dica || null}><button type="button" onClick=${(e) => clicou(e, { ver: x.ver, ir: x.ir, titulo: x.nome, valor: x.rotulo ?? reais(x.v), dica: x.dica })}><span class="nome">${x.nome}</span><span class="valor">${x.rotulo ?? reais(x.v)}</span>
      <span class="trilho vs-tr-trilho">${x.parte > 0 ? html`<i style=${`width:${l(x.parte)};background:#dc2626`}></i>` : ''}<i style=${`width:${l(x.v - (x.parte || 0))};background:${x.cor || cor}`}></i></span></button></li>`; })}</ul>`;
}
export const Legenda = ({ itens }) => html`<p class="vs-fato-legenda">${itens.map(([t, c]) => html`<span><i style=${'background:' + c}></i>${t}</span>`)}</p>`;
/* Colunas em pé, uma ou duas séries: [{ nome, dica, v: [n, n], ver }]. ver(i) recebe a série clicada. todos: escreve o valor das duas séries. */
export function Colunas({ itens, cores, rotulo = curto, aria, alto = 150, todos }) {
  const max = Math.max(1, ...itens.flatMap((x) => x.v));
  return html`<div class=${'vs-tr-colunas' + (itens.length > 8 ? ' muitas' : '')} role="group" aria-label=${aria}>${itens.map((x) => html`<button type="button" title=${x.dica} aria-label=${x.dica} onClick=${(e) => { const i = Number(e.target.dataset?.i || 0); clicou(e, { ver: x.ver, titulo: `${aria}, ${x.nome}`, valor: rotulo(x.v[i]), dica: x.dica }, i); }}><small>${todos ? x.v.map((v) => rotulo(v)).join(' / ') : x.v[0] ? rotulo(x.v[0]) : ''}</small>
    <span>${x.v.map((v, i) => html`<i data-i=${i} style=${`height:${v > 0 ? Math.max(2, (v / max) * alto) : 0}px;background:${x.cor || cores[i]}`}></i>`)}</span><b>${x.nome}</b></button>`)}</div>`;
}
/* Uma linha de tabela que abre a origem, também com o teclado. */
export const linhaAbre = (ver, dica, ir) => ({ class: 'abre', tabindex: 0, title: dica || null, onClick: (e) => { if (!e.target.closest('a,button,input') && !String(getSelection())) clicou(e, { ver, ir }); }, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) clicou(e, { ver, ir }); } });
/* Fonte de uma lista que já está na tela: linhas do Diário, do PNCP ou do Tesouro. */
export const mostrar = (v, tipo) => (v == null || v === '' ? '-' : tipo === 'dinheiro' && typeof v === 'number' ? reais(v) : tipo === 'data' ? dataBR(v) || v : typeof v === 'number' && Math.abs(v) < 1e9 ? n(v) : String(v));
export const fonteLista = (nome, colunas, linhas, mais = {}) => ({ nome, colunas, linhas, ...mais });
export const Sinal = ({ r }) => { const [c, t] = semaforo(r); return html`<span class=${'vs-risco ' + c}>${t}</span>`; };

/* A marca de um envio: o resumo (sha-256) do que foi lido. O mesmo conteúdo dá a mesma marca, mesmo salvo de novo no portal ou com outro nome. */
export async function marcaDe(conteudo) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(conteudo))); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

export async function baixarExcel(nome, abas) {
  const { montarXLSX } = await import('./planilha.js?v=74e0d585');
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([montarXLSX(abas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  l.download = nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 60000);
}
