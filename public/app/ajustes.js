/* Ajustes do app em uso (configuracoes: "ajustes" e "folha_tabelas"): lê ao entrar, aplica e grava. As contas ficam em ajustes-regras.js. */
import { html, S, q, avisar, Campo, CampoData } from './base.js?v=054eff1e';
import { camposDe, corLegivel, COR } from './ajustes-regras.js?v=e35f7f6d';

let atual = {}, tabelas = {};
export const ajustes = () => atual;

function aplicarCor(cor) {
  const c = corLegivel(cor) && cor !== COR ? cor : '';
  window.VS_COR?.(c);
  try { if (c) localStorage.setItem('vs_cor', c); else localStorage.removeItem('vs_cor'); } catch (e) { /* sem espaço */ }
}
/* As tabelas guardadas valem na Folha, que pode ser carregada depois dos ajustes (carregar-tela.js). */
export const aplicarTabelasDaFolha = () => window.CA_FOLHA?.usarTabelas?.(tabelas);
/* Sem conexão ou sem a configuração no banco, o app segue com o que veio de fábrica. */
export async function carregarAjustes() {
  const { data, error } = await S.sb.from('configuracoes').select('chave,valor').in('chave', ['ajustes', 'folha_tabelas']);
  if (error) return;
  const v = (k) => (data || []).find((c) => c.chave === k)?.valor || {};
  atual = v('ajustes'); aplicarCor(atual.cor);
  tabelas = v('folha_tabelas'); aplicarTabelasDaFolha();
  if (!document.getElementById('folha')?.classList.contains('hidden')) window.CA_RENDER_FOLHA?.();
}
/* Muda uma parte da configuração (lê a versão mais nova antes, para não apagar o que outra tela mudou). valor vazio = volta ao de fábrica. */
export async function gravarParte(chave, parte, valor) {
  const reg = await q(S.sb.from('configuracoes').select('valor').eq('chave', chave).maybeSingle());
  if (!reg) throw new Error('Falta preparar o banco para os ajustes (arquivo supabase/manutencao.sql).');
  const novo = { ...(reg.valor || {}) };
  if (valor == null) delete novo[parte]; else novo[parte] = valor;
  const r = await q(S.sb.from('configuracoes').update({ valor: novo }).eq('chave', chave).select('chave'));
  if (!r?.length) throw new Error('Sem permissão para isso.');
  if (chave !== 'rh_modelos_ajustes') { await carregarAjustes(); avisar(); } // o menu e as telas abertas mudam na hora
  return novo;
}

/* Campos extras no formulário da Agenda e dos Retornos. */
export const camposExtras = (tabela) => camposDe(atual, tabela);
export function CamposExtras({ tabela, valor, onTroca }) {
  const campos = camposExtras(tabela); if (!campos.length) return null;
  const v = valor || {}, set = (c, x) => onTroca({ ...v, [c.id]: x });
  return html`<div class="vs-2c">${campos.map((c) => { const x = String(v[c.id] ?? '');
    return html`<${Campo} key=${c.id} rotulo=${c.rotulo}>${c.tipo === 'data' ? html`<${CampoData} valor=${x} aria=${c.rotulo} onTroca=${(y) => set(c, y)} />`
      : c.tipo === 'lista' || c.tipo === 'sim' ? html`<select value=${x} onChange=${(e) => set(c, e.target.value)}>
        ${[...new Set(['', ...(c.tipo === 'sim' ? ['Sim', 'Não'] : c.opcoes || []), x])].map((o) => html`<option value=${o} selected=${o === x}>${o || '—'}</option>`)}</select>`
      : html`<input type=${c.tipo === 'numero' ? 'number' : 'text'} step="any" maxlength="300" value=${x} onInput=${(e) => set(c, e.target.value)} />`}<//>`; })}</div>`;
}
