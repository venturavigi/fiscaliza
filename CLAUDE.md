# Fiscaliza

App web interno da equipe de Vigilância Sanitária (poucos usuários). Abas laterais: Visão Geral (previsão do tempo de Indaial para 5 dias pelo Open-Meteo, informes gerais em cards com curtir/não curtir, resumo do dia, post-its em duas colunas: meus e da equipe, só quem é da equipe vê), Agenda semanal (cada agendamento de uma ou mais equipes, endereço com sugestão das ruas de Indaial e Google Maps, clicar na data abre o calendário, clicar no horário abre o agendamento), Retornos (situação calculada; linha vermelha quando atrasa, amarela quando marcada "Em contato"; clicar na linha abre; o número da regra da data vale só para os próximos retornos), Folha de Pagamento (holerites em PDF com IRRF, previdência e FGTS conferidos, sempre só do próprio usuário), Legislação (busca com sinônimos, ficha com linha do tempo de alterações e revogações, inclusão pelos usuários, coleta das normas novas), Diário Oficial (publicações do Diário Oficial de SC dos últimos 30 dias guardadas pela coleta; abre mostrando só Indaial, com o documento inteiro ao clicar; alertas de palavras; baixar o PDF de qualquer edição desde 03/10/2011 pelo link oficial) Documentos RH (a pessoa escolhe o documento e o app preenche com os dados dela; modelos em `public/app/rh-modelos.js`, ainda vazios), Arquivos (compartilhados com todos, armazenamento privado `arquivos`) e Configurações (pessoas, equipes, ruas de Indaial e histórico; não aparece para Fiscal). Tudo em português do Brasil. Futuro: app Android com uso offline (ainda não feito).

Níveis: Fiscal (vê e grava só da sua equipe, uma equipe só), Administrativo, Coordenação e Administrador (veem todas as equipes, criam equipes e põem pessoas nelas; só o Administrador dá o nível de Administrador). Entrada com usuário e senha (o app completa o usuário com `@fiscaliza.local`; quem tem @ entra com o e-mail). Ninguém se cadastra sozinho: Coordenação, Administrativo e Administrador criam as pessoas em Configurações (nome e usuário sugerido nome.iniciais como `guilherme.lv`), pela função `legislacao` (ações `conta_criar` e `conta_senha`, com a chave service_role só no servidor). Toda conta nova e todo reset usam a senha padrão 123456 (`perfis.trocar_senha`), e o app obriga a pessoa a criar uma senha própria ao entrar. O histórico (tabela atividades) só o Administrador vê. A primeira conta vira Administrador; depois o banco recusa qualquer cadastro que não venha do app. Equipes iniciais: Alimentos, Interesse à Saúde, Saúde. Toda gravação guarda quem criou e quem mudou (criado_por, atualizado_por) e entra na tabela atividades.

Projeto independente: contas próprias (outro e-mail) no Supabase, no Cloudflare e no GitHub. Não tem relação com nenhum outro app; não citar outros projetos no código, nos textos nem nos commits.

## Endereços
- Site: https://fiscaliza-app.pages.dev (Cloudflare Pages, projeto `fiscaliza-app`)
- Código: https://github.com/venturavigi/fiscaliza (branch `main`)
- Banco, login e arquivos: projeto `fiscaliza` no Supabase, região São Paulo (sa-east-1), plano grátis
- Pasta no computador do dono: `C:\Users\vents\Projetos\fiscaliza`

## Publicar
Cada push no `main` é publicado sozinho pelo Cloudflare Pages (preset None, sem build command, output `public`). O commit no GitHub mostra o resultado em "Cloudflare Pages". Não há build: o que está em `public/` vai para o ar como está.
- Antes de enviar: `npm test` e, para mudanças de tela, testar no navegador (ver Testes).
- Ao mudar um `.js` ou `.css` de `public/`, suba o `?v=` dele no `public/index.html`.

## Código
- `public/index.html`: telas de entrada (login, cadastro, esqueci a senha, nova senha) e a moldura do app (`#vsRoot` para as abas, `#folha` para a Folha).
- `public/app/`: as abas, em módulos ES com Preact + htm (`public/vendor/preact-htm.mjs`, sem etapa de montagem). `main.js` (barra lateral, topo, rotas `#/visao`, `#/agenda`, `#/retornos`, `#/folha`, `#/legislacao`, `#/diario`, `#/usuarios`), `base.js` (sessão, perfil, equipes, autor, janelas), `visao.js`, `agenda.js`, `retornos.js`, `legislacao.js`, `diario.js` (Diário Oficial de SC; padrão Indaial), `usuarios.js`, `regras.js` (contas sem tela, testadas) e `legis-texto.js` (leitura de normas: artigos, riscado, alterações; cópia idêntica em `supabase/functions/legislacao/`). Ao mudar um módulo, suba o `?v=` em quem o importa.
- `public/vs.css`: layout e estilos das abas novas. `public/tema.js`: tema claro/escuro salvo.
- `public/config.js`: nome do app e dados públicos do Supabase (`supabaseUrl`, `supabaseKey` = chave publishable). Nunca colocar chave secret/service_role no site.
- `public/shell.js`: login (Supabase Auth, e-mail e senha, confirmação por e-mail), guarda dos recibos e preferências. Expõe para o folha.js: `window.fileDB` (getAll/get/add/put/delete/clear, IndexedDB por conta + envio ao Supabase), `window.CA_CLOUD`, `window.CA_TOAST`, `window.caConfirm`; para as abas: `window.APP_SB`, `window.APP_USER`, `APP_SAIR`, `APP_APAGAR_COPIA` e os eventos `app-user` / `app-leave`.
- `public/folha.js`: leitura dos PDFs com pdf.js (jsDelivr) e todas as conferências e gráficos (Chart.js). Prefixos de classe `fp-`; chaves de preferência `ca_folha*` (sincronizadas na tabela `preferencias`).
- `public/app.css` (base: cores claro/escuro, botões, tabelas) e `public/shell.css` (telas de entrada e barra do topo).
- `public/_headers`: cabeçalhos de segurança (CSP: scripts só do próprio site e de cdn.jsdelivr.net; conexões só com *.supabase.co). Ao usar outro serviço, liberar aqui.
- `public/privacidade.html`: modelo de política de privacidade e termos, com campos entre colchetes ainda por preencher.
- `supabase/setup.sql`: tabelas `recibos` e `preferencias`, armazenamento privado `recibos` (só PDF, até 20 MB, pasta `<id do usuário>/`) e regras RLS: cada usuário só vê, grava e apaga o que é seu. Mudanças no banco: novo arquivo SQL em `supabase/` para o dono rodar no SQL Editor.
- `supabase/vigilancia.sql` (rodar depois do setup.sql): perfis, equipes, informes, avisos, postits, agendamentos, retornos (data_retorno = vistoria + dias + o número da configuração `retorno_dias_extra`, 1 por padrão como a planilha; muda na aba Retornos e recalcula todas as linhas), configuracoes, normas, norma_dispositivos, norma_eventos, sinonimos, legis_fontes, legis_coletas, atividades; regras RLS por nível e equipe; busca `buscar_normas` (português sem acento, radical, prefixo, sinônimos) e `termos_da_busca`.
- `supabase/diario-oficial.sql` (rodar depois do vigilancia.sql): leitor e termos em `legis_fontes` (pagina, senado, alesc, anvisa, doe), fontes recomendadas já cadastradas, tabela `doe_publicacoes` (resumo, texto completo quando alguém abre, link do PDF da edição, termos que acharam a publicação) e a busca `buscar_doe`.
- `supabase/contas-agenda-retornos.sql` (rodar depois do diario-oficial.sql; se rodar de novo o vigilancia.sql, rode os dois depois): `perfis.usuario`, cadastro fechado, agendamentos com `equipes uuid[]` e `endereco`, `retornos.em_contato`, `doe_alertas`, `doe_edicoes` e `limpar_doe(30)` (a coleta apaga o que passou de 30 dias). Os avisos da coleta agora entram em `informes`.
- `supabase/configuracoes-arquivos-informes.sql` (rodar depois do contas-agenda-retornos.sql): `perfis.trocar_senha`, `dados_pessoais` (CPF, RG, endereço etc. em jsonb, só a própria pessoa vê), informes com `titulo`/`cor` e `informe_reacoes`, post-its só para quem é da equipe, histórico só do Administrador, `retornos.dias_extra` (cada retorno guarda o número que valia ao ser incluído), `arquivos` + armazenamento `arquivos` (25 MB, pasta `<id>/`) e `enderecos` (ruas de Indaial).
- `supabase/dados-teste.sql`: 6 fiscais de teste (2 por equipe, nomes com "Teste", senha 123456) com agenda, retornos, informes e post-its inventados; `supabase/apagar-dados-teste.sql` tira tudo.
- `supabase/funcao-legislacao.ts`: a função em um arquivo só, para colar no painel (gerar de novo ao mudar index.ts, fontes.js ou legis-texto.js).
- `supabase/functions/legislacao/`: função do servidor (Deno) que importa uma norma por endereço oficial (só *.gov.br, *.leg.br e anvisalegis.datalegis.net), confere se o texto mudou, coleta normas sanitárias novas das fontes cadastradas e as publicações do Diário Oficial de SC (ações `coletar`, `doe_buscar`, `doe_texto`, `doe_edicoes`, `testar`, `enderecos_carregar` — ruas de Indaial pelo Overpass/OpenStreetMap —, `conta_criar`, `conta_senha`). `fontes.js`: leitores do Senado (Dados Abertos, JSON), ALESC (exportação CSV com `sort=data_desc`), Anvisa (Extrato DOU) e Diário Oficial de SC (`portal.doe.sea.sc.gov.br/apis/busca-materia` em POST e `/apis/jornal/` para o PDF da edição; o portal não libera CORS, por isso passa pela função). Para colar no painel do Supabase existe a versão em um arquivo só (legis-texto.js e fontes.js embutidos). `verify_jwt = false` (`supabase/config.toml`): a função confere o login sozinha ou o cabeçalho `x-coleta-segredo` (segredo `COLETA_SEGREDO`). `supabase/coleta-agendada.sql`: agenda diária (pg_cron + pg_net).

## Dados sensíveis
Os recibos têm nome, CPF, empregador, salário e conta bancária. Nunca registrar conteúdo dos recibos em logs, não enviar a terceiros, manter o armazenamento privado e as regras RLS. Qualquer serviço novo que receba dados precisa ser citado na política de privacidade.

## Plano grátis (limites a lembrar)
- Supabase: 500 MB de banco, 1 GB de arquivos, 50 mil usuários ativos por mês; o projeto é pausado após uma semana sem uso; e-mails de cadastro com limite baixo por hora (para o público, configurar SMTP próprio); sem backup automático.
- Cloudflare Pages: arquivos estáticos sem limite de acessos.

## Testes
- `npm test`: leitura dos recibos e conferências (`tests/folha.test.mjs`); retornos, planilha, leitura de normas e das fontes (`tests/vigilancia.test.mjs`). Com um Postgres local, `PGTESTE="<pasta do socket> <porta>" npm test` roda também as regras de acesso e a busca (`tests/sql/regras.sql`, sobre `tests/sql/supabase-simulado.sql`).
- Telas: servir `public/` localmente e testar com Playwright, trocando o supabase-js do jsDelivr por um Supabase simulado (cadastro, envio de recibo, recarregar, outro aparelho, outra conta) e o pdf.js por uma cópia local.

## Pendências (dez/2026)
- Rodar `supabase/configuracoes-arquivos-informes.sql` (e, para testar, `dados-teste.sql`) no SQL Editor; colar de novo a função `legislacao`; em Configurações, clicar em "Carregar ruas de Indaial". Receber os modelos dos Documentos RH e cadastrá-los em `rh-modelos.js`.
- Opcional: desligar "Allow new users to sign up" em Authentication.
- Rodar `supabase/diario-oficial.sql` no SQL Editor (o vigilancia.sql já foi rodado); colar de novo a função `legislacao` e usar "Testar acesso às fontes" na aba Legislação para ver se o servidor do Supabase abre cada site.
- Rodar `supabase/vigilancia.sql` no SQL Editor; publicar a função `legislacao` (Edge Functions) com verify_jwt desligado; cadastrar fontes da coleta na aba Legislação e, se quiser coleta diária, rodar `supabase/coleta-agendada.sql`.
- Preencher `supabaseUrl` e `supabaseKey` em `public/config.js` (o site mostra "App ainda não configurado" até lá).
- Supabase → Authentication → URL Configuration: Site URL `https://fiscaliza-app.pages.dev` e Redirect URL `https://fiscaliza-app.pages.dev/**`.
- Apagar no Cloudflare o Worker antigo `fiscaliza` (endereço workers.dev), substituído pelo Pages.
- Revisar e preencher `privacidade.html` antes de abrir ao público; configurar SMTP próprio.
- Ideia: favorito (bookmarklet) que baixa os recibos do portal da prefeitura de Indaial (indaial.atende.net → Emissão do Recibo de Pagamento, sistema Atende.net/IPM, login por CPF e senha) e entrega ao app. Falta estudar como a página gera o PDF, com o usuário logado.

## Como falar com o dono
Ele não é programador: explicar em português simples, passo a passo, dizendo onde clicar. Comandos de terminal só quando necessário, dizendo onde rodar. Nunca pedir senhas; a chave publishable e o Project URL do Supabase podem ser enviados no chat.
