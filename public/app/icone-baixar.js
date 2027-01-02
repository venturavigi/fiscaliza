/* Símbolo de baixar: um só para o app inteiro (seta entrando na bandeja). Não usar emoji nem outro desenho para isso.
   Com texto ao lado: <${IconeBaixar} /> PDF. Sozinho no botão: <${IconeBaixar} so /> (o botão precisa de title e aria-label).
   Estilo em app.css (.ico-baixar); a página /instalar/ repete o mesmo desenho. */
import { html } from '../vendor/preact-htm.mjs?v=9ba34bb6';

export const DESENHO_BAIXAR = 'M12 3.5v11M7 10l5 5 5-5M4 15.5v2.8A2.2 2.2 0 0 0 6.2 20.5h11.6a2.2 2.2 0 0 0 2.2-2.2v-2.8';
export const IconeBaixar = ({ so }) => html`<svg class=${'ico-baixar' + (so ? ' so' : '')} viewBox="0 0 24 24" aria-hidden="true"><path d=${DESENHO_BAIXAR} /></svg>`;
