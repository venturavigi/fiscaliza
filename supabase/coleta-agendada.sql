-- Coleta automática de normas novas, uma vez por dia às 6h (horário de Brasília = 9h UTC).
-- Rodar só depois de publicar a função "legislacao" e de criar o segredo COLETA_SEGREDO em
-- Edge Functions → Secrets (invente uma senha longa, só para isso).
-- Antes de rodar, troque:
--   SEU_PROJETO  pelo código do projeto (o que vem antes de .supabase.co no Project URL)
--   SEU_SEGREDO  pelo mesmo valor do COLETA_SEGREDO
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('coleta-legislacao') where exists (select 1 from cron.job where jobname = 'coleta-legislacao');
select cron.schedule('coleta-legislacao', '0 9 * * *', $$
  select net.http_post(
    url := 'https://SEU_PROJETO.supabase.co/functions/v1/legislacao',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coleta-segredo', 'SEU_SEGREDO'),
    body := jsonb_build_object('acao', 'coletar'),
    timeout_milliseconds := 120000
  );
$$);
