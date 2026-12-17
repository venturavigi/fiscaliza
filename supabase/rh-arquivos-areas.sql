-- Documentos RH (modelos novos enviados pela equipe e histórico de documentos gerados) e áreas na aba Arquivos e na Legislação.
-- Rodar no SQL Editor do Supabase depois do configuracoes-arquivos-informes.sql. Pode rodar de novo sem problema.

-- ---------------------------------------------------------------- modelos novos de Documentos RH
-- O texto do modelo usa {{Campo}} para o que é preenchido (ver public/app/rh-importar.js).
create table if not exists public.rh_modelos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 120),
  icone text not null default '📝' check (char_length(icone) <= 8),
  descricao text not null default '' check (char_length(descricao) <= 300),
  cabecalho text not null default 'saude' check (cabecalho in ('saude', 'prefeitura', 'nenhum')),
  texto text not null check (char_length(texto) between 1 and 30000),
  arquivo_nome text not null default '' check (char_length(arquivo_nome) <= 200),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
drop trigger if exists carimbo on public.rh_modelos;
create trigger carimbo before insert or update on public.rh_modelos for each row execute function public.carimbo();
drop trigger if exists historico on public.rh_modelos;
create trigger historico after insert or update or delete on public.rh_modelos for each row execute function public.registrar_atividade();
alter table public.rh_modelos enable row level security;
revoke all on public.rh_modelos from anon;
grant select, insert, update, delete on public.rh_modelos to authenticated;
drop policy if exists "rh_modelos: ver" on public.rh_modelos;
drop policy if exists "rh_modelos: gravar" on public.rh_modelos;
-- Todos os liberados usam; só Administrativo, Coordenação e Administrador incluem, mudam e apagam (Fiscal não).
create policy "rh_modelos: ver" on public.rh_modelos for select to authenticated using (public.liberado());
create policy "rh_modelos: gravar" on public.rh_modelos for all to authenticated using (public.ve_tudo()) with check (public.ve_tudo());

-- ---------------------------------------------------------------- histórico dos documentos gerados (só a própria pessoa vê)
-- Guarda os valores do formulário e os blocos do documento, para baixar de novo igual, editar ou excluir.
-- Não entra na tabela atividades: tem dados pessoais (CPF, endereço…).
create table if not exists public.rh_documentos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  modelo text not null check (char_length(modelo) between 1 and 60),
  modelo_nome text not null default '' check (char_length(modelo_nome) <= 120),
  cabecalho text not null default 'saude' check (cabecalho in ('saude', 'prefeitura', 'nenhum')),
  valores jsonb not null default '{}'::jsonb check (pg_column_size(valores) < 60000),
  blocos jsonb not null default '[]'::jsonb check (pg_column_size(blocos) < 120000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists rh_documentos_usuario_idx on public.rh_documentos (usuario_id, criado_em desc);
create or replace function public.rh_documentos_carimbo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.usuario_id := old.usuario_id; new.criado_em := old.criado_em; end if;
  new.atualizado_em := now();
  return new;
end $$;
drop trigger if exists carimbo on public.rh_documentos;
create trigger carimbo before insert or update on public.rh_documentos for each row execute function public.rh_documentos_carimbo();
alter table public.rh_documentos enable row level security;
revoke all on public.rh_documentos from anon;
grant select, insert, update, delete on public.rh_documentos to authenticated;
drop policy if exists "rh_documentos: dono" on public.rh_documentos;
create policy "rh_documentos: dono" on public.rh_documentos for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

-- ---------------------------------------------------------------- aba Arquivos: área, tipo, título e texto para a busca
alter table public.arquivos add column if not exists area text not null default '' check (char_length(area) <= 60);
alter table public.arquivos add column if not exists tipo_doc text not null default '' check (char_length(tipo_doc) <= 60);
alter table public.arquivos add column if not exists titulo text not null default '' check (char_length(titulo) <= 200);
alter table public.arquivos add column if not exists texto text not null default '' check (char_length(texto) <= 200000);
alter table public.arquivos add column if not exists norma_id uuid references public.normas (id) on delete set null;
create index if not exists arquivos_area_idx on public.arquivos (area, criado_em desc);
-- Qualquer liberado ajusta área, tipo e título na tabela; apagar continua só para quem enviou e para Coordenação/Administrador.
drop policy if exists "arquivos: mudar" on public.arquivos;
create policy "arquivos: mudar" on public.arquivos for update to authenticated using (public.liberado()) with check (public.liberado());

-- ---------------------------------------------------------------- legislação: área
alter table public.normas add column if not exists area text not null default '' check (char_length(area) <= 60);
create index if not exists normas_area_idx on public.normas (area);
