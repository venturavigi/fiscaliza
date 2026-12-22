/* Aplica o tema claro/escuro e a cor principal (Manutenção → Ajustes) antes de a página aparecer. */
try { const t = localStorage.getItem('vs_tema'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* ignora */ }
window.VS_COR = (cor) => {
  let el = document.getElementById('vsCor');
  if (!/^#[0-9a-f]{6}$/i.test(cor || '')) { el?.remove(); return; }
  if (!el) { el = document.createElement('style'); el.id = 'vsCor'; document.head.appendChild(el); }
  const v = (c, p) => `--accent:${c};--marca:${c};--accent-soft:color-mix(in srgb,${cor} ${p}%,transparent)`;
  const claro = `color-mix(in srgb,${cor} 62%,#fff)`; // no tema escuro, um tom mais claro da mesma cor
  el.textContent = `html:root{${v(cor, 11)}}@media (prefers-color-scheme:dark){html:root:where(:not([data-theme="light"])){${v(claro, 22)}}}html:root[data-theme="dark"]{${v(claro, 22)}}`;
};
try { window.VS_COR(localStorage.getItem('vs_cor')); } catch (e) { /* ignora */ }
