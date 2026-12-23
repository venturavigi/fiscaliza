-- Aba Transparência: pagamentos da Prefeitura, vindos dos arquivos que o Administrador salva no Portal da Transparência e envia ao app.
-- Cada envio é uma consulta do portal (tela, entidade, ano e categoria); enviar a mesma consulta de novo troca a anterior inteira, porque o que foi pago some do "a pagar".
-- Só o Administrador lê e grava, e só pelas funções daqui. As tabelas param em 150 MB. Rodar depois do empresas.sql. Pode rodar de novo.

create table if not exists public.transp_envios (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('ordem', 'a_pagar', 'pagamento')),
  entidade text not null check (char_length(entidade) between 1 and 160),
  ano smallint not null check (ano between 2000 and 2100),
  categoria text not null default '' check (char_length(categoria) <= 80), -- só na Ordem Cronológica: o portal consulta uma por vez
  arquivo text not null default '' check (char_length(arquivo) <= 200),
  linhas integer not null default 0,
  publicado boolean not null default false,
  criado_por uuid references auth.users (id) on delete set null default auth.uid(),
  criado_em timestamptz not null default now()
);
create unique index if not exists transp_envios_um on public.transp_envios (tipo, entidade, ano, categoria) where publicado;

-- O nome para comparar o portal com a Receita: sem acento, pontuação, "- MATRIZ" e o tipo da empresa no fim. Igual a nomeIgual em transparencia-regras.js.
create or replace function public.transp_nome(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(btrim(regexp_replace(regexp_replace(upper(translate(t, 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')),
    ' - (MATRIZ|FILIAL).*$', ''), '[^A-Z0-9]+', ' ', 'g')), '( (LTDA|ME|EPP|EIRELI|MEI|S A|SA))+$', '')
$$;
create table if not exists public.transp_itens (
  envio uuid not null references public.transp_envios (id) on delete cascade,
  n integer not null,
  empenho text, liquidacao text, descricao text, vinculo text, -- vínculo: a fonte do dinheiro (Educação, PNAE…)
  cnpj text check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'), -- só empresas: CPF de pessoa física não é guardado
  credor text not null,
  chave text generated always as (coalesce(cnpj, public.transp_nome(credor))) stored,
  liquidado_em date, vence_em date, pago_em date,
  valor numeric(14,2), pago numeric(14,2), a_pagar numeric(14,2),
  primary key (envio, n)
);
create index if not exists transp_itens_chave on public.transp_itens (chave);

alter table public.transp_envios enable row level security;
alter table public.transp_itens enable row level security;
revoke all on public.transp_envios, public.transp_itens from anon, authenticated;
grant select on public.transp_envios, public.transp_itens to authenticated;
grant all on public.transp_envios, public.transp_itens to service_role;
drop policy if exists "transp_envios: ver" on public.transp_envios;
create policy "transp_envios: ver" on public.transp_envios for select to authenticated using ((select public.meu_nivel() = 'administrador'));
drop policy if exists "transp_itens: ver" on public.transp_itens;
create policy "transp_itens: ver" on public.transp_itens for select to authenticated using ((select public.meu_nivel() = 'administrador'));

-- A mesma dívida aparece em mais de uma tela do portal. Vale a Ordem Cronológica (só o que já foi liquidado); Empenhos a Pagar só entra onde ela não foi enviada.
create or replace view public.transp_abertos with (security_invoker = true) as
  select i.*, e.entidade, e.ano, e.tipo, e.categoria from public.transp_itens i join public.transp_envios e on e.id = i.envio
  where e.publicado and i.a_pagar > 0 and (e.tipo = 'ordem' or (e.tipo = 'a_pagar'
    and not exists (select 1 from public.transp_envios o where o.publicado and o.tipo = 'ordem' and o.entidade = e.entidade and o.ano = e.ano)));
-- O mesmo com o que foi pago: vale a tela Pagamentos do ano em que o dinheiro saiu; sem ela, a Ordem Cronológica.
create or replace view public.transp_pagos with (security_invoker = true) as
  select i.*, e.entidade, extract(year from i.pago_em)::int as ano, e.tipo from public.transp_itens i join public.transp_envios e on e.id = i.envio
  where e.publicado and i.pago > 0 and i.pago_em is not null and (e.tipo = 'pagamento' or (e.tipo = 'ordem'
    and not exists (select 1 from public.transp_envios p where p.publicado and p.tipo = 'pagamento' and p.entidade = e.entidade and p.ano = extract(year from i.pago_em))));
revoke all on public.transp_abertos, public.transp_pagos from anon, authenticated;
grant select on public.transp_abertos, public.transp_pagos to authenticated, service_role;

create or replace function public.transp_limite() returns bigint language sql immutable as $$ select 150 * 1048576::bigint $$;
create or replace function public.transp_uso() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('limite', public.transp_limite(),
    'bytes', pg_total_relation_size('public.transp_itens') + pg_total_relation_size('public.transp_envios')) end
$$;

-- ---------------------------------------------------------------- envio: começar, gravar em partes, publicar
create or replace function public.transp_comecar(p_tipo text, p_entidade text, p_ano integer, p_categoria text, p_arquivo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare novo uuid;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  delete from public.transp_envios where not publicado; -- o que sobrou de um envio interrompido
  insert into public.transp_envios (tipo, entidade, ano, categoria, arquivo) values (p_tipo, btrim(p_entidade), p_ano, coalesce(p_categoria, ''), left(coalesce(p_arquivo, ''), 200)) returning id into novo;
  return novo;
end $$;

create or replace function public.transp_gravar(p_envio uuid, p_itens jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  if not exists (select 1 from public.transp_envios where id = p_envio and not publicado) then raise exception 'Este envio foi interrompido. Comece de novo.'; end if;
  insert into public.transp_itens (envio, n, empenho, liquidacao, descricao, vinculo, cnpj, credor, liquidado_em, vence_em, pago_em, valor, pago, a_pagar)
    select p_envio, x.n, left(x.empenho, 40), left(x.liquidacao, 40), left(x.descricao, 200), left(x.vinculo, 120), x.cnpj, left(x.credor, 160), x.liquidado_em, x.vence_em, x.pago_em, x.valor, x.pago, x.a_pagar
    from jsonb_to_recordset(p_itens) as x (n integer, empenho text, liquidacao text, descricao text, vinculo text, cnpj text, credor text, liquidado_em date, vence_em date, pago_em date, valor numeric, pago numeric, a_pagar numeric);
  if pg_total_relation_size('public.transp_itens') + pg_total_relation_size('public.transp_envios') > public.transp_limite() then
    raise exception 'Os dados do portal chegaram ao limite de 150 MB. Nada deste arquivo foi salvo.';
  end if;
end $$;

create or replace function public.transp_publicar(p_envio uuid, p_linhas integer) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.transp_envios; qtd integer;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador envia os arquivos do portal.'; end if;
  select * into e from public.transp_envios where id = p_envio and not publicado;
  select count(*) into qtd from public.transp_itens where envio = p_envio;
  if e.id is null or qtd = 0 or qtd <> p_linhas then raise exception 'O envio ficou incompleto. Tente de novo.'; end if;
  delete from public.transp_envios where publicado and tipo = e.tipo and entidade = e.entidade and ano = e.ano and categoria = e.categoria;
  update public.transp_envios set publicado = true, linhas = qtd, criado_em = now() where id = p_envio;
  -- A Ordem Cronológica pode vir sem CNPJ: completa pelo nome igual em outra tela, quando esse nome tem um CNPJ só.
  update public.transp_itens i set cnpj = c.cnpj
    from (select public.transp_nome(credor) as nome, min(cnpj) as cnpj from public.transp_itens where cnpj is not null group by 1 having count(distinct cnpj) = 1) c
    where i.cnpj is null and public.transp_nome(i.credor) = c.nome;
end $$;

create or replace function public.transp_apagar(p_envio uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador apaga os dados do portal.'; end if;
  delete from public.transp_envios where id = p_envio;
end $$;

-- ---------------------------------------------------------------- leitura (a tela nunca baixa todas as linhas)
create or replace function public.transp_hoje() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Tudo o que os quadros e gráficos mostram. p_entidade vazio = todas; p_ano vale para o que foi pago (o que está em aberto é sempre o de hoje).
create or replace function public.transp_painel(p_entidade text, p_ano integer) returns jsonb
language sql stable set search_path = '' as $$
  with a as (select t.*, public.transp_hoje() - t.vence_em as atraso from public.transp_abertos t where p_entidade is null or t.entidade = p_entidade),
  pe as (select * from public.transp_pagos t where p_entidade is null or t.entidade = p_entidade),
  p as (select * from pe where ano = p_ano),
  f as (select case when vence_em is null then 'sem' when atraso <= 0 then 'vencer' when atraso <= 30 then 'ate30' when atraso <= 60 then 'ate60' when atraso <= 90 then 'ate90' else 'mais90' end as id, sum(a_pagar) as v, count(*) as n from a group by 1)
  select jsonb_build_object(
    'aberto', (select jsonb_build_object('v', coalesce(sum(a_pagar), 0), 'n', count(*), 'credores', count(distinct chave)) from a),
    'atrasado', (select jsonb_build_object('v', coalesce(sum(a_pagar), 0), 'n', count(*), 'credores', count(distinct chave), 'maior', coalesce(max(atraso), 0)) from a where atraso > 0),
    'semana', (select jsonb_build_object('v', coalesce(sum(a_pagar), 0), 'n', count(*)) from a where atraso between -7 and 0),
    'faixas', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from f),
    'vencimentos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]') from (select to_char(vence_em, 'YYYY-MM') as mes, sum(a_pagar) as v, count(*) as n from a where vence_em is not null group by 1) x),
    'entidades', (select coalesce(jsonb_agg(to_jsonb(x) order by x.v desc), '[]') from (select entidade as nome, sum(a_pagar) as v, coalesce(sum(a_pagar) filter (where atraso > 0), 0) as atrasado, count(*) as n from a group by 1) x),
    'categorias', (select coalesce(jsonb_agg(to_jsonb(x) order by x.nome), '[]') from (select categoria as nome, sum(a_pagar) as v, coalesce(sum(a_pagar) filter (where atraso > 0), 0) as atrasado, count(*) as n from a where categoria <> '' group by 1) x),
    'vinculos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.v desc), '[]') from (select vinculo as nome, sum(a_pagar) as v, coalesce(sum(a_pagar) filter (where atraso > 0), 0) as atrasado, count(*) as n from a where vinculo is not null group by 1 order by 2 desc limit 10) x),
    'pago_sem_data', (select coalesce(sum(i.pago), 0) from public.transp_itens i join public.transp_envios e on e.id = i.envio where e.publicado and e.tipo = 'ordem' and e.ano = p_ano and i.pago > 0 and i.pago_em is null
      and (p_entidade is null or e.entidade = p_entidade) and not exists (select 1 from public.transp_envios x where x.publicado and x.tipo = 'pagamento' and x.entidade = e.entidade and x.ano = e.ano)),
    'credores', (select coalesce(jsonb_agg(to_jsonb(x) order by x.v desc), '[]') from (select chave, min(credor) as nome, sum(a_pagar) as v, count(*) as n from a group by 1 order by 3 desc limit 10) x),
    'anos', (select coalesce(jsonb_agg(x.ano order by x.ano desc), '[]') from (select distinct ano from pe) x),
    'pago', (select jsonb_build_object('v', coalesce(sum(pago), 0), 'n', count(*), 'credores', count(distinct chave)) from p),
    'pago_meses', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]') from (select to_char(pago_em, 'YYYY-MM') as mes, sum(pago) as v, count(*) as n, count(distinct chave) as credores,
        round(avg(pago_em - liquidado_em) filter (where pago_em >= liquidado_em), 1) as prazo from p group by 1) x),
    'pago_anterior', (select coalesce(jsonb_agg(to_jsonb(x) order by x.mes), '[]') from (select to_char(pago_em, 'YYYY-MM') as mes, sum(pago) as v from pe where ano = p_ano - 1 group by 1) x),
    'pago_entidades', (select coalesce(jsonb_agg(to_jsonb(x) order by x.v desc), '[]') from (select entidade as nome, sum(pago) as v, count(*) as n from p group by 1) x),
    'pago_credores', (select coalesce(jsonb_agg(to_jsonb(x) order by x.v desc), '[]') from (select chave, min(credor) as nome, sum(pago) as v, count(*) as n from p group by 1 order by 3 desc limit 15) x),
    'prazo', (select round(avg(pago_em - liquidado_em) filter (where pago_em >= liquidado_em), 1) from p))
$$;

-- Quem tem dinheiro a receber, uma linha por credor. p_situacao: '' (todos), 'atrasado', 'em_dia'.
create or replace function public.transp_credores(p_entidade text, p_busca text, p_situacao text, p_ordem text, p_limite integer, p_pular integer)
returns table (chave text, cnpj text, credor text, a_pagar numeric, atrasado numeric, notas bigint, vence_em date, atraso integer, total bigint)
language sql stable set search_path = '' as $$
  with g as (
    select t.chave, max(t.cnpj) as cnpj, min(t.credor) as credor, sum(t.a_pagar) as a_pagar,
      coalesce(sum(t.a_pagar) filter (where t.vence_em < public.transp_hoje()), 0) as atrasado, count(*) as notas, min(t.vence_em) as vence_em,
      greatest(public.transp_hoje() - min(t.vence_em), 0) as atraso
    from public.transp_abertos t
    where (p_entidade is null or t.entidade = p_entidade)
      and (coalesce(btrim(p_busca), '') = '' or strpos(upper(t.credor), upper(btrim(p_busca))) > 0
        or (length(regexp_replace(p_busca, '\D', '', 'g')) > 2 and strpos(t.cnpj, regexp_replace(p_busca, '\D', '', 'g')) > 0))
    group by t.chave)
  select g.*, count(*) over () from g
  where coalesce(p_situacao, '') = '' or (p_situacao = 'atrasado' and g.atrasado > 0) or (p_situacao = 'em_dia' and g.atrasado = 0)
  order by case p_ordem when 'atraso' then g.atraso when 'notas' then g.notas when 'atrasado' then g.atrasado when 'nome' then null else g.a_pagar end desc nulls last, g.credor
  limit least(greatest(p_limite, 1), 5000) offset greatest(p_pular, 0)
$$;

-- As contas de um credor: o que está em aberto (a mais antiga primeiro) e os últimos pagamentos.
-- p_nomes: nomes da empresa na Receita, para achar o que o portal mostra sem CNPJ.
create or replace function public.transp_credor(p_chave text, p_nomes text[] default '{}') returns jsonb
language sql stable set search_path = '' as $$
  with k as (select p_chave as c union select public.transp_nome(x) from unnest(p_nomes) x where btrim(x) <> ''),
  a as (select * from public.transp_abertos where chave in (select c from k)), p as (select * from public.transp_pagos where chave in (select c from k))
  select jsonb_build_object(
    'pelo_nome', not exists (select 1 from a where cnpj is not null) and not exists (select 1 from p where cnpj is not null),
    'credor', coalesce((select min(credor) from a), (select min(credor) from p)), 'cnpj', coalesce((select max(cnpj) from a), (select max(cnpj) from p)),
    'a_pagar', (select coalesce(sum(a_pagar), 0) from a), 'atrasado', (select coalesce(sum(a_pagar), 0) from a where vence_em < public.transp_hoje()),
    'n_abertos', (select count(*) from a), 'pago', (select coalesce(sum(pago), 0) from p), 'n_pagos', (select count(*) from p),
    'anos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.ano), '[]') from (select ano, sum(pago) as v, count(*) as n from p group by 1) x),
    'abertos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select entidade, empenho, liquidacao, descricao, vinculo, liquidado_em, vence_em, a_pagar from a order by vence_em nulls last, empenho limit 200) x),
    'pagos', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select entidade, empenho, liquidacao, descricao, vinculo, liquidado_em, vence_em, pago_em, pago from p order by pago_em desc, empenho limit 100) x),
    'atualizado', (select min(criado_em) from public.transp_envios where publicado and tipo <> 'pagamento'))
$$;

revoke all on function public.transp_nome(text) from public, anon;
grant execute on function public.transp_nome(text) to authenticated, service_role;
revoke all on function public.transp_uso(), public.transp_comecar(text, text, integer, text, text), public.transp_gravar(uuid, jsonb), public.transp_publicar(uuid, integer), public.transp_apagar(uuid),
  public.transp_painel(text, integer), public.transp_credores(text, text, text, text, integer, integer), public.transp_credor(text, text[]) from public, anon;
grant execute on function public.transp_uso(), public.transp_comecar(text, text, integer, text, text), public.transp_gravar(uuid, jsonb), public.transp_publicar(uuid, integer), public.transp_apagar(uuid),
  public.transp_painel(text, integer), public.transp_credores(text, text, text, text, integer, integer), public.transp_credor(text, text[]) to authenticated;
