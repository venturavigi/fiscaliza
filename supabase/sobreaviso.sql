-- Escala mensal de sobreaviso. Todos os usuários liberados podem consultar; Coordenação e Administrador editam.
create table if not exists public.sobreaviso (
  mes date primary key check (extract(day from mes) = 1),
  feriados integer[] not null default '{}',
  itens jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array'),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);

alter table public.sobreaviso enable row level security;
revoke all on public.sobreaviso from anon;
grant select, insert, update on public.sobreaviso to authenticated;

drop policy if exists "sobreaviso: ver" on public.sobreaviso;
drop policy if exists "sobreaviso: criar" on public.sobreaviso;
drop policy if exists "sobreaviso: mudar" on public.sobreaviso;
create policy "sobreaviso: ver" on public.sobreaviso for select to authenticated using (public.liberado());
create policy "sobreaviso: criar" on public.sobreaviso for insert to authenticated
  with check (public.pode_moderar() and mes >= date_trunc('month', current_date)::date);
create policy "sobreaviso: mudar" on public.sobreaviso for update to authenticated
  using (public.pode_moderar() and mes >= date_trunc('month', current_date)::date)
  with check (public.pode_moderar() and mes >= date_trunc('month', current_date)::date);

drop trigger if exists sobreaviso_carimbo on public.sobreaviso;
create trigger sobreaviso_carimbo before insert or update on public.sobreaviso
  for each row execute function public.carimbo();

