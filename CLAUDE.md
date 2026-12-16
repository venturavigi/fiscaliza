# Fiscaliza

App web para o usuário enviar os seus recibos de pagamento (holerites/contracheques em PDF) e ver as contas, o IRRF, a previdência (INSS ou regime próprio) e o FGTS conferidos mês a mês. Público: trabalhadores no Brasil. Tudo em português do Brasil.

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
- `public/index.html`: telas de entrada (login, cadastro, esqueci a senha, nova senha) e do app.
- `public/config.js`: nome do app e dados públicos do Supabase (`supabaseUrl`, `supabaseKey` = chave publishable). Nunca colocar chave secret/service_role no site.
- `public/shell.js`: login (Supabase Auth, e-mail e senha, confirmação por e-mail), guarda dos recibos e preferências. Expõe para o folha.js: `window.fileDB` (getAll/get/add/put/delete/clear, IndexedDB por conta + envio ao Supabase), `window.CA_CLOUD`, `window.CA_TOAST`, `window.caConfirm`.
- `public/folha.js`: leitura dos PDFs com pdf.js (jsDelivr) e todas as conferências e gráficos (Chart.js). Prefixos de classe `fp-`; chaves de preferência `ca_folha*` (sincronizadas na tabela `preferencias`).
- `public/app.css` (base: cores claro/escuro, botões, tabelas) e `public/shell.css` (telas de entrada e barra do topo).
- `public/_headers`: cabeçalhos de segurança (CSP: scripts só do próprio site e de cdn.jsdelivr.net; conexões só com *.supabase.co). Ao usar outro serviço, liberar aqui.
- `public/privacidade.html`: modelo de política de privacidade e termos, com campos entre colchetes ainda por preencher.
- `supabase/setup.sql`: tabelas `recibos` e `preferencias`, armazenamento privado `recibos` (só PDF, até 20 MB, pasta `<id do usuário>/`) e regras RLS: cada usuário só vê, grava e apaga o que é seu. Mudanças no banco: novo arquivo SQL em `supabase/` para o dono rodar no SQL Editor.

## Dados sensíveis
Os recibos têm nome, CPF, empregador, salário e conta bancária. Nunca registrar conteúdo dos recibos em logs, não enviar a terceiros, manter o armazenamento privado e as regras RLS. Qualquer serviço novo que receba dados precisa ser citado na política de privacidade.

## Plano grátis (limites a lembrar)
- Supabase: 500 MB de banco, 1 GB de arquivos, 50 mil usuários ativos por mês; o projeto é pausado após uma semana sem uso; e-mails de cadastro com limite baixo por hora (para o público, configurar SMTP próprio); sem backup automático.
- Cloudflare Pages: arquivos estáticos sem limite de acessos.

## Testes
- `npm test`: leitura dos recibos e conferências (`tests/folha.test.mjs`).
- Telas: servir `public/` localmente e testar com Playwright, trocando o supabase-js do jsDelivr por um Supabase simulado (cadastro, envio de recibo, recarregar, outro aparelho, outra conta) e o pdf.js por uma cópia local.

## Pendências (dez/2026)
- Preencher `supabaseUrl` e `supabaseKey` em `public/config.js` (o site mostra "App ainda não configurado" até lá).
- Supabase → Authentication → URL Configuration: Site URL `https://fiscaliza-app.pages.dev` e Redirect URL `https://fiscaliza-app.pages.dev/**`.
- Apagar no Cloudflare o Worker antigo `fiscaliza` (endereço workers.dev), substituído pelo Pages.
- Revisar e preencher `privacidade.html` antes de abrir ao público; configurar SMTP próprio.
- Ideia: favorito (bookmarklet) que baixa os recibos do portal da prefeitura de Indaial (indaial.atende.net → Emissão do Recibo de Pagamento, sistema Atende.net/IPM, login por CPF e senha) e entrega ao app. Falta estudar como a página gera o PDF, com o usuário logado.

## Como falar com o dono
Ele não é programador: explicar em português simples, passo a passo, dizendo onde clicar. Comandos de terminal só quando necessário, dizendo onde rodar. Nunca pedir senhas; a chave publishable e o Project URL do Supabase podem ser enviados no chat.
