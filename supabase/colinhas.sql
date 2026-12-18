-- Aba Colinha: colinhas de legislação (resumos de artigos para usar na fiscalização), separadas por categoria
-- (Alimentos, Saúde, Interesse à Saúde ou outra que a pessoa escrever). Qualquer conta liberada vê, cria e edita;
-- apagar só quem criou e quem vê todas as equipes. O app gera o PDF a partir do texto guardado (public/app/colinha-pdf.js).
-- O texto fica em "linhas" (jsonb): [{ "t": "p" | "h", "a": "c" (centralizada), "p": [{ "x": "texto", "b": 1, "i": 1, "u": 1, "c": "#rrggbb" }] }]
-- (ver public/app/colinha-texto.js). Rodar depois do diario-municipal.sql. Pode rodar de novo sem problema.
-- Texto simples das linhas (uma por linha), para a busca e a prévia nos cartões.
create or replace function public.colinha_texto(l jsonb) returns text
language sql immutable set search_path = '' as $$
  select coalesce(string_agg(
    (select coalesce(string_agg(p ->> 'x', '' order by o2), '') from jsonb_array_elements(case when jsonb_typeof(x -> 'p') = 'array' then x -> 'p' else '[]'::jsonb end) with ordinality as q (p, o2)),
    E'\n' order by o), '')
  from jsonb_array_elements(case when jsonb_typeof(l) = 'array' then l else '[]'::jsonb end) with ordinality as t (x, o)
$$;

create table if not exists public.colinhas (
  id uuid primary key default gen_random_uuid(),
  categoria text not null check (char_length(btrim(categoria)) between 1 and 60),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 200),
  linhas jsonb not null default '[]'::jsonb check (jsonb_typeof(linhas) = 'array' and pg_column_size(linhas) < 400000),
  texto text generated always as (left(public.colinha_texto(linhas), 200000)) stored,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists colinhas_categoria_idx on public.colinhas (categoria, titulo);
drop trigger if exists carimbo on public.colinhas;
create trigger carimbo before insert or update on public.colinhas for each row execute function public.carimbo();
drop trigger if exists historico on public.colinhas;
create trigger historico after insert or update or delete on public.colinhas for each row execute function public.registrar_atividade();

alter table public.colinhas enable row level security;
revoke all on public.colinhas from anon;
grant select, insert, update, delete on public.colinhas to authenticated;
grant all on public.colinhas to service_role;
drop policy if exists "colinhas: ver" on public.colinhas;
drop policy if exists "colinhas: criar" on public.colinhas;
drop policy if exists "colinhas: mudar" on public.colinhas;
drop policy if exists "colinhas: apagar" on public.colinhas;
create policy "colinhas: ver" on public.colinhas for select to authenticated using (public.liberado());
create policy "colinhas: criar" on public.colinhas for insert to authenticated with check (public.liberado());
create policy "colinhas: mudar" on public.colinhas for update to authenticated using (public.liberado()) with check (public.liberado());
create policy "colinhas: apagar" on public.colinhas for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo()));

-- Tempo real: a lista se atualiza quando outra pessoa salva.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'colinhas') then
    alter publication supabase_realtime add table public.colinhas;
  end if;
end $$;
