-- Banco do app: rodar uma vez no projeto novo do Supabase (SQL Editor → New query → colar tudo → Run).
-- Pode rodar de novo sem problema: o que já existe é mantido.
-- Cada usuário só vê, grava e apaga os próprios recibos e preferências (regras RLS abaixo).

-- Recibos: uma linha por PDF enviado. O arquivo fica no armazenamento "recibos", na pasta <id do usuário>/.
create table if not exists public.recibos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  object_path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists recibos_user_created_idx on public.recibos (user_id, created_at);
alter table public.recibos enable row level security;

drop policy if exists "recibos: ler os seus" on public.recibos;
create policy "recibos: ler os seus" on public.recibos
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "recibos: guardar os seus" on public.recibos;
create policy "recibos: guardar os seus" on public.recibos
  for insert to authenticated
  with check ((select auth.uid()) = user_id and object_path like ((select auth.uid())::text || '/%'));
drop policy if exists "recibos: apagar os seus" on public.recibos;
create policy "recibos: apagar os seus" on public.recibos
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Preferências da tela (período escolhido, folhas já vistas...), iguais em todos os aparelhos.
create table if not exists public.preferencias (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) < 200000),
  updated_at timestamptz not null default now()
);
alter table public.preferencias enable row level security;
drop policy if exists "preferencias: ler as suas" on public.preferencias;
create policy "preferencias: ler as suas" on public.preferencias
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "preferencias: criar as suas" on public.preferencias;
create policy "preferencias: criar as suas" on public.preferencias
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "preferencias: mudar as suas" on public.preferencias;
create policy "preferencias: mudar as suas" on public.preferencias
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Acesso pela API: só usuários logados; visitantes sem login (anon) não leem nada.
revoke all on public.recibos, public.preferencias from anon;
grant select, insert, delete on public.recibos to authenticated;
grant select, insert, update on public.preferencias to authenticated;

-- Armazenamento privado dos PDFs: até 20 MB por arquivo, só PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recibos', 'recibos', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "recibos: abrir os próprios arquivos" on storage.objects;
create policy "recibos: abrir os próprios arquivos" on storage.objects
  for select to authenticated
  using (bucket_id = 'recibos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "recibos: enviar os próprios arquivos" on storage.objects;
create policy "recibos: enviar os próprios arquivos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'recibos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "recibos: apagar os próprios arquivos" on storage.objects;
create policy "recibos: apagar os próprios arquivos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'recibos' and (storage.foldername(name))[1] = (select auth.uid())::text);
