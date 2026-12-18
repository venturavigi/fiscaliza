-- Legislação: áreas novas criadas pelos usuários e conferência de arquivo com o mesmo conteúdo.
-- Rodar depois do diario-municipal.sql. Pode rodar de novo sem problema.

-- Áreas criadas pelos usuários (as de sempre ficam no app: Alimentos, Saúde…). Todos veem; qualquer pessoa liberada cria;
-- apaga quem criou ou quem vê tudo. O nome não se repete (sem acento, maiúsculas ou minúsculas).
create table if not exists public.areas (
  nome text primary key check (char_length(btrim(nome)) between 2 and 60),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists areas_nome_unico on public.areas (public.sem_acento(btrim(nome)));

drop trigger if exists carimbo on public.areas;
create trigger carimbo before insert or update on public.areas for each row execute function public.carimbo();
drop trigger if exists historico on public.areas;
create trigger historico after insert or update or delete on public.areas for each row execute function public.registrar_atividade();
alter table public.areas enable row level security;
revoke all on public.areas from anon;
grant select, insert, delete on public.areas to authenticated;
grant all on public.areas to service_role;

drop policy if exists "areas: ver" on public.areas;
drop policy if exists "areas: criar" on public.areas;
drop policy if exists "areas: apagar" on public.areas;
create policy "areas: ver" on public.areas for select to authenticated using (public.liberado());
create policy "areas: criar" on public.areas for insert to authenticated with check (public.liberado());
create policy "areas: apagar" on public.areas for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo()));

-- Só letras e números, sem acento e em minúsculas: o mesmo texto lido de um PDF ou de um Word fica igual.
create or replace function public.so_letras(t text) returns text
language sql immutable parallel safe set search_path = '' as $$ select regexp_replace(public.sem_acento(t), '[^a-z0-9]+', '', 'g') $$;

-- Arquivos da mesma aba com o mesmo conteúdo do texto enviado. "igual" = o texto é idêntico; senão, o tamanho é parecido
-- (diferença de até 20%) e pelo menos 2 de 3 trechos tirados do meio do texto (a 1/4, 1/2 e 3/4) aparecem no outro
-- arquivo (pega o mesmo documento em outro formato, com cabeçalho ou número de página diferentes).
create or replace function public.arquivos_iguais(p_texto text, p_aba text default 'legislacao')
returns table (id uuid, nome text, titulo text, igual boolean)
language sql stable security invoker set search_path = '' as $$
  with n as (select public.so_letras(left(coalesce(p_texto, ''), 200000)) t),
  am as (select t, length(t) l, substr(t, length(t) / 4, 160) a1, substr(t, length(t) / 2, 160) a2, substr(t, 3 * length(t) / 4, 160) a3 from n),
  c as (
    select a.id, a.nome, a.titulo, a.criado_em, public.so_letras(a.texto) t from public.arquivos a, am
    where a.aba = p_aba and am.l >= 300 and coalesce(a.texto, '') <> '' and length(a.texto) between am.l * 0.5 and am.l * 4
  )
  select c.id, c.nome, c.titulo, c.t = am.t from c, am
  where c.t = am.t or (length(c.t) between am.l * 0.8 and am.l * 1.25
    and (strpos(c.t, am.a1) > 0)::int + (strpos(c.t, am.a2) > 0)::int + (strpos(c.t, am.a3) > 0)::int >= 2)
  order by (c.t = am.t) desc, c.criado_em desc
  limit 5;
$$;
revoke all on function public.arquivos_iguais(text, text) from public, anon;
grant execute on function public.arquivos_iguais(text, text) to authenticated, service_role;
