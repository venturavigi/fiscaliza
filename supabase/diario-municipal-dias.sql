-- Diário dos Municípios (DOM/SC): busca dia a dia pela pesquisa por entidade de Indaial e texto inteiro do arquivo original.
-- Rodar depois do diario-municipal.sql.

-- Endereço do arquivo original que a entidade enviou (Word ou PDF); o texto inteiro sai dele.
alter table public.dom_publicacoes add column if not exists original_url text;
alter table public.dom_publicacoes drop constraint if exists dom_publicacoes_original_url_check;
alter table public.dom_publicacoes add constraint dom_publicacoes_original_url_check
  check (original_url is null or original_url ~ '^https://(www\.)?diariomunicipal\.sc\.gov\.br/');
create index if not exists dom_publicacoes_categoria on public.dom_publicacoes (categoria);

-- Dias já conferidos (os 3 últimos são conferidos de novo em toda busca).
create table if not exists public.dom_dias (
  data date primary key,
  total int not null default 0,
  conferido_em timestamptz not null default now()
);
alter table public.dom_dias enable row level security;
drop policy if exists dom_dias_ler on public.dom_dias;
create policy dom_dias_ler on public.dom_dias for select using (public.liberado());
grant select on public.dom_dias to authenticated;
grant all on public.dom_dias to service_role;

-- Os atos que ficaram sem texto pela leitura antiga são lidos de novo pelo arquivo original.
update public.dom_publicacoes set texto = null where texto = '';

do $$ begin
  alter publication supabase_realtime add table public.dom_dias;
exception when others then null; end $$;

-- Busca com filtro por tipo (categoria): as caixas de seleção da aba. Sem tipos marcados = todos.
drop function if exists public.buscar_dom(text, date, date, int);
create or replace function public.buscar_dom(q text, de date default null, ate date default null, limite int default 200,
                                             categorias text[] default null)
returns setof public.dom_publicacoes
language sql stable set search_path = '' as $$
  select p.* from public.dom_publicacoes p
  where (de is null or p.data >= de) and (ate is null or p.data <= ate)
    and (q is null or btrim(q) = '' or p.busca @@ public.expandir_busca(q))
    and (categorias is null or cardinality(categorias) = 0 or p.categoria = any(categorias))
  order by p.data desc, p.id desc
  limit least(greatest(coalesce(limite, 200), 1), 500)
$$;
revoke all on function public.buscar_dom(text, date, date, int, text[]) from public, anon;
grant execute on function public.buscar_dom(text, date, date, int, text[]) to authenticated;

-- Tipos de publicação guardados, com quantas há de cada (para as caixas de seleção).
create or replace function public.dom_tipos()
returns table (categoria text, total bigint)
language sql stable set search_path = '' as $$
  select p.categoria, count(*) from public.dom_publicacoes p group by p.categoria order by count(*) desc, p.categoria
$$;
revoke all on function public.dom_tipos() from public, anon;
grant execute on function public.dom_tipos() to authenticated;
