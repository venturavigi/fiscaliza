-- Diários Oficiais: sempre o último ano guardado (Municípios e Estado). O que passa de 365 dias é apagado todo dia, e a tela
-- lê aos poucos: a busca, os filtros e as contagens são feitos aqui no banco, e a lista vai só com o começo de cada texto.
-- Rodar depois do diario-municipal-mais.sql e do coleta-agendada.sql. Se rodar de novo, rode depois o diarios-guardar-usados.sql,
-- que tira da limpeza as publicações usadas pela Transparência.

create or replace function public.diarios_inicio() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date - 365 $$;
revoke all on function public.diarios_inicio() from public, anon;
grant execute on function public.diarios_inicio() to authenticated, service_role;

-- Limpeza diária dos dois Diários (só o servidor chama).
create or replace function public.limpar_diarios() returns int
language plpgsql security definer set search_path = '' as $$
declare ini date := public.diarios_inicio(); n int; m int;
begin
  delete from public.dom_publicacoes where data < ini;
  get diagnostics n = row_count;
  delete from public.dom_dias where data < ini;
  delete from public.doe_publicacoes where data < ini;
  get diagnostics m = row_count;
  delete from public.doe_edicoes where data < ini;
  return n + m;
end $$;
revoke all on function public.limpar_diarios() from public, anon, authenticated;
grant execute on function public.limpar_diarios() to service_role;

-- A limpeza antiga (30 dias) nunca mais apaga menos de um ano, mesmo se for chamada, e deixa de ser aberta às contas.
create or replace function public.limpar_doe(dias int default 365) returns int
language sql security definer set search_path = '' as $$ select public.limpar_diarios() $$;
revoke all on function public.limpar_doe(int) from public, anon, authenticated;
grant execute on function public.limpar_doe(int) to service_role;

-- Busca exata: a frase digitada, com as palavras inteiras e na mesma ordem, sem sinônimos nem variações.
-- Maiúsculas, acentos e pontuação não contam ("alvara sanitario" acha "Alvará Sanitário"). Cada publicação guarda o texto já assim.
create or replace function public.texto_exato(t text) returns text
language sql immutable parallel safe set search_path = '' as $$ select ' ' || btrim(regexp_replace(public.sem_acento(t), '[^a-z0-9]+', ' ', 'g')) || ' ' $$;
revoke all on function public.texto_exato(text) from public, anon;
grant execute on function public.texto_exato(text) to authenticated, service_role;
alter table public.dom_publicacoes add column if not exists exato text
  generated always as (public.texto_exato(titulo || ' ' || categoria || ' ' || resumo || ' ' || coalesce(texto, ''))) stored;
alter table public.doe_publicacoes add column if not exists exato text
  generated always as (public.texto_exato(coalesce(assunto, '') || ' ' || coalesce(categoria, '') || ' ' || coalesce(resumo, '') || ' ' || coalesce(texto, ''))) stored;

-- Lista do Diário dos Municípios, uma parte por vez: as publicações logo depois de (depois_data, depois_id).
-- A busca é montada só com os filtros usados, para o banco aproveitar os índices.
create or replace function public.listar_dom(q text default null, categorias text[] default null,
                                             quem text default null, depois_data date default null, depois_id bigint default null, limite int default 51)
returns table (id bigint, titulo text, categoria text, entidade text, data date, inicio text, original_url text, pdf_url text)
language plpgsql stable set search_path = '' as $$
declare frase text; f text := '';
begin
  if btrim(coalesce(q, '')) <> '' then
    frase := public.texto_exato(q);
    if btrim(frase) = '' then return; end if;
    f := f || ' and position($1 in p.exato) > 0';
  end if;
  if cardinality(categorias) > 0 then f := f || ' and p.categoria = any($2)'; end if;
  -- "Quem publicou": o nome curto da tela (INDAPREV e Convênio de Trânsito têm outro nome no Diário).
  if quem = 'INDAPREV' then f := f || ' and p.entidade ilike ''INDAPREV%''';
  elsif quem = 'Convênio de Trânsito' then f := f || ' and p.entidade ilike ''Indaial''';
  elsif quem <> '' then f := f || ' and p.entidade = $3'; end if;
  if depois_data is not null and depois_id is not null then f := f || ' and (p.data, p.id) < ($4, $5)'; end if;
  return query execute 'select p.id, p.titulo, p.categoria, p.entidade, p.data, left(coalesce(nullif(p.texto, ''''), p.resumo), 700), p.original_url, p.pdf_url
    from public.dom_publicacoes p where true' || f || ' order by p.data desc, p.id desc limit $6'
    using frase, categorias, quem, depois_data, depois_id, least(greatest(coalesce(limite, 51), 1), 201);
end $$;
revoke all on function public.listar_dom(text, text[], text, date, bigint, int) from public, anon;
grant execute on function public.listar_dom(text, text[], text, date, bigint, int) to authenticated;

-- A mesma coisa no Diário do Estado (o texto inteiro só vem quando alguém abre a publicação).
create or replace function public.listar_doe(q text default null, termo text default null, depois_data date default null, depois_id bigint default null, limite int default 51)
returns table (id bigint, edicao text, data date, categoria text, assunto text, resumo text, pdf_url text, extrato_url text)
language plpgsql stable set search_path = '' as $$
declare frase text; f text := '';
begin
  if btrim(coalesce(q, '')) <> '' then
    frase := public.texto_exato(q);
    if btrim(frase) = '' then return; end if;
    f := f || ' and position($1 in p.exato) > 0';
  end if;
  if termo <> '' then f := f || ' and p.termos @> array[$2]'; end if;
  if depois_data is not null and depois_id is not null then f := f || ' and (p.data, p.id) < ($3, $4)'; end if;
  return query execute 'select p.id, p.edicao, p.data, p.categoria, p.assunto, left(p.resumo, 700), p.pdf_url, p.extrato_url
    from public.doe_publicacoes p where true' || f || ' order by p.data desc, p.id desc limit $5'
    using frase, termo, depois_data, depois_id, least(greatest(coalesce(limite, 51), 1), 201);
end $$;
revoke all on function public.listar_doe(text, text, date, bigint, int) from public, anon;
grant execute on function public.listar_doe(text, text, date, bigint, int) to authenticated;

-- Quadro de cima: a hora da última atualização e quantas publicações têm cada alerta da própria pessoa (as regras de acesso
-- só mostram os dela).
create or replace function public.dom_resumo() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'atualizado', (select max(d.conferido_em) from public.dom_dias d),
    'alertas', coalesce((select jsonb_object_agg(lower(a.termo), (select count(*) from public.dom_publicacoes p where position(public.texto_exato(a.termo) in p.exato) > 0)) from public.doe_alertas a), '{}'::jsonb))
$$;
create or replace function public.doe_resumo() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'atualizado', (select max(c.quando) from public.legis_coletas c),
    'edicao', (select max(e.data) from public.doe_edicoes e),
    'alertas', coalesce((select jsonb_object_agg(lower(a.termo), (select count(*) from public.doe_publicacoes p where p.termos @> array[a.termo])) from public.doe_alertas a), '{}'::jsonb))
$$;
revoke all on function public.dom_resumo(), public.doe_resumo() from public, anon;
grant execute on function public.dom_resumo(), public.doe_resumo() to authenticated;

-- Os meses que já passaram vêm aos poucos, de madrugada (22h às 5h55), para não incomodar o site do Diário nem quem está usando.
-- Quando o ano está completo, ou depois de 15 dias tentando, a tarefa se desliga sozinha.
create or replace function public.diarios_historico() returns text
language plpgsql security definer set search_path = '' as $$
declare ini date := public.diarios_inicio(); hoje date := (now() at time zone 'America/Sao_Paulo')::date; comeco timestamptz;
begin
  insert into public.configuracoes (chave, valor) values ('diarios_historico', to_jsonb(now())) on conflict (chave) do nothing;
  select (c.valor #>> '{}')::timestamptz into comeco from public.configuracoes c where c.chave = 'diarios_historico';
  if comeco < now() - interval '15 days' or (
      (select count(*) from public.dom_dias d where d.data > ini and d.data <= hoje - 1) >= hoje - 1 - ini
      and exists (select 1 from public.doe_publicacoes p where p.termos @> '{Indaial}' and p.data < hoje - 300)
      and not exists (select 1 from public.dom_publicacoes p where p.texto is null and p.data < hoje - 3)) then
    perform cron.unschedule('diarios-historico');
    return 'terminou';
  end if;
  perform public.coleta_chamar('diarios_historico');
  return 'chamou';
end $$;
revoke all on function public.diarios_historico() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('diarios-limpeza', 'diarios-historico');
    perform cron.schedule('diarios-limpeza', '20 3 * * *', 'select public.limpar_diarios();');
    perform cron.schedule('diarios-historico', '*/5 1-8 * * *', 'select public.diarios_historico();');
  end if;
end $$;
