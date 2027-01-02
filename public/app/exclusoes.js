/* Exclusões que esperam o Administrador: o que alguém apaga some para todos na hora, mas fica guardado
   (tabela exclusoes, gravada pelo banco) até o Administrador confirmar (apaga de vez) ou restaurar. */
import { html, useState, useMemo, S, q, useDados, Janela, nomePessoa, quandoBR, toast, msgErro, confirmar, comProgresso, qtd } from './base.js?v=4dce7c72';

const NOMES = { informes: 'Informe', avisos: 'Aviso', postits: 'Post-it', agendamentos: 'Agendamento', retornos: 'Retorno', arquivos: 'Arquivo',
  colinhas: 'Colinha', rh_modelos: 'Modelo de Documento RH', normas: 'Norma', norma_dispositivos: 'Artigo da norma', norma_eventos: 'Fato da linha do tempo',
  sinonimos: 'Sinônimos', legis_fontes: 'Fonte da coleta', doe_alertas: 'Alerta do Diário Oficial', equipes: 'Equipe', areas: 'Área', informe_reacoes: 'Curtida', arquivo_pastas: 'Pasta de arquivos' };
const ondeFica = (x) => (x.tabela === 'arquivos' ? (x.dados?.aba === 'legislacao' ? 'Legislação' : 'Arquivos') : '');

function useExclusoes() {
  const { dados, recarregar } = useDados(async () => q(S.sb.from('exclusoes').select('id,grupo,tabela,resumo,cascata,excluido_por,excluido_em,dados').order('id', { ascending: false }).limit(1000)), ['exclusoes']);
  const grupos = useMemo(() => {
    const m = new Map();
    for (const x of dados || []) { if (!m.has(x.grupo)) m.set(x.grupo, []); m.get(x.grupo).push(x); }
    return [...m.values()].map((itens) => {
      itens.sort((a, b) => a.id - b.id);
      const principais = itens.filter((x) => !x.cascata);
      return { grupo: itens[0].grupo, itens, principais: principais.length ? principais : [itens[0]], junto: itens.filter((x) => x.cascata).length, quem: itens[0].excluido_por, quando: itens[0].excluido_em };
    }).sort((a, b) => (a.quando < b.quando ? 1 : -1));
  }, [dados]);
  return { grupos, recarregar };
}

async function confirmarGrupo(g) {
  const caminhos = await q(S.sb.rpc('confirmar_exclusao', { g: g.grupo }));
  if (caminhos?.length) {
    for (let i = 0; i < caminhos.length; i += 100) await S.sb.storage.from('arquivos').remove(caminhos.slice(i, i + 100));
  }
}

function Lista({ grupos, recarregar }) {
  const [ocupado, setOcupado] = useState(false);
  const fazer = async (f, ok) => {
    setOcupado(true);
    try { await f(); toast(ok); dispatchEvent(new Event('vs-mudou')); } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); recarregar(); }
  };
  const restaurar = (g) => fazer(async () => {
    const n = await q(S.sb.rpc('restaurar_exclusao', { g: g.grupo }));
    if (!n) throw new Error('Nada voltou: algo igual já existe ou o que estava ligado a isso foi apagado de vez.');
  }, 'Restaurado. Voltou para todos.');
  const confirmarUm = (g) => fazer(() => confirmarGrupo(g), 'Exclusão confirmada.');
  const confirmarTudo = async () => {
    if (!(await confirmar(`Confirmar as ${grupos.length} exclusões? Elas são apagadas de vez e não dá mais para restaurar.`, { ok: 'Confirmar todas', danger: true }))) return;
    fazer(() => comProgresso(async () => { for (const g of grupos) await confirmarGrupo(g); }, 'Confirmando exclusões…'), 'Exclusões confirmadas.');
  };
  if (!grupos.length) return html`<p class="muted">Nenhuma exclusão esperando confirmação.</p>`;
  return html`<div>
    <p class="note">Isto já sumiu para todos. Confirme para apagar de vez, ou restaure para voltar como estava.</p>
    <div class="scroll" style="max-height:60vh">
      ${grupos.map((g) => html`<div class="vs-excl">
        <div class="vs-excl-txt">
          ${g.principais.map((x) => html`<div><small class="muted">${NOMES[x.tabela] || x.tabela}${ondeFica(x) ? ' · ' + ondeFica(x) : ''}</small><br /><b>${x.resumo || '(sem título)'}</b></div>`)}
          ${g.junto ? html`<small class="muted">e mais ${qtd(g.junto, 'item ligado que saiu', 'itens ligados que saíram')} junto</small><br />` : ''}
          <small>Apagado por <b>${nomePessoa(g.quem)}</b>, ${quandoBR(g.quando)}</small>
        </div>
        <div class="vs-linha"><button type="button" disabled=${ocupado} onClick=${() => restaurar(g)}>Restaurar</button>
          <button type="button" class="danger-btn" disabled=${ocupado} onClick=${() => confirmarUm(g)}>Confirmar exclusão</button></div>
      </div>`)}
    </div>
    ${grupos.length > 1 ? html`<div class="vs-acoes"><button type="button" class="danger-btn" disabled=${ocupado} onClick=${confirmarTudo}>Confirmar todas (${grupos.length})</button></div>` : ''}
  </div>`;
}

/* Botão do topo (só Administrador): lixeira com o número de exclusões esperando. */
export function AvisoExclusoes() {
  const { grupos, recarregar } = useExclusoes();
  const [aberto, setAberto] = useState(false);
  const n = grupos.length;
  return html`<button type="button" class="vs-lixo-btn" aria-label=${n ? qtd(n, 'exclusão', 'exclusões') + ' para confirmar' : 'Exclusões'} title=${n ? qtd(n, 'exclusão', 'exclusões') + ' esperando você confirmar ou restaurar' : 'Nenhuma exclusão esperando'}
      onClick=${() => setAberto(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
      ${n ? html`<span class="vs-badge">${n}</span>` : ''}</button>
    ${aberto ? html`<${Janela} titulo="Exclusões para confirmar" larga onFechar=${() => setAberto(false)}><${Lista} grupos=${grupos} recarregar=${recarregar} /><//>` : ''}`;
}
