-- Transparência: seguir cada linha até a origem, as datas de Entradas e Saídas e os nomes com letras trocadas (rodar depois do transparencia-busca-vigilancia.sql; pode rodar de novo).

-- O portal publica alguns nomes com as letras trocadas ("CONSTRUÃ‡Ã•ES"). As mesmas trocas de `letras` em transparencia-regras.js; o teste compara as duas.
-- "Ã" seguido de aspas só é letra quebrada no meio de uma palavra. O "Á" perde o segundo pedaço no caminho: só é refeito quando o texto tem outra letra quebrada.
create or replace function public.transp_letras(t text) returns text language plpgsql immutable set search_path = '' as $$
declare r text := t; p text[];
begin
  if t is null then return null; end if;
  if r ~ '[ÃÂ]' then
    foreach p slice 1 in array array[['Ã‡','Ç'],['Ã•','Õ'],['Ãƒ','Ã'],['Ãš','Ú'],['Ã‰','É'],['ÃŠ','Ê'],['Ã‚','Â'],['Ã€','À'],['Ãœ','Ü'],['Ã§','ç'],['Ã£','ã'],['Ã¡','á'],['Ã©','é'],['Ã³','ó'],['Ãº','ú'],['Ã¢','â'],['Ãª','ê'],['Ã´','ô'],['Ãµ','õ'],['Ã¼','ü'],['Ã' || chr(173),'í'],['Ã' || chr(129),'Á'],['Ã' || chr(141),'Í'],['Âº','º'],['Âª','ª'],['Â°','°']] loop r := replace(r, p[1], p[2]); end loop;
    r := regexp_replace(r, 'Ã“(?=[A-Za-z])', 'Ó', 'g'); r := regexp_replace(r, 'Ã”(?=[A-Za-z])', 'Ô', 'g');
    r := regexp_replace(r, 'DÃ\?(?=STRIA)', 'DÚ', 'g'); r := regexp_replace(r, 'Ã\? ?Ã\?O', 'ÇÃO', 'g'); r := regexp_replace(r, 'Ã\? ?(?=OES|ÕES|O )', 'Ç', 'g');
    if r <> t then r := regexp_replace(r, '(MUNIC|POL|VE)Ã(?=[CP])', '\1Í', 'g'); r := regexp_replace(r, 'Ã(?=[B-DF-NP-Z])', 'Á', 'g'); end if;
  end if;
  if r !~ '[a-z]' and r ~ '[A-Z]' and r ~ '[à-öø-ý]' then r := upper(r); end if; -- "SEGURANçA"
  return r;
end $$;

-- O número do empenho sem a parcela: "1934 - 0 / 2026" (o empenho global) e "1934-3/2026" (um pagamento dele) são o mesmo.
create or replace function public.transp_empenho(t text) returns text language sql immutable set search_path = '' as $$
  select (regexp_match(t, '^\s*0*(\d+)\s*(?:-\s*\d+)?\s*/\s*\d{4}\s*$'))[1] || '/' || (regexp_match(t, '(\d{4})\s*$'))[1]
$$;
-- Dois filtros novos (ver transparencia-lancamentos.sql): empenho: '1934/2026' · contem: expressão procurada no texto, sem ligar para maiúsculas.
create or replace function public.transp_serve(x jsonb, p_filtros jsonb) returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from jsonb_array_elements(p_filtros) f where not coalesce(
    case when f ? 'v' then f -> 'v' ? coalesce(x ->> (f ->> 'c')::int, '')
      when f ? 'nome' then f -> 'nome' ? public.transp_nome(coalesce(x ->> (f ->> 'c')::int, ''))
      when f ? 'empenho' then public.transp_empenho(x ->> (f ->> 'c')::int) = f ->> 'empenho'
      when f ? 'contem' then x ->> (f ->> 'c')::int ~* (f ->> 'contem')
      when f ? 'comeca' then starts_with(x ->> (f ->> 'c')::int, f ->> 'comeca')
      when f ? 'ate' then substr(x ->> (f ->> 'c')::int, 6, 5) <= f ->> 'ate'
      when f ? 'vazio' then (coalesce(x ->> (f ->> 'c')::int, '') in ('', '0')) = (f ->> 'vazio')::boolean
      else public.transp_numero(x -> (f ->> 'c')::int) >= coalesce((f ->> 'min')::numeric, '-infinity') and public.transp_numero(x -> (f ->> 'c')::int) <= coalesce((f ->> 'max')::numeric, 'infinity') end, false))
$$;
-- Na fila de fornecedores, tudo de um empenho: os pagos e os que faltam, do mais novo para o mais antigo. → [{ …, pago, a_pagar }]
create or replace function public.transp_fila_empenho(p_empenho text, p_entidade text) returns jsonb language sql stable set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(to_jsonb(y) order by y.pago_em desc nulls first, y.vence_em desc, y.empenho), '[]') from (
    select i.credor, i.cnpj, i.descricao, i.empenho, i.liquidacao, i.liquidado_em, i.vence_em, i.pago_em, i.pago, i.a_pagar, i.vinculo, e.categoria, e.entidade
    from public.transp_itens i join public.transp_envios e on e.id = i.envio and e.publicado
    where split_part(split_part(i.empenho, '/', 1), '-', 1) = split_part(p_empenho, '/', 1) and public.transp_empenho(i.empenho) = p_empenho and (p_entidade is null or public.transp_nome(e.entidade) = public.transp_nome(p_entidade)) limit 500) y) end
$$;
-- O último dia de cada nome de uma planilha, só das linhas com valor (p_somar). → [[[nomes], 'AAAA-MM-DD'], …]
create or replace function public.transp_ultimas(p_tabela uuid, p_por integer[], p_data integer, p_somar integer) returns jsonb language sql stable set search_path = '' as $$
  with g as (select (select jsonb_agg(e.x -> c order by o) from unnest(p_por) with ordinality u(c, o)) as k, max(e.x ->> p_data) as d
      from public.transp_tabela_partes p cross join lateral jsonb_array_elements(p.linhas) e(x) where p.tabela = p_tabela and e.x ->> p_data ~ '^\d{4}-\d\d-\d\d$' and public.transp_numero(e.x -> p_somar) <> 0 group by 1)
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(jsonb_build_array(k, d)), '[]') from g) end
$$;
revoke all on function public.transp_letras(text), public.transp_empenho(text), public.transp_fila_empenho(text, text), public.transp_ultimas(uuid, integer[], integer, integer) from public, anon;
grant execute on function public.transp_letras(text), public.transp_empenho(text), public.transp_fila_empenho(text, text), public.transp_ultimas(uuid, integer[], integer, integer) to authenticated;

-- Conserta o que já está guardado. O que chegar daqui em diante é consertado na leitura do arquivo.
update public.transp_tabela_partes p set linhas = (select jsonb_agg((select jsonb_agg(case when jsonb_typeof(v.c) = 'string' then to_jsonb(public.transp_letras(v.c #>> '{}')) else v.c end order by v.o) from jsonb_array_elements(l.x) with ordinality v(c, o)) order by l.i)
    from jsonb_array_elements(p.linhas) with ordinality l(x, i))
  where exists (select 1 from jsonb_array_elements(p.linhas) l(x) cross join lateral jsonb_array_elements_text(l.x) v(c) where public.transp_letras(v.c) <> v.c);
update public.transp_itens set credor = public.transp_letras(credor) where public.transp_letras(credor) <> credor;
update public.transp_itens set descricao = public.transp_letras(descricao) where public.transp_letras(descricao) <> descricao;
