-- Aba Empresas: a base de Indaial (Receita Federal) guardada compactada, para gastar o mínimo do plano grátis.
-- Uma linha em empresas_base diz qual versão vale; os dados (gzip) ficam em pedaços em empresas_partes. Versão nova apaga a anterior.
-- Todos os liberados leem; só o Administrador grava ou apaga, e só pelas funções daqui. Rodar depois do manutencao.sql. Pode rodar de novo.

create table if not exists public.empresas_base (
  id smallint primary key default 1 check (id = 1),
  versao uuid not null,
  mes text not null check (mes ~ '^[0-9]{4}-[0-9]{2}$'),
  total integer not null check (total > 0),
  ativas integer not null,
  so_ativas boolean not null default false,
  bytes integer not null,
  partes smallint not null,
  criado_por uuid references auth.users (id) on delete set null,
  criado_em timestamptz not null default now()
);
create table if not exists public.empresas_partes (
  versao uuid not null,
  n smallint not null check (n between 0 and 59),
  dados bytea not null check (octet_length(dados) <= 524288),
  primary key (versao, n)
);
alter table public.empresas_partes alter column dados set storage external; -- já vem compactado

alter table public.empresas_base enable row level security;
alter table public.empresas_partes enable row level security;
revoke all on public.empresas_base, public.empresas_partes from anon, authenticated;
grant select on public.empresas_base to authenticated;
grant all on public.empresas_base, public.empresas_partes to service_role;
drop policy if exists "empresas_base: ver" on public.empresas_base;
create policy "empresas_base: ver" on public.empresas_base for select to authenticated using (public.liberado());

-- Um pedaço por vez (até 512 KB; 60 pedaços = 30 MB no máximo). O primeiro limpa o que sobrou de um envio interrompido.
create or replace function public.empresas_gravar(p_versao uuid, p_n integer, p_dados text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador grava a base de empresas.'; end if;
  if exists (select 1 from public.empresas_base where versao = p_versao) then raise exception 'Esta base já foi gravada.'; end if;
  if p_n = 0 then
    delete from public.empresas_partes where versao not in (select b.versao from public.empresas_base b);
  end if;
  insert into public.empresas_partes (versao, n, dados) values (p_versao, p_n, decode(p_dados, 'base64'))
    on conflict (versao, n) do update set dados = excluded.dados;
end $$;

-- Confere se chegou tudo, passa a valer a versão nova e apaga a antiga.
create or replace function public.empresas_publicar(p_versao uuid, p_mes text, p_total integer, p_ativas integer, p_so_ativas boolean, p_bytes integer, p_partes integer) returns void
language plpgsql security definer set search_path = '' as $$
declare tam bigint; qtd integer;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador grava a base de empresas.'; end if;
  select coalesce(sum(octet_length(dados)), 0), count(*) into tam, qtd from public.empresas_partes where versao = p_versao;
  if tam <> p_bytes or qtd <> p_partes then raise exception 'O envio ficou incompleto. Tente salvar de novo.'; end if;
  insert into public.empresas_base (id, versao, mes, total, ativas, so_ativas, bytes, partes, criado_por, criado_em)
    values (1, p_versao, p_mes, p_total, p_ativas, p_so_ativas, p_bytes, p_partes, auth.uid(), now())
    on conflict (id) do update set versao = excluded.versao, mes = excluded.mes, total = excluded.total, ativas = excluded.ativas,
      so_ativas = excluded.so_ativas, bytes = excluded.bytes, partes = excluded.partes, criado_por = excluded.criado_por, criado_em = excluded.criado_em;
  delete from public.empresas_partes where versao <> p_versao;
end $$;

create or replace function public.empresas_ler(p_versao uuid, p_n integer) returns text
language sql stable security definer set search_path = '' as $$
  select translate(encode(dados, 'base64'), E'\n', '') from public.empresas_partes where versao = p_versao and n = p_n and public.liberado()
$$;

create or replace function public.empresas_apagar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador apaga a base de empresas.'; end if;
  delete from public.empresas_partes where true; delete from public.empresas_base where true;
end $$;

revoke all on function public.empresas_gravar(uuid, integer, text), public.empresas_publicar(uuid, text, integer, integer, boolean, integer, integer),
  public.empresas_ler(uuid, integer), public.empresas_apagar() from public, anon;
grant execute on function public.empresas_gravar(uuid, integer, text), public.empresas_publicar(uuid, text, integer, integer, boolean, integer, integer),
  public.empresas_ler(uuid, integer), public.empresas_apagar() to authenticated;
