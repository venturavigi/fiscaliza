-- Diário dos Municípios: a lista contínua mostra 50 e depois mais 100 de cada vez; a busca passa a devolver até 3000 (antes 500).
-- Rodar depois do diario-municipal-dias.sql.
create or replace function public.buscar_dom(q text, de date default null, ate date default null, limite int default 200,
                                             categorias text[] default null)
returns setof public.dom_publicacoes
language sql stable set search_path = '' as $$
  select p.* from public.dom_publicacoes p
  where (de is null or p.data >= de) and (ate is null or p.data <= ate)
    and (q is null or btrim(q) = '' or p.busca @@ public.expandir_busca(q))
    and (categorias is null or cardinality(categorias) = 0 or p.categoria = any(categorias))
  order by p.data desc, p.id desc
  limit least(greatest(coalesce(limite, 200), 1), 3000)
$$;
revoke all on function public.buscar_dom(text, date, date, int, text[]) from public, anon;
grant execute on function public.buscar_dom(text, date, date, int, text[]) to authenticated;
