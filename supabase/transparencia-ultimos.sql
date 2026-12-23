-- Transparência: os últimos lançamentos de todos os tipos, na Visão geral (rodar depois do transparencia-ficha.sql; pode rodar de novo).
-- Nada é guardado: é só leitura. Só o Administrador lê.

-- p_tabelas: [{ "tabela": id, "c": coluna da data }]. Vai do lançamento mais novo do portal (planilhas e fila de fornecedores) até p_dias antes dele; do Diário, até hoje.
-- Data depois de hoje fica de fora: é erro de digitação do portal. → { desde, portal, tabelas: [{ tabela, linhas }], fila: [...], diario: [...] }
create or replace function public.transp_ultimos(p_tabelas jsonb, p_dias integer default 7) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select (x ->> 'tabela')::uuid as id, (x ->> 'c')::int as c from jsonb_array_elements(p_tabelas) x join public.transp_tabelas z on z.id = (x ->> 'tabela')::uuid and z.publicado),
    i as (select i.*, e.categoria, e.entidade from public.transp_itens i join public.transp_envios e on e.id = i.envio and e.publicado and e.tipo = 'ordem'),
    b as materialized (select greatest((select max(e.x ->> t.c) from t join public.transp_tabela_partes p on p.tabela = t.id cross join lateral jsonb_array_elements(p.linhas) e(x) where e.x ->> t.c ~ '^\d{4}-\d\d-\d\d$' and e.x ->> t.c <= public.transp_hoje()::text),
      (select greatest(max(pago_em) filter (where pago_em <= public.transp_hoje()), max(liquidado_em) filter (where liquidado_em <= public.transp_hoje()))::text from i))::date as fim),
    d as materialized (select fim, coalesce(fim, public.transp_hoje()) - least(greatest(p_dias, 1), 60) + 1 as desde from b),
    l as (select t.id, p.n, e.o, e.x from t join public.transp_tabela_partes p on p.tabela = t.id cross join lateral jsonb_array_elements(p.linhas) with ordinality e(x, o)
      where e.x ->> t.c ~ '^\d{4}-\d\d-\d\d$' and e.x ->> t.c between (select desde from d)::text and public.transp_hoje()::text)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('desde', (select desde from d), 'portal', (select fim from d),
    'tabelas', (select coalesce(jsonb_agg(jsonb_build_object('tabela', id, 'linhas', linhas)), '[]') from (select id, jsonb_agg(x order by n, o) as linhas from l group by id) g),
    'fila', (select coalesce(jsonb_agg(jsonb_build_object('credor', credor, 'cnpj', cnpj, 'chave', chave, 'descricao', descricao, 'empenho', empenho, 'liquidacao', liquidacao, 'liquidado_em', liquidado_em, 'vence_em', vence_em, 'pago_em', pago_em, 'valor', valor, 'pago', pago, 'a_pagar', a_pagar, 'vinculo', vinculo, 'categoria', categoria, 'entidade', entidade) order by envio, n), '[]')
      from i where pago_em between (select desde from d) and public.transp_hoje() or liquidado_em between (select desde from d) and public.transp_hoje()),
    'diario', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'd', p.data, 'titulo', p.titulo, 'u', coalesce(p.original_url, p.pdf_url), 'dados', x.dados - 'itens' - 'partes') order by p.id desc), '[]')
      from public.dom_dados x join public.dom_publicacoes p on p.id = x.id where x.dados ->> 't' in ('contrato', 'licitacao', 'orcamento', 'pessoal') and p.data between (select desde from d) and public.transp_hoje())) end
$$;
revoke all on function public.transp_ultimos(jsonb, integer) from public, anon;
grant execute on function public.transp_ultimos(jsonb, integer) to authenticated;
