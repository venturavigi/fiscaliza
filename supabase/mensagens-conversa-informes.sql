-- Mensagens com resposta e histórico da conversa, confirmação de leitura para quem enviou, e informes do sistema que a
-- Coordenação e o Administrador podem apagar para todos. Rodar depois do feriados-tipo.sql. Pode rodar de novo sem problema.

-- ---------------------------------------------------------------- conversa: a resposta guarda a mensagem respondida
alter table public.mensagens add column if not exists responde_a uuid references public.mensagens (id) on delete set null;
alter table public.mensagens add column if not exists conversa uuid; -- a primeira mensagem da conversa (sem vínculo: ela pode ser apagada)
update public.mensagens set conversa = id where conversa is null;
create index if not exists mensagens_conversa_idx on public.mensagens (conversa);
create index if not exists mensagens_responde_idx on public.mensagens (responde_a);

-- O banco decide a conversa. Roda com as regras de quem envia: só dá para responder uma mensagem que a pessoa vê.
create or replace function public.mensagem_conversa() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.conversa := new.id;
  if new.responde_a is not null then
    select m.conversa into new.conversa from public.mensagens m where m.id = new.responde_a;
    if not found then raise exception 'A mensagem respondida não existe mais.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists conversa on public.mensagens;
create trigger conversa before insert on public.mensagens for each row execute function public.mensagem_conversa();

-- ---------------------------------------------------------------- confirmação de leitura
-- avisado = quem enviou já viu a confirmação. As leituras antigas contam como já avisadas.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'mensagem_leituras' and column_name = 'avisado') then
    alter table public.mensagem_leituras add column avisado boolean not null default true;
    alter table public.mensagem_leituras alter column avisado set default false;
  end if;
end $$;
-- Quem lê não mexe na confirmação nem na hora da leitura.
revoke insert, update on public.mensagem_leituras from authenticated;
grant insert (mensagem_id, usuario_id, arquivada), update (mensagem_id, usuario_id, arquivada) on public.mensagem_leituras to authenticated;

create or replace function public.confirmacao_vista(msg uuid, quem uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.mensagem_leituras l set avisado = true
   where l.mensagem_id = msg and l.usuario_id = any (quem) and public.liberado()
     and exists (select 1 from public.mensagens m where m.id = msg and m.remetente = (select auth.uid()));
$$;
revoke all on function public.confirmacao_vista(uuid, uuid[]) from public, anon;
grant execute on function public.confirmacao_vista(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------- informes do sistema apagados
-- Guarda o que foi apagado para não voltar sozinho: 'inmet:<número>' (alerta) e 'aniversario:<pessoa>:<ano>'.
create table if not exists public.informes_ocultos (
  chave text primary key check (char_length(chave) between 1 and 200),
  ocultado_por uuid default auth.uid() references public.perfis (id) on delete set null,
  ocultado_em timestamptz not null default now()
);
alter table public.informes_ocultos enable row level security;
revoke all on public.informes_ocultos from anon, authenticated;
grant select on public.informes_ocultos to authenticated;
grant insert (chave) on public.informes_ocultos to authenticated;
grant all on public.informes_ocultos to service_role;
drop policy if exists "ocultos: ver" on public.informes_ocultos;
drop policy if exists "ocultos: apagar alerta" on public.informes_ocultos;
create policy "ocultos: ver" on public.informes_ocultos for select to authenticated using (public.liberado());
create policy "ocultos: apagar alerta" on public.informes_ocultos for insert to authenticated
  with check (public.liberado() and public.pode_moderar() and chave like 'inmet:%' and ocultado_por = (select auth.uid()));

create or replace function public.informe_automatico_apagado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.chave is not null and auth.uid() is not null then
    insert into public.informes_ocultos (chave) values (old.chave) on conflict do nothing;
  end if;
  return old;
end $$;
revoke all on function public.informe_automatico_apagado() from public, anon, authenticated;
drop trigger if exists automatico_apagado on public.informes;
create trigger automatico_apagado after delete on public.informes for each row execute function public.informe_automatico_apagado();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'informes_ocultos') then
    alter publication supabase_realtime add table public.informes_ocultos;
  end if;
end $$;

-- O mesmo do bot-administrador.sql, sem repetir os parabéns que alguém apagou.
create or replace function public.aniversarios_postar(quem uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  mmdd text := to_char(hoje, 'MM-DD');
  bissexto boolean := extract(day from (date_trunc('year', hoje) + interval '2 month' - interval '1 day')) = 29;
  r record;
  n integer := 0;
begin
  for r in
    select p.id, coalesce(nullif(btrim(p.nome), ''), p.usuario, 'colega') as nome
    from public.perfis p join public.dados_pessoais d on d.id = p.id
    where p.aniversario and p.ativo and p.nivel not in ('pendente', 'administrador') and (quem is null or p.id = quem)
      and (public.aniversario_mmdd(d.dados) = mmdd or (not bissexto and mmdd = '02-28' and public.aniversario_mmdd(d.dados) = '02-29'))
  loop
    -- Apagado por alguém: não volta no mesmo ano.
    continue when exists (select 1 from public.informes_ocultos o where o.chave = 'aniversario:' || r.id || ':' || extract(year from hoje));
    -- Sem autor (é o app que posta), mesmo quando a gravação que disparou veio de alguém logado.
    perform set_config('app.recalculo', '1', true);
    insert into public.informes (titulo, texto, cor, automatico, chave)
    values (left('Parabéns, ' || r.nome || '!', 120),
            'Feliz aniversário, ' || r.nome || '! Hoje é o seu dia, e toda a equipe da Vigilância Sanitária deseja muita saúde, alegria e um ótimo dia.',
            'rosa', 'aniversario', 'aniversario:' || r.id || ':' || extract(year from hoje))
    on conflict (chave) where chave is not null do nothing;
    if found then n := n + 1; end if;
    perform set_config('app.recalculo', '', true);
  end loop;
  return n;
end $$;
revoke all on function public.aniversarios_postar(uuid) from public, anon, authenticated;
