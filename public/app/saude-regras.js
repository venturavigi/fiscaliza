/* Contas da Saúde do app, sem tela (testadas em tests/saude.test.mjs): quanto do plano grátis está em uso e o que dá para fazer.
   Limites conferidos em 22/12/2026 em supabase.com/pricing e developers.cloudflare.com/pages/platform/limits. */
const MB = 1048576;
export const LIMITES = { banco: 500 * MB, arquivos: 1024 * MB, ativos: 50000, funcao: 500000, conectados: 200, publicacoes: 500 };
export const PAINEL = { supabase: 'https://supabase.com/dashboard/org/_/usage', cloudflare: 'https://dash.cloudflare.com/?to=/:account/workers-and-pages' };

export const num = (n) => Math.round(n).toLocaleString('pt-BR');
export const tamanho = (b) => (b >= 1024 * MB ? (b / 1024 / MB).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' GB'
  : b >= MB ? (b / MB).toLocaleString('pt-BR', { maximumFractionDigits: b >= 100 * MB ? 0 : 1 }) + ' MB' : b > 0 ? Math.max(1, Math.round(b / 1024)).toLocaleString('pt-BR') + ' KB' : '0 MB');
export const situacao = (usado, total) => (usado >= total * 0.9 ? 'erro' : usado >= total * 0.75 ? 'atencao' : 'ok');
export const porcento = (usado, total) => { const p = (usado / total) * 100; return p > 0 && p < 1 ? 'menos de 1%' : Math.floor(p) + '%'; };

/* Recursos com total e uso. usado = null quando não deu para medir. */
const RECURSOS = [
  { id: 'banco', nome: 'Banco de dados', bytes: true, oque: 'Textos e registros: Diários, normas, agenda, retornos.',
    cheio: 'O Supabase avisa por e-mail e, se continuar acima, o app para de abrir até diminuir.', fazer: 'Veja em "O que pode ser excluído" o que ocupa o banco.' },
  { id: 'arquivos', nome: 'Arquivos guardados', bytes: true, oque: 'PDFs e outros arquivos enviados ao app.',
    cheio: 'O Supabase avisa por e-mail e, se continuar acima, bloqueia envios e downloads.', fazer: 'Apague arquivos grandes que não usa mais e confirme na lixeira do topo.' },
  { id: 'publicacoes', nome: 'Publicações do site', mes: true, oque: 'Cada mudança enviada ao código publica uma versão, inclusive as de teste.',
    cheio: 'O site continua no ar, mas mudanças novas só são publicadas no mês seguinte.', fazer: 'Junte vários pedidos de mudança em um só até o mês virar.' },
  { id: 'funcao', nome: 'Função do servidor', mes: true, oque: 'Chamadas para busca dos Diários, criação de contas, alertas e backup.',
    cheio: 'O Supabase avisa por e-mail e, se continuar acima, a função deixa de responder.', fazer: 'Evite repetir as buscas dos Diários à mão: elas já rodam sozinhas às 6h e às 18h.' },
  { id: 'ativos', nome: 'Pessoas ativas', mes: true, oque: 'Contas que entraram no app neste mês.',
    cheio: 'Muito longe do limite para uma equipe.', fazer: 'Desative contas que não são mais usadas, em Configurações.' },
  { id: 'conectados', nome: 'Aparelhos conectados agora', oque: 'Computadores e celulares com o app aberto neste momento.',
    cheio: 'Os avisos na hora param para quem passar do limite; o resto funciona.', fazer: 'Peça para fechar as abas do app que estão sem uso.' },
];
export function medidores(u) {
  return RECURSOS.map((r) => {
    const total = LIMITES[r.id], usado = u[r.id] ?? null, f = r.bytes ? tamanho : num;
    if (usado == null) return { ...r, usado, total, totalTxt: f(total), nivel: 'sem' };
    return { ...r, usado, total, usadoTxt: f(usado), totalTxt: f(total), livreTxt: f(Math.max(0, total - usado)), pc: Math.min(100, (usado / total) * 100), pcTxt: porcento(usado, total), nivel: situacao(usado, total) };
  });
}

/* O que ocupa o banco, do maior para o menor. O que não é tabela do app (login, índices do sistema) entra em "Sistema". */
const GRUPOS = [['Diários Oficiais', /^(dom_|doe_|legis_)/], ['Legislação e textos dos arquivos', /^(normas?($|_)|arquivos?($|_)|areas$|sinonimos$|colinhas$)/], ['Empresas', /^empresas_/], ['Transparência', /^transp_/],
  ['Ruas e CEPs', /^(enderecos?($|_)|bairros$|ruas_)/], ['Agenda, retornos, mensagens e o resto', /./]];
export function ocupacao(tabelas, banco) {
  const g = new Map(GRUPOS.map(([n]) => [n, 0])); let soma = 0;
  for (const [t, b] of Object.entries(tabelas || {})) { g.set(GRUPOS.find(([, r]) => r.test(t))[0], g.get(GRUPOS.find(([, r]) => r.test(t))[0]) + b); soma += b; }
  if (banco > soma) g.set('Sistema do banco (fixo)', banco - soma);
  return [...g].map(([nome, bytes]) => ({ nome, bytes })).filter((x) => x.bytes > 0).sort((a, b) => b.bytes - a.bytes);
}

/* Ritmo do crescimento: só com 7 dias de medidas ou mais. */
const dias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
export function ritmo(medidas, campo, limite) {
  const m = (medidas || []).filter((x) => x[campo] != null); if (m.length < 2) return null;
  const a = m[0], b = m[m.length - 1], n = dias(a.dia, b.dia); if (n < 7) return null;
  const cresceu = b[campo] - a[campo]; if (cresceu < MB / 2) return `Quase não mudou em ${n} dias.`;
  const falta = Math.round((limite - b[campo]) / (cresceu / n));
  return `Cresceu ${tamanho(cresceu)} em ${n} dias. ` + (falta <= 0 ? 'Já passou do limite.' : falta > 730 ? 'Nesse ritmo, leva mais de 2 anos para encher.' : falta > 60 ? `Nesse ritmo, enche em cerca de ${Math.round(falta / 30)} meses.` : `Nesse ritmo, enche em cerca de ${falta} dia${falta > 1 ? 's' : ''}.`);
}

/* Os últimos n dias, com zero nos dias sem acesso. Antes de começar a contar, vezes = null. */
export function diasDeAcesso(acessos, hoje, desde, n = 30) {
  const m = new Map((acessos || []).map((x) => [x.dia, x])), fim = new Date(hoje + 'T12:00:00Z');
  return Array.from({ length: n }, (_, i) => { const d = new Date(fim); d.setUTCDate(d.getUTCDate() - (n - 1 - i)); const dia = d.toISOString().slice(0, 10), x = m.get(dia);
    return { dia, vezes: x ? Number(x.vezes) : desde && dia >= desde ? 0 : null, pessoas: x ? Number(x.pessoas) : 0 }; });
}

/* O que dá para apagar para abrir espaço: onde ocupa, o que se perde e onde clicar. Nada é apagado por aqui. */
export function podeExcluir(u) {
  const soma = (r) => Object.entries(u.tabelas || {}).reduce((s, [t, b]) => s + (r.test(t) ? b : 0), 0), l = [];
  if (u.lixeira?.itens) l.push({ nome: `Lixeira: ${u.lixeira.itens} ${u.lixeira.itens > 1 ? 'itens' : 'item'} esperando você`, onde: 'arquivos', bytes: u.lixeira.bytes || 0, perde: 'Já sumiu para todos. Depois de confirmar, não dá mais para restaurar.', como: 'Clique na lixeira, no topo, e em "Confirmar exclusão".' });
  const maiores = (u.maiores || []).filter((a) => a.tamanho >= MB);
  for (const a of maiores) l.push({ nome: a.nome, onde: 'arquivos', bytes: a.tamanho, perde: 'O arquivo sai para todos. Vai antes para a lixeira.', como: a.aba === 'legislacao' ? 'Abrir a Legislação' : 'Abrir os Arquivos', link: a.aba === 'legislacao' ? '#/legislacao' : '#/arquivos' + (a.pasta ? '/' + encodeURIComponent(a.pasta) : '') });
  const emp = soma(/^empresas_/), tr = soma(/^transp_/);
  if (emp >= MB) l.push({ nome: 'Lista de empresas de Indaial', onde: 'banco', bytes: emp, perde: 'A aba Empresas fica vazia. Para voltar, é só buscar de novo na Receita.', como: 'Abrir Empresas', link: '#/empresas' });
  if (tr >= MB) l.push({ nome: 'Arquivos da Transparência', onde: 'banco', bytes: tr, perde: 'Os anos apagados saem dos gráficos. Para voltar, é preciso enviar o arquivo de novo.', como: 'Abrir a Transparência', link: '#/transparencia' });
  return l;
}

/* Publicações do mês: cada envio de código ao GitHub vira uma publicação no Cloudflare (tirar um ramo não). */
export const contarEnvios = (lista, mes) => lista.filter((x) => x.activity_type !== 'branch_deletion' && String(x.timestamp).slice(0, 7) === mes).length;
