/* A caixa de busca no alto de cada aba da Transparência, que procura só no que está naquela aba.
   Dois jeitos, juntos: as listas que mostram uma parte por vez filtram os dados inteiros (useBuscaAba) e escrevem quantos acharam em `data-achados`;
   o resto, que já está todo na tela (barras, cartões, tabelas pequenas), é escondido aqui, linha por linha, com o atributo `data-fora`. */
import { html, useState, useEffect, useRef } from './base.js?v=33191a70';
import { createContext, useContext, useLayoutEffect } from '../vendor/preact-htm.mjs?v=9ba34bb6';
import { palavras, casaTexto } from './filtro-regras.js?v=7a55444a';
import { n } from './transparencia-pecas.js?v=eaeb61f0';

const Filtro = createContext(null);
/* → [busca, mudar, casa(texto)]. Fora de uma aba com caixa, a lista tem a busca dela. reiniciar: volta a lista ao começo quando a busca muda. */
export function useBuscaAba(reiniciar) {
  const aba = useContext(Filtro), [minha, setMinha] = useState(''), busca = aba ? aba.busca : minha, ps = palavras(busca);
  useEffect(() => { reiniciar?.(); }, [busca]);
  return [busca, aba ? aba.mudar : setMinha, (texto) => casaTexto(texto, ps)];
}

const LINHAS = 'tbody tr:not(.grupo), li, .cartao', dicas = (el) => [el.matches('li') ? el.title : '', ...[...el.querySelectorAll('td[title], li[title]')].map((x) => x.title)].join(' '), texto = (el) => (el.matches('tr') ? [...el.cells].map((c) => c.textContent).join(' ') : el.textContent) + ' ' + dicas(el);
/* Esconde o que não tem as palavras → { achados, carregando }. */
function filtrar(raiz, ps) {
  for (const x of raiz.querySelectorAll('[data-fora]')) x.removeAttribute('data-fora');
  if (!ps.length) return null;
  const casa = (t) => casaTexto(t, ps), fora = (el) => el.setAttribute('data-fora', ''), daAba = (el) => !el.closest('dialog, .vs-tr-como'), carregando = [...raiz.querySelectorAll('.vs-vazio')].some((x) => daAba(x) && x.textContent.trim().endsWith('…')); let achados = 0;
  const area = (el, linhas) => { // esconde as linhas que não têm as palavras e as listas que ficaram vazias
    let k = 0; const caixas = new Map();
    for (const l of linhas) { const ok = casa(texto(l)), c = l.closest('table')?.closest('.scroll') || l.closest('table, ul, ol, .vs-emp-cartoes'); if (ok) { k++; const d = l.closest('details'); if (d) d.open = true; } else fora(l); if (c && c !== el) caixas.set(c, caixas.get(c) || ok); }
    for (const [c, ok] of caixas) if (!ok) fora(c);
    for (const g of el.querySelectorAll('tr.grupo')) if (![...g.parentElement.children].some((x) => x !== g && !x.hasAttribute('data-fora'))) fora(g);
    return k;
  };
  const soltas = (el, dentro) => [...el.querySelectorAll(LINHAS)].filter((l) => daAba(l) && !l.closest('[data-achados]') && (dentro || !l.closest('.vs-fato')) && !l.parentElement.closest(LINHAS));
  for (const f of raiz.querySelectorAll('.vs-fato')) {
    if (!daAba(f) || f.parentElement.closest('.vs-fato')) continue;
    const listas = [...f.querySelectorAll('[data-achados]')].reduce((s, x) => s + Number(x.dataset.achados), 0);
    if (casa(f.querySelector('h4 .t')?.textContent)) { achados += listas || 1; continue; } // o nome do quadro tem as palavras: ele fica inteiro
    let k = listas + area(f, soltas(f, true)); if (!k && [...f.querySelectorAll('.vs-tr-colunas > button')].some((x) => casa(x.title))) k = 1;
    if (k) achados += k; else fora(f);
  }
  return { achados: achados + area(raiz, soltas(raiz)), carregando };
}
/* nome: a aba, para a pessoa saber onde está procurando · inicial/aoMudar: guarda a busca de quem abre uma empresa e volta · emTudo(busca): leva para "Procurar em tudo". */
export function BuscaDaAba({ nome, dica, inicial = '', aoMudar, emTudo, foco, children }) {
  const [escrito, setEscrito] = useState(inicial), [busca, setBusca] = useState(inicial), [r, setR] = useState(null), raiz = useRef(null), ps = palavras(busca), mudar = (t) => { setEscrito(t); setBusca(t); };
  useEffect(() => { const t = setTimeout(() => setBusca(escrito), escrito ? 200 : 0); return () => clearTimeout(t); }, [escrito]);
  useEffect(() => { aoMudar?.(busca); }, [busca]);
  // A tela muda sozinha (dados que chegam, "Mostrar mais", ordem): cada mudança é filtrada de novo. Esconder não conta como mudança, então isto não gira em falso.
  useLayoutEffect(() => {
    const el = raiz.current; let t = 0; const passar = () => { t = 0; const x = filtrar(el, ps); setR((y) => (y?.achados === x?.achados && y?.carregando === x?.carregando ? y : x)); };
    passar(); if (!ps.length) return;
    const o = new MutationObserver(() => { t ||= setTimeout(passar, 30); }); o.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-achados', 'title'] });
    return () => { o.disconnect(); clearTimeout(t); };
  }, [ps.join('|')]);
  const onde = nome === 'esta empresa' ? 'nesta empresa' : 'em ' + nome, k = r?.achados, frase = !r ? '' : k ? `${onde}.${r.carregando ? ' Ainda carregando uma parte…' : ''}` : r.carregando ? 'Procurando…' : `Nada encontrado ${onde}.`;
  return html`<div class="vs-tr-procura vs-tr-naaba" role="search"><input type="search" placeholder=${dica || 'Procurar ' + onde} aria-label=${'Procurar ' + onde} value=${escrito} autofocus=${foco} onInput=${(e) => setEscrito(e.target.value)} /></div>
    ${ps.length && r ? html`<p class="vs-tr-achou"><span role="status"><b>${k ? `${n(k)} ${k === 1 ? 'resultado' : 'resultados'} ` : ''}</b>${frase}</span> <button type="button" class="link-btn" onClick=${() => emTudo(busca.trim())}>Procurar em toda a Transparência</button></p>` : ''}
    <div class="vs-tr-aba" ref=${raiz}><${Filtro.Provider} value=${{ busca, mudar }}>${children}<//></div>`;
}
