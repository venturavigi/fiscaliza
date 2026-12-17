-- Mensagens entre usuários (envelope no topo): para uma pessoa, uma equipe ou todos. Não é conversa: para responder, envia outra mensagem.
-- Rodar no SQL Editor do Supabase depois do rh-arquivos-areas.sql. Pode rodar de novo sem problema.
-- O texto das mensagens não entra na tabela atividades (histórico): fica só entre quem enviou e quem recebeu.

create table if not exists public.mensagens (
  id uuid primary key default gen_random_uuid(),
  remetente uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  destino text not null check (destino in ('pessoa', 'equipe', 'todos')),
  para_pessoa uuid references public.perfis (id) on delete cascade,
  para_equipe uuid references public.equipes (id) on delete cascade,
  assunto text not null default '' check (char_length(assunto) <= 150),
  texto text not null check (char_length(texto) between 1 and 5000),
  criado_em timestamptz not null default now(),
  check ((destino = 'pessoa' and para_pessoa is not null and para_equipe is null)
      or (destino = 'equipe' and para_equipe is not null and para_pessoa is null)
      or (destino = 'todos' and para_pessoa is null and para_equipe is null))
);
create index if not exists mensagens_criado_idx on public.mensagens (criado_em desc);
create index if not exists mensagens_pessoa_idx on public.mensagens (para_pessoa);
create index if not exists mensagens_remetente_idx on public.mensagens (remetente);

-- Quem leu cada mensagem (e quem a tirou da própria caixa).
create table if not exists public.mensagem_leituras (
  mensagem_id uuid not null references public.mensagens (id) on delete cascade,
  usuario_id uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  lida_em timestamptz not null default now(),
  arquivada boolean not null default false,
  primary key (mensagem_id, usuario_id)
);

-- Mensagem que a pessoa recebeu (não conta a que ela mesma enviou).
create or replace function public.recebi_mensagem(m public.mensagens) returns boolean
language sql stable set search_path = '' as $$
  select public.liberado() and m.remetente <> (select auth.uid()) and (
    m.destino = 'todos'
    or (m.destino = 'pessoa' and m.para_pessoa = (select auth.uid()))
    or (m.destino = 'equipe' and m.para_equipe = public.minha_equipe()))
$$;

alter table public.mensagens enable row level security;
alter table public.mensagem_leituras enable row level security;
revoke all on public.mensagens, public.mensagem_leituras from anon;
grant select, insert, delete on public.mensagens to authenticated;
grant select, insert, update on public.mensagem_leituras to authenticated;

drop policy if exists "mensagens: ver" on public.mensagens;
drop policy if exists "mensagens: enviar" on public.mensagens;
drop policy if exists "mensagens: apagar" on public.mensagens;
create policy "mensagens: ver" on public.mensagens for select to authenticated
  using (remetente = (select auth.uid()) or public.recebi_mensagem(mensagens));
-- Envia quem está liberado, sempre em nome próprio; uma pessoa ou equipe que existe.
create policy "mensagens: enviar" on public.mensagens for insert to authenticated
  with check (public.liberado() and remetente = (select auth.uid()));
-- Só quem enviou apaga a mensagem para todos.
create policy "mensagens: apagar" on public.mensagens for delete to authenticated
  using (remetente = (select auth.uid()));

drop policy if exists "leituras: ver" on public.mensagem_leituras;
drop policy if exists "leituras: marcar" on public.mensagem_leituras;
drop policy if exists "leituras: mudar" on public.mensagem_leituras;
-- A pessoa vê as próprias leituras; quem enviou vê quem já leu.
create policy "leituras: ver" on public.mensagem_leituras for select to authenticated
  using (usuario_id = (select auth.uid())
    or exists (select 1 from public.mensagens m where m.id = mensagem_id and m.remetente = (select auth.uid())));
create policy "leituras: marcar" on public.mensagem_leituras for insert to authenticated
  with check (usuario_id = (select auth.uid())
    and exists (select 1 from public.mensagens m where m.id = mensagem_id and public.recebi_mensagem(m)));
create policy "leituras: mudar" on public.mensagem_leituras for update to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

grant execute on function public.recebi_mensagem(public.mensagens) to authenticated;

-- Tempo real: o número do envelope muda sozinho quando chega mensagem.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensagens') then
      alter publication supabase_realtime add table public.mensagens;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mensagem_leituras') then
      alter publication supabase_realtime add table public.mensagem_leituras;
    end if;
  end if;
end $$;
