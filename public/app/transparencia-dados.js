/* O que a Prefeitura deve a uma empresa, para a ficha dela (abas Empresas, Retornos e Transparência). Só aparece para quem vê a aba Transparência. */
import { html, useState, useEffect, S, q, dataBR, qtd } from './base.js?v=4dce7c72';
import { ajustes } from './ajustes.js?v=d2b32751';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';
import { reais } from './transparencia-regras.js?v=1bb4eb46';

export const veTransparencia = () => { const a = abasAjustadas(ajustes()).find((x) => x.id === 'transparencia'); return !!a && podeVer(a, S.perfil?.nivel); };

/* r: a empresa da lista da Receita. O portal às vezes não mostra o CNPJ: aí vale a razão social igual. */
export function DaPrefeitura({ r }) {
  const [d, setD] = useState(null);
  useEffect(() => { setD(null); if (!veTransparencia()) return; let vivo = true;
    q(S.sb.rpc('transp_credor', { p_chave: r.id, p_nomes: [r.razao].filter(Boolean) })).then((x) => vivo && setD(x), () => {}); return () => { vivo = false; }; }, [r.id]);
  if (!d || (!d.n_abertos && !d.n_pagos)) return null;
  const linha = (k, v) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return html`<section class="vs-emp-ficha"><h4>Pagamentos da Prefeitura</h4><dl>
    ${linha('A receber', html`<b>${reais(d.a_pagar)}</b>${d.n_abertos ? ` em ${qtd(d.n_abertos, 'conta', 'contas')}` : ''}`)}
    ${Number(d.atrasado) > 0 ? linha('Já vencido', html`<b class="red">${reais(d.atrasado)}</b>`) : ''}
    ${d.n_pagos ? linha('Já recebeu', `${reais(d.pago)} em ${qtd(d.n_pagos, 'pagamento guardado', 'pagamentos guardados')}`) : ''}
    ${d.pelo_nome ? linha('Como foi achada', 'pelo nome igual, porque o portal não mostrou o CNPJ') : ''}
    ${d.atualizado ? linha('Dados do portal', 'enviados em ' + dataBR(d.atualizado)) : ''}</dl>
    <a href=${'#/transparencia'}>Abrir a aba Transparência</a></section>`;
}
