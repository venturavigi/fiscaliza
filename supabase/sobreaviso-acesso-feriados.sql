-- Sobreaviso: acesso individual e exceções aos feriados nacionais da BrasilAPI.
alter table public.perfis add column if not exists sobreaviso_acesso boolean not null default false;

create or replace function public.guarda_perfil_sobreaviso() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.sobreaviso_acesso is distinct from old.sobreaviso_acesso and not public.pode_moderar() then
    raise exception 'Só a Coordenação e o Administrador mudam quem vê o Sobreaviso.';
  end if;
  return new;
end $$;
drop trigger if exists guarda_perfil_sobreaviso on public.perfis;
create trigger guarda_perfil_sobreaviso before update of sobreaviso_acesso on public.perfis
  for each row execute function public.guarda_perfil_sobreaviso();

create or replace function public.pode_ver_sobreaviso() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and p.ativo and p.nivel <> 'pendente'
      and (p.sobreaviso_acesso or public.pode_moderar())
  )
$$;
revoke all on function public.pode_ver_sobreaviso() from public;
grant execute on function public.pode_ver_sobreaviso() to authenticated;

drop policy if exists "sobreaviso: ver" on public.sobreaviso;
create policy "sobreaviso: ver" on public.sobreaviso for select to authenticated using (public.pode_ver_sobreaviso());

create table if not exists public.feriados_excecoes (
  dia date primary key,
  nome text not null default '' check (char_length(nome) <= 120),
  ativo boolean not null,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
alter table public.feriados_excecoes enable row level security;
revoke all on public.feriados_excecoes from anon;
grant select, insert, update on public.feriados_excecoes to authenticated;
drop policy if exists "feriados_excecoes: ver" on public.feriados_excecoes;
drop policy if exists "feriados_excecoes: criar" on public.feriados_excecoes;
drop policy if exists "feriados_excecoes: mudar" on public.feriados_excecoes;
create policy "feriados_excecoes: ver" on public.feriados_excecoes for select to authenticated using (public.liberado());
create policy "feriados_excecoes: criar" on public.feriados_excecoes for insert to authenticated with check (public.pode_moderar());
create policy "feriados_excecoes: mudar" on public.feriados_excecoes for update to authenticated
  using (public.pode_moderar()) with check (public.pode_moderar());
drop trigger if exists feriados_excecoes_carimbo on public.feriados_excecoes;
create trigger feriados_excecoes_carimbo before insert or update on public.feriados_excecoes
  for each row execute function public.carimbo();

