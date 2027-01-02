/* Ordem das tabelas: clicar no título de uma coluna ordena por ela, e clicar de novo inverte. Nada na tela indica isso, a pedido do dono.
   A ordem vale para a lista inteira, nunca só para as linhas que já aparecem: quem mostra em partes corta depois de ordenar, e quem busca do banco em
   partes traz todas as linhas antes. Testado em tests/ordenar.test.mjs. */
import { useState } from '../vendor/preact-htm.mjs?v=9ba34bb6';

const textos = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
const vazio = (v) => v == null || v === '' || v === '-' || v === '—' || (typeof v === 'number' && Number.isNaN(v));
const DATA = /^\d{4}-\d\d(-\d\d|$)/;
/* Número e data começam pelo maior (ou mais novo); texto, de A a Z. Sem valor fica sempre no fim; no empate, vale a ordem que já estava. */
export function ordenarPor(itens, valor, inverte = false) {
  const l = itens.map((x) => { const v = valor(x); return { x, v: typeof v === 'boolean' ? Number(v) : v }; }), cheios = l.filter((a) => !vazio(a.v));
  const numeros = cheios.every((a) => typeof a.v === 'number'), desce = (numeros || cheios.every((a) => DATA.test(a.v))) !== inverte, s = desce ? -1 : 1;
  cheios.sort((a, b) => s * (numeros ? a.v - b.v : textos.compare(String(a.v), String(b.v))));
  return [...cheios, ...l.filter((a) => vazio(a.v))].map((a) => a.x);
}
/* O próximo estado ao clicar na coluna k. Se a lista já está nessa ordem, inverte logo, para o clique nunca parecer sem efeito. */
export function proximaOrdem(atual, k, itens, valor) {
  if (atual.k === k) return { k, inverte: !atual.inverte };
  const l = ordenarPor(itens, (x) => valor(x, k));
  return { k, inverte: l.length > 1 && l.every((x, i) => x === itens[i]) };
}
/* Para quem busca as linhas do banco em partes: `ordem.k` diz se há ordem escolhida (aí é preciso trazer tudo).
   valor(x, k): o que comparar. ids: o k de cada coluna, na posição dela; sem ids, k é a posição; null não ordena. */
export function useOrdem() {
  const [ordem, setOrdem] = useState({ k: null, inverte: false });
  return { ordem, ordenar: (itens, valor) => (ordem.k == null ? itens : ordenarPor(itens, (x) => valor(x, ordem.k), ordem.inverte)),
    clicar: (itens, valor, ids) => (e) => { const th = e.target.closest('th'), k = th && (ids ? ids[th.cellIndex] : th.cellIndex); if (k == null || e.target.closest('input,select,button,a')) return; setOrdem(proximaOrdem(ordem, k, itens, valor)); } };
}
/* <${Ordem} itens=${lista} por=${[(x) => x.nome, (x) => x.valor, null]}>${(l, clicar) => html`<table><thead onClick=${clicar}>… ${l.map(…)}`}<//>
   por: uma função por coluna, na ordem dos títulos; null na coluna que não ordena (botões, caixas). */
export function Ordem({ itens, por, children }) {
  const { ordenar, clicar } = useOrdem(), valor = (x, k) => por[k]?.(x), f = Array.isArray(children) ? children.find((c) => typeof c === 'function') : children;
  return f(ordenar(itens, valor), clicar(itens, valor, por.map((p, i) => (p ? i : null))));
}
