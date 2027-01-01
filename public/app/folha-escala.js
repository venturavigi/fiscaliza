/* Liga a Folha à escala do Sobreaviso. A Folha (folha.js) usa window.FOLHA_ESCALA para conferir o sobreaviso pago; a aba Sobreaviso
   usa ValorSobreaviso. Os valores saem só dos recibos da própria pessoa e só aparecem para quem vê a Folha e já enviou recibos. */
import { html, useState, useEffect, S } from './base.js?v=70645680';
import { feriadosDoPeriodo } from './feriados.js?v=bc65f0a9';
import { ajustes } from './ajustes.js?v=983c8e9e';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';
import { diasNoMes } from './sobreaviso-regras.js?v=dc6dec99';
import { conferirSobreaviso, aReceber, mesPorExtenso } from './sobreaviso-valor-regras.js?v=932fce7d';

const QUEM_KEY = 'ca_folha_escala'; // quem a pessoa é na escala, quando não é a própria conta
const reais = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
let dados = null, pedido = null; // dados: { dono, escalas, feriados: Map(mês → dias) }

const veFolha = () => !!S.perfil?.ativo && podeVer(abasAjustadas(ajustes()).find((a) => a.id === 'folha'), S.perfil.nivel);
const recibos = () => (veFolha() ? window.CA_FOLHA_RECIBOS?.() || [] : []);
const feriadosDe = (ini) => dados?.feriados.get(ini.slice(0, 7)) || [];

function carregar() {
  if (pedido || !S.user || !veFolha()) return pedido;
  const dono = S.user.id;
  pedido = (async () => {
    const { data, error } = await S.sb.from('sobreaviso').select('mes,itens,feriados').order('mes');
    if (error) throw error;
    const feriados = new Map();
    if (data.length) {
      const fim = data.at(-1).mes;
      for (const f of await feriadosDoPeriodo(data[0].mes, fim.slice(0, 8) + diasNoMes(fim)).catch(() => [])) if (f.ativo) { const m = f.dia.slice(0, 7); feriados.set(m, [...(feriados.get(m) || []), Number(f.dia.slice(8, 10))]); }
    }
    if (S.user?.id !== dono) return;
    dados = { dono, escalas: data, feriados };
    dispatchEvent(new Event('folha-escala'));
  })().catch(() => {}).finally(() => { pedido = null; }); // sem conexão: a Folha segue sem esta conferência
  return pedido;
}
const prontos = () => { if (dados?.dono === S.user?.id && dados) return true; carregar(); return false; };
document.addEventListener('app-leave', () => { dados = null; });
addEventListener('vs-mudou', () => { if (dados) carregar(); });

const pessoas = () => { const m = new Map(); for (const e of dados.escalas) for (const i of e.itens || []) if (i.servidor_id) m.set(i.servidor_id, i.servidor || 'Sem nome'); return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); };
const escolhido = () => { try { return localStorage.getItem(QUEM_KEY) || ''; } catch (e) { return ''; } };
const euSou = () => { const l = pessoas(), e = escolhido(); return l.some((p) => p.id === e) ? e : l.some((p) => p.id === S.user.id) ? S.user.id : ''; };
function sou(id) {
  try { if (id) localStorage.setItem(QUEM_KEY, id); else localStorage.removeItem(QUEM_KEY); } catch (e) { /* ignora */ }
  window.CA_CLOUD?.scheduleSync?.(); dispatchEvent(new Event('folha-escala'));
}

window.FOLHA_ESCALA = {
  quem: () => (prontos() ? { pessoas: pessoas(), escolhido: escolhido(), automatico: pessoas().some((p) => p.id === S.user.id) } : null),
  sou,
  conferir: (comp, slips) => (prontos() ? conferirSobreaviso({ escalas: dados.escalas, id: euSou(), comp, recibos: slips, feriadosDe }) : null),
};

/* Na aba Sobreaviso, abaixo da escala do mês: quanto a própria pessoa deve receber e em qual recibo. Quem não usa a Folha não vê nada. */
export function ValorSobreaviso({ mes, vez }) {
  const [, atualizar] = useState(0), l = recibos();
  useEffect(() => {
    const f = () => atualizar((n) => n + 1);
    addEventListener('folha-escala', f); addEventListener('folha-lida', f);
    return () => { removeEventListener('folha-escala', f); removeEventListener('folha-lida', f); };
  }, []);
  useEffect(() => { if (vez && dados) carregar(); }, [vez]);
  if (!l.length || !prontos() || !dados.escalas.some((e) => e.mes === mes)) return null;
  const id = euSou(), escolher = html`<select aria-label="Quem é você na escala" value=${id} onChange=${(e) => sou(e.target.value)}><option value="">escolha</option>${pessoas().map((p) => html`<option value=${p.id}>${p.nome}</option>`)}</select>`;
  if (!id) return html`<p class="vs-sob-valor">Para ver quanto você deve receber, diga quem é você na escala: ${escolher}</p>`;
  const x = aReceber({ escalas: dados.escalas, id, mes: mes.slice(0, 7), recibos: l, feriadosDe }); if (!x) return null;
  const no = mesPorExtenso(x.no);
  return html`<div class="vs-sob-valor">
    <div>${!x.horas ? html`<b>Você não tem dias de sobreaviso neste mês</b>`
      : x.valor == null ? html`<b>Você tem ${x.horas} horas neste mês</b><small>O valor aparece quando houver um recibo com sobreaviso na Folha.</small>`
      : html`<span>Você deve receber</span><b class="valor">cerca de ${reais(x.valor)}</b><small>${x.horas} horas em ${x.dias.length} ${x.dias.length === 1 ? 'dia' : 'dias'}, no recibo de ${no}. Conta pelo valor pago em ${mesPorExtenso(x.unidade.comp)}, antes dos descontos.</small>`}
      ${x.pago && (x.horas || x.pago.v) ? html`<small>O recibo de ${no} já chegou: pagou ${reais(x.pago.v)} de sobreaviso.</small>` : ''}</div>
    <small class="so-voce">Só você vê este valor.${escolhido() ? html` ${escolher}` : ''}</small></div>`;
}
