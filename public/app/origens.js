/* Balão "de onde vem": ao parar o mouse em cima de um dado, em qualquer aba, o Administrador vê a origem dele.
   Um ouvinte só para o app inteiro; as abas não precisam saber dele. As regras ficam em origens-regras.js. */
import { S } from './base.js?v=33191a70';
import { CHEGADAS, origem, regraDe } from './origens-regras.js?v=d7fcce43';

const CHAVE = 'vs_origens', ESPERA = 500, ANDOU = 30;
const FORA = 'input,select,textarea,label,nav,form .vs-acoes,.vs-dlg-top,.vs-fatos-abas,.vs-abas-mini,.vs-clima-abas,.vs-org-abas,.vs-org-mapa,.vs-ori,.vs-mn-partes,.fp-seg,button.primary,button.danger,.vs-btn';
export const origensLigadas = () => { try { return localStorage.getItem(CHAVE) !== 'nao'; } catch { return true; } };
export function ligarOrigens(sim) { try { if (sim) localStorage.removeItem(CHAVE); else localStorage.setItem(CHAVE, 'nao'); } catch { /* sem localStorage: vale até recarregar */ } if (!sim) sumir(); }

let balao = null, espera = null, ponto = null;
function sumir() { clearTimeout(espera); espera = null; balao?.remove(); balao = null; ponto = null; }

const cru = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
function visto(el) {
  return {
    el, e: (s) => el.matches(s), texto: () => cru(el), titulo: () => { const h = el.querySelector('h2,h3,h4'); return cru(h?.querySelector('.t') || h); },
    coluna: () => (el.cellIndex >= 0 ? cru(el.closest('table')?.tHead?.rows[0]?.cells[el.cellIndex]) : ''),
  };
}
function achar(alvo) {
  if (alvo.closest(FORA)) return null;
  const raiz = alvo.closest('dialog,.vs-view,#folha'); if (!raiz || alvo === raiz) return null;
  const aba = location.hash.split(/[/?]/)[1] || 'visao', acima = [];
  for (let el = alvo; el && el !== raiz.parentElement; el = el.parentElement) acima.push(visto(el));
  const aberta = document.querySelector('.vs-tr .vs-fatos-abas .ativo,.vs-abas-mini .ativo'), parte = aba === 'manutencao' ? location.hash.split(/[/?]/)[2] || 'ajustes' : aberta?.dataset.parte || cru(aberta);
  const r = regraDe(aba, parte, acima); if (!r) return null;
  // Espaço vazio entre os quadros não é dado.
  if (r.i === acima.length - 1 && !cru(alvo).length && !alvo.closest('svg,canvas,img')) return null;
  return r.regra;
}
function mostrar(alvo, x, y) {
  const r = achar(alvo); if (!r) return;
  const p = (tag, texto, classe) => { const e = document.createElement(tag); e.textContent = texto; if (classe) e.className = classe; return e; };
  const b = document.createElement('div'); b.className = 'vs-balao vs-origem'; b.setAttribute('role', 'tooltip');
  b.append(p('b', 'De onde vem'));
  for (const o of r.o.map(origem)) { const l = p('span', o.nome, 'nome'); l.append(p('small', CHEGADAS[o.chega])); b.append(l); }
  b.append(p('span', r.d));
  if (r.o.length === 1) b.append(p('small', 'Atualiza: ' + origem(r.o[0]).quando.replace(/^./, (c) => c.toLowerCase())));
  const outro = document.querySelector('.vs-balao:not(.vs-origem)')?.getBoundingClientRect(); // o balão da ementa, na Legislação
  // Na camada do topo, para aparecer também por cima das janelas do app.
  if (b.showPopover) b.popover = 'manual';
  document.body.append(b); b.showPopover?.(); balao = b; ponto = { x, y };
  const { width: w, height: h } = b.getBoundingClientRect(), de = Math.min(y, outro?.top ?? y), ate = Math.max(y, outro?.bottom ?? y);
  // Em cima do mouse: a dica do navegador aparece embaixo.
  b.style.left = Math.max(8, Math.min(x - 24, innerWidth - w - 8)) + 'px';
  b.style.top = (de - h - 14 >= 8 ? de - h - 14 : Math.max(8, Math.min(ate + 24, innerHeight - h - 8))) + 'px';
}
export function iniciarOrigens() {
  addEventListener('pointermove', (e) => {
    if (balao && Math.hypot(e.clientX - ponto.x, e.clientY - ponto.y) < ANDOU) return;
    if (balao || espera) sumir();
    if (e.pointerType !== 'mouse' || e.buttons || S.perfil?.nivel !== 'administrador' || !origensLigadas()) return;
    const { target, clientX, clientY } = e;
    if (target instanceof Element) espera = setTimeout(() => { espera = null; if (target.isConnected) mostrar(target, clientX, clientY); }, ESPERA);
  }, { passive: true });
  for (const f of ['pointerdown', 'keydown', 'wheel', 'hashchange', 'blur']) addEventListener(f, sumir, { passive: true });
  addEventListener('scroll', sumir, { passive: true, capture: true });
  document.documentElement.addEventListener('pointerleave', sumir);
}
