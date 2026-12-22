-- Diários Oficiais: sempre o último ano guardado (Municípios e Estado). O que passa de 365 dias é apagado todo dia, e a tela
-- lê aos poucos: a busca, os filtros e as contagens são feitos aqui no banco, e a lista vai só com o começo de cada texto.
-- Rodar depois do diario-municipal-mais.sql e do coleta-agendada.sql. Pode rodar de novo sem problema.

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

-- Lista do Diário dos Municípios, uma parte por vez: as publicações logo depois de (depois_data, depois_id).
-- A busca é montada só com os filtros usados, para o banco aproveitar os índices.
create or replace function public.listar_dom(q text default null, de date default null, ate date default null, categorias text[] default null,
                                             quem text default null, depois_data date default null, depois_id bigint default null, limite int default 51)
returns table (id bigint, titulo text, categoria text, entidade text, data date, inicio text, original_url text, pdf_url text)
language plpgsql stable set search_path = '' as $$
declare tq tsquery; f text := '';
begin
  if btrim(coalesce(q, '')) <> '' then
    tq := public.expandir_busca(q);
    if tq is null then return; end if;
    f := f || ' and p.busca @@ $1';
  end if;
  if de is not null then f := f || ' and p.data >= $2'; end if;
  if ate is not null then f := f || ' and p.data <= $3'; end if;
  if cardinality(categorias) > 0 then f := f || ' and p.categoria = any($4)'; end if;
  -- "Quem publicou": o nome curto da tela (INDAPREV e Convênio de Trânsito têm outro nome no Diário).
  if quem = 'INDAPREV' then f := f || ' and p.entidade ilike ''INDAPREV%''';
  elsif quem = 'Convênio de Trânsito' then f := f || ' and p.entidade ilike ''Indaial''';
  elsif quem <> '' then f := f || ' and p.entidade = $5'; end if;
  if depois_data is not null and depois_id is not null then f := f || ' and (p.data, p.id) < ($6, $7)'; end if;
  return query execute 'select p.id, p.titulo, p.categoria, p.entidade, p.data, left(coalesce(nullif(p.texto, ''''), p.resumo), 700), p.original_url, p.pdf_url
    from public.dom_publicacoes p where true' || f || ' order by p.data desc, p.id desc limit $8'
    using tq, de, ate, categorias, quem, depois_data, depois_id, least(greatest(coalesce(limite, 51), 1), 201);
end $$;
revoke all on function public.listar_dom(text, date, date, text[], text, date, bigint, int) from public, anon;
grant execute on function public.listar_dom(text, date, date, text[], text, date, bigint, int) to authenticated;

-- A mesma coisa no Diário do Estado (o texto inteiro só vem quando alguém abre a publicação).
create or replace function public.listar_doe(q text default null, termo text default null, depois_data date default null, depois_id bigint default null, limite int default 51)
returns table (id bigint, edicao text, data date, categoria text, assunto text, resumo text, pdf_url text, extrato_url text)
language plpgsql stable set search_path = '' as $$
declare tq tsquery; f text := '';
begin
  if btrim(coalesce(q, '')) <> '' then
    tq := public.expandir_busca(q);
    if tq is null then return; end if;
    f := f || ' and p.busca @@ $1';
  end if;
  if termo <> '' then f := f || ' and p.termos @> array[$2]'; end if;
  if depois_data is not null and depois_id is not null then f := f || ' and (p.data, p.id) < ($3, $4)'; end if;
  return query execute 'select p.id, p.edicao, p.data, p.categoria, p.assunto, left(p.resumo, 700), p.pdf_url, p.extrato_url
    from public.doe_publicacoes p where true' || f || ' order by p.data desc, p.id desc limit $5'
    using tq, termo, depois_data, depois_id, least(greatest(coalesce(limite, 51), 1), 201);
end $$;
revoke all on function public.listar_doe(text, text, date, bigint, int) from public, anon;
grant execute on function public.listar_doe(text, text, date, bigint, int) to authenticated;

-- Números do quadro de cima, contados no banco: a data mais nova, a mais antiga, o último dia com publicação antes de "dia"
-- e quantas publicações têm cada alerta da própria pessoa (as regras de acesso só mostram os dela).
create or replace function public.dom_resumo(dia date default null) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'ultima', (select max(p.data) from public.dom_publicacoes p where p.data <= (now() at time zone 'America/Sao_Paulo')::date),
    'primeira', (select min(p.data) from public.dom_publicacoes p),
    'anterior', (select max(p.data) from public.dom_publicacoes p where p.data < dia),
    'conferido', (select max(d.conferido_em) from public.dom_dias d),
    'alertas', coalesce((select jsonb_object_agg(lower(a.termo), (select count(*) from public.dom_publicacoes p where p.termos @> array[a.termo])) from public.doe_alertas a), '{}'::jsonb))
$$;
create or replace function public.doe_resumo() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'primeira', (select min(p.data) from public.doe_publicacoes p),
    'edicao', coalesce((select jsonb_build_object('numero', e.numero, 'data', e.data) from public.doe_edicoes e order by e.data desc limit 1),
                       (select jsonb_build_object('numero', p.edicao, 'data', p.data) from public.doe_publicacoes p order by p.data desc limit 1)),
    'coleta', (select max(c.quando) from public.legis_coletas c),
    'alertas', coalesce((select jsonb_object_agg(lower(a.termo), (select count(*) from public.doe_publicacoes p where p.termos @> array[a.termo])) from public.doe_alertas a), '{}'::jsonb))
$$;
revoke all on function public.dom_resumo(date), public.doe_resumo() from public, anon;
grant execute on function public.dom_resumo(date), public.doe_resumo() to authenticated;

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
