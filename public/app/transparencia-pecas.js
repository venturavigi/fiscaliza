/* Peças que as partes da aba Transparência dividem: quadros, cartões, gráficos em HTML e o Excel. */
import { html, S } from './base.js?v=9';
import { semaforo, reais, curto } from './transparencia-regras.js?v=1';

export const n = (x) => Number(x || 0).toLocaleString('pt-BR'), mb = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
export const administrador = () => S.perfil?.nivel === 'administrador';
export const cnpjBR = (c) => (c ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : '');
export const Quadro = ({ titulo, nota, largo, linha, children }) => html`<section class=${'vs-fato' + (largo ? ' largo' : '') + (linha ? ' linha' : '')}><h4>${titulo}</h4>${nota ? html`<p class="note">${nota}</p>` : ''}${children}</section>`;
export const Cartoes = ({ itens }) => html`<div class="vs-emp-cartoes vs-tr-cartoes">${itens.map(([t, v, s, cor]) => html`<div><small>${t}</small><b class=${cor || ''}>${v}</b><small>${s}</small></div>`)}</div>`;
/* Barras deitadas. Com `parte`, o pedaço vencido aparece em vermelho dentro da barra. */
export function Barras({ itens, cor = 'var(--s1)' }) {
  const max = Math.max(1, ...itens.map((x) => x.v));
  if (!itens.length) return html`<p class="vs-vazio">Nada para mostrar.</p>`;
  return html`<ul class="vs-barras">${itens.map((x) => { const l = (v) => (v > 0 ? Math.max(0.6, (v / max) * 100) : 0) + '%', d = html`<span class="nome">${x.nome}</span><span class="valor">${x.rotulo ?? reais(x.v)}</span>
      <span class="trilho vs-tr-trilho">${x.parte > 0 ? html`<i style=${`width:${l(x.parte)};background:#dc2626`}></i>` : ''}<i style=${`width:${l(x.v - (x.parte || 0))};background:${x.cor || cor}`}></i></span>`;
    return html`<li title=${x.dica || null}>${x.ir ? html`<button type="button" onClick=${x.ir}>${d}</button>` : html`<div>${d}</div>`}</li>`; })}</ul>`;
}
export const Legenda = ({ itens }) => html`<p class="vs-fato-legenda">${itens.map(([t, c]) => html`<span><i style=${'background:' + c}></i>${t}</span>`)}</p>`;
/* Colunas em pé, uma ou duas séries: [{ nome, dica, v: [n, n] }]. */
export function Colunas({ itens, cores, rotulo = curto, aria }) {
  const max = Math.max(1, ...itens.flatMap((x) => x.v));
  return html`<div class=${'vs-tr-colunas' + (itens.length > 8 ? ' muitas' : '')} role="img" aria-label=${aria}>${itens.map((x) => html`<div title=${x.dica}><small>${x.v[0] ? rotulo(x.v[0]) : ''}</small>
    <span>${x.v.map((v, i) => html`<i style=${`height:${v > 0 ? Math.max(2, (v / max) * 150) : 0}px;background:${x.cor || cores[i]}`}></i>`)}</span><b>${x.nome}</b></div>`)}</div>`;
}
export const Sinal = ({ r }) => { const [c, t] = semaforo(r); return html`<span class=${'vs-risco ' + c}>${t}</span>`; };

/* A marca de um envio: o resumo (sha-256) do que foi lido. O mesmo conteúdo dá a mesma marca, mesmo salvo de novo no portal ou com outro nome. */
export async function marcaDe(conteudo) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(conteudo))); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

export async function baixarExcel(nome, abas) {
  const { montarXLSX } = await import('./planilha.js?v=2');
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([montarXLSX(abas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  l.download = nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 60000);
}
