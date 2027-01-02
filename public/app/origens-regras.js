/* De onde vem cada dado do app. É uma lista só: alimenta o desenho (Manutenção > Organização > De onde vêm os dados)
   e o balão que o Administrador vê ao parar o mouse (origens.js). Tela ou quadro novo: incluir em REGRAS.
   Sem tela, testado em tests/origens.test.mjs. */

/* Como o dado chega ao app. */
export const CHEGADAS = {
  sozinho: 'Chega sozinho', botao: 'O Administrador busca com um botão', envio: 'Vem de um arquivo enviado',
  escrito: 'É escrito no app', conta: 'O próprio app calcula',
};
/* caminho: por onde passa até a tela · quando: de quanto em quanto tempo muda. */
export const ORIGENS = [
  { id: 'dom', chega: 'sozinho', nome: 'Diário Oficial dos Municípios', curto: 'Atos de Indaial', caminho: ['Site do Diário', 'Função do servidor', 'Banco de dados', 'Tela'], quando: 'Todo dia, às 6h e às 18h. Ficam guardados os últimos 365 dias; o que a Transparência usa não é apagado.' },
  { id: 'doe', chega: 'sozinho', nome: 'Diário Oficial do Estado', curto: 'Atos de Santa Catarina', caminho: ['Site do Diário', 'Função do servidor', 'Banco de dados', 'Tela'], quando: 'Todo dia, às 6h. Ficam guardados os últimos 365 dias.' },
  { id: 'siconfi', chega: 'sozinho', nome: 'Tesouro Nacional (Siconfi)', curto: 'Contas que a Prefeitura entrega', caminho: ['Site do Tesouro', 'Tela'], quando: 'O app confere uma vez por dia. O número muda quando a Prefeitura entrega um relatório novo.' },
  { id: 'transferegov', chega: 'sozinho', nome: 'TransfereGov', curto: 'Emendas e convênios federais', caminho: ['Site do governo federal', 'Site do app', 'Tela'], quando: 'Uma vez por dia, ao abrir a parte Repasses.' },
  { id: 'fns', chega: 'sozinho', nome: 'Fundo Nacional de Saúde', curto: 'Depósitos do SUS', caminho: ['Site do Ministério da Saúde', 'Função do servidor', 'Tela'], quando: 'Uma vez por dia, ao abrir Repasses ou Vigilância Sanitária.' },
  { id: 'pncp', chega: 'sozinho', nome: 'PNCP', curto: 'Portal Nacional de Contratações', caminho: ['Site do PNCP', 'Tela'], quando: 'Ao abrir Contratos ou Licitações na Transparência.' },
  { id: 'tempo', chega: 'sozinho', nome: 'Open-Meteo', curto: 'Previsão do tempo', caminho: ['Site do Open-Meteo', 'Tela'], quando: 'A cada hora.' },
  { id: 'inmet', chega: 'sozinho', nome: 'INMET', curto: 'Alertas de tempo severo', caminho: ['Site do INMET', 'Função do servidor', 'Tela'], quando: 'Ao abrir a Visão Geral.' },
  { id: 'receita', chega: 'botao', nome: 'Receita Federal', curto: 'Base aberta do CNPJ', caminho: ['Arquivos da Receita', 'Computador do Administrador', 'Banco de dados', 'Tela'], quando: 'Quando o Administrador clica em "Buscar na Receita". A Receita publica uma base por mês.' },
  { id: 'osm', chega: 'botao', nome: 'OpenStreetMap', curto: 'Ruas, números e bairros', caminho: ['Site do OpenStreetMap', 'Computador do Administrador', 'Banco de dados', 'Tela'], quando: 'Quando o Administrador busca de novo na aba Ruas.' },
  { id: 'viacep', chega: 'botao', nome: 'ViaCEP', curto: 'CEP das ruas', caminho: ['Site do ViaCEP', 'Computador do Administrador', 'Banco de dados', 'Tela'], quando: 'Quando o Administrador busca os CEPs na aba Ruas.' },
  { id: 'portal', chega: 'envio', nome: 'Portal da Transparência', curto: 'Pagamentos e contratos', caminho: ['Portal da Prefeitura', 'Arquivo enviado pelo Administrador', 'Banco de dados', 'Tela'], quando: 'Só quando o Administrador envia um arquivo mais novo.' },
  { id: 'recibo', chega: 'envio', nome: 'Seus recibos em PDF', curto: 'Folha de pagamento', caminho: ['Portal da Prefeitura', 'PDF enviado por você', 'Banco de dados, só para você', 'Tela'], quando: 'Quando você envia um recibo novo.' },
  { id: 'arquivo', chega: 'envio', nome: 'Arquivos da equipe', curto: 'Documentos, leis e tabela de risco', caminho: ['Arquivo enviado por uma pessoa', 'Armazenamento', 'Tela'], quando: 'Quando alguém envia ou troca um arquivo.' },
  { id: 'equipe', chega: 'escrito', nome: 'Pessoas da equipe', curto: 'O que cada um digita', caminho: ['Pessoa que usa o app', 'Banco de dados', 'Tela'], quando: 'Na hora em que alguém grava.' },
  { id: 'conta', chega: 'conta', nome: 'Contas do app', curto: 'Datas, somas e conferências', caminho: ['Dados que já estão no app', 'Conta feita na hora', 'Tela'], quando: 'Toda vez que os dados usados na conta mudam.' },
  { id: 'medida', chega: 'conta', nome: 'Medições do app', curto: 'Uso, espaço e funcionamento', caminho: ['Banco de dados e serviços do app', 'Tela'], quando: 'Ao abrir a tela.' },
];
export const origem = (id) => ORIGENS.find((o) => o.id === id);

/* Uma regra por quadro: n = nome · o = origens · d = explicação.
   Onde vale: s = elemento da tela · t = título do quadro · c = título da coluna · p = parte aberta da aba.
   Vale a regra do elemento mais próximo do mouse; no mesmo elemento, a primeira da lista. A última de cada aba, sem s, vale para o resto. */
const Q = '.vs-fato', P = '.panel', TR = '.vs-tr';
const FOLHA_CONTA = 'O app refaz a conta com as tabelas do INSS e do IRRF, que ficam em Manutenção, e compara com o que está no recibo.';
export const REGRAS = {
  visao: [
    { n: 'Previsão do tempo', s: '.vs-clima', o: ['tempo'], d: 'Previsão para Indaial.' },
    { n: 'Mensagens', s: '.vs-msg-painel', o: ['equipe'], d: 'Escritas pelas pessoas. As confirmações de leitura são feitas pelo app.' },
    { n: 'Alertas do tempo', s: '.vs-clima-alertas,.vs-alerta-inteiro', o: ['inmet'], d: 'Avisos em vigor para Indaial.' },
    { n: 'Você sabia?', s: '.vs-sabia', o: ['receita', 'conta'], d: 'Totais calculados com a base de empresas.' },
    { n: 'Post-its', s: '.vs-postit', o: ['equipe'], d: 'Escrito por quem criou o post-it.' },
    { n: 'Informes gerais', s: '.vs-informe,.vs-informe-inteiro', o: ['equipe', 'conta'], d: 'Escritos pela equipe. Os de aniversário e de feriado são postados pelo app.' },
    { n: 'Resto da tela', o: ['equipe'], d: 'Escrito pelas pessoas que usam o app.' },
  ],
  agenda: [
    { n: 'Feriados no cabeçalho', s: '.vs-ag-cab', o: ['conta', 'equipe'], d: 'Feriados nacionais calculados pelo app. Os outros vêm do Calendário.' },
    { n: 'Agendamentos', o: ['equipe'], d: 'Incluídos pela equipe. Ao escolher uma empresa da lista, nome, CNPJ e endereço vêm da Receita Federal.' },
  ],
  calendario: [
    { n: 'Agendamentos', s: '.vs-gc-ag,.vs-gc-qtd', o: ['equipe'], d: 'Os mesmos da Agenda.' },
    { n: 'Feriados e pontos facultativos', o: ['conta', 'equipe', 'arquivo'], d: 'Os nacionais são calculados pelo app. Os outros são incluídos à mão ou lidos do decreto enviado.' },
  ],
  retornos: [
    { n: 'Resumo no alto', s: '.vs-kpi', o: ['conta'], d: 'Contagem dos retornos da tabela, pela data de hoje.' },
    { n: 'Data do retorno e situação', s: 'td', c: /^(Data retorno|Situação)/, o: ['conta'], d: 'Data da vistoria mais os dias para retorno e a regra da data. A situação compara com o dia de hoje.' },
    { n: 'Retornos', o: ['equipe'], d: 'Incluídos pela equipe, um por um ou por planilha. Ao escolher uma empresa da lista, nome, CNPJ e endereço vêm da Receita Federal.' },
  ],
  sobreaviso: [
    { n: 'Total de horas', s: '.vs-sob-horas', o: ['conta'], d: '12 horas em dia útil e 24 em fim de semana e feriado.' },
    { n: 'Escala do mês', o: ['equipe'], d: 'Montada pela Coordenação ou pelo Administrador.' },
  ],
  rh: [
    { n: 'Meus documentos', s: P + ',.vs-rh-hist', t: /^Meus documentos/, o: ['equipe'], d: 'PDFs que você gerou. Só você vê.' },
    { n: 'Meus dados', s: P, t: /^Meus dados/, o: ['equipe'], d: 'Digitados por você. Só você vê.' },
    { n: 'Modelos de documentos', o: ['equipe', 'arquivo'], d: 'Seis modelos já vêm com o app; os outros foram enviados pela equipe. O preenchimento usa os seus dados.' },
  ],
  arquivos: [
    { n: 'Colinhas', s: '.vs-col', o: ['equipe'], d: 'Escritas pela equipe no próprio app.' },
    { n: 'Pastas e arquivos', o: ['arquivo'], d: 'Enviados pela equipe. O app lê o texto na hora do envio, para a busca achar.' },
  ],
  legislacao: [
    { n: 'Leis e normas', o: ['arquivo'], d: 'Arquivos enviados em Arquivos de legislação. Título, ementa, área e tipo são lidos do próprio arquivo, e a equipe pode corrigir.' },
  ],
  diario: [
    { n: 'Diário do Estado', p: /Estado/, o: ['doe'], d: 'Publicações do Diário Oficial de Santa Catarina.' },
    { n: 'Diário dos Municípios', o: ['dom'], d: 'O que a Prefeitura, a Câmara, o INDAPREV e o Convênio de Trânsito de Indaial publicam. O texto vem do arquivo original.' },
  ],
  empresas: [
    { n: 'Grau de risco', s: 'td.risco,.vs-emp-risco', o: ['arquivo', 'receita'], d: 'A situação e as atividades vêm da Receita; o risco, do arquivo mais novo da aba Arquivos que tem "risco" no nome.' },
    { n: 'Alto risco sem retorno', s: Q, t: /sem retorno/, o: ['receita', 'arquivo', 'equipe'], d: 'Cruza as empresas da Receita e a tabela de risco com os retornos registrados no app.' },
    { n: 'Quadros de risco', s: Q, t: /risco|Setores/i, o: ['receita', 'arquivo'], d: 'Empresas da Receita, com o risco lido da tabela que está em Arquivos.' },
    { n: 'Fatos e curiosidades', s: Q, o: ['receita', 'conta'], d: 'Contas feitas com a base da Receita. "Ativa" é a situação na Receita.' },
    { n: 'Lista e ficha das empresas', o: ['receita'], d: 'Cadastro do CNPJ, como está na Receita.' },
  ],
  transparencia: [
    { n: 'Contas vencidas e fila', s: Q, p: /^Diagnóstico/, t: /^(Fornecedores|Há contas|Contas novas|E se)/, o: ['portal', 'conta'], d: 'Ordem Cronológica do portal. A fila compara cada pagamento com a conta mais antiga ainda aberta do mesmo órgão, tipo e fonte de dinheiro.' },
    { n: 'O que a Prefeitura anunciou', s: Q, p: /^Diagnóstico/, t: /^O que a Prefeitura anunciou/, o: ['conta'], d: 'Notícia escrita à mão no app, com a data e o endereço. Não muda sozinha.' },
    { n: 'Diagnóstico', s: TR, p: /^Diagnóstico/, o: ['siconfi', 'portal', 'conta'], d: 'Relatórios que a Prefeitura entrega ao Tesouro, planilhas do portal e regras fixas do app, que escolhem os problemas e escrevem os textos.' },
    { n: 'Mês a mês das entradas', s: Q, p: /^Entradas/, t: /^Mês a mês/, o: ['siconfi'], d: 'Relatório de receita (RREO) que a Prefeitura entrega ao Tesouro a cada dois meses.' },
    { n: 'Entradas', s: TR, p: /^Entradas/, o: ['portal', 'conta'], d: 'Planilha "Receitas orçamentárias", já com os descontos e sem o que um órgão do município paga a outro.' },
    { n: 'Contratos e licitações da empresa', s: Q, p: /^Empresas/, t: /^(Contratos|Licitações)/, o: ['dom', 'portal'], d: 'Extratos e resultados publicados no Diário, juntos com a planilha de contratos do portal.' },
    { n: 'Empréstimos e dinheiro em caixa', s: Q, p: /^Dívidas/, t: /^(Falta de dinheiro em caixa|Empréstimos a pagar)/, o: ['siconfi'], d: 'Relatório de gestão fiscal (RGF) que a Prefeitura entrega ao Tesouro a cada quatro meses.' },
    { n: 'Além das contas a pagar', s: Q, p: /^Dívidas/, t: /^Além das contas/, o: ['siconfi', 'portal'], d: 'Relatório de gestão fiscal (RGF) entregue ao Tesouro; o reservado e não entregue vem dos empenhos do portal.' },
    { n: 'Últimos lançamentos', s: Q, p: /^Visão geral/, t: /^Últimos lançamentos/, o: ['portal', 'dom'], d: 'Empenhos, impostos do dia, obras, convênios e a Ordem Cronológica, do portal; contratos, licitações, orçamento e pessoal, do Diário Oficial.' },
    { n: 'Saídas, dívidas e empresas', s: TR, p: /^(Visão geral|Saídas|Dívidas|Empresas)/, o: ['portal', 'conta'], d: 'Empenhos, restos a pagar, receitas e a Ordem Cronológica, juntados pelo app. O que aparece em mais de uma lista conta uma vez só.' },
    { n: 'Avisos', s: TR, p: /^Avisos/, o: ['portal', 'dom'], d: 'Totais das outras partes desta aba. Cada número leva à parte de onde saiu.' },
    { n: 'Impostos', s: TR, p: /^Impostos/, o: ['portal'], d: 'Soma da planilha "Tributos arrecadados", por imposto, dia e mês.' },
    { n: 'Receitas', s: TR, p: /^Receitas/, o: ['portal'], d: 'Planilha "Receitas orçamentárias": previsto no ano e recebido em cada conta.' },
    { n: 'Emendas e convênios no portal', s: TR, p: /^Emendas/, o: ['portal'], d: 'Planilhas de emendas parlamentares e de convênios de receita que a Prefeitura publica.' },
    { n: 'Restos a pagar', s: TR, p: /^Restos/, o: ['portal'], d: 'Empenhos de anos anteriores que passaram para este ano.' },
    { n: 'Programas e ações', s: TR, p: /^Programas/, o: ['portal'], d: 'Orçado, empenhado e pago de cada ação do orçamento.' },
    { n: 'Compras', s: TR, p: /^Compras/, o: ['portal'], d: 'Ordens de compra do portal, por fornecedor.' },
    { n: 'Obras', s: TR, p: /^Obras/, o: ['portal'], d: 'Lista de obras do portal. A situação é a que a Prefeitura informou.' },
    { n: 'Conferência', s: TR, p: /^Conferência/, o: ['dom', 'portal', 'pncp'], d: 'O app compara o que saiu no Diário com o que está no portal. Diferença não quer dizer irregularidade.' },
    { n: 'Caminho do dinheiro', s: TR, p: /^Caminho/, o: ['dom', 'portal'], d: 'Licitações do Diário ligadas aos contratos e empenhos do portal pelo número da licitação, pela empresa e pela data.' },
    { n: 'Emendas e convênios', s: Q, p: /^Repasses/, t: /^Emendas/, o: ['transferegov'], d: 'Autor, valor e o que já foi pago. Estes valores já estão dentro dos totais do Tesouro.' },
    { n: 'SUS: enviado e registrado', s: Q, p: /^Repasses/, t: /^SUS: o que o Ministério/, o: ['fns', 'siconfi'], d: 'Depósitos do Ministério da Saúde contra o balancete da Prefeitura, até o mesmo mês.' },
    { n: 'Depósitos do SUS', s: Q, p: /^Repasses/, t: /^Depósitos do Fundo/, o: ['fns'], d: 'Cada depósito do Ministério da Saúde. Já está dentro dos totais do Tesouro.' },
    { n: 'Repasses da União e do Estado', s: TR, p: /^Repasses/, o: ['siconfi'], d: 'Somas da matriz contábil e do relatório de receita (RREO) que a Prefeitura entrega ao Tesouro.' },
    { n: 'Contas do município', s: TR, p: /^Contas/, o: ['siconfi'], d: 'Relatórios de receita e despesa (RREO) e de gestão fiscal (RGF) entregues pela Prefeitura.' },
    { n: 'Com que dinheiro a Vigilância Sanitária gastou', s: Q, p: /^Vigilância Sanitária/, t: /^(Com que dinheiro|Gasto por ano)/, o: ['siconfi'], d: 'Balancete mensal e relatório de despesas que a Prefeitura entrega ao Tesouro.' },
    { n: 'Repasse federal da Vigilância Sanitária', s: Q, p: /^Vigilância Sanitária/, t: /^Repasse federal/, o: ['fns', 'portal'], d: 'Depósitos do Ministério da Saúde com o nome da Vigilância Sanitária, contra as receitas do portal.' },
    { n: 'Vigilância Sanitária', s: TR, p: /^Vigilância Sanitária/, o: ['portal', 'conta'], d: 'Receitas, tributos, programas e ações e empenhos do portal. As compras são achadas pelo texto do empenho ou pelo nome do dinheiro na fila de pagamentos.' },
    { n: 'Novidades da Saúde', s: Q, p: /^Saúde/, t: /^Novidades/, o: ['dom'], d: 'Publicações novas da Saúde.' },
    { n: 'Contratos da Saúde', s: Q, p: /^Saúde/, t: /contrato/i, o: ['dom', 'portal'], d: 'Extratos publicados no Diário, juntos com a planilha de contratos do portal.' },
    { n: 'Gastos da Saúde', s: TR, p: /^Saúde/, o: ['siconfi'], d: 'Relatórios que a Prefeitura entrega ao Tesouro.' },
    { n: 'Comparação entre os anos', s: TR, p: /^Comparar/, o: ['portal'], d: 'Somas das planilhas de empenhos e de tributos arrecadados guardadas, ano a ano.' },
    { n: 'Parcerias e convênios', s: TR, p: /^Parcerias/, o: ['portal'], d: 'Repasses a entidades e as listas de documentos do portal.' },
    { n: 'Orçamento e auditorias', s: TR, p: /^Documentos/, o: ['portal'], d: 'Nome, ano ou data e link de cada documento do portal.' },
    { n: 'Contratos com mudança', s: Q, p: /^Preços/, t: /^Contratos/, o: ['portal'], d: 'Aditivos e apostilas da planilha de contratos do portal.' },
    { n: 'Orçamento', s: TR, p: /^Orçamento/, o: ['dom'], d: 'Decretos de crédito. O app lê os valores de cada decreto e soma.' },
    { n: 'Servidores no portal', s: Q, p: /^Pessoal/, t: /^Servidores/, o: ['portal'], d: 'Listas do Portal da Transparência, com os nomes que ele publica. Sem CPF.' },
    { n: 'Pessoal', s: TR, p: /^Pessoal/, o: ['dom'], d: 'Portarias e atos de pessoal. Só totais, sem nomes.' },
    { n: 'Preços', s: TR, p: /^Preços/, o: ['dom'], d: 'Itens lidos das licitações e dos registros de preços publicados.' },
    { n: 'Licitações abertas', s: Q, p: /^Licitações/, t: /PNCP/, o: ['pncp'], d: 'Compras de Indaial publicadas no PNCP.' },
    { n: 'Licitações', s: TR, p: /^Licitações/, o: ['dom', 'pncp'], d: 'Andamento e vencedores vêm do Diário; as abertas, também do PNCP.' },
    { n: 'Valor e vencimento dos contratos', s: Q, p: /^Contratos/, t: /acabam|em vigor|vencimento/, o: ['pncp'], d: 'Contratos de Indaial publicados no PNCP.' },
    { n: 'Contratos', s: TR, p: /^Contratos/, o: ['dom', 'portal'], d: 'Extratos publicados no Diário, juntos com a planilha do portal. O que está nas duas fontes conta uma vez.' },
    { n: 'Buscar no portal', s: TR, p: /^Buscar/, o: ['portal'], d: 'Arquivos que o Administrador salva no portal e envia.' },
    { n: 'A receber e Pagamentos', o: ['portal'], d: 'Lista "Ordem Cronológica para Pagamento". O app só aceita o arquivo se as somas baterem.' },
  ],
  ruas: [
    { n: 'CEP', s: 'td', c: /^CEP/, o: ['viacep', 'osm'], d: 'Do ViaCEP. Se a rua não estiver lá, do mapa.' },
    { n: 'Ruas, endereços e bairros', o: ['osm'], d: 'Mapa feito por voluntários. Pode faltar rua ou número.' },
  ],
  folha: [
    { n: 'Avisos e conferências', s: '.fp-n', o: ['recibo', 'conta'], d: FOLHA_CONTA },
    { n: 'Recibos, gráficos e comparações', o: ['recibo'], d: 'Valores lidos dos seus PDFs. As diferenças entre os meses são contas do app.' },
  ],
  usuarios: [
    { n: 'Último backup', s: 'td', c: /^Último backup/, o: ['medida'], d: 'Anotado pelo app quando cada backup termina.' },
    { n: 'Histórico', s: P, t: /^Histórico/, o: ['medida'], d: 'Anotado sozinho a cada gravação de uma pessoa.' },
    { n: 'Modo administrador', s: P, t: /^Modo administrador/, o: ['equipe'], d: 'Escolhido pelo Administrador neste quadro. Só ele vê.' },
    { n: 'Pessoas, equipes e horários', o: ['equipe'], d: 'Cadastro feito nesta tela.' },
  ],
  manutencao: [
    { n: 'Publicações do site', s: '.vs-uso-rec', x: /^\s*Publicações/i, p: /^saude/, o: ['medida'], d: 'Contadas pelas mudanças enviadas ao GitHub.' },
    { n: 'Saúde do app', s: P, p: /^saude/, o: ['medida'], d: 'Medido no banco de dados e nos serviços do app. Os limites são os do plano grátis.' },
    { n: 'Tabelas da Folha', s: P, p: /^tabelas/, o: ['equipe'], d: 'Tabelas oficiais do INSS e do IRRF que já vêm com o app. O que o Administrador muda vale por cima.' },
    { n: 'Organização', s: P, p: /^organizacao/, o: ['equipe'], d: 'Pessoas e equipes vêm de Configurações. Os textos vêm com o app.' },
    { n: 'Ajustes do app', o: ['equipe'], d: 'Escolhas do Administrador. O que não foi mudado segue o padrão do app.' },
  ],
  perfil: [{ n: 'Meu perfil', o: ['equipe'], d: 'Digitado por você. Os dados pessoais, só você vê.' }],
};
/* Valem em qualquer aba (topo, menu e janelas). */
export const GERAIS = [
  { n: 'Pagamentos da Prefeitura', s: '.vs-emp-ficha', t: /Prefeitura/, o: ['portal'], d: 'Pagamentos enviados pelo Administrador, achados pelo nome da empresa.' },
  { n: 'Situação e risco da empresa', s: '.vs-emp-risco', o: ['receita', 'arquivo'], d: 'A situação vem da Receita; o risco, do arquivo mais novo da aba Arquivos que tem "risco" no nome.' },
  { n: 'Ficha da empresa', s: '.vs-emp-ficha', o: ['receita'], d: 'Cadastro do CNPJ, como está na Receita.' },
  { n: 'Itens excluídos', s: '.vs-excl', o: ['medida'], d: 'Cópia guardada pelo banco quando alguém apaga alguma coisa.' },
];

/* A regra que vale para um ponto da tela. "acima" é a lista do elemento sob o mouse até o quadro inteiro,
   cada um com { e(seletor), titulo, coluna, texto }. Devolve { regra, i }, ou nada se a aba não existe. */
export function regraDe(aba, parte, acima) {
  const todas = [...GERAIS, ...(REGRAS[aba] || []).filter((r) => r.s)];
  for (let i = 0; i < acima.length; i++) for (const r of todas) {
    const a = acima[i];
    if (a.e(r.s) && (!r.p || r.p.test(parte)) && (!r.t || r.t.test(a.titulo())) && (!r.c || r.c.test(a.coluna())) && (!r.x || r.x.test(a.texto()))) return { regra: r, i };
  }
  const resto = (REGRAS[aba] || []).find((r) => !r.s && (!r.p || r.p.test(parte)));
  return resto && acima.length ? { regra: resto, i: acima.length - 1 } : null;
}
/* Para o desenho: as origens de cada aba e as abas de cada origem. */
export const origensDaAba = (aba) => [...new Set((REGRAS[aba] || []).flatMap((r) => r.o))];
export const quadrosDaOrigem = (id, aba) => (REGRAS[aba] || []).filter((r) => r.o.includes(id)).map((r) => r.n);
