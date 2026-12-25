-- O que a aba Transparência usa do Diário Oficial dos Municípios nunca é apagado. O resto continua saindo depois de 1 ano.
-- Rodar depois do diario-dados.sql. Pode rodar de novo; se rodar de novo o diarios-um-ano.sql, o diario-municipal-dias.sql,
-- o transparencia-consultas.sql ou o diario-dados.sql, rode este depois.

-- Uma publicação fica guardada para sempre quando é da Prefeitura e a Transparência tirou algo dela (dom_dados), quando é contrato,
-- ata, licitação ou convênio, ou quando ainda está na fila de leitura (senão sairia sem ninguém ter lido).
create or replace function public.dom_usada(p_id bigint, p_categoria text, p_entidade text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.dom_dados d where d.id = p_id and d.dados is not null)
    or (p_entidade ilike 'Prefeitura%' and (p_categoria in ('Contratos', 'Ata de registro de preços', 'Licitações', 'Convênios')
      or (p_categoria in ('Decretos', 'Portarias') and not exists (select 1 from public.dom_dados d where d.id = p_id and (not d.falhou or d.tentativas >= 3)))))
$$;
revoke all on function public.dom_usada(bigint, text, text) from public, anon, authenticated;
grant execute on function public.dom_usada(bigint, text, text) to service_role;

create or replace function public.limpar_diarios() returns int
language plpgsql security definer set search_path = '' as $$
declare ini date := public.diarios_inicio(); n int; m int;
begin
  delete from public.dom_publicacoes p where p.data < ini and not public.dom_usada(p.id, p.categoria, p.entidade);
  get diagnostics n = row_count;
  delete from public.dom_dias where data < ini;
  delete from public.doe_publicacoes where data < ini;
  get diagnostics m = row_count;
  delete from public.doe_edicoes where data < ini;
  return n + m;
end $$;
revoke all on function public.limpar_diarios() from public, anon, authenticated;
grant execute on function public.limpar_diarios() to service_role;

-- A aba Diário Oficial continua mostrando só o último ano, que está inteiro. A Transparência pede com tudo => true e acha também as antigas.
drop function if exists public.listar_dom(text, text[], text, date, bigint, int);
create or replace function public.listar_dom(q text default null, categorias text[] default null,
                                             quem text default null, depois_data date default null, depois_id bigint default null, limite int default 51, tudo boolean default false)
returns table (id bigint, titulo text, categoria text, entidade text, data date, inicio text, original_url text, pdf_url text)
language plpgsql stable set search_path = '' as $$
declare frase text; f text := '';
begin
  if not coalesce(tudo, false) then f := ' and p.data >= public.diarios_inicio()'; end if;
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
revoke all on function public.listar_dom(text, text[], text, date, bigint, int, boolean) from public, anon;
grant execute on function public.listar_dom(text, text[], text, date, bigint, int, boolean) to authenticated;

create or replace function public.dom_tipos()
returns table (categoria text, total bigint)
language sql stable set search_path = '' as $$
  select p.categoria, count(*) from public.dom_publicacoes p where p.data >= public.diarios_inicio() group by p.categoria order by count(*) desc, p.categoria
$$;
create or replace function public.dom_resumo() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'atualizado', (select max(d.conferido_em) from public.dom_dias d),
    'alertas', coalesce((select jsonb_object_agg(lower(a.termo), (select count(*) from public.dom_publicacoes p where p.data >= public.diarios_inicio() and position(public.texto_exato(a.termo) in p.exato) > 0)) from public.doe_alertas a), '{}'::jsonb))
$$;

-- As mesmas contas da Transparência: "desde" passa a ser a publicação mais antiga que ela usa, e a lista de contratos aceita vários anos.
create or replace function public.transp_diario() returns jsonb language sql stable security definer set search_path = '' as $$
  with x as (select d.*, p.titulo, p.data, coalesce(p.original_url, p.pdf_url) as url from public.dom_dados d join public.dom_publicacoes p on p.id = d.id where d.dados is not null)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object(
    'orcamento', (select coalesce(jsonb_agg(dados || jsonb_build_object('id', id, 'titulo', titulo, 'd', data, 'u', url) order by id desc), '[]') from x where dados ->> 't' in ('orcamento', 'revoga')),
    'licitacoes', (select coalesce(jsonb_agg((dados - 'itens') || jsonb_build_object('id', id, 'titulo', titulo, 'd', data, 'u', url, 'ni', jsonb_array_length(coalesce(dados -> 'itens', '[]')), 'saude', saude) order by id desc), '[]') from x where dados ->> 't' = 'licitacao'),
    -- Só a soma por mês e cargo. A mesma portaria publicada duas vezes conta uma.
    'pessoal', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from (select to_char(data, 'YYYY-MM') as m, dados ->> 'ato' as ato, dados ->> 'vinculo' as vinculo, dados ->> 'cargo' as cargo, dados ->> 'area' as area, count(*) as n
      from (select distinct on (titulo) * from x where dados ->> 't' = 'pessoal' order by titulo, id desc) y group by 1, 2, 3, 4, 5 order by 1) g),
    'situacao', jsonb_build_object('dias', (select count(*) from public.dom_dias), 'desde', least((select min(data) from public.dom_dias), (select min(data) from x)), 'ate', (select max(data) from public.dom_dias), 'conferido', (select max(conferido_em) from public.dom_dias),
      'tipos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.n desc), '[]') from (select p.categoria as nome, count(*) as n, count(*) filter (where d.id is null) as esperando, count(*) filter (where d.falhou) as sem_texto
        from public.dom_publicacoes p left join public.dom_dados d on d.id = p.id
        where p.categoria in ('Decretos', 'Portarias', 'Licitações', 'Contratos', 'Ata de registro de preços', 'Convênios') and p.entidade ilike 'Prefeitura%' group by 1) c))) end
$$;
create or replace function public.transp_contratos() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.data desc, x.id desc), '[]') from (
    select p.id, p.titulo, p.categoria, p.data, left(coalesce(nullif(p.texto, ''), p.resumo), 1100) as inicio, p.original_url, p.pdf_url from public.dom_publicacoes p
    where public.meu_nivel() = 'administrador' and p.categoria in ('Contratos', 'Ata de registro de preços', 'Licitações', 'Convênios') and p.entidade ilike 'Prefeitura%' order by p.data desc, p.id desc limit 20000) x
$$;
