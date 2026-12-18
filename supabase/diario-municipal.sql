-- Diário Oficial dos Municípios de SC (DOM/SC, diariomunicipal.sc.gov.br): as publicações da Prefeitura de Indaial
-- (entidade 118), trazidas pela coleta diária da função "legislacao". Ficam guardadas (não são apagadas depois de 30 dias).
-- Rodar depois do arquivos-descricao-vermelho.sql. Pode rodar de novo sem problema.
create table if not exists public.dom_publicacoes (
  id bigint primary key,                       -- código do ato no DOM/SC
  titulo text not null default '',             -- ex.: PORTARIA RH 1729/2026
  categoria text not null default '',          -- ex.: Portarias, Decretos, Licitações
  entidade text not null default '',           -- ex.: Prefeitura Municipal de Indaial
  data date not null,
  resumo text not null default '' check (char_length(resumo) <= 20000),
  texto text check (texto is null or char_length(texto) <= 200000),
  pdf_url text check (pdf_url is null or pdf_url ~ '^https://(www\.)?diariomunicipal\.sc\.gov\.br/'),
  termos text[] not null default '{}',         -- alertas (palavras) que aparecem na publicação
  coletado_em timestamptz not null default now(),
  busca tsvector generated always as (
    setweight(to_tsvector('public.pt_busca', coalesce(titulo, '') || ' ' || coalesce(categoria, '')), 'A') ||
    setweight(to_tsvector('public.pt_busca', left(coalesce(resumo, '') || ' ' || coalesce(texto, ''), 200000)), 'B')) stored
);
create index if not exists dom_publicacoes_data_idx on public.dom_publicacoes (data desc, id desc);
create index if not exists dom_publicacoes_busca_idx on public.dom_publicacoes using gin (busca);
create index if not exists dom_publicacoes_termos_idx on public.dom_publicacoes using gin (termos);

-- Tudo é público (vem do Diário Oficial). Qualquer conta liberada vê; só a função (chave do servidor) grava;
-- quem vê tudo pode apagar.
alter table public.dom_publicacoes enable row level security;
revoke all on public.dom_publicacoes from anon;
grant select, delete on public.dom_publicacoes to authenticated;
grant all on public.dom_publicacoes to service_role;
drop policy if exists "dom: ver" on public.dom_publicacoes;
drop policy if exists "dom: apagar" on public.dom_publicacoes;
create policy "dom: ver" on public.dom_publicacoes for select to authenticated using (public.liberado());
create policy "dom: apagar" on public.dom_publicacoes for delete to authenticated using (public.pode_moderar());

-- Busca nas publicações guardadas: sem acento, por radical e com os sinônimos da aba Legislação.
create or replace function public.buscar_dom(q text, de date default null, ate date default null, limite int default 200)
returns setof public.dom_publicacoes
language sql stable set search_path = '' as $$
  select p.* from public.dom_publicacoes p
  where (de is null or p.data >= de) and (ate is null or p.data <= ate)
    and (q is null or btrim(q) = '' or p.busca @@ public.expandir_busca(q))
  order by p.data desc, p.id desc
  limit least(greatest(coalesce(limite, 200), 1), 500)
$$;
revoke all on function public.buscar_dom(text, date, date, int) from public, anon;
grant execute on function public.buscar_dom(text, date, date, int) to authenticated;

-- Tempo real: a aba mostra na hora o que a coleta trouxe.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dom_publicacoes') then
    alter publication supabase_realtime add table public.dom_publicacoes;
  end if;
end $$;
