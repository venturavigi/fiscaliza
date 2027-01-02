/* Manutenção > Organização: o que os três desenhos mostram (contas sem tela, testadas em tests/organizacao.test.mjs).
   As pessoas, as equipes, os nomes das abas e quem vê cada uma vêm do que está valendo no app.
   ESCRITO À MÃO, para mudar junto com o app: REGRAS (o que cada nível faz em cada aba, igual às regras RLS do banco), MAPA (as peças) e TAREFAS. */
import { ABAS, abasAjustadas, podeVer } from './ajustes-regras.js?v=e35f7f6d';

/* Do maior para o menor: cada nível faz tudo o que o de baixo faz. */
export const NIVEIS_ORG = [
  { id: 'administrador', nome: 'Administrador', faz: 'Faz tudo o que a Coordenação faz e cuida do app: Manutenção, histórico, lixeira e exclusão de contas. Só este nível dá o nível de Administrador.' },
  { id: 'coordenacao', nome: 'Coordenação', faz: 'Faz tudo o que o Administrativo faz, monta a escala do Sobreaviso, cuida dos feriados e apaga o que outras pessoas publicaram.' },
  { id: 'administrativo', nome: 'Administrativo', faz: 'Vê e grava na agenda e nos retornos de todas as equipes. Cria equipes e contas de Fiscal.' },
  { id: 'fiscal', nome: 'Fiscal', faz: 'Vê e grava na agenda e nos retornos só da própria equipe.' },
];
const DE_BAIXO_PARA_CIMA = NIVEIS_ORG.map((n) => n.id).reverse();

/* ---------------------------------------------------------------- organograma */
const porNome = (a, b) => String(a.nome || a.email || '').localeCompare(String(b.nome || b.email || ''), 'pt-BR');
export function organograma(pessoas, equipes) {
  const l = [...(pessoas || [])].sort(porNome), ativos = l.filter((p) => p.ativo !== false);
  const do_ = (nivel) => ativos.filter((p) => p.nivel === nivel), conhecidas = new Set((equipes || []).map((e) => e.id));
  return {
    niveis: NIVEIS_ORG.map((n) => ({ ...n, pessoas: do_(n.id) })),
    equipes: (equipes || []).map((e) => ({ ...e, fiscais: do_('fiscal').filter((p) => p.equipe_id === e.id),
      outros: ativos.filter((p) => p.equipe_id === e.id && !['fiscal', 'pendente'].includes(p.nivel)) })),
    semEquipe: do_('fiscal').filter((p) => !conhecidas.has(p.equipe_id)),
    pendentes: do_('pendente'), desativados: l.filter((p) => p.ativo === false),
  };
}

/* ---------------------------------------------------------------- quem acessa o quê */
export const ALCANCES = { tudo: 'Completo', parte: 'Com limites', equipe: 'Só da equipe', proprio: 'Só o que é seu', nao: 'Não vê' };
/* Por aba, a partir de qual nível a regra muda; o nível que não aparece vale como o de baixo. */
const REGRAS = {
  visao: { fiscal: ['parte', 'Escreve informes e mensagens. Apaga só os informes que escreveu.'], coordenacao: ['tudo', 'Também apaga qualquer informe ou alerta.'] },
  agenda: { fiscal: ['equipe', 'Vê e agenda só para a própria equipe.'], administrativo: ['tudo', 'Vê e agenda para todas as equipes.'] },
  calendario: { fiscal: ['parte', 'Vê os feriados e os agendamentos da própria equipe, e agenda para ela.'], administrativo: ['parte', 'Vê os feriados e os agendamentos de todas as equipes, e agenda para elas.'], coordenacao: ['tudo', 'Também inclui e tira feriados.'] },
  retornos: { fiscal: ['equipe', 'Vê e inclui só os da própria equipe.'], administrativo: ['tudo', 'Vê e inclui os de todas as equipes.'] },
  sobreaviso: { fiscal: ['parte', 'Vê a escala, se estiver marcado em Configurações.'], coordenacao: ['tudo', 'Monta a escala do mês.'] },
  rh: { fiscal: ['proprio', 'Gera os próprios documentos.'], administrativo: ['tudo', 'Também inclui e muda os modelos. Os documentos gerados continuam só de cada pessoa.'] },
  arquivos: { fiscal: ['parte', 'Abre tudo, envia (até 2 MB por arquivo), cria pastas e colinhas. Apaga só os arquivos que enviou.'], administrativo: ['parte', 'Também muda nome e pasta dos arquivos e apaga colinhas.'], coordenacao: ['tudo', 'Também apaga qualquer arquivo.'], administrador: ['tudo', 'Também envia arquivos de até 25 MB.'] },
  legislacao: { fiscal: ['parte', 'Pesquisa tudo e inclui arquivos (até 2 MB cada). Apaga só os arquivos que incluiu.'], administrativo: ['parte', 'Também corrige qualquer norma.'], coordenacao: ['tudo', 'Também apaga qualquer norma ou arquivo.'], administrador: ['tudo', 'Também inclui arquivos de até 25 MB.'] },
  diario: { fiscal: ['parte', 'Pesquisa os dois Diários e cria os próprios alertas.'], administrativo: ['tudo', 'Também busca o Diário do Estado na hora.'] },
  empresas: { fiscal: ['parte', 'Só a busca e a ficha da empresa.'], administrador: ['tudo', 'Lista, filtros, curiosidades e a busca na Receita.'] },
  transparencia: { administrador: ['tudo', 'Pagamentos, contas, orçamento, servidores, contratos e licitações. O banco não entrega estes dados a mais ninguém.'] },
  ruas: { fiscal: ['parte', 'Consulta as ruas e os CEPs.'], administrador: ['tudo', 'Também busca as ruas e os CEPs de novo.'] },
  folha: { fiscal: ['proprio', 'Só os próprios recibos. Ninguém vê os de outra pessoa, nem o Administrador.'] },
  usuarios: { administrativo: ['parte', 'Cria equipes e contas de Fiscal, e reseta a senha e desativa só os Fiscais.'], coordenacao: ['parte', 'Também cuida das contas de Administrativo e marca quem entra no Sobreaviso e quem faz o backup (de Administrativo para cima).'], administrador: ['tudo', 'Cuida de todas as contas, exclui contas e vê o histórico.'] },
  manutencao: { administrador: ['tudo', 'Ajustes, tabelas da Folha, saúde do app e esta tela.'] },
  lixeira: { administrador: ['tudo', 'Restaura ou apaga de vez o que alguém excluiu.'] },
  perfil: { fiscal: ['proprio', 'Os próprios dados e a própria senha.'] },
};
/* O que não está na lista de abas que o Administrador ajusta. */
const FORA = [{ id: 'usuarios', nome: 'Configurações' }, { id: 'manutencao', nome: 'Manutenção' }, { id: 'lixeira', nome: 'Lixeira (no topo)' }, { id: 'perfil', nome: 'Meu perfil (menu do nome)' }];

function regra(id, nivel) {
  let r = null;
  for (const n of DE_BAIXO_PARA_CIMA.slice(0, DE_BAIXO_PARA_CIMA.indexOf(nivel) + 1)) r = REGRAS[id]?.[n] || r;
  return r;
}
/* O que um nível acessa, na ordem do menu. sobreaviso: true ou false para uma pessoa de verdade; sem ele, vale a regra geral do nível. */
export function acessosDo(aj, nivel, { sobreaviso } = {}) {
  const linha = (a, visivel) => { const r = visivel && regra(a.id, nivel); return { id: a.id, nome: a.nome, alcance: r ? r[0] : 'nao', texto: r ? r[1] : '' }; };
  const monta = DE_BAIXO_PARA_CIMA.indexOf(nivel) >= 2;
  const abas = abasAjustadas(aj).map((a) => {
    if (a.id !== 'sobreaviso' || monta || sobreaviso == null) return linha(a, podeVer(a, nivel));
    return sobreaviso ? { ...linha(a, true), texto: 'Vê a escala: está marcado em Configurações.' } : { ...linha(a, false), texto: 'Não está marcado em Configurações.' };
  });
  return [...abas, ...FORA.map((a) => linha(a, true))];
}
/* A tabela inteira: uma linha por aba, uma coluna por nível (do menor para o maior). */
export function quadroDeAcessos(aj) {
  const colunas = DE_BAIXO_PARA_CIMA.map((n) => acessosDo(aj, n));
  return colunas[0].map((a, i) => ({ id: a.id, nome: a.nome, niveis: DE_BAIXO_PARA_CIMA.map((n, j) => ({ nivel: n, ...colunas[j][i] })) }));
}
/* Até onde a pessoa chega ao entrar: 'senha' (cria a própria antes de tudo), 'espera' (sem liberação ou desativada) ou 'nivel'. */
export const paradaDe = (p) => (p?.trocar_senha ? 'senha' : p && (p.ativo === false || !NIVEIS_ORG.some((n) => n.id === p.nivel)) ? 'espera' : 'nivel');

/* ---------------------------------------------------------------- como o app funciona */
/* grupo: onde a peça fica no desenho. para = se ela parar, o que acontece. manual = capítulo de public/manual/. */
export const GRUPOS = { entrega: 'De onde vem o site', uso: 'Onde a equipe usa', nuvem: 'Supabase: os dados', servidor: 'Lido pela função do servidor', direto: 'Lido direto pelo aparelho', pessoa: 'Trazido por uma pessoa' };
export const PECAS = [
  { id: 'github', grupo: 'entrega', nome: 'GitHub', curto: 'Guarda o código', oque: 'Guarda o código do app e todas as versões antigas. Cada mudança aprovada ali é publicada sozinha.', para: 'O site continua no ar; só não dá para publicar mudanças.', manual: 'voltar' },
  { id: 'site', grupo: 'entrega', nome: 'Cloudflare Pages', curto: 'Põe o site no ar', oque: 'Entrega as telas em fiscaliza-app.pages.dev. Não guarda dados da equipe.', para: 'O Fiscaliza não abre. Os dados continuam guardados no Supabase.', manual: 'abrir' },
  { id: 'receita', grupo: 'entrega', nome: 'Receita Federal', curto: 'Base de empresas (CNPJ)', oque: 'A lista de empresas de Indaial. O site só repassa os arquivos, porque a Receita não aceita ser lida por outra página. Só o Administrador busca.', para: 'A aba Empresas continua com a última lista salva.' },
  { id: 'app', grupo: 'uso', nome: 'Fiscaliza aberto', curto: 'Computador, celular ou aplicativo', oque: 'As telas rodam no próprio aparelho. O aplicativo Android é o mesmo site e também abre sem internet: a Agenda e os Retornos gravados assim são enviados quando a rede volta.', para: 'Se for só num aparelho, confira a internet dele e recarregue a página.', manual: 'abrir' },
  { id: 'backup', grupo: 'uso', nome: 'Pasta do backup', curto: 'No computador de quem está marcado', oque: 'Uma cópia das informações do app, gravada nos horários marcados em Configurações, com o Fiscaliza aberto no Chrome ou no Edge.', para: 'O app funciona igual, mas fica sem cópia de segurança nova.', manual: 'backup' },
  { id: 'login', grupo: 'nuvem', nome: 'Login', curto: 'Usuário e senha', oque: 'Confere o usuário e a senha. A senha não fica guardada no app nem aparece para ninguém.', para: 'Ninguém consegue entrar.', manual: 'supabase' },
  { id: 'arquivos', grupo: 'nuvem', nome: 'Armazenamento', curto: 'PDFs e outros arquivos', oque: 'Guarda os arquivos das abas Arquivos e Legislação e os recibos da Folha. Cada recibo só abre para o dono dele.', para: 'As listas aparecem, mas os arquivos não abrem.', manual: 'espaco' },
  { id: 'funcao', grupo: 'nuvem', nome: 'Função do servidor', curto: 'Faz o que o aparelho não pode', oque: 'Cria contas, volta senhas para a padrão, prepara o backup e lê os sites que não aceitam ser lidos direto pelo aparelho. Também tira do Diário dos Municípios o que alimenta a aba Transparência: orçamento, pessoal, licitações e preços.', para: 'Não dá para criar contas, resetar senhas, fazer o backup nem buscar os Diários.', manual: 'funcao' },
  { id: 'banco', grupo: 'nuvem', nome: 'Banco de dados', curto: 'Tudo o que é escrito no app', oque: 'Guarda agenda, retornos, pessoas, normas, Diários e o resto. É ele que confere o nível e a equipe a cada pedido, mesmo que alguém tente por fora das telas.', para: 'As telas abrem sem dados. No plano grátis, o projeto é pausado depois de uma semana sem uso.', manual: 'supabase' },
  { id: 'relogio', grupo: 'nuvem', nome: 'Tarefas automáticas', curto: 'Rodam sozinhas, todo dia', oque: 'O relógio do banco: chama a busca dos Diários e a leitura deles para a Transparência, posta os avisos de aniversário e de feriado e apaga publicações com mais de 1 ano, menos as que a Transparência usa. Não precisa de ninguém com o app aberto.', para: 'Os Diários param de atualizar. Dá para buscar à mão em "Atualizar o site", no topo.', manual: 'diario' },
  { id: 'dom', grupo: 'servidor', nome: 'Diário dos Municípios', curto: 'Atos de Indaial', oque: 'O que a Prefeitura, a Câmara e os outros órgãos de Indaial publicam.', para: 'O que já foi guardado continua na aba; faltam só as publicações novas.', manual: 'diario' },
  { id: 'doe', grupo: 'servidor', nome: 'Diário do Estado', curto: 'Atos de Santa Catarina', oque: 'As publicações do Diário Oficial de SC.', para: 'O que já foi guardado continua na aba; faltam só as publicações novas.', manual: 'diario' },
  { id: 'inmet', grupo: 'servidor', nome: 'INMET', curto: 'Alertas do tempo', oque: 'Os avisos de tempo severo para Indaial, no quadro "Hoje" da Visão Geral.', para: 'Só os alertas deixam de aparecer.' },
  { id: 'tempo', grupo: 'direto', nome: 'Open-Meteo', curto: 'Previsão do tempo', oque: 'A temperatura de agora, ao lado do título da Visão Geral.', para: 'Só a temperatura some; o atalho do Climatempo continua.', manual: 'tempo' },
  { id: 'siconfi', grupo: 'direto', nome: 'Siconfi (Tesouro)', curto: 'Contas e repasses', oque: 'A receita, a despesa e os repasses da União e do Estado para Indaial, na aba Transparência.', para: 'Só as contas do município e os repasses deixam de atualizar.' },
  { id: 'transferegov', grupo: 'direto', nome: 'TransfereGov', curto: 'Emendas e convênios', oque: 'As emendas, os convênios e os programas federais para Indaial, na aba Transparência, em Repasses.', para: 'Só a lista de emendas deixa de atualizar.' },
  { id: 'fns', grupo: 'servidor', nome: 'Fundo Nacional de Saúde', curto: 'Depósitos do SUS', oque: 'Cada depósito do Ministério da Saúde para Indaial, na aba Transparência, em Repasses e em Vigilância Sanitária.', para: 'Só os depósitos do SUS deixam de atualizar.' },
  { id: 'pncp', grupo: 'direto', nome: 'PNCP', curto: 'Contratos e licitações', oque: 'O valor e o vencimento dos contratos da Prefeitura e as licitações abertas, na aba Transparência.', para: 'Os contratos do Diário Oficial continuam aparecendo.' },
  { id: 'osm', grupo: 'direto', nome: 'OpenStreetMap', curto: 'Ruas e bairros', oque: 'As ruas, os números e os bairros de Indaial. Só o Administrador busca, na aba Ruas.', para: 'As ruas já guardadas continuam valendo.' },
  { id: 'viacep', grupo: 'direto', nome: 'ViaCEP', curto: 'CEPs das ruas', oque: 'O CEP de cada rua. Só o Administrador busca, na aba Ruas.', para: 'Os CEPs já guardados continuam valendo.' },
  { id: 'prefeitura', grupo: 'pessoa', nome: 'Portal da Prefeitura', curto: 'Pagamentos e holerites', oque: 'O portal pede verificação ou login, então o app não entra sozinho: o Administrador envia os arquivos dos pagamentos e das outras consultas, e cada pessoa envia os próprios holerites.', para: 'O que já foi enviado continua no app.' },
];
/* de → para, com o que passa por ali. */
export const LIGACOES = [
  ['github', 'site', 'publica cada mudança'], ['receita', 'site', 'repassa os arquivos do CNPJ'], ['site', 'app', 'entrega as telas'],
  ['app', 'login', 'usuário e senha'], ['app', 'banco', 'lê e grava os dados'], ['app', 'arquivos', 'envia e abre arquivos'], ['app', 'funcao', 'pede contas, buscas e backup'],
  ['relogio', 'funcao', 'manda buscar os Diários'], ['relogio', 'banco', 'posta avisos e faz a limpeza'], ['funcao', 'banco', 'guarda o que buscou'],
  ['dom', 'funcao', 'publicações de Indaial'], ['doe', 'funcao', 'publicações do Estado'], ['inmet', 'funcao', 'alertas do tempo'],
  ['tempo', 'app', 'previsão do tempo'], ['siconfi', 'app', 'receita, despesa e repasses'], ['transferegov', 'app', 'emendas e convênios'], ['fns', 'funcao', 'depósitos do SUS'], ['pncp', 'app', 'contratos e licitações'], ['osm', 'app', 'ruas e bairros'], ['viacep', 'app', 'CEPs'],
  ['prefeitura', 'app', 'PDFs enviados à mão'], ['app', 'backup', 'grava a cópia'],
];
export function vizinhas(id) {
  const nome = (x) => PECAS.find((p) => p.id === x).nome;
  return { ids: new Set([id, ...LIGACOES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))]),
    entra: LIGACOES.filter((l) => l[1] === id).map(([a, , t]) => ({ id: a, nome: nome(a), texto: t })), sai: LIGACOES.filter((l) => l[0] === id).map(([, b, t]) => ({ id: b, nome: nome(b), texto: t })) };
}

/* Horário de Brasília. "tarefa" é o nome no banco (cron.schedule nos arquivos de supabase/). */
/* Para pôr as tarefas em ordem. As que rodam o dia todo ("A cada 5 min") não têm hora e ficam em primeiro. */
export const minutos = (h) => { const m = h.match(/^(\d+)h(\d*)/); return m ? m[1] * 60 + Number(m[2]) : -1; };
export const TAREFAS = [
  { hora: '0h05', texto: 'Informes de aniversário', tarefa: 'aniversarios-madrugada' },
  { hora: '0h10', texto: 'Aviso de feriado', tarefa: 'feriado-madrugada' },
  { hora: '0h20', texto: 'Apaga dos Diários o que passou de 1 ano, menos o que a Transparência usa', tarefa: 'diarios-limpeza' },
  { hora: '6h', texto: 'Busca os dois Diários', tarefa: 'coleta-manha' },
  { hora: '7h', texto: 'Confere de novo os aniversários', tarefa: 'aniversarios-manha' },
  { hora: '7h05', texto: 'Confere de novo os feriados', tarefa: 'feriado-manha' },
  { hora: '18h', texto: 'Busca o Diário dos Municípios', tarefa: 'coleta-tarde' },
  { hora: 'A cada 5 min', texto: 'Lê para a Transparência as publicações novas do Diário dos Municípios. Sem publicação nova, não faz nada.', tarefa: 'diario-dados' },
  { hora: '22h às 6h', texto: 'Traz os meses passados dos Diários, até completar 1 ano. Depois se desliga sozinha.', tarefa: 'diarios-historico' },
];
export const IDS_COM_REGRA = Object.keys(REGRAS), IDS_DAS_ABAS = [...ABAS, ...FORA].map((a) => a.id);
