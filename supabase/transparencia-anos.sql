-- Transparência: somas prontas para comparar os anos, sem baixar as planilhas inteiras (rodar depois do transparencia-so-administrador.sql; pode rodar de novo).
-- Nada é guardado: são só contas sobre o que já está em transp_tabelas, transp_itens e dom_dados. Só o Administrador lê (as tabelas já são só dele).

-- Um número da planilha, que às vezes veio como texto ("1366.54").
create or replace function public.transp_numero(v jsonb) returns numeric language sql immutable set search_path = '' as $$
  select case jsonb_typeof(v) when 'number' then (v #>> '{}')::numeric when 'string' then case when v #>> '{}' ~ '^-?\d{1,15}(\.\d{1,6})?$' then (v #>> '{}')::numeric end end
$$;
-- Junta as linhas de uma tabela pelas colunas p_por e soma as colunas p_somar (posições, a partir de 0). p_data e p_ate ('MM-DD'): só até esse dia do ano.
create or replace function public.transp_agrupar(p_tabela uuid, p_por integer[], p_somar integer[], p_data integer default null, p_ate text default null) returns jsonb
language sql stable set search_path = '' as $$
  with l as (select e.x from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x)
      where p.tabela = p_tabela and (p_data is null or p_ate is null or substr(e.x ->> p_data, 6, 5) <= p_ate)),
    g as (select x ->> p_por[1] as a, x ->> p_por[2] as b, count(*) as n, coalesce(sum(public.transp_numero(x -> p_somar[1])), 0) as v, coalesce(sum(public.transp_numero(x -> p_somar[2])), 0) as w from l group by 1, 2)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(a, b, n, v, w) order by v desc), '[]') from g) end
$$;
-- Quanto cada credor recebeu e quantos dias esperou, por ano, pelos arquivos de pagamentos (a Ordem Cronológica traz a data da liquidação).
create or replace function public.transp_esperas() returns jsonb language sql stable set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(x.nome, x.ano, x.v, x.n, x.prazo, x.com) order by x.v desc), '[]') from (
    select min(credor) as nome, ano, sum(pago) as v, count(*) as n, round(avg(pago_em - liquidado_em) filter (where pago_em >= liquidado_em), 1) as prazo, count(*) filter (where pago_em >= liquidado_em) as com
    from public.transp_pagos group by chave, ano) x) end
$$;
-- O mesmo item, com o mesmo texto e a mesma unidade, comprado em licitações de datas diferentes por preços diferentes.
create or replace function public.transp_precos_mudaram() returns jsonb language sql stable security definer set search_path = '' as $$
  with i as (select distinct on (public.transp_nome(x ->> 'd'), lower(coalesce(x ->> 'u', '')), d.dados ->> 'org', d.dados ->> 'mod', d.dados ->> 'num')
      public.transp_nome(x ->> 'd') as k, lower(coalesce(x ->> 'u', '')) as unidade, x ->> 'd' as item, p.data, (x ->> 'p')::numeric as preco, d.dados -> 'venc' -> (x ->> 'e')::int ->> 'n' as empresa, concat_ws(' ', d.dados ->> 'mod', d.dados ->> 'num') as licitacao
    from public.dom_dados d join public.dom_publicacoes p on p.id = d.id cross join lateral jsonb_array_elements(coalesce(d.dados -> 'itens', '[]')) x
    where public.meu_nivel() = 'administrador' and d.dados ->> 't' = 'licitacao' and (x ->> 'p')::numeric > 0
    order by 1, 2, d.dados ->> 'org', d.dados ->> 'mod', d.dados ->> 'num', p.data desc),
  g as (select k, unidade, min(item) as item, count(*) as vezes, (array_agg(jsonb_build_object('p', preco, 'd', data, 'e', empresa, 'l', licitacao) order by data))[1] as antes, (array_agg(jsonb_build_object('p', preco, 'd', data, 'e', empresa, 'l', licitacao) order by data desc))[1] as agora
    from i group by 1, 2 having count(distinct data) > 1)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(to_jsonb(x) - 'k'), '[]') from (select * from g where (antes ->> 'p')::numeric <> (agora ->> 'p')::numeric order by (agora ->> 'p')::numeric / (antes ->> 'p')::numeric desc limit 300) x) end
$$;
revoke all on function public.transp_numero(jsonb), public.transp_agrupar(uuid, integer[], integer[], integer, text), public.transp_esperas(), public.transp_precos_mudaram() from public, anon;
grant execute on function public.transp_numero(jsonb), public.transp_agrupar(uuid, integer[], integer[], integer, text), public.transp_esperas(), public.transp_precos_mudaram() to authenticated;
