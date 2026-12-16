# Fiscaliza

App para enviar recibos de pagamento (holerites) em PDF e ver as contas, o IRRF, a previdência e o FGTS conferidos mês a mês. App independente, com contas próprias no Supabase e no Cloudflare.

Para trocar o nome: `public/config.js` (`name`), `public/manifest.webmanifest` e o `<title>` do `public/index.html`. O endereço vem do nome do projeto no Cloudflare Pages (`fiscaliza-app`).

## Como é feito

- Site só de arquivos (`public/`), publicado no Cloudflare Pages. Não há build: o que está em `public/` é o que vai para o ar.
- `public/shell.js`: login (cadastro, confirmação por e-mail, troca de senha) e guarda dos recibos.
- `public/folha.js`: leitura dos recibos com pdf.js e conferências.
- Recibos: o PDF fica no armazenamento privado `recibos` do Supabase, na pasta do usuário, e numa linha da tabela `recibos`. Uma cópia fica no navegador para abrir rápido; ao entrar, só é baixado o que falta.
- Segurança: cada usuário só vê, grava e apaga os próprios recibos (regras RLS em `supabase/setup.sql`).

## Colocar no ar (uma vez)

### 1. Supabase (com o e-mail novo)
1. Crie a conta em supabase.com e um projeto novo (região São Paulo, `sa-east-1`). Guarde a senha do banco.
2. **SQL Editor → New query**: cole todo o `supabase/setup.sql` e clique em **Run**.
3. **Project Settings → API**: copie o **Project URL** e a chave **publishable** (ou `anon`) para `public/config.js`. Nunca use a chave `secret`/`service_role` no site.
4. **Authentication → URL Configuration**: em **Site URL**, coloque `https://fiscaliza-app.pages.dev`. Em **Redirect URLs**, adicione o mesmo endereço.
5. **Authentication → Sign In / Providers → Email**: deixe **Confirm email** ligado (o app já avisa o usuário para confirmar).
6. Os e-mails de confirmação saem do Supabase, com limite baixo de envios por hora. Para abrir ao público, configure um SMTP próprio em **Authentication → Emails → SMTP Settings**.

### 2. Cloudflare (Pages)
O site é um projeto do **Cloudflare Pages** ligado ao repositório `venturavigi/fiscaliza`: cada envio ao branch `main` é publicado sozinho em **https://fiscaliza-app.pages.dev**.
- Configuração do projeto: Framework preset *None*, Build command vazio, Build output directory `public`.
- Publicar do computador, sem GitHub (opcional): `npm install`, `npx wrangler login` (conta do Fiscaliza) e `npm run deploy`.
- Domínio próprio (opcional): no projeto do Pages, **Custom domains → Set up a custom domain**. Depois atualize o Site URL e os Redirect URLs do Supabase (passo 1.4).

### 3. Antes de abrir ao público
- Revise `public/privacidade.html` (é um modelo) e preencha os campos entre colchetes. Os recibos têm CPF, salário e conta bancária.
- Teste com um recibo seu: cadastro, envio, abrir em outro aparelho e remover.

## Atualizar

Mude os arquivos em `public/` e envie ao `main` do GitHub: o Cloudflare publica sozinho. Ao mudar um `.js` ou `.css`, suba o `?v=` dele no `index.html`.

## Testes

`npm test`: leitura dos recibos e conferências (`tests/folha.test.mjs`).

## Próximos passos possíveis
- Excluir a conta pelo próprio app (precisa de uma função no servidor com a chave secreta).
- Ligar o repositório ao GitHub e ao Cloudflare para publicar a cada push.
