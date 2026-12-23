-- Aba Transparência, segunda parte (rodar depois do transparencia.sql; pode rodar de novo):
-- as outras consultas do portal, guardadas como a planilha que o Administrador salvou lá, e os contratos que já estão no Diário Oficial.
-- O limite de 150 MB vale para a aba inteira.

create table if not exists public.transp_tabelas (
  id uuid primary key default gen_random_uuid(),
  consulta text not null check (consulta ~ '^[a-z0-9-]{2,90}$'), -- o nome da consulta no endereço do portal
  entidade text not null check (char_length(entidade) between 1 and 160),
  ano smallint not null check (ano between 2000 and 2100),
  arquivo text not null default '' check (char_length(arquivo) <= 200),
  colunas jsonb not null check (jsonb_typeof(colunas) = 'array' and jsonb_array_length(colunas) between 1 and 60),
  linhas integer not null default 0,
  publicado boolean not null default false,
  criado_por uuid references auth.users (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create unique index if not exists transp_tabelas_um on public.transp_tabelas (consulta, entidade, ano) where publicado;
create table if not exists public.transp_tabela_partes (
  tabela uuid not null references public.transp_tabelas (id) on delete cascade,
  n integer not null,
  linhas jsonb not null check (jsonb_typeof(linhas) = 'array'),
  primary key (tabela, n)
);
alter table public.transp_tabelas enable row level security;
alter table public.transp_tabela_partes enable row level security;
revoke all on public.transp_tabelas, public.transp_tabela_partes from anon, authenticated;
grant select on public.transp_tabelas, public.transp_tabela_partes to authenticated;
grant all on public.transp_tabelas, public.transp_tabela_partes to service_role;
drop policy if exists "transp_tabelas: ver" on public.transp_tabelas;
create policy "transp_tabelas: ver" on public.transp_tabelas for select to authenticated using ((select public.meu_nivel() = 'administrador'));
drop policy if exists "transp_tabela_partes: ver" on public.transp_tabela_partes;
create policy "transp_tabela_partes: ver" on public.transp_tabela_partes for select to authenticated using ((select public.meu_nivel() = 'administrador'));

create or replace function public.transp_bytes() returns bigint language sql stable security definer set search_path = '' as $$
  select pg_total_relation_size('public.transp_itens') + pg_total_relation_size('public.transp_envios') + pg_total_relation_size('public.transp_tabelas') + pg_total_relation_size('public.transp_tabela_partes')
$$;
create or replace function public.transp_uso() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('limite', public.transp_limite(), 'bytes', public.transp_bytes()) end
$$;
-- A trava do limite conta a aba inteira, também quando entram pagamentos.
create or replace function public.transp_travar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.transp_bytes() > public.transp_limite() then raise exception 'Os dados do portal chegaram ao limite de 150 MB. Nada deste arquivo foi salvo.'; end if;
  return null;
end $$;
drop trigger if exists transp_itens_limite on public.transp_itens;
create trigger transp_itens_limite after insert on public.transp_itens for each statement execute function public.transp_travar();
drop trigger if exists transp_partes_limite on public.transp_tabela_partes;
create trigger transp_partes_limite after insert on public.transp_tabela_partes for each statement execute function public.transp_travar();

create or replace function public.transp_tabela_comecar(p_consulta text, p_entidade text, p_ano integer, p_arquivo text, p_colunas jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare novo uuid;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  delete from public.transp_tabelas where not publicado; -- o que sobrou de um envio interrompido
  insert into public.transp_tabelas (consulta, entidade, ano, arquivo, colunas) values (p_consulta, btrim(p_entidade), p_ano, left(coalesce(p_arquivo, ''), 200), p_colunas) returning id into novo;
  return novo;
end $$;
create or replace function public.transp_tabela_gravar(p_tabela uuid, p_n integer, p_linhas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  if not exists (select 1 from public.transp_tabelas where id = p_tabela and not publicado) then raise exception 'Este envio foi interrompido. Comece de novo.'; end if;
  insert into public.transp_tabela_partes (tabela, n, linhas) values (p_tabela, p_n, p_linhas);
end $$;
create or replace function public.transp_tabela_publicar(p_tabela uuid, p_linhas integer) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.transp_tabelas; qtd integer;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  select * into t from public.transp_tabelas where id = p_tabela and not publicado;
  select coalesce(sum(jsonb_array_length(linhas)), 0) into qtd from public.transp_tabela_partes where tabela = p_tabela;
  if t.id is null or qtd = 0 or qtd <> p_linhas then raise exception 'O envio ficou incompleto. Tente de novo.'; end if;
  delete from public.transp_tabelas where publicado and consulta = t.consulta and entidade = t.entidade and ano = t.ano;
  update public.transp_tabelas set publicado = true, linhas = qtd, criado_em = now() where id = p_tabela;
end $$;
create or replace function public.transp_tabela_apagar(p_tabela uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador apaga os dados do portal.'; end if;
  delete from public.transp_tabelas where id = p_tabela;
end $$;

-- Contratos, atas e licitações do Diário dos Municípios (a coleta já traz sozinha). Só o começo do texto: é onde ficam empresa, CNPJ e objeto.
create or replace function public.transp_contratos() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.data desc, x.id desc), '[]') from (
    select p.id, p.titulo, p.categoria, p.data, left(coalesce(nullif(p.texto, ''), p.resumo), 1100) as inicio, p.original_url, p.pdf_url from public.dom_publicacoes p
    where public.meu_nivel() = 'administrador' and p.categoria in ('Contratos', 'Ata de registro de preços', 'Licitações', 'Convênios') and p.entidade ilike 'Prefeitura%' order by p.data desc, p.id desc limit 3000) x
$$;

revoke all on function public.transp_bytes(), public.transp_travar(), public.transp_tabela_comecar(text, text, integer, text, jsonb), public.transp_tabela_gravar(uuid, integer, jsonb), public.transp_tabela_publicar(uuid, integer),
  public.transp_tabela_apagar(uuid), public.transp_contratos() from public, anon, authenticated;
grant execute on function public.transp_tabela_comecar(text, text, integer, text, jsonb), public.transp_tabela_gravar(uuid, integer, jsonb), public.transp_tabela_publicar(uuid, integer), public.transp_tabela_apagar(uuid), public.transp_contratos() to authenticated;
