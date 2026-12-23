-- Transparência: os lançamentos por trás de cada número da tela, os meses de uma consulta e o caminho do dinheiro (rodar depois do transparencia-anos.sql; pode rodar de novo).
-- Nada é guardado: são só leituras do que já está em transp_tabelas e transp_itens. Só o Administrador lê (as tabelas já são só dele).

-- Uma linha da planilha passa em todos os filtros? Cada filtro: { c: coluna, a partir de 0 } e um destes:
--   v: [textos iguais] · nome: [nomes, comparados sem acento, LTDA etc.] · comeca: texto (serve para o mês, '2026-03') · ate: 'MM-DD' · min / max: número · vazio: true ou false
create or replace function public.transp_serve(x jsonb, p_filtros jsonb) returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_array_elements(p_filtros) f where not coalesce(
    case when f ? 'v' then f -> 'v' ? coalesce(x ->> (f ->> 'c')::int, '')
      when f ? 'nome' then f -> 'nome' ? public.transp_nome(coalesce(x ->> (f ->> 'c')::int, ''))
      when f ? 'comeca' then starts_with(x ->> (f ->> 'c')::int, f ->> 'comeca')
      when f ? 'ate' then substr(x ->> (f ->> 'c')::int, 6, 5) <= f ->> 'ate'
      when f ? 'vazio' then (coalesce(x ->> (f ->> 'c')::int, '') in ('', '0')) = (f ->> 'vazio')::boolean
      else public.transp_numero(x -> (f ->> 'c')::int) >= coalesce((f ->> 'min')::numeric, '-infinity') and public.transp_numero(x -> (f ->> 'c')::int) <= coalesce((f ->> 'max')::numeric, 'infinity') end, false))
$$;
-- As linhas de uma consulta guardada que formam um número, das maiores para as menores. → { n, soma, linhas }
create or replace function public.transp_linhas(p_tabela uuid, p_filtros jsonb, p_somar integer, p_limite integer, p_pular integer) returns jsonb
language sql stable set search_path = '' as $$
  with l as materialized (select e.x, p.n, e.i, case when p_somar is null then null else public.transp_numero(e.x -> p_somar) end as v
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) with ordinality e(x, i) where p.tabela = p_tabela and public.transp_serve(e.x, p_filtros))
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('n', (select count(*) from l), 'soma', (select sum(v) from l),
    'linhas', (select coalesce(jsonb_agg(y.x order by abs(y.v) desc nulls last, y.n, y.i), '[]') from (select * from l order by abs(v) desc nulls last, n, i limit least(greatest(p_limite, 1), 20000) offset greatest(p_pular, 0)) y)) end
$$;
-- Os lançamentos da Ordem Cronológica atrás de um número de "A receber" (de: 'abertos'), "Pagamentos" ('pagos') ou pago sem data ('sem_data').
create or replace function public.transp_lancamentos(p jsonb, p_limite integer, p_pular integer) returns jsonb
language sql stable set search_path = '' as $$
  with t as (
      select 'abertos' as de, entidade, categoria, tipo, chave, credor, empenho, liquidacao, descricao, vinculo, liquidado_em, vence_em, null::date as pago_em, a_pagar as v, ano, public.transp_hoje() - vence_em as atraso from public.transp_abertos where p ->> 'de' = 'abertos'
      union all select 'pagos', entidade, '', tipo, chave, credor, empenho, liquidacao, descricao, vinculo, liquidado_em, vence_em, pago_em, pago, ano, null from public.transp_pagos where p ->> 'de' = 'pagos'
      union all select 'sem_data', e.entidade, e.categoria, e.tipo, i.chave, i.credor, i.empenho, i.liquidacao, i.descricao, i.vinculo, i.liquidado_em, i.vence_em, null, i.pago, e.ano, null from public.transp_itens i join public.transp_envios e on e.id = i.envio
        where p ->> 'de' = 'sem_data' and e.publicado and e.tipo = 'ordem' and i.pago > 0 and i.pago_em is null),
    l as materialized (select * from t where (p ->> 'entidade' is null or entidade = p ->> 'entidade') and (p ->> 'chave' is null or chave = p ->> 'chave') and (p ->> 'nome' is null or public.transp_nome(credor) = p ->> 'nome') and (p ->> 'categoria' is null or categoria = p ->> 'categoria') and (p ->> 'vinculo' is null or vinculo = p ->> 'vinculo')
      and (p ->> 'ano' is null or ano = (p ->> 'ano')::int) and (p ->> 'mes' is null or to_char(case when de = 'pagos' then pago_em else vence_em end, 'YYYY-MM') = p ->> 'mes')
      and (p ->> 'ate_mes' is null or to_char(vence_em, 'YYYY-MM') <= p ->> 'ate_mes')
      and case p ->> 'faixa' when 'atrasado' then atraso > 0 when 'semana' then atraso between -7 and 0 when 'vencer' then atraso <= 0 when 'ate30' then atraso between 1 and 30 when 'ate60' then atraso between 31 and 60 when 'ate90' then atraso between 61 and 90 when 'mais90' then atraso > 90 when 'sem' then vence_em is null else true end)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('n', (select count(*) from l), 'soma', (select coalesce(sum(v), 0) from l), 'credores', (select count(distinct chave) from l),
    'linhas', (select coalesce(jsonb_agg(to_jsonb(y) order by y.v desc, y.credor, y.empenho), '[]') from (select entidade, categoria, chave, credor, empenho, liquidacao, descricao, vinculo, liquidado_em, vence_em, pago_em, v from l order by v desc, credor, empenho limit least(greatest(p_limite, 1), 20000) offset greatest(p_pular, 0)) y)) end
$$;
-- Soma por nome e por mês (p_tamanho 7) ou por dia (10). → [[nome, período, linhas, soma], …]
create or replace function public.transp_mensal(p_tabela uuid, p_por integer, p_data integer, p_somar integer, p_tamanho integer default 7) returns jsonb
language sql stable set search_path = '' as $$
  with g as (select e.x ->> p_por as a, left(e.x ->> p_data, p_tamanho) as m, count(*) as n, coalesce(sum(public.transp_numero(e.x -> p_somar)), 0) as v
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x) where p.tabela = p_tabela group by 1, 2)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(a, m, n, v) order by m, a), '[]') from g) end
$$;
-- O caminho do dinheiro: os empenhos juntados por licitação, credor e contrato citado no histórico. p_c: as posições das colunas
-- { entidade, credor, historico, licitacao, licitacao_ano, modalidade, data, empenhado, liquidado, pago }. Empenho sem licitação e sem contrato citado fica de fora.
create or replace function public.transp_caminho(p_tabela uuid, p_c jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with l as (select e.x, (regexp_match(e.x ->> (p_c ->> 'historico')::int, 'contrato\s*(?:administrativo\s*)?(?:n[º°.o]*\s*)?(\d{1,4}\s*/\s*20\d\d)', 'i'))[1] as contrato
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x) where p.tabela = p_tabela),
    g as (select x ->> (p_c ->> 'entidade')::int as entidade, x ->> (p_c ->> 'credor')::int as credor, nullif(x ->> (p_c ->> 'licitacao')::int, '0') as num, x ->> (p_c ->> 'licitacao_ano')::int as ano, x ->> (p_c ->> 'modalidade')::int as modalidade, regexp_replace(contrato, '\s', '', 'g') as contrato,
        count(*) as n, coalesce(sum(public.transp_numero(x -> (p_c ->> 'empenhado')::int)), 0) as empenhado, coalesce(sum(public.transp_numero(x -> (p_c ->> 'liquidado')::int)), 0) as liquidado, coalesce(sum(public.transp_numero(x -> (p_c ->> 'pago')::int)), 0) as pago, min(x ->> (p_c ->> 'data')::int) as de, max(x ->> (p_c ->> 'data')::int) as ate
      from l where coalesce(x ->> (p_c ->> 'licitacao')::int, '0') not in ('0', '') or contrato is not null group by 1, 2, 3, 4, 5, 6)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from g) end
$$;
-- As portarias e os decretos atrás de um número de "Pessoal": título, data e o endereço da publicação.
create or replace function public.transp_atos_pessoal(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(to_jsonb(y) order by y.d desc, y.titulo), '[]') from (
    select distinct on (p2.titulo) p2.titulo, p2.data as d, coalesce(p2.original_url, p2.pdf_url) as u, d.dados ->> 'ato' as ato, d.dados ->> 'cargo' as cargo, d.dados ->> 'area' as area, d.dados ->> 'vinculo' as vinculo
    from public.dom_dados d join public.dom_publicacoes p2 on p2.id = d.id where d.dados ->> 't' = 'pessoal' and (p ->> 'mes' is null or to_char(p2.data, 'YYYY-MM') = p ->> 'mes') and (p ->> 'ato' is null or d.dados ->> 'ato' = p ->> 'ato')
      and (p ->> 'cargo' is null or coalesce(nullif(d.dados ->> 'cargo', ''), 'Cargo não informado') = p ->> 'cargo') and (p ->> 'area' is null or d.dados ->> 'area' = p ->> 'area') and (p ->> 'vinculo' is null or d.dados ->> 'vinculo' = p ->> 'vinculo')
    order by p2.titulo, p2.id desc) y) end
$$;
revoke all on function public.transp_serve(jsonb, jsonb), public.transp_linhas(uuid, jsonb, integer, integer, integer), public.transp_lancamentos(jsonb, integer, integer), public.transp_mensal(uuid, integer, integer, integer, integer), public.transp_caminho(uuid, jsonb), public.transp_atos_pessoal(jsonb) from public, anon;
grant execute on function public.transp_serve(jsonb, jsonb), public.transp_linhas(uuid, jsonb, integer, integer, integer), public.transp_lancamentos(jsonb, integer, integer), public.transp_mensal(uuid, integer, integer, integer, integer), public.transp_caminho(uuid, jsonb), public.transp_atos_pessoal(jsonb) to authenticated;
