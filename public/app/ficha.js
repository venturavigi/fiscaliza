/* A janela de uma linha: tudo o que o app sabe dela, em campos. Usada nas tabelas que não têm uma tela própria para abrir (Histórico, Ruas). A Transparência tem a dela, com as origens (transparencia-ficha.js). */
import { html, Janela } from './base.js?v=4dce7c72';

/* campos: [[nome, valor, endereço ou null]]; os vazios não aparecem. */
export const Campos = ({ campos }) => html`<dl class="vs-campos">${campos.filter((x) => x && x[1] != null && x[1] !== '').map(([t, v, u]) => html`<div><dt>${t}</dt><dd>${u ? html`<a href=${u} target="_blank" rel="noopener noreferrer">${v}</a>` : v}</dd></div>`)}</dl>`;
export const Ficha = ({ titulo, campos, onFechar, children }) => html`<${Janela} titulo=${titulo} onFechar=${onFechar}><${Campos} campos=${campos} />${children}<//>`;
/* Para pôr no <tr>: clicar abre; botões, links e texto sendo selecionado continuam como são. */
export const linhaQueAbre = (abrir, dica = 'Ver tudo desta linha') => ({ class: 'abre', tabindex: 0, title: dica, onClick: (e) => { if (!e.target.closest('a,button,input') && !String(getSelection())) abrir(); }, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) abrir(); } });
