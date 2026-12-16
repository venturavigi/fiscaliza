/* Aplica o tema claro/escuro escolhido antes de a página aparecer. */
try { const t = localStorage.getItem('vs_tema'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* ignora */ }
