-- Busca dentro do texto dos arquivos (sem acento, maiúsculas ou minúsculas, todas as palavras), com um trecho de cada achado.
-- E a coleta passa a buscar só o Diário Oficial de SC (as fontes de leis ficam desligadas).
-- Rodar depois do permissoes-servidor.sql. Pode rodar de novo sem problema.
create or replace function public.buscar_arquivos(termo text, p_aba text default 'legislacao', limite int default 200)
returns table (id uuid, trecho text)
language sql stable security invoker set search_path = '' as $$
  with p as (
    select array_agg(w) ws from unnest(regexp_split_to_array(public.sem_acento(trim(coalesce(termo, ''))), '\s+')) w where length(w) >= 2
  ), a as (
    select a.id, regexp_replace(coalesce(a.texto, ''), '\s+', ' ', 'g') tx from public.arquivos a, p
    where a.aba = p_aba and p.ws is not null
      and (select bool_and(public.sem_acento(coalesce(a.texto, '') || ' ' || a.nome || ' ' || coalesce(a.titulo, '')) like '%' || w || '%') from unnest(p.ws) w)
    order by a.criado_em desc limit least(greatest(limite, 1), 500)
  )
  select a.id,
    case when strpos(public.sem_acento(a.tx), p.ws[1]) > 0
      then (case when strpos(public.sem_acento(a.tx), p.ws[1]) > 90 then '…' else '' end)
        || substr(a.tx, greatest(strpos(public.sem_acento(a.tx), p.ws[1]) - 90, 1), 240) || '…'
      else '' end
  from a, p;
$$;
grant execute on function public.buscar_arquivos(text, text, int) to authenticated, service_role;

update public.legis_fontes set ativa = false where leitor <> 'doe' and ativa;
