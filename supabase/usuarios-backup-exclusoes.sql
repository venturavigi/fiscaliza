-- Configurações, ícones das equipes e exclusões que esperam o Administrador (rodar depois do aniversarios.sql).
-- 1. "Aniversário" vem marcado para todas as pessoas (as novas e as que já existem).
-- 2. Caixa "Backup" e pasta do backup em cada pessoa, e os horários (configuracoes.backup_horarios): só Coordenação e Administrador mudam.
--    O programa do Windows (public/backup/) usa a chave de backup_chaves; cada resultado entra em backup_registros.
-- 3. Ícone de cada equipe (equipes.icone): quem cria a equipe escolhe; depois só Coordenação e Administrador mudam.
-- 4. Exclusões: o que uma pessoa apaga some para todos na hora, mas fica guardado em "exclusoes" até o Administrador
--    confirmar (apaga de vez) ou restaurar (volta como estava). O que o servidor apaga (coleta, limpeza) não entra.
--    Mensagens e "Meus documentos" do RH não entram: são particulares.

-- 1. Aniversário marcado por padrão
alter table public.perfis alter column aniversario set default true;
update public.perfis set aniversario = true where not aniversario;

-- 2. Backup (o programa do Windows fala com a função "backup", que confere a chave do programa)
alter table public.perfis add column if not exists backup boolean not null default false;
alter table public.perfis add column if not exists backup_pasta text not null default '' check (char_length(backup_pasta) <= 260);

-- Chave do programa de backup de cada pessoa (só o resumo sha-256; só o servidor lê e grava).
create table if not exists public.backup_chaves (
  perfil_id uuid primary key references public.perfis (id) on delete cascade,
  hash text not null unique,
  criado_em timestamptz not null default now()
);
alter table public.backup_chaves enable row level security;
revoke all on public.backup_chaves from anon, authenticated;

-- Resultado de cada backup (e da instalação do programa), mostrado em Configurações.
create table if not exists public.backup_registros (
  id bigint generated always as identity primary key,
  perfil_id uuid references public.perfis (id) on delete cascade,
  quando timestamptz not null default now(),
  situacao text not null check (situacao in ('ok', 'erro', 'instalado')),
  pasta text not null default '',
  detalhe text not null default ''
);
create index if not exists backup_registros_idx on public.backup_registros (perfil_id, quando desc);
alter table public.backup_registros enable row level security;
drop policy if exists "backup_registros: ver" on public.backup_registros;
create policy "backup_registros: ver" on public.backup_registros for select to authenticated using (public.ve_tudo() or perfil_id = (select auth.uid()));
revoke insert, update, delete on public.backup_registros from anon, authenticated;
grant select on public.backup_registros to authenticated;

create or replace function public.guarda_perfil_backup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.backup is distinct from old.backup or new.backup_pasta is distinct from old.backup_pasta) and not public.pode_moderar() then
    raise exception 'Só a Coordenação e o Administrador marcam o backup e escolhem a pasta.';
  end if;
  return new;
end $$;
drop trigger if exists guarda_perfil_backup on public.perfis;
create trigger guarda_perfil_backup before update of backup, backup_pasta on public.perfis for each row execute function public.guarda_perfil_backup();

insert into public.configuracoes (chave, valor) values ('backup_horarios', '["12:00"]'::jsonb) on conflict (chave) do nothing;

create or replace function public.guarda_config_backup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or new.chave <> 'backup_horarios' then return new; end if;
  if not public.pode_moderar() then raise exception 'Só a Coordenação e o Administrador mudam os horários do backup.'; end if;
  if jsonb_typeof(new.valor) <> 'array' or jsonb_array_length(new.valor) > 6
     or exists (select 1 from jsonb_array_elements(new.valor) h where jsonb_typeof(h) <> 'string' or (h #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Horários do backup inválidos (use até 6 horários como 12:00).';
  end if;
  return new;
end $$;
drop trigger if exists guarda_config_backup on public.configuracoes;
create trigger guarda_config_backup before insert or update on public.configuracoes for each row execute function public.guarda_config_backup();

-- 3. Ícone das equipes
alter table public.equipes add column if not exists icone text not null default 'grupo';
alter table public.equipes drop constraint if exists equipes_icone_check;
alter table public.equipes add constraint equipes_icone_check check (icone ~ '^[a-z]{2,20}$');
update public.equipes set icone = case
  when public.sem_acento(nome) like '%aliment%' then 'talheres'
  when public.sem_acento(nome) like '%interesse%' then 'predio'
  when public.sem_acento(nome) like '%saude%' then 'cruz'
  else icone end
where icone = 'grupo';

create or replace function public.guarda_equipe_icone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.icone is distinct from old.icone and not public.pode_moderar() then
    raise exception 'Só a Coordenação e o Administrador mudam o ícone da equipe.';
  end if;
  return new;
end $$;
drop trigger if exists guarda_equipe_icone on public.equipes;
create trigger guarda_equipe_icone before update of icone on public.equipes for each row execute function public.guarda_equipe_icone();

-- 4. Exclusões pendentes
create table if not exists public.exclusoes (
  id bigint generated always as identity primary key,
  grupo bigint not null,                -- tudo o que saiu no mesmo pedido (ex.: a equipe e a agenda dela)
  tabela text not null,
  registro_id text,
  dados jsonb not null,
  resumo text,
  cascata boolean not null default false, -- saiu junto com outro registro
  excluido_por uuid references public.perfis (id) on delete set null,
  excluido_em timestamptz not null default now()
);
create index if not exists exclusoes_grupo_idx on public.exclusoes (grupo);
alter table public.exclusoes enable row level security;
drop policy if exists "exclusoes: ver" on public.exclusoes;
create policy "exclusoes: ver" on public.exclusoes for select to authenticated using (public.meu_nivel() = 'administrador');
revoke insert, update, delete on public.exclusoes from anon, authenticated;
grant select on public.exclusoes to authenticated;

create or replace function public.guardar_exclusao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(old); resumo text; cascata boolean := pg_trigger_depth() > 1;
begin
  if auth.uid() is null or current_setting('app.recalculo', true) = '1' then return old; end if;
  -- Os artigos de uma norma e as curtidas de um informe só entram quando saem junto com a norma ou o informe.
  if tg_table_name in ('norma_dispositivos', 'informe_reacoes') and not cascata then return old; end if;
  resumo := left(coalesce(r ->> 'titulo', r ->> 'estabelecimento', r ->> 'nome', r ->> 'termo',
                 nullif(btrim(coalesce(r ->> 'tipo', '') || ' ' || coalesce(r ->> 'numero', '')), ''),
                 case when r ? 'termos' then array_to_string(array(select jsonb_array_elements_text(r -> 'termos')), ', ') end,
                 r ->> 'texto', ''), 140);
  insert into public.exclusoes (grupo, tabela, registro_id, dados, resumo, cascata, excluido_por)
  values (txid_current(), tg_table_name, r ->> 'id', r, resumo, cascata, auth.uid());
  return old;
end $$;

do $$
declare t text;
begin
  foreach t in array array['informes', 'avisos', 'postits', 'agendamentos', 'retornos', 'arquivos', 'colinhas', 'rh_modelos',
    'normas', 'norma_dispositivos', 'norma_eventos', 'sinonimos', 'legis_fontes', 'doe_alertas', 'equipes', 'areas', 'informe_reacoes', 'arquivo_pastas'] loop
    execute format('drop trigger if exists guardar_exclusao on public.%I', t);
    execute format('create trigger guardar_exclusao before delete on public.%I for each row execute function public.guardar_exclusao()', t);
  end loop;
end $$;

-- Restaurar: põe de volta tudo o que saiu no mesmo pedido, na ordem em que saiu (a equipe antes da agenda dela).
create or replace function public.restaurar_exclusao(g bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare x record; cols text; n integer := 0; c integer;
begin
  if public.meu_nivel() is distinct from 'administrador' then raise exception 'Só o Administrador restaura.'; end if;
  perform set_config('app.recalculo', '1', true); -- mantém quem criou e quando, sem recalcular nada
  for x in select * from public.exclusoes where grupo = g order by id loop
    select string_agg(quote_ident(column_name), ',' order by ordinal_position) into cols
      from information_schema.columns where table_schema = 'public' and table_name = x.tabela and is_generated = 'NEVER';
    execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1) on conflict do nothing',
                   x.tabela, cols, cols, x.tabela) using x.dados;
    get diagnostics c = row_count; n := n + c;
    if not x.cascata then
      insert into public.atividades (usuario_id, usuario_nome, tabela, acao, registro_id, resumo)
      select auth.uid(), coalesce(nullif(p.nome, ''), p.email), x.tabela, 'restaurou', x.registro_id, x.resumo from public.perfis p where p.id = auth.uid();
    end if;
  end loop;
  perform set_config('app.recalculo', '', true);
  delete from public.exclusoes where grupo = g;
  return n;
end $$;

-- Confirmar: apaga de vez. Devolve os arquivos guardados que o app tira do armazenamento.
create or replace function public.confirmar_exclusao(g bigint) returns text[]
language plpgsql security definer set search_path = '' as $$
declare caminhos text[];
begin
  if public.meu_nivel() is distinct from 'administrador' then raise exception 'Só o Administrador confirma.'; end if;
  select coalesce(array_agg(dados ->> 'caminho'), '{}') into caminhos from public.exclusoes
   where grupo = g and tabela = 'arquivos' and dados ->> 'caminho' is not null
     and not exists (select 1 from public.arquivos a where a.caminho = exclusoes.dados ->> 'caminho');
  delete from public.exclusoes where grupo = g;
  return caminhos;
end $$;

revoke all on function public.restaurar_exclusao(bigint), public.confirmar_exclusao(bigint) from public, anon;
grant execute on function public.restaurar_exclusao(bigint), public.confirmar_exclusao(bigint) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'exclusoes') then
    alter publication supabase_realtime add table public.exclusoes;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'backup_registros') then
    alter publication supabase_realtime add table public.backup_registros;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'equipes') then
    alter publication supabase_realtime add table public.equipes;
  end if;
end $$;
