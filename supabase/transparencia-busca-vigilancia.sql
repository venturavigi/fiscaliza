-- Transparência: a busca em todos os arquivos e as compras da Vigilância Sanitária (rodar depois do transparencia-visao.sql; pode rodar de novo).
-- Nada é guardado: são só leituras. Só o Administrador lê.

-- Procura nas planilhas do portal e na fila de pagamentos (Ordem Cronológica). p_termos: expressões montadas no app (busca-transp-regras.js); a linha precisa ter todas.
-- p_so: o id de uma planilha ou 'fila', para trazer mais linhas de um lugar só. → { tabelas: [{ tabela, n, linhas }], fila: { n, linhas } }
create or replace function public.transp_buscar(p_termos text[], p_limite integer default 5, p_so text default null) returns jsonb
language sql stable set search_path = '' as $$
  with t as materialized (select p.tabela, e.x, row_number() over (partition by p.tabela order by p.n, e.i) as o
      from public.transp_tabela_partes p join public.transp_tabelas z on z.id = p.tabela and z.publicado cross join lateral jsonb_array_elements(p.linhas) with ordinality e(x, i)
      where public.meu_nivel() = 'administrador' and cardinality(p_termos) > 0 and (p_so is null or p_so = p.tabela::text) and e.x::text ~* all (p_termos)),
    f as materialized (select y.l, row_number() over (order by i.pago_em desc nulls first, i.vence_em desc, i.credor) as o from public.transp_itens i join public.transp_envios e on e.id = i.envio and e.publicado
        cross join lateral (select jsonb_build_array(i.credor, i.descricao, i.empenho, i.liquidacao, i.liquidado_em, i.vence_em, i.pago_em, i.pago::float8, i.a_pagar::float8, i.vinculo, e.categoria, e.entidade) as l) y
      where public.meu_nivel() = 'administrador' and cardinality(p_termos) > 0 and (p_so is null or p_so = 'fila') and (y.l || to_jsonb(i.chave))::text ~* all (p_termos))
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object(
    'tabelas', (select coalesce(jsonb_agg(jsonb_build_object('tabela', g.tabela, 'n', g.n, 'linhas', g.linhas)), '[]') from (select tabela, count(*) as n, jsonb_agg(x order by o) filter (where o <= p_limite) as linhas from t group by tabela) g),
    'fila', (select jsonb_build_object('n', count(*), 'linhas', coalesce(jsonb_agg(l order by o) filter (where o <= p_limite), '[]')) from f)) end
$$;
-- Os empenhos do Fundo Municipal de Saúde que são da Vigilância Sanitária: o histórico diz isso, ou a fila de pagamentos traz o empenho com o dinheiro dela
-- ("Vigilância Sanitária - Municipal", a taxa, ou "Pf/visa Sus", do SUS). p_c: posições das colunas { entidade, historico, empenho }. → [[linha, de onde vem o dinheiro], …]
create or replace function public.transp_vigilancia(p_tabela uuid, p_c jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with v as (select regexp_replace(i.empenho, '\s*(-\s*\d+)?\s*/\s*', '/') as k, string_agg(distinct i.vinculo, ' e ') as vinculo from public.transp_itens i join public.transp_envios e on e.id = i.envio and e.publicado
      where e.entidade ~* 'fundo municipal de sa' and i.vinculo ~* '(vigil[aâ]ncia sanit|visa sus)' group by 1),
    l as (select p.n, e.i, e.x, regexp_replace(btrim(e.x ->> (p_c ->> 'empenho')::int), '\s*(-\s*\d+)?\s*/\s*', '/') as k
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) with ordinality e(x, i) where p.tabela = p_tabela and e.x ->> (p_c ->> 'entidade')::int ~* 'fundo municipal de sa')
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(l.x, v.vinculo) order by l.n, l.i), '[]') from l left join v on v.k = l.k
    where l.k ~ '^\d+/\d{4}$' and (v.k is not null or l.x ->> (p_c ->> 'historico')::int ~* 'vigil[aâ]ncia\s+sanit[aá]ria')) end
$$;
revoke all on function public.transp_buscar(text[], integer, text), public.transp_vigilancia(uuid, jsonb) from public, anon;
grant execute on function public.transp_buscar(text[], integer, text), public.transp_vigilancia(uuid, jsonb) to authenticated;
