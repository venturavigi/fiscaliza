/* Liga a Folha à escala do Sobreaviso: a Folha (folha.js) usa window.FOLHA_ESCALA para conferir o sobreaviso já pago, só com os
   recibos da própria pessoa. A aba Sobreaviso não mostra valores. */
import { S } from './base.js?v=8e0cd57f';
import { feriadosDoPeriodo } from './feriados.js?v=07b43b85';
import { ajustes } from './ajustes.js?v=b857954a';
import { abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';
import { diasNoMes } from './sobreaviso-regras.js?v=ac533512';
import { conferirSobreaviso } from './sobreaviso-valor-regras.js?v=ed86ee2b';

const QUEM_KEY = 'ca_folha_escala'; // quem a pessoa é na escala, quando não é a própria conta
let dados = null, pedido = null; // dados: { dono, escalas, feriados: Map(mês → dias) }

const veFolha = () => !!S.perfil?.ativo && podeVer(abasAjustadas(ajustes()).find((a) => a.id === 'folha'), S.perfil.nivel);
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
