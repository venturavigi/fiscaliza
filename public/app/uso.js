/* Conta o uso do app para a Saúde do app: uma abertura ao entrar (e ao voltar depois de meia hora) e as chamadas da função do servidor
   (contadas em progresso.js). Só números: nada do que a pessoa fez. Se falhar, ninguém percebe. */
import { S } from './base.js?v=70645680';
const MEIA_HORA = 1800000;
let timer = null, saiu = 0;
const mandar = (abriu) => {
  if (!S.user || !S.perfil?.ativo || navigator.onLine === false) return;
  const n = window.VS_CHAMADAS || 0; if (!abriu && !n) return;
  window.VS_CHAMADAS = 0;
  Promise.resolve(S.sb.rpc('registrar_uso', { abriu, chamadas: n })).then(({ error }) => { if (error) window.VS_CHAMADAS = (window.VS_CHAMADAS || 0) + n; }).catch(() => { window.VS_CHAMADAS = (window.VS_CHAMADAS || 0) + n; });
};
export function contarUso() {
  mandar(true);
  if (timer) return;
  timer = setInterval(() => mandar(false), 300000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { saiu = Date.now(); mandar(false); } else if (saiu && Date.now() - saiu > MEIA_HORA) { saiu = 0; mandar(true); }
  });
}
