/* Planilhas do backup: Retornos e Agenda em Excel, um arquivo por equipe com o nome da equipe (sem tela, testado). */
import { montarXLSX } from './planilha.js?v=74e0d585';
import { valorDoCampo } from './ajustes-regras.js?v=e35f7f6d';
import { situacao, ordenarRetornos } from './regras.js?v=4475add1';

const br = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const brHora = (ts) => { if (!ts) return ''; const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''); };
const hm = (t) => String(t || '').slice(0, 5);
const somaMin = (t, min) => { const [h, m] = hm(t).split(':').map(Number); if (isNaN(h)) return ''; const x = h * 60 + m + (Number(min) || 0); return String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
/* Nome do arquivo que o Windows aceita. */
export const nomeArquivoWin = (t) => String(t || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/[. ]+$/, '') || '_';

export function planilhasDoBackup({ equipes = [], perfis = [], retornos = [], agendamentos = [], campos = {}, hoje }) {
  const pessoa = new Map(perfis.map((p) => [p.id, p]));
  const nome = (id) => { if (!id) return ''; const p = pessoa.get(id); return !p ? 'Bot' : p.nivel === 'administrador' ? 'Bot' : (p.nome || p.usuario || ''); };
  const nomeEq = new Map(equipes.map((e) => [e.id, e.nome]));
  // Campos extras (Manutenção → Ajustes): uma coluna para cada, no fim.
  const cR = campos.retornos || [], cA = campos.agendamentos || [], colExtra = (cs) => cs.map((c) => ({ t: c.rotulo, l: 22 }));
  const saida = [];
  const usados = new Set();
  const arquivo = (pasta, eq) => {
    let n = nomeArquivoWin(eq.nome);
    for (let k = 2; usados.has((pasta + '/' + n).toLowerCase()); k++) n = nomeArquivoWin(eq.nome) + ` (${k})`;
    usados.add((pasta + '/' + n).toLowerCase());
    return n + '.xlsx';
  };
  const colR = [{ t: 'Estabelecimento', l: 34 }, { t: 'Endereço', l: 34 }, { t: 'Data da vistoria', l: 15 }, { t: 'Dias para o retorno', l: 12 },
    { t: 'Data do retorno', l: 15 }, { t: 'Situação', l: 26 }, { t: 'Concluído em', l: 14 }, { t: 'Fiscal', l: 24 }, { t: 'Observação', l: 44 },
    { t: 'Incluído por', l: 20 }, { t: 'Incluído em', l: 17 }, { t: 'Mudado por', l: 20 }, { t: 'Mudado em', l: 17 }, ...colExtra(cR)];
  const linhaR = (r) => { const s = situacao(r, hoje); return [r.estabelecimento, r.endereco, br(r.data_vistoria), String(r.dias_retorno ?? ''), br(r.data_retorno),
    s.feito ? 'Concluído' : s.texto, br(r.concluido_em), nome(r.fiscal_id), r.observacao, nome(r.criado_por), brHora(r.criado_em), nome(r.atualizado_por), brHora(r.atualizado_em), ...cR.map((c) => valorDoCampo(c, r.extras))]; };
  const colA = [{ t: 'Dia', l: 12 }, { t: 'Início', l: 9 }, { t: 'Fim', l: 9 }, { t: 'Título', l: 34 }, { t: 'Endereço', l: 34 }, { t: 'Participantes', l: 26 },
    { t: 'Observação', l: 44 }, { t: 'Equipes', l: 26 }, { t: 'Incluído por', l: 20 }, { t: 'Incluído em', l: 17 }, ...colExtra(cA)];
  const equipesDe = (a) => (Array.isArray(a.equipes) && a.equipes.length ? a.equipes : [a.equipe_id]).filter(Boolean);
  for (const eq of equipes) {
    const rs = ordenarRetornos(retornos.filter((r) => r.equipe_id === eq.id), hoje);
    saida.push({ pasta: 'Retornos', nome: arquivo('Retornos', eq), bytes: montarXLSX([
      { nome: 'Abertos', colunas: colR, linhas: rs.filter((r) => !r.concluido_em).map(linhaR) },
      { nome: 'Concluídos', colunas: colR, linhas: rs.filter((r) => r.concluido_em).sort((a, b) => String(b.concluido_em).localeCompare(String(a.concluido_em))).map(linhaR) },
    ]) });
    const as = agendamentos.filter((a) => equipesDe(a).includes(eq.id))
      .sort((a, b) => String(b.dia).localeCompare(String(a.dia)) || hm(a.hora).localeCompare(hm(b.hora)));
    saida.push({ pasta: 'Agenda', nome: arquivo('Agenda', eq), bytes: montarXLSX([{ nome: 'Agenda', colunas: colA, linhas: as.map((a) => [br(a.dia), hm(a.hora), somaMin(a.hora, a.duracao_min),
      a.titulo, a.endereco, a.participantes, a.observacao, equipesDe(a).map((id) => nomeEq.get(id) || '').filter(Boolean).join(', '), nome(a.criado_por), brHora(a.criado_em), ...cA.map((c) => valorDoCampo(c, a.extras))]) }]) });
  }
  return saida;
}
