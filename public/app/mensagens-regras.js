/* Organiza as mensagens sem tela (testado em tests/mensagens.test.mjs): as novas e uma lista só de conversas. */

/* Com quem é a conversa: quem enviou ou, nas minhas, a pessoa que recebeu (null quando mandei para uma equipe ou para todos). */
export const outroDe = (m, uid) => (m.remetente !== uid ? m.remetente : m.destino === 'pessoa' ? m.para_pessoa : null);

/* A última fala na linha da conversa: sem o endereço do retorno ou agendamento anexado. */
export function resumoDe(texto) {
  let anexo = ''; const t = String(texto || '').replace(/https?:\/\/\S+\/#\/(retornos|agenda)\/[0-9a-f-]{36}/gi, (_, x) => { anexo = x.toLowerCase() === 'agenda' ? 'Um agendamento' : 'Um retorno'; return ''; }).trim();
  return (t || anexo).slice(0, 120);
}

/* msgs e leituras como vêm do banco. A conversa é sempre entre duas pessoas: quem responde um aviso geral fala só com quem enviou.
   Cada mensagem devolvida leva o `historico` (a conversa inteira, da mais antiga para a mais nova).
   desde = quando a conta foi criada: o que foi enviado para a equipe ou para todos antes disso não aparece como novo. */
export function organizar(msgs, leituras, uid, desde) {
  const minhas = new Map(), porMsg = new Map(), inicio = desde ? new Date(desde) : null;
  for (const l of leituras || []) {
    if (l.usuario_id === uid) minhas.set(l.mensagem_id, l);
    if (!porMsg.has(l.mensagem_id)) porMsg.set(l.mensagem_id, []);
    porMsg.get(l.mensagem_id).push(l);
  }
  const todas = [...(msgs || [])].sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em)).map((m) => {
    const conversa = m.conversa || m.id, outro = outroDe(m, uid), minha = m.remetente === uid, l = minhas.get(m.id);
    return { ...m, conversa, outro, minha, chave: conversa + '|' + (outro || ''), leituras: porMsg.get(m.id) || [], lida: minha || !!l, arquivada: !!l?.arquivada };
  });
  const conversas = new Map();
  for (const m of todas) {
    if (!conversas.has(m.conversa)) conversas.set(m.conversa, []);
    conversas.get(m.conversa).push(m);
  }
  // O aviso geral que eu mandei entra na conversa com cada pessoa que respondeu.
  const comHistorico = (m) => ({ ...m, historico: m.outro ? conversas.get(m.conversa).filter((x) => x.outro === m.outro || !x.outro) : [m] });
  const antiga = (m) => inicio && m.destino !== 'pessoa' && new Date(m.criado_em) < inicio;

  const novas = todas.filter((m) => !m.lida && !antiga(m)), comNova = new Set(novas.map((m) => m.chave));
  // Uma linha por conversa, com a última fala de qualquer um dos dois; fica de fora a que a pessoa tirou da lista (volta se chegar outra mensagem).
  const naLista = new Set(todas.filter((m) => !m.minha && m.lida && !m.arquivada).map((m) => m.chave)), recebi = new Set(todas.filter((m) => !m.minha).map((m) => m.chave));
  const ultima = new Map(); for (const m of todas) { ultima.delete(m.chave); ultima.set(m.chave, m); } // a ordem do Map fica a da última fala
  return {
    novas: novas.reverse().map(comHistorico),
    conversas: [...ultima.values()].filter((m) => !comNova.has(m.chave) && (naLista.has(m.chave) || !recebi.has(m.chave))).reverse().map(comHistorico),
  };
}
