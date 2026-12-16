-- Diário Oficial de SC e fontes oficiais da coleta. Rodar no SQL Editor do Supabase DEPOIS do vigilancia.sql.
-- Pode rodar de novo sem perder nada.

-- 1. Cada fonte da coleta ganha um "leitor": como o robô lê aquela fonte.
--    pagina = página com links (o jeito antigo); senado, alesc, anvisa = leitores próprios; doe = Diário Oficial de SC.
--    termos = palavras procuradas (no Diário Oficial: cidades ou assuntos, separados por vírgula).
alter table public.legis_fontes add column if not exists leitor text not null default 'pagina';
alter table public.legis_fontes add column if not exists termos text not null default '';
alter table public.legis_fontes drop constraint if exists legis_fontes_leitor_check;
alter table public.legis_fontes add constraint legis_fontes_leitor_check check (leitor in ('pagina', 'senado', 'alesc', 'anvisa', 'doe'));
alter table public.legis_fontes drop constraint if exists legis_fontes_termos_check;
alter table public.legis_fontes add constraint legis_fontes_termos_check check (char_length(termos) <= 500);

-- Fontes recomendadas (só entram se ainda não existir uma fonte com o mesmo endereço).
insert into public.legis_fontes (nome, url, esfera, tipo_padrao, leitor, termos)
select v.nome, v.url, v.esfera, v.tipo, v.leitor, v.termos
from (values
  ('Senado: leis federais', 'https://legis.senado.leg.br/dadosabertos/legislacao/lista?tipo=LEI', 'federal', 'Lei', 'senado', ''),
  ('Senado: decretos federais', 'https://legis.senado.leg.br/dadosabertos/legislacao/lista?tipo=DEC', 'federal', 'Decreto', 'senado', ''),
  ('Anvisa: Extrato DOU (RDC, IN e portarias)', 'https://anvisalegis.datalegis.net/action/ActionDatalegis.php?acao=abrirEmentario&cod_modulo=293&cod_menu=8499', 'federal', 'RDC', 'anvisa', ''),
  ('ALESC: leis de SC sobre vigilância sanitária', 'https://leis.alesc.sc.gov.br/exportar/legislativo?search=vigil%C3%A2ncia+sanit%C3%A1ria&sort=data_desc', 'sc', 'Lei', 'alesc', ''),
  ('ALESC: leis de SC sobre saúde', 'https://leis.alesc.sc.gov.br/exportar/legislativo?search=sa%C3%BAde&sort=data_desc', 'sc', 'Lei', 'alesc', ''),
  ('Diário Oficial de SC', 'https://portal.doe.sea.sc.gov.br/apis/busca-materia', 'sc', 'Outro', 'doe', 'Indaial')
) v(nome, url, esfera, tipo, leitor, termos)
where not exists (select 1 from public.legis_fontes f where f.url = v.url);

-- 2. Publicações do Diário Oficial de SC. Guarda o resumo que o portal devolve e, quando alguém abre,
--    o texto inteiro. O PDF da edição fica no site oficial (só o endereço é guardado).
create table if not exists public.doe_publicacoes (
  id bigint primary key,                       -- número da publicação no portal
  cd_jornal int,                               -- código interno da edição no portal
  edicao text not null default '',             -- número da edição (ex.: 22904, 22903-A)
  data date not null,
  categoria text not null default '',
  assunto text not null default '',
  resumo text not null default '' check (char_length(resumo) <= 20000),
  texto text check (texto is null or char_length(texto) <= 200000),
  preview_url text check (preview_url is null or preview_url ~ '^https://portal\.doe\.sea\.sc\.gov\.br/'),
  extrato_url text check (extrato_url is null or extrato_url ~ '^https://portal\.doe\.sea\.sc\.gov\.br/'),
  pdf_url text check (pdf_url is null or pdf_url ~ '^https://portal\.doe\.sea\.sc\.gov\.br/'),
  termos text[] not null default '{}',         -- palavras da busca que acharam a publicação (ex.: {Indaial})
  coletado_em timestamptz not null default now(),
  coletado_por uuid references public.perfis (id) on delete set null default auth.uid(),
  busca tsvector generated always as (
    setweight(to_tsvector('public.pt_busca', coalesce(assunto, '') || ' ' || coalesce(categoria, '')), 'A') ||
    setweight(to_tsvector('public.pt_busca', left(coalesce(resumo, ''), 20000)), 'B')) stored
);
create index if not exists doe_publicacoes_data_idx on public.doe_publicacoes (data desc, id desc);
create index if not exists doe_publicacoes_termos_idx on public.doe_publicacoes using gin (termos);
create index if not exists doe_publicacoes_busca_idx on public.doe_publicacoes using gin (busca);

alter table public.doe_publicacoes enable row level security;
revoke all on public.doe_publicacoes from anon;
grant select, insert, update on public.doe_publicacoes to authenticated;
grant delete on public.doe_publicacoes to authenticated;

drop policy if exists "doe: ver" on public.doe_publicacoes;
drop policy if exists "doe: guardar" on public.doe_publicacoes;
drop policy if exists "doe: completar" on public.doe_publicacoes;
drop policy if exists "doe: apagar" on public.doe_publicacoes;
-- Tudo o que vem do Diário Oficial é público; qualquer conta liberada vê e pode trazer publicações (pela função).
create policy "doe: ver" on public.doe_publicacoes for select to authenticated using (public.liberado());
create policy "doe: guardar" on public.doe_publicacoes for insert to authenticated with check (public.liberado());
create policy "doe: completar" on public.doe_publicacoes for update to authenticated using (public.liberado()) with check (public.liberado());
create policy "doe: apagar" on public.doe_publicacoes for delete to authenticated using (public.pode_moderar());

-- Busca nas publicações guardadas: sem acento, por radical e com os sinônimos da aba Legislação.
create or replace function public.buscar_doe(q text, termo text default null, de date default null, ate date default null, limite int default 200)
returns setof public.doe_publicacoes
language sql stable set search_path = '' as $$
  select p.* from public.doe_publicacoes p
  where (termo is null or termo = '' or p.termos @> array[termo])
    and (de is null or p.data >= de) and (ate is null or p.data <= ate)
    and (q is null or btrim(q) = '' or p.busca @@ public.expandir_busca(q))
  order by p.data desc, p.id desc
  limit least(greatest(coalesce(limite, 200), 1), 500)
$$;
grant execute on function public.buscar_doe(text, text, date, date, int) to authenticated;

-- Tempo real: a aba mostra na hora o que a coleta trouxe.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'doe_publicacoes') then
    alter publication supabase_realtime add table public.doe_publicacoes;
  end if;
end $$;
