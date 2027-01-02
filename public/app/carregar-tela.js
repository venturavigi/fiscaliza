/* Carrega cada aba só quando alguém a abre (ou passa o mouse no menu), para a entrada ficar leve. No aplicativo do celular
   tudo é carregado no começo, porque precisa abrir sem internet. */
import { html, useState, useEffect, S } from './base.js?v=054eff1e';
import { ajustes, aplicarTabelasDaFolha } from './ajustes.js?v=71ef0250';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';

const TELAS = {
  agenda: () => import('./agenda.js?v=0397ddfa').then((m) => m.Agenda),
  calendario: () => import('./calendario.js?v=b887ee7a').then((m) => m.Calendario),
  retornos: () => import('./retornos.js?v=4dfef29b').then((m) => m.Retornos),
  sobreaviso: () => comFolha(import('./sobreaviso.js?v=7f166995').then((m) => m.Sobreaviso)),
  legislacao: () => import('./legislacao.js?v=df9b754f').then((m) => m.Legislacao),
  diario: () => import('./diario.js?v=556b5686').then((m) => m.DiarioOficial),
  usuarios: () => import('./usuarios.js?v=63c53e0f').then((m) => m.Usuarios),
  arquivos: () => import('./arquivos.js?v=81ed4ed5').then((m) => m.Arquivos),
  rh: () => import('./rh.js?v=14b57469').then((m) => m.DocumentosRH),
  perfil: () => import('./perfil.js?v=e691c804').then((m) => m.Perfil),
  manutencao: () => comFolha(import('./manutencao.js?v=be00126f').then((m) => m.Manutencao)),
  empresas: () => import('./empresas.js?v=11d8820d').then((m) => m.Empresas),
  transparencia: () => comFolha(import('./transparencia.js?v=5b0a980b').then((m) => m.Transparencia)),
  ruas: () => import('./ruas.js?v=8244cf3a').then((m) => m.Ruas),
  // Peças do topo e da Visão Geral, só para quem as usa.
  avisoSobreaviso: () => import('./sobreaviso.js?v=7f166995').then((m) => m.AvisoSobreaviso),
  saudeNumero: () => import('./transparencia-diario.js?v=be16137b').then((m) => m.SaudeNumero),
  avisoEmpresas: () => import('./empresas-dados.js?v=a46fc076').then((m) => m.AvisoEmpresas),
  backup: () => import('./backup.js?v=b0f92278').then((m) => m.BackupAutomatico),
  voceSabia: () => import('./empresas-fatos.js?v=eeb947ac').then((m) => m.VoceSabia),
};

/* ---------- a Folha (folha.js, que não é módulo) e os gráficos dela ---------- */
const script = (src, integrity) => new Promise((ok, erro) => {
  const s = document.createElement('script'); s.src = src;
  if (integrity) { s.integrity = integrity; s.crossOrigin = 'anonymous'; }
  s.onload = ok; s.onerror = () => { s.remove(); erro(new Error('Não consegui carregar ' + src.split('/').pop().split('?')[0])); };
  document.head.appendChild(s);
});
let folha = null;
export function carregarFolha() {
  folha ??= (async () => {
    await Promise.all([
      // Sem os gráficos a Folha abre do mesmo jeito.
      script('https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js', 'sha384-vsrfeLOOY6KuIYKDlmVH5UiBmgIdB1oEf7p01YgWHuqmOHfZr374+odEv96n9tNC').catch((e) => console.warn('Gráficos', e)),
      script('/folha-recibo.js?v=9ae4453e').then(() => script('/folha.js?v=1214ee99')),
      import('./folha-escala.js?v=4a55437e'),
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
export function carregarTela(id) {
  if (prontas.has(id) || !TELAS[id]) return Promise.resolve(prontas.get(id));
  if (!pedidos.has(id)) pedidos.set(id, TELAS[id]().then(async (T) => {
    await new Promise((r) => setTimeout(r)); if (olho) anotar(olho.takeRecords());
    if (misturou && await recarregarUmaVez()) return new Promise(() => {});
    prontas.set(id, T); return T;
  }).finally(() => pedidos.delete(id)));
  return pedidos.get(id);
}
/* Ao passar o mouse no menu, a tela já vem vindo. */
export const adiantar = (id) => { if (id === 'folha') carregarFolha().catch(() => {}); else carregarTela(id).catch(() => {}); };
export const carregarTudo = () => Promise.allSettled([...Object.keys(TELAS).map(carregarTela), carregarFolha(), import('./origens.js?v=6d6733c2')]);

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
