-- Transparência: as mesmas contas, cerca de três vezes mais rápidas (rodar depois do transparencia-ficha.sql; pode rodar de novo).
-- Ao abrir a aba, o app pede várias somas das planilhas de empenhos ao mesmo tempo, e o banco corta o que passa de 8 segundos ("O servidor demorou demais").
-- Se rodar de novo o transparencia-anos.sql, o transparencia-visao.sql ou o transparencia-ficha.sql, rode este depois.

-- Sem search_path fixo de propósito: com ele o banco não consegue embutir a função na consulta e cada valor lido custa quatro vezes mais. Só usa funções internas do Postgres.
create or replace function public.transp_numero(v jsonb) returns numeric language sql immutable as $$
  select case jsonb_typeof(v) when 'number' then (v #>> '{}')::numeric when 'string' then case when v #>> '{}' ~ '^-?\d{1,15}(\.\d{1,6})?$' then (v #>> '{}')::numeric end end
$$;
-- Igual à do transparencia-visao.sql, sem copiar as linhas para o disco nem montar a lista de nomes em cada uma. p_por: até 3 colunas; p_somar: até 3.
create or replace function public.transp_somas(p_tabela uuid, p_por integer[], p_somar integer[], p_empenho integer default null) returns jsonb
language sql stable set search_path = '' as $$
  with g as (select e.x -> p_por[1] as k1, e.x -> p_por[2] as k2, e.x -> p_por[3] as k3, count(*) as n,
        coalesce(sum(public.transp_numero(e.x -> p_somar[1])), 0) as a, coalesce(sum(public.transp_numero(e.x -> p_somar[2])), 0) as b, coalesce(sum(public.transp_numero(e.x -> p_somar[3])), 0) as c
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x)
      where p.tabela = p_tabela and (p_empenho is null or e.x ->> p_empenho ~ '^\s*\d+(\s*-\s*\d+)?\s*/\s*\d{4}\s*$') group by 1, 2, 3)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(
    (select jsonb_agg(v order by o) from unnest(array[k1, k2, k3]) with ordinality u(v, o) where o <= cardinality(p_por)), n, jsonb_build_array(a, b, c))), '[]') from g) end
$$;
-- Igual à do transparencia-ficha.sql. p_por: até 3 colunas.
create or replace function public.transp_ultimas(p_tabela uuid, p_por integer[], p_data integer, p_somar integer) returns jsonb
language sql stable set search_path = '' as $$
  with g as (select e.x -> p_por[1] as k1, e.x -> p_por[2] as k2, e.x -> p_por[3] as k3, max(e.x ->> p_data) as d
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x)
      where p.tabela = p_tabela and e.x ->> p_data ~ '^\d{4}-\d\d-\d\d$' and public.transp_numero(e.x -> p_somar) <> 0 group by 1, 2, 3)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(
    (select jsonb_agg(v order by o) from unnest(array[k1, k2, k3]) with ordinality u(v, o) where o <= cardinality(p_por)), d)), '[]') from g) end
$$;
