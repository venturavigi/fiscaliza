-- Aba Manutenção (rodar depois do feriados-tipo.sql). Pode rodar de novo sem problema.
-- 1. Três configurações novas: "ajustes" (Agenda, abas, cor, tipos e campos extras) e "folha_tabelas" (INSS e IRRF), que só o
--    Administrador muda, e "rh_modelos_ajustes" (textos dos 6 modelos originais de Documentos), que quem não é Fiscal muda.
--    Vazio ({}) quer dizer "como veio de fábrica".
-- 2. Campos extras dos agendamentos e dos retornos (coluna extras: { "c_xxxx": "valor" }).
-- 3. saude_do_app(): tamanho do banco e dos arquivos e as tarefas agendadas, só para o Administrador.

-- ---------------------------------------------------------------- 1. configurações
insert into public.configuracoes (chave, valor) values ('ajustes', '{}'), ('folha_tabelas', '{}'), ('rh_modelos_ajustes', '{}')
  on conflict (chave) do nothing;

create or replace function public.guarda_ajustes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.chave not in ('ajustes', 'folha_tabelas', 'rh_modelos_ajustes') then return new; end if;
  if jsonb_typeof(new.valor) <> 'object' or octet_length(new.valor::text) > 200000 then raise exception 'Ajuste inválido.'; end if;
  if auth.uid() is null or new.chave = 'rh_modelos_ajustes' then return new; end if; -- os textos dos modelos seguem a regra geral (quem vê tudo)
  if not exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and p.nivel = 'administrador') then
    raise exception 'Só o Administrador muda os ajustes do app.';
  end if;
  return new;
end $$;
revoke all on function public.guarda_ajustes() from public, anon, authenticated;
drop trigger if exists guarda_ajustes on public.configuracoes;
create trigger guarda_ajustes before insert or update on public.configuracoes for each row execute function public.guarda_ajustes();

-- No histórico, o nome do ajuste em vez do conteúdo inteiro.
create or replace function public.resumir_ajuste() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.resumo := case split_part(new.resumo, ' = ', 1)
    when 'ajustes' then 'Ajustes do app' when 'folha_tabelas' then 'Tabelas de INSS e IRRF'
    when 'rh_modelos_ajustes' then 'Textos dos modelos de Documentos' else new.resumo end;
  return new;
end $$;
drop trigger if exists resumir_ajuste on public.atividades;
create trigger resumir_ajuste before insert on public.atividades for each row when (new.tabela = 'configuracoes') execute function public.resumir_ajuste();

-- ---------------------------------------------------------------- 2. campos extras
-- Aceita nulo: um registro apagado antes desta coluna existir volta da lixeira sem ela.
do $$
declare t text;
begin
  foreach t in array array['agendamentos', 'retornos'] loop
    execute format('alter table public.%I add column if not exists extras jsonb default ''{}''', t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_extras_check');
    execute format('alter table public.%I add constraint %I check (extras is null or (jsonb_typeof(extras) = ''object'' and octet_length(extras::text) <= 20000))', t, t || '_extras_check');
  end loop;
end $$;

-- ---------------------------------------------------------------- 3. saúde do app
create or replace function public.saude_do_app() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare arquivos bigint; tarefas jsonb := null;
begin
  if not exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and p.nivel = 'administrador') then
    raise exception 'Só o Administrador vê a saúde do app.';
  end if;
  begin
    execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into arquivos;
  exception when others then arquivos := null; end;
  begin
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('nome', j.jobname, 'ativo', j.active, 'situacao', d.status, 'quando', d.start_time) order by j.jobname), '[]'::jsonb)
      from cron.job j left join lateral (select r.status, r.start_time from cron.job_run_details r where r.jobid = j.jobid order by r.start_time desc limit 1) d on true $q$ into tarefas;
  exception when others then tarefas := null; end;
  return jsonb_build_object('banco', pg_catalog.pg_database_size(pg_catalog.current_database()), 'arquivos', arquivos, 'tarefas', tarefas,
    'coleta', (select max(quando) from public.legis_coletas));
end $$;
revoke all on function public.saude_do_app() from public, anon;
grant execute on function public.saude_do_app() to authenticated;
