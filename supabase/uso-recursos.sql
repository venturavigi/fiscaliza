-- Saúde do app: uso do plano grátis (rodar depois do transparencia.sql e do diarios-um-ano.sql). Pode rodar de novo.
-- 1. uso_acessos e uso_dias: quantas vezes o app foi aberto, por quantas pessoas, as chamadas da função do servidor e o tamanho do
--    banco e dos arquivos em cada dia. Ninguém lê nem grava direto: só pelas funções daqui. Guarda 400 dias.
-- 2. registrar_uso(): o app chama ao abrir. 3. uso_do_app(): os números da tela, só para o Administrador.

create table if not exists public.uso_acessos (
  dia date not null, perfil_id uuid not null references auth.users (id) on delete cascade, vezes int not null default 0, primary key (dia, perfil_id));
create table if not exists public.uso_dias (
  dia date primary key, funcao int not null default 0, banco bigint, arquivos bigint);
alter table public.uso_acessos enable row level security;
alter table public.uso_dias enable row level security;
revoke all on public.uso_acessos, public.uso_dias from public, anon, authenticated;

create or replace function public.uso_hoje() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Uma tabela que ainda não existe conta como zero.
create or replace function public.uso_tamanho_arquivos() returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare n bigint;
begin
  execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into n;
  return n;
exception when others then return null;
end $$;
revoke all on function public.uso_tamanho_arquivos() from public, anon, authenticated;

create or replace function public.registrar_uso(abriu boolean default false, chamadas int default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare hoje date := public.uso_hoje();
begin
  if auth.uid() is null or not public.liberado() then return; end if;
  if abriu then
    insert into public.uso_acessos as u (dia, perfil_id, vezes) values (hoje, auth.uid(), 1)
      on conflict (dia, perfil_id) do update set vezes = least(u.vezes + 1, 10000);
  end if;
  if not exists (select 1 from public.uso_dias where dia = hoje and banco is not null) then -- o primeiro do dia mede os tamanhos
    insert into public.uso_dias (dia, banco, arquivos) values (hoje, pg_catalog.pg_database_size(pg_catalog.current_database()), public.uso_tamanho_arquivos())
      on conflict (dia) do update set banco = excluded.banco, arquivos = excluded.arquivos;
    delete from public.uso_acessos where dia < hoje - 400;
    delete from public.uso_dias where dia < hoje - 400;
  end if;
  if chamadas > 0 then update public.uso_dias set funcao = funcao + least(chamadas, 1000) where dia = hoje; end if;
end $$;
revoke all on function public.registrar_uso(boolean, int) from public, anon;
grant execute on function public.registrar_uso(boolean, int) to authenticated;

-- As tarefas do próprio banco também chamam a função do servidor: conta aqui.
create or replace function public.coleta_chamar(acao text default 'coletar') returns bigint
language sql security definer set search_path = '' as $$
  insert into public.uso_dias as u (dia, funcao) values (public.uso_hoje(), 1) on conflict (dia) do update set funcao = u.funcao + 1;
  select net.http_post(
    url := 'https://pdifzvxubmikaeioivre.supabase.co/functions/v1/legislacao',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-coleta-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'coleta_segredo')),
    body := jsonb_build_object('acao', acao),
    timeout_milliseconds := 150000
  )
$$;
revoke all on function public.coleta_chamar(text) from public, anon, authenticated;

create or replace function public.uso_do_app() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare hoje date := public.uso_hoje(); mes date := date_trunc('month', public.uso_hoje())::date; inicio timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  r jsonb; ativos int := null; conectados int := null; baldes jsonb := null;
begin
  if not exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and p.nivel = 'administrador') then
    raise exception 'Só o Administrador vê o uso do app.';
  end if;
  begin -- quem entrou, renovou o login ou abriu o app neste mês
    execute 'select count(*) from (select id from auth.users where last_sign_in_at >= $1 union select user_id from auth.sessions where greatest(created_at, refreshed_at at time zone ''UTC'') >= $1
      union select perfil_id from public.uso_acessos where dia >= $2) x' into ativos using inicio, mes;
  exception when others then ativos := null; end;
  begin
    execute 'select count(distinct coalesce(claims ->> ''session_id'', claims ->> ''sub'')) from realtime.subscription' into conectados;
  exception when others then conectados := null; end;
  begin
    execute 'select coalesce(jsonb_object_agg(bucket_id, b), ''{}''::jsonb) from (select bucket_id, sum((metadata ->> ''size'')::bigint) b from storage.objects group by 1) x' into baldes;
  exception when others then baldes := null; end;
  select jsonb_build_object(
    'banco', pg_catalog.pg_database_size(pg_catalog.current_database()), 'arquivos', public.uso_tamanho_arquivos(), 'baldes', baldes,
    'tabelas', (select jsonb_object_agg(c.relname, pg_catalog.pg_total_relation_size(c.oid)) from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'),
    'ativos', ativos, 'conectados', conectados,
    'funcao', (select coalesce(sum(funcao), 0) from public.uso_dias where dia >= mes),
    'desde', (select min(dia) from (select dia from public.uso_acessos union all select dia from public.uso_dias) d),
    'acessos', (select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'vezes', v, 'pessoas', n) order by dia), '[]'::jsonb) from (select dia, sum(vezes) v, count(*) n from public.uso_acessos where dia > hoje - 30 group by dia) a),
    'pessoas30', (select count(distinct perfil_id) from public.uso_acessos where dia > hoje - 30),
    'medidas', (select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'banco', banco, 'arquivos', arquivos) order by dia), '[]'::jsonb) from public.uso_dias where dia > hoje - 60 and banco is not null),
    'maiores', (select coalesce(jsonb_agg(to_jsonb(a) order by a.tamanho desc), '[]'::jsonb) from (select nome, aba, pasta, tamanho from public.arquivos where tamanho is not null order by tamanho desc limit 5) a),
    'lixeira', (select jsonb_build_object('itens', count(*), 'arquivos', count(*) filter (where tabela = 'arquivos'), 'bytes', coalesce(sum((dados ->> 'tamanho')::bigint) filter (where tabela = 'arquivos'), 0)) from public.exclusoes)
  ) into r;
  return r;
end $$;
revoke all on function public.uso_do_app() from public, anon;
grant execute on function public.uso_do_app() to authenticated;
