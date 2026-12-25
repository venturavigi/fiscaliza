-- O Diário Oficial alimentando a aba Transparência (rodar depois do transparencia-consultas.sql e do diarios-um-ano.sql; pode rodar de novo).
-- A função diario-dados lê as publicações da Prefeitura já guardadas e grava aqui, uma linha por publicação, só o que interessa: mudanças no orçamento,
-- nomeações e exonerações (cargo e área, nunca o nome) e o andamento das licitações, com vencedores e itens. O que entra aqui não é apagado (diarios-guardar-usados.sql).

create table if not exists public.dom_dados (
  id bigint primary key references public.dom_publicacoes (id) on delete cascade,
  v smallint not null,                          -- versão da leitura (VERSAO em diario-dados.js)
  dados jsonb,                                  -- nulo: publicação sem nada para a Transparência
  saude boolean not null default false,
  falhou boolean not null default false,        -- não deu para ler o arquivo original
  tentativas smallint not null default 0,
  lido_em timestamptz not null default now()
);
create index if not exists dom_dados_saude on public.dom_dados (id desc) where saude;
alter table public.dom_dados enable row level security;
revoke all on public.dom_dados from anon, authenticated; -- a tela lê só pelas funções abaixo
grant all on public.dom_dados to service_role;

-- O que ainda falta ler. O texto nulo é da coleta, que lê primeiro; as que falharam voltam até 3 vezes, uma vez por dia.
create or replace function public.diario_dados_fila(p_versao integer default null, p_limite integer default 120)
returns table (id bigint, titulo text, categoria text, resumo text, texto text, original_url text, pdf_url text, tentativas smallint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.titulo, p.categoria, p.resumo, p.texto, p.original_url, p.pdf_url, case when d.v = p_versao then d.tentativas else 0::smallint end
  from public.dom_publicacoes p left join public.dom_dados d on d.id = p.id
  where p.categoria in ('Decretos', 'Portarias', 'Licitações', 'Contratos', 'Ata de registro de preços', 'Convênios') and p.entidade ilike 'Prefeitura%' and p.texto is not null
    and (d.id is null or d.v < p_versao or (d.falhou and d.tentativas < 3 and d.lido_em < now() - interval '1 day'))
  order by p.id desc limit least(p_limite, 500)
$$;
-- Só chama a função quando há o que ler. O segredo é o mesmo da coleta.
create or replace function public.diario_dados_chamar() returns bigint
language plpgsql security definer set search_path = '' as $$
declare r bigint;
begin
  if not exists (select 1 from public.diario_dados_fila(null, 1)) then return null; end if;
  insert into public.uso_dias as u (dia, funcao) values (public.uso_hoje(), 1) on conflict (dia) do update set funcao = u.funcao + 1;
  select net.http_post(url := 'https://pdifzvxubmikaeioivre.supabase.co/functions/v1/diario-dados',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-coleta-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'coleta_segredo')),
    body := '{}'::jsonb, timeout_milliseconds := 150000) into r;
  return r;
end $$;
revoke all on function public.diario_dados_fila(integer, integer), public.diario_dados_chamar() from public, anon, authenticated;
grant execute on function public.diario_dados_fila(integer, integer) to service_role;

-- ---------------------------------------------------------------- para a tela
create or replace function public.transp_diario() returns jsonb language sql stable security definer set search_path = '' as $$
  with x as (select d.*, p.titulo, p.data, coalesce(p.original_url, p.pdf_url) as url from public.dom_dados d join public.dom_publicacoes p on p.id = d.id where d.dados is not null)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object(
    'orcamento', (select coalesce(jsonb_agg(dados || jsonb_build_object('id', id, 'titulo', titulo, 'd', data, 'u', url) order by id desc), '[]') from x where dados ->> 't' in ('orcamento', 'revoga')),
    'licitacoes', (select coalesce(jsonb_agg((dados - 'itens') || jsonb_build_object('id', id, 'titulo', titulo, 'd', data, 'u', url, 'ni', jsonb_array_length(coalesce(dados -> 'itens', '[]')), 'saude', saude) order by id desc), '[]') from x where dados ->> 't' = 'licitacao'),
    -- Só a soma por mês e cargo. A mesma portaria publicada duas vezes conta uma.
    'pessoal', (select coalesce(jsonb_agg(to_jsonb(g)), '[]') from (select to_char(data, 'YYYY-MM') as m, dados ->> 'ato' as ato, dados ->> 'vinculo' as vinculo, dados ->> 'cargo' as cargo, dados ->> 'area' as area, count(*) as n
      from (select distinct on (titulo) * from x where dados ->> 't' = 'pessoal' order by titulo, id desc) y group by 1, 2, 3, 4, 5 order by 1) g),
    'situacao', jsonb_build_object('dias', (select count(*) from public.dom_dias), 'desde', (select min(data) from public.dom_dias), 'ate', (select max(data) from public.dom_dias), 'conferido', (select max(conferido_em) from public.dom_dias),
      'tipos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.n desc), '[]') from (select p.categoria as nome, count(*) as n, count(*) filter (where d.id is null) as esperando, count(*) filter (where d.falhou) as sem_texto
        from public.dom_publicacoes p left join public.dom_dados d on d.id = p.id
        where p.categoria in ('Decretos', 'Portarias', 'Licitações', 'Contratos', 'Ata de registro de preços', 'Convênios') and p.entidade ilike 'Prefeitura%' group by 1) c))) end
$$;
-- Itens comprados, com o preço de cada um. O mesmo item da mesma licitação publicado de novo (errata) aparece uma vez, na publicação mais nova.
create or replace function public.transp_precos(p_busca text default '', p_limite integer default 50) returns jsonb language sql stable security definer set search_path = '' as $$
  with i as (select distinct on (d.dados ->> 'org', d.dados ->> 'mod', d.dados ->> 'num', x ->> 'd', x ->> 'q', x ->> 'p') p.id, p.data, coalesce(p.original_url, p.pdf_url) as url, d.dados ->> 'mod' as modalidade, d.dados ->> 'num' as numero, d.dados ->> 'org' as org,
      x ->> 'd' as item, x ->> 'u' as unidade, (x ->> 'q')::numeric as qtd, (x ->> 'p')::numeric as preco, (x ->> 'v')::numeric as total, d.dados -> 'venc' -> (x ->> 'e')::int ->> 'n' as empresa
    from public.dom_dados d join public.dom_publicacoes p on p.id = d.id cross join lateral jsonb_array_elements(coalesce(d.dados -> 'itens', '[]')) x
    where d.dados ->> 't' = 'licitacao' and public.meu_nivel() = 'administrador' order by d.dados ->> 'org', d.dados ->> 'mod', d.dados ->> 'num', x ->> 'd', x ->> 'q', x ->> 'p', p.id desc),
  achados as (select * from i where not exists (select 1 from unnest(string_to_array(public.transp_nome(coalesce(p_busca, '')), ' ')) w where w <> '' and public.transp_nome(item || ' ' || coalesce(empresa, '') || ' .') not like '%' || w || '%'))
  select jsonb_build_object('total', (select count(*) from achados), 'itens', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from (select * from achados order by data desc, id desc, total desc limit least(greatest(p_limite, 1), 2000)) a))
$$;
-- Contratos, licitações e créditos da Saúde dos últimos 90 dias.
create or replace function public.transp_saude_novidades() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]') from (
    select p.id, p.data as d, p.titulo, p.categoria, coalesce(p.original_url, p.pdf_url) as u, d.dados - 'itens' - 'partes' as dados from public.dom_dados d join public.dom_publicacoes p on p.id = d.id
    where d.saude and p.data > current_date - 90 order by p.id desc limit 200) x) end
$$;
revoke all on function public.transp_diario(), public.transp_precos(text, integer), public.transp_saude_novidades() from public, anon;
grant execute on function public.transp_diario(), public.transp_precos(text, integer), public.transp_saude_novidades() to authenticated;

-- ---------------------------------------------------------------- envio repetido: a marca é o resumo (sha-256) do que foi lido, e não do arquivo, que muda a cada vez que o portal emite.
alter table public.transp_envios add column if not exists marca text check (char_length(marca) <= 64);
alter table public.transp_tabelas add column if not exists marca text check (char_length(marca) <= 64);
create or replace function public.transp_marcar(p_id uuid, p_marca text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  update public.transp_envios set marca = p_marca where id = p_id and not publicado;
  update public.transp_tabelas set marca = p_marca where id = p_id and not publicado;
end $$;
revoke all on function public.transp_marcar(uuid, text) from public, anon;
grant execute on function public.transp_marcar(uuid, text) to authenticated;

-- O que sai do Diário também conta nos 150 MB da aba (poucos megabytes por ano).
create or replace function public.transp_bytes() returns bigint language sql stable security definer set search_path = '' as $$
  select pg_total_relation_size('public.transp_itens') + pg_total_relation_size('public.transp_envios') + pg_total_relation_size('public.transp_tabelas') + pg_total_relation_size('public.transp_tabela_partes') + pg_total_relation_size('public.dom_dados')
$$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'diario-dados';
    perform cron.schedule('diario-dados', '*/5 * * * *', 'select public.diario_dados_chamar();');
  end if;
end $$;
