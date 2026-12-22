/* Organiza as mensagens sem tela (testado em tests/mensagens.test.mjs): conversas, novas, lidas, enviadas e confirmações de leitura. */

/* Com quem é a conversa: quem enviou ou, nas minhas, a pessoa que recebeu (null quando mandei para uma equipe ou para todos). */
export const outroDe = (m, uid) => (m.remetente !== uid ? m.remetente : m.destino === 'pessoa' ? m.para_pessoa : null);

/* msgs e leituras como vêm do banco. A conversa é sempre entre duas pessoas: quem responde um aviso geral fala só com quem enviou.
   Cada mensagem devolvida leva o `historico` (a conversa inteira, da mais antiga para a mais nova). */
export function organizar(msgs, leituras, uid) {
  const minhas = new Map(), porMsg = new Map();
  for (const l of leituras || []) {
    if (l.usuario_id === uid) minhas.set(l.mensagem_id, l);
    if (!porMsg.has(l.mensagem_id)) porMsg.set(l.mensagem_id, []);
    porMsg.get(l.mensagem_id).push(l);
  }
  const todas = [...(msgs || [])].sort((a, b) => new Date(a.criado_em) - new Date(b.criado_em)).map((m) => {
    const conversa = m.conversa || m.id, outro = outroDe(m, uid), minha = m.remetente === uid, l = minhas.get(m.id);
    return { ...m, conversa, outro, minha, chave: conversa + '|' + (outro || ''), leituras: porMsg.get(m.id) || [], lida: minha || !!l, arquivada: !!l?.arquivada };
  });
  const conversas = new Map(), respostas = new Set();
  for (const m of todas) {
    if (!conversas.has(m.conversa)) conversas.set(m.conversa, []);
    conversas.get(m.conversa).push(m);
    if (m.responde_a) respostas.add(m.responde_a + '|' + m.remetente);
  }
  // O aviso geral que eu mandei entra na conversa com cada pessoa que respondeu.
  const comHistorico = (m) => ({ ...m, historico: m.outro ? conversas.get(m.conversa).filter((x) => x.outro === m.outro || !x.outro) : [m] });
  const ultimas = (lista) => [...new Map(lista.map((m) => [m.chave, m])).values()].reverse().map(comHistorico); // uma linha por conversa

  const novas = todas.filter((m) => !m.lida), comNova = new Set(novas.map((m) => m.chave));
  // Quem respondeu não precisa de confirmação: a resposta já mostra que leu.
  const confirmacoes = todas.filter((m) => m.minha).map((m) => ({ mensagem: m, quem: m.leituras.filter((l) => l.avisado === false && l.usuario_id !== uid && !respostas.has(m.id + '|' + l.usuario_id)) }))
    .filter((c) => c.quem.length).map((c) => ({ ...c, em: c.quem.map((l) => l.lida_em).sort().at(-1) })).reverse();
  return {
    novas: novas.reverse().map(comHistorico),
    lidas: ultimas(todas.filter((m) => !m.minha && m.lida && !m.arquivada && !comNova.has(m.chave))),
    enviadas: ultimas(todas.filter((m) => m.minha)),
    confirmacoes,
  };
}
