/* Carrega cada aba só quando alguém a abre (ou passa o mouse no menu), para a entrada ficar leve. No aplicativo do celular
   tudo é carregado no começo, porque precisa abrir sem internet. */
import { html, useState, useEffect, S, telaLendo } from './base.js?v=4dce7c72';
import { ajustes, aplicarTabelasDaFolha } from './ajustes.js?v=d2b32751';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';

const TELAS = {
  agenda: () => import('./agenda.js?v=957a8a87').then((m) => m.Agenda),
  calendario: () => import('./calendario.js?v=76ad1892').then((m) => m.Calendario),
  retornos: () => import('./retornos.js?v=1bd681b0').then((m) => m.Retornos),
  sobreaviso: () => import('./sobreaviso.js?v=67679895').then((m) => m.Sobreaviso),
  legislacao: () => import('./legislacao.js?v=505e12dd').then((m) => m.Legislacao),
  diario: () => import('./diario.js?v=50936a2c').then((m) => m.DiarioOficial),
  usuarios: () => import('./usuarios.js?v=fd00ee1a').then((m) => m.Usuarios),
  arquivos: () => import('./arquivos.js?v=73ac0d87').then((m) => m.Arquivos),
  rh: () => import('./rh.js?v=7eff9876').then((m) => m.DocumentosRH),
  perfil: () => import('./perfil.js?v=f37b19ab').then((m) => m.Perfil),
  manutencao: () => comFolha(import('./manutencao.js?v=1deb916d').then((m) => m.Manutencao)),
  empresas: () => import('./empresas.js?v=8fa59ddc').then((m) => m.Empresas),
  transparencia: () => comFolha(import('./transparencia.js?v=2bba1cbf').then((m) => m.Transparencia)),
  ruas: () => import('./ruas.js?v=efa31490').then((m) => m.Ruas),
  // Peças do topo e da Visão Geral, só para quem as usa.
  avisoSobreaviso: () => import('./sobreaviso.js?v=67679895').then((m) => m.AvisoSobreaviso),
  saudeNumero: () => import('./transparencia-diario.js?v=d0c728c4').then((m) => m.SaudeNumero),
  avisoEmpresas: () => import('./empresas-dados.js?v=90a651d8').then((m) => m.AvisoEmpresas),
  backup: () => import('./backup.js?v=cd7c1e21').then((m) => m.BackupAutomatico),
};

/* ---------- a Folha (folha.js, que não é módulo) e os gráficos dela ---------- */
const script = (src) => new Promise((ok, erro) => {
  const s = document.createElement('script'); s.src = src;
  s.onload = ok; s.onerror = () => { s.remove(); erro(new Error('Não consegui carregar ' + src.split('/').pop().split('?')[0])); };
  document.head.appendChild(s);
});
let folha = null;
export function carregarFolha() {
  folha ??= (async () => {
    await Promise.all([
      // Sem os gráficos a Folha abre do mesmo jeito.
      script('/vendor/chart.umd.js?v=a8a83948').catch((e) => console.warn('Gráficos', e)),
      script('/folha-recibo.js?v=9ae4453e').then(() => script('/folha.js?v=53e4de7c')),
      import('./folha-escala.js?v=3731cff8'),
    ]);
    aplicarTabelasDaFolha(); if (window.APP_USER) window.CA_RENDER_FOLHA?.(); // lê os recibos, também para o Sobreaviso
  })().catch((e) => { folha = null; throw e; });
  return folha;
}
const veFolha = () => !!S.perfil?.ativo && podeVer(abasAjustadas(ajustes()).find((a) => a.id === 'folha'), S.perfil.nivel);
/* Telas que usam as contas ou os recibos da Folha: ela vai junto, só para quem a vê. Se falhar, a tela abre sem essa parte. */
async function comFolha(tela) {
  const [t] = await Promise.all([tela, veFolha() ? carregarFolha().catch((e) => console.warn('Folha', e)) : null]);
  return t;
}

/* ---------- versões ----------
   Se o site foi publicado de novo com esta página aberta, a tela pedida agora pode vir de outra versão e carregar uma segunda
   cópia do base.js, sem o login. O mesmo arquivo com dois ?v= mostra isso: aí a página recarrega na mesma aba. */
const vistos = new Map(); let misturou = false;
const anotar = (lista) => { for (const { name } of lista) { const [arq, v] = name.split('?v='); if (!v || !/\.m?js$/.test(arq)) continue; if (vistos.has(arq) && vistos.get(arq) !== v) misturou = true; else vistos.set(arq, v); } };
let olho = null;
try { olho = new PerformanceObserver((l) => anotar(l.getEntries())); olho.observe({ type: 'resource', buffered: true }); } catch (e) { /* navegador antigo */ }
async function recarregarUmaVez() {
  try { if (Date.now() - Number(sessionStorage.getItem('vs_recarregou') || 0) < 60000) return false; sessionStorage.setItem('vs_recarregou', String(Date.now())); } catch (e) { return false; }
  // Busca de novo os arquivos, sem usar a cópia do navegador: uma guardada no meio de uma publicação não fica presa.
  await Promise.allSettled([...vistos].map(([arq, v]) => fetch(arq + '?v=' + v, { cache: 'reload' })));
  location.reload(); return true;
}

const prontas = new Map(), pedidos = new Map();
function trazer(id) {
  if (!pedidos.has(id)) pedidos.set(id, TELAS[id]().then(async (T) => {
    await new Promise((r) => setTimeout(r)); if (olho) anotar(olho.takeRecords());
    return T;
  }).finally(() => pedidos.delete(id)));
  return pedidos.get(id);
}
export async function carregarTela(id) {
  if (prontas.has(id) || !TELAS[id]) return prontas.get(id);
  const T = await trazer(id);
  if (misturou && await recarregarUmaVez()) return new Promise(() => {});
  prontas.set(id, T); return T;
}
/* A tela e os dados dela vêm antes de a pessoa abrir (T.adiantar, em cada aba). Aqui a página nunca recarrega sozinha: alguém pode
   estar escrevendo. Se saiu versão nova, ela recarrega só quando a pessoa abrir uma aba. */
export async function adiantar(id) {
  try {
    if (id === 'folha') return await carregarFolha();
    const T = TELAS[id] && (prontas.get(id) || await trazer(id));
    if (!T || misturou) return undefined;
    prontas.set(id, T); return await T.adiantar?.();
  } catch (e) { return console.warn('Adiantar', id, e); } // ao abrir a aba ela tenta de novo
}
/* Depois que a Visão Geral abriu, as outras abas da pessoa vêm por trás, uma de cada vez, sem passar na frente do que ela está abrindo. */
const ocioso = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 2000 }) : setTimeout(ok, 50)));
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
export function adiantarAbas(ids) {
  let vivo = true;
  (async () => {
    await esperar(600);
    for (const id of ids) {
      for (let i = 0; i < 40 && vivo && telaLendo(); i++) await esperar(100);
      await ocioso();
      if (!vivo || misturou) return;
      await adiantar(id);
    }
  })();
  return () => { vivo = false; };
}
export const carregarTudo = () => Promise.allSettled([...Object.keys(TELAS).map(carregarTela), carregarFolha(), import('./origens.js?v=39e05c24')]);

/* <Tela id="agenda" />: mostra "Abrindo…" só na primeira vez. discreta: peça pequena, que não avisa nada enquanto não chega. */
export function Tela({ id, discreta, ...resto }) {
  const [st, set] = useState({ id: '', erro: false });
  useEffect(() => {
    if (prontas.has(id)) return undefined;
    let vivo = true; set({ id, erro: false });
    carregarTela(id).then(() => vivo && set({ id, erro: false }), (e) => { console.warn('Tela', id, e); if (vivo) set({ id, erro: true }); });
    return () => { vivo = false; };
  }, [id]);
  const T = prontas.get(id);
  if (T) return html`<${T} key=${id} ...${resto} />`;
  if (discreta) return null;
  return html`<div class="panel">${st.erro && st.id === id ? html`<p class="red" role="alert">Não consegui abrir esta tela. Confira a sua internet e tente de novo.</p><p><button type="button" class="primary" onClick=${() => location.reload()}>Tentar de novo</button></p>`
    : html`<p class="vs-vazio" role="status">Abrindo…</p>`}</div>`;
}
