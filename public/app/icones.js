/* Desenhos de traço fino, no mesmo estilo do menu, para botões, pastas, arquivos e documentos (sem emojis).
   <${Icone} n="editar" /> antes de um texto, ou <${Icone} n="editar" so /> sozinho no botão (que precisa de title e aria-label).
   Baixar tem o desenho próprio, em icone-baixar.js. Estilo em vs.css (.vs-ic). */
import { html } from '../vendor/preact-htm.mjs?v=9ba34bb6';

const FOLHA = 'M6 3h8l4 4v14H6zM14 3v4h4';
export const ICONES = {
  inicio: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  pasta: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  livro: 'M7 3h12v18H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 19a2 2 0 0 1 2-2h12M9 7h6M9 11h6',
  mais: 'M12 5v14M5 12h14',
  lupa: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21',
  editar: 'M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3',
  apagar: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  enviar: 'M12 15V4M7 9l5-5 5 5M4 15v5h16v-5',
  espera: 'M7 3h10M7 21h10M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4',
  vazio: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5',
  abrir: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1',
  certo: 'M5 13l4 4L19 7',
  errado: 'M6 6l12 12M18 6 6 18',
  pessoa: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  grupo: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6',
  cadeado: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3',
  lugar: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  mensagem: 'M4 5h16v12H10l-5 4v-4H4zM8 9h8M8 13h5',
  // tipos de arquivo
  arquivo: FOLHA,
  texto: FOLHA + 'M9 12h6M9 15h6M9 18h4',
  planilha: FOLHA + 'M9 11h6v7H9zM9 14.5h6M12 11v7',
  slides: 'M4 4h16v11H4zM12 15v3M8 21l4-3 4 3M8 11l3-3 2 2 3-3',
  imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01',
  zip: FOLHA + 'M10 5h2M10 8h2M10 11h2M10 14h3v4h-3z',
  // documentos (a chave vai para rh_modelos.icone: até 8 letras)
  ferias: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  premio: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 14.5 7 22l5-3 5 3-1.5-7.5',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  dias: 'M5 5h14v15H5zM5 9h14M9 3v4M15 3v4M9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01',
  troca: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  estudo: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5M22 9v6',
  maleta: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16',
  saude: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z',
  carro: 'M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v2M18 16v2M7.5 14h.01M16.5 14h.01',
  lista: 'M8 3h8v4H8zM6 5H5v16h14V5h-1M9 12h6M9 16h4',
};
/* Os que podem ser escolhidos para um modelo de Documentos: [chave, nome]. */
export const DE_DOCUMENTO = [['texto', 'Documento'], ['ferias', 'Férias'], ['premio', 'Prêmio'], ['relogio', 'Horário'], ['dias', 'Dias'], ['troca', 'Troca'], ['estudo', 'Estudo'], ['maleta', 'Trabalho'], ['saude', 'Saúde'], ['carro', 'Veículo'], ['pessoa', 'Pessoa'], ['lista', 'Lista']];
/* O desenho de um modelo; os enviados antes, com emoji, ficam com o do documento. */
export const iconeDoModelo = (m) => (ICONES[m?.icone] ? m.icone : 'texto');
export const Icone = ({ n, so, tam }) => html`<svg class=${'vs-ic' + (so ? ' so' : '')} viewBox="0 0 24 24" aria-hidden="true" style=${tam ? `width:${tam}px;height:${tam}px` : null}><path d=${ICONES[n] || ICONES.arquivo} /></svg>`;
