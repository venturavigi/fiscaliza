-- Transparência: as somas das abas Visão geral, Saídas, Dívidas e Empresas (rodar depois do transparencia-lancamentos.sql; pode rodar de novo).
-- Nada é guardado: são só leituras. Só o Administrador lê. Os nomes são juntados no app (visao-regras.js), que conserta as letras trocadas do portal.

-- Junta as linhas de uma consulta por quantas colunas quiser e soma quantas quiser (posições, a partir de 0).
-- p_empenho: a coluna do número do empenho; a linha em que ela não é um número de empenho veio quebrada do portal e fica de fora. → [[[valores], linhas, [somas]], …]
create or replace function public.transp_somas(p_tabela uuid, p_por integer[], p_somar integer[], p_empenho integer default null) returns jsonb
language sql stable set search_path = '' as $$
  with l as materialized (select p.n, e.i, e.x from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) with ordinality e(x, i)
      where p.tabela = p_tabela and (p_empenho is null or e.x ->> p_empenho ~ '^\s*\d+(\s*-\s*\d+)?\s*/\s*\d{4}\s*$')),
    g as (select (select jsonb_agg(l.x -> c order by o) from unnest(p_por) with ordinality u(c, o)) as k, public.transp_numero(l.x -> p_somar[1]) as a, public.transp_numero(l.x -> p_somar[2]) as b, public.transp_numero(l.x -> p_somar[3]) as c from l)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(k, n, (jsonb_build_array(a, b, c)))), '[]')
    from (select k, count(*) as n, coalesce(sum(a), 0) as a, coalesce(sum(b), 0) as b, coalesce(sum(c), 0) as c from g group by k) y) end
$$;
-- A fila de fornecedores (Ordem Cronológica): o que falta pagar e quanto tempo cada um esperou, por credor e entidade.
create or replace function public.transp_filas() returns jsonb language sql stable set search_path = '' as $$
  with ab as (select chave, max(credor) as nome, entidade, count(*) as n, sum(a_pagar) as v, count(*) filter (where vence_em < public.transp_hoje()) as nv, coalesce(sum(a_pagar) filter (where vence_em < public.transp_hoje()), 0) as venc, min(vence_em) as antigo
      from public.transp_abertos group by chave, entidade),
    pg as (select chave, max(credor) as nome, entidade, ano, count(*) as n, sum(pago) as v, count(*) filter (where liquidado_em is not null) as nd, coalesce(sum(greatest(pago_em - liquidado_em, 0)) filter (where liquidado_em is not null), 0) as dias, max(pago_em) as ultimo
      from public.transp_pagos group by chave, entidade, ano),
    md as (select ano, percentile_cont(0.5) within group (order by greatest(pago_em - liquidado_em, 0)) as meio, avg(greatest(pago_em - liquidado_em, 0)) as media from public.transp_pagos where liquidado_em is not null group by ano)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object(
    'hoje', public.transp_hoje(),
    'abertos', (select coalesce(jsonb_agg(jsonb_build_array(chave, nome, entidade, n, v, nv, venc, antigo)), '[]') from ab),
    'pagos', (select coalesce(jsonb_agg(jsonb_build_array(chave, nome, entidade, ano, n, v, nd, dias, ultimo)), '[]') from pg),
    'anos', (select coalesce(jsonb_agg(jsonb_build_array(ano, round(meio::numeric, 1), round(media, 1)) order by ano desc), '[]') from md)) end
$$;
revoke all on function public.transp_somas(uuid, integer[], integer[], integer), public.transp_filas() from public, anon;
grant execute on function public.transp_somas(uuid, integer[], integer[], integer), public.transp_filas() to authenticated;
