-- Contas criadas pela coordenação (login por usuário), agenda com várias equipes e endereço, estado "Em contato"
-- nos retornos e alertas do Diário Oficial. Rodar no SQL Editor do Supabase DEPOIS do diario-oficial.sql.
-- Pode rodar de novo sem perder nada.

-- ---------------------------------------------------------------- contas
-- Nome de usuário para entrar (ex.: guilherme.lv). Contas novas recebem um e-mail interno <usuario>@fiscaliza.local,
-- que nunca recebe mensagens: serve só para o login do Supabase.
alter table public.perfis add column if not exists usuario text;
alter table public.perfis drop constraint if exists perfis_usuario_check;
alter table public.perfis add constraint perfis_usuario_check check (usuario is null or usuario ~ '^[a-z0-9][a-z0-9._-]{1,39}$');
create unique index if not exists perfis_usuario_idx on public.perfis (usuario) where usuario is not null;

-- Cadastro fechado: depois da primeira conta, só entra quem foi criado pelo app (função do servidor, que marca
-- app_metadata.criado_pelo_app). Um cadastro feito direto pela tela do Supabase é recusado.
create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  primeira boolean := not exists (select 1 from public.perfis where nivel = 'administrador');
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if not primeira and coalesce(new.raw_app_meta_data ->> 'criado_pelo_app', '') <> 'sim' then
    raise exception 'Cadastro fechado: peça a conta para a Coordenação, o Administrativo ou o Administrador.';
  end if;
  insert into public.perfis (id, email, nome, nivel, usuario)
  values (new.id, coalesce(new.email, ''),
          coalesce(nullif(meta ->> 'nome', ''), split_part(coalesce(new.email, ''), '@', 1)),
          case when primeira then 'administrador' else 'pendente' end,
          nullif(meta ->> 'usuario', ''))
  on conflict (id) do nothing;
  return new;
end $$;

-- Usuário não muda pelo app (só pela função do servidor, que também muda o e-mail interno).
create or replace function public.guarda_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.usuario is distinct from old.usuario then
    raise exception 'O nome de usuário só muda pela tela Usuários e equipes.';
  end if;
  return new;
end $$;
drop trigger if exists guarda_usuario on public.perfis;
create trigger guarda_usuario before update on public.perfis for each row execute function public.guarda_usuario();

-- ---------------------------------------------------------------- agenda: uma ou mais equipes e endereço
alter table public.agendamentos add column if not exists equipes uuid[] not null default '{}';
alter table public.agendamentos add column if not exists endereco text not null default '';
alter table public.agendamentos drop constraint if exists agendamentos_endereco_check;
alter table public.agendamentos add constraint agendamentos_endereco_check check (char_length(endereco) <= 300);
update public.agendamentos set equipes = array[equipe_id] where cardinality(equipes) = 0 and equipe_id is not null;
alter table public.agendamentos drop constraint if exists agendamentos_equipes_check;
alter table public.agendamentos add constraint agendamentos_equipes_check check (cardinality(equipes) between 1 and 20);

-- equipe_id continua existindo: é sempre a primeira equipe da lista (cor do agendamento na grade).
create or replace function public.agenda_equipes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if cardinality(new.equipes) = 0 and new.equipe_id is not null then new.equipes := array[new.equipe_id]; end if;
  select coalesce(array_agg(e order by o), '{}') into new.equipes
    from (select e, min(o) o from unnest(new.equipes) with ordinality u(e, o) where e is not null group by e) x;
  if cardinality(new.equipes) = 0 then raise exception 'Escolha pelo menos uma equipe.'; end if;
  if new.equipe_id is null or not (new.equipe_id = any(new.equipes)) then new.equipe_id := new.equipes[1]; end if;
  return new;
end $$;
drop trigger if exists agenda_equipes on public.agendamentos;
create trigger agenda_equipes before insert or update on public.agendamentos for each row execute function public.agenda_equipes();

create or replace function public.ve_equipes(es uuid[]) returns boolean
language sql stable set search_path = '' as $$
  select public.liberado() and (public.ve_tudo() or public.minha_equipe() = any(coalesce(es, '{}'))) $$;
grant execute on function public.ve_equipes(uuid[]) to authenticated;

drop policy if exists "agenda: ver" on public.agendamentos;
drop policy if exists "agenda: criar" on public.agendamentos;
drop policy if exists "agenda: mudar" on public.agendamentos;
drop policy if exists "agenda: apagar" on public.agendamentos;
-- O Fiscal vê e grava os agendamentos em que a equipe dele está (pode incluir outras equipes junto).
create policy "agenda: ver" on public.agendamentos for select to authenticated using (public.ve_equipes(equipes));
create policy "agenda: criar" on public.agendamentos for insert to authenticated with check (public.ve_equipes(equipes));
create policy "agenda: mudar" on public.agendamentos for update to authenticated using (public.ve_equipes(equipes)) with check (public.ve_equipes(equipes));
create policy "agenda: apagar" on public.agendamentos for delete to authenticated using (public.ve_equipes(equipes));
create index if not exists agendamentos_equipes_idx on public.agendamentos using gin (equipes);

-- ---------------------------------------------------------------- retornos: "Em contato"
alter table public.retornos add column if not exists em_contato boolean not null default false;

-- ---------------------------------------------------------------- Diário Oficial: alertas e edições
-- Alertas: palavras procuradas no Diário Oficial inteiro (pela busca oficial) a cada coleta.
create table if not exists public.doe_alertas (
  id uuid primary key default gen_random_uuid(),
  termo text not null check (char_length(btrim(termo)) between 3 and 80),
  ativo boolean not null default true,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists doe_alertas_termo_idx on public.doe_alertas (lower(btrim(termo)));
drop trigger if exists carimbo on public.doe_alertas;
create trigger carimbo before insert or update on public.doe_alertas for each row execute function public.carimbo();
drop trigger if exists historico on public.doe_alertas;
create trigger historico after insert or update or delete on public.doe_alertas for each row execute function public.registrar_atividade();
alter table public.doe_alertas enable row level security;
revoke all on public.doe_alertas from anon;
grant select, insert, update, delete on public.doe_alertas to authenticated;
drop policy if exists "alertas: ver" on public.doe_alertas;
drop policy if exists "alertas: criar" on public.doe_alertas;
drop policy if exists "alertas: mudar" on public.doe_alertas;
drop policy if exists "alertas: apagar" on public.doe_alertas;
create policy "alertas: ver" on public.doe_alertas for select to authenticated using (public.liberado());
create policy "alertas: criar" on public.doe_alertas for insert to authenticated with check (public.liberado());
create policy "alertas: mudar" on public.doe_alertas for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo())) with check (public.liberado());
create policy "alertas: apagar" on public.doe_alertas for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo()));

-- Edições dos últimos 30 dias, para o botão "Baixar o diário" (o PDF fica no site oficial).
create table if not exists public.doe_edicoes (
  cd_jornal int primary key,
  numero text not null,
  data date not null,
  tipo text not null default 'Ordinária',
  paginas int,
  pdf_url text not null check (pdf_url ~ '^https://portal\.doe\.sea\.sc\.gov\.br/'),
  coletado_em timestamptz not null default now()
);
create index if not exists doe_edicoes_data_idx on public.doe_edicoes (data desc);
alter table public.doe_edicoes enable row level security;
revoke all on public.doe_edicoes from anon;
grant select, insert, update on public.doe_edicoes to authenticated;
grant delete on public.doe_edicoes to authenticated;
drop policy if exists "edicoes: ver" on public.doe_edicoes;
drop policy if exists "edicoes: guardar" on public.doe_edicoes;
drop policy if exists "edicoes: completar" on public.doe_edicoes;
drop policy if exists "edicoes: apagar" on public.doe_edicoes;
create policy "edicoes: ver" on public.doe_edicoes for select to authenticated using (public.liberado());
create policy "edicoes: guardar" on public.doe_edicoes for insert to authenticated with check (public.liberado());
create policy "edicoes: completar" on public.doe_edicoes for update to authenticated using (public.liberado()) with check (public.liberado());
create policy "edicoes: apagar" on public.doe_edicoes for delete to authenticated using (public.pode_moderar());

-- Guarda só 30 dias: a coleta chama esta função, que apaga o que é mais antigo.
create or replace function public.limpar_doe(dias int default 30) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.liberado() and auth.uid() is not null then return 0; end if;
  delete from public.doe_publicacoes where data < current_date - greatest(dias, 7);
  get diagnostics n = row_count;
  delete from public.doe_edicoes where data < current_date - greatest(dias, 7);
  return n;
end $$;
revoke all on function public.limpar_doe(int) from public, anon;
grant execute on function public.limpar_doe(int) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'doe_alertas') then
      alter publication supabase_realtime add table public.doe_alertas;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'doe_edicoes') then
      alter publication supabase_realtime add table public.doe_edicoes;
    end if;
  end if;
end $$;
