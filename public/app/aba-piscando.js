/* A aba do navegador pisca quando chega mensagem e a pessoa está em outra aba ou em outro programa: o ícone fica na cor da mensagem
   e o título diz de quem ela é. Para quando a pessoa volta ao Fiscaliza. Depois de alguns minutos escondida, o navegador deixa os
   relógios da página lentos; por isso o compasso vem de um Web Worker, que não fica lento. */
import { tituloDaAba } from './base.js?v=8e0cd57f';

/* As mesmas cores das mensagens, mais fortes para aparecer num ícone pequeno. */
const CORES = { amarelo: '#facc15', verde: '#22c55e', azul: '#3b82f6', rosa: '#ec4899', laranja: '#f97316', vermelho: '#ef4444' };
export const foraDaAba = () => document.visibilityState === 'hidden' || !document.hasFocus();

/* Chama f a cada `ms`, também com a aba escondida. Devolve como parar. */
export function compasso(f, ms) {
  try {
    const u = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Number(ms)})`], { type: 'text/javascript' })), w = new Worker(u);
    w.onmessage = f; return () => { w.terminate(); URL.revokeObjectURL(u); };
  } catch (e) { const t = setInterval(f, ms); return () => clearInterval(t); }
}

/* Um quadrado na cor da mensagem, com um envelope. */
const desenhos = {};
function desenho(cor) {
  if (desenhos[cor]) return desenhos[cor];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = CORES[cor] || CORES.amarelo; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#1f2937'; g.lineWidth = 6; g.lineJoin = 'round';
  g.strokeRect(12, 18, 40, 28); g.beginPath(); g.moveTo(12, 19); g.lineTo(32, 35); g.lineTo(52, 19); g.stroke();
  return (desenhos[cor] = c.toDataURL('image/png'));
}
const originais = new Map();
function icone(url) {
  for (const l of document.querySelectorAll('link[rel="icon"]')) {
    if (!originais.has(l)) originais.set(l, l.getAttribute('href'));
    l.setAttribute('href', url || originais.get(l));
  }
}

let desligar = null;
export function pararDePiscar() { desligar?.(); }
export function piscar({ cor, titulo }) {
  pararDePiscar();
  const fixo = matchMedia('(prefers-reduced-motion: reduce)').matches; // quem pede menos movimento vê a cor parada
  let aceso = false;
  const mostrar = (sim) => { aceso = sim; icone(sim ? desenho(cor) : ''); tituloDaAba({ alerta: sim ? titulo : '' }); };
  const parar = fixo ? () => {} : compasso(() => mostrar(!aceso), 1000);
  const voltou = () => { if (!foraDaAba()) pararDePiscar(); };
  addEventListener('focus', voltou); document.addEventListener('visibilitychange', voltou);
  desligar = () => { desligar = null; parar(); removeEventListener('focus', voltou); document.removeEventListener('visibilitychange', voltou); mostrar(false); };
  mostrar(true);
}
