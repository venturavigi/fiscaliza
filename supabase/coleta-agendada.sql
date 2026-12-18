-- Coleta automática, duas vezes por dia: 6h e 18h (horário de Brasília = 9h e 21h UTC).
-- Traz as normas novas, o Diário Oficial de SC e tudo o que Indaial publica no Diário Oficial dos Municípios (DOM/SC).
-- O banco chama a função "legislacao" com um segredo que ele mesmo sorteia e guarda no Vault (ninguém precisa ver nem copiar);
-- a função confere o segredo pela coleta_segredo_confere, que só roda com a chave do servidor.
-- Pode rodar de novo sem problema (não troca o segredo).
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'coleta_segredo') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'coleta_segredo', 'Segredo da coleta agendada (função legislacao)');
  end if;
end $$;

create or replace function public.coleta_segredo_confere(s text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(length(s) >= 20 and exists (select 1 from vault.decrypted_secrets where name = 'coleta_segredo' and decrypted_secret = s), false)
$$;
revoke all on function public.coleta_segredo_confere(text) from public, anon, authenticated;
grant execute on function public.coleta_segredo_confere(text) to service_role;

-- Chamada da função (usada pelo agendamento e para rodar na hora: select public.coleta_chamar('dom_coletar');).
create or replace function public.coleta_chamar(acao text default 'coletar') returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://pdifzvxubmikaeioivre.supabase.co/functions/v1/legislacao',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-coleta-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'coleta_segredo')),
    body := jsonb_build_object('acao', acao),
    timeout_milliseconds := 150000
  )
$$;
revoke all on function public.coleta_chamar(text) from public, anon, authenticated;

select cron.unschedule('coleta-legislacao') where exists (select 1 from cron.job where jobname = 'coleta-legislacao');
select cron.unschedule('coleta-manha') where exists (select 1 from cron.job where jobname = 'coleta-manha');
select cron.unschedule('coleta-tarde') where exists (select 1 from cron.job where jobname = 'coleta-tarde');
select cron.schedule('coleta-manha', '0 9 * * *', $$ select public.coleta_chamar('coletar'); $$);
select cron.schedule('coleta-tarde', '0 21 * * *', $$ select public.coleta_chamar('dom_coletar'); $$);
