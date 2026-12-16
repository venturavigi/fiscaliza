-- Senha padrão com troca no primeiro acesso, dados pessoais (para os Documentos RH), informes com curtidas,
-- post-its só de quem pode ver, histórico só do Administrador, regra da data de retorno só para as próximas inclusões,
-- aba Arquivos (armazenamento "arquivos") e ruas de Indaial para sugerir endereços.
-- Rodar no SQL Editor depois do contas-agenda-retornos.sql. Pode rodar de novo sem problema.
-- Se rodar de novo o vigilancia.sql, rode depois o diario-oficial.sql, o contas-agenda-retornos.sql e este.

-- ---------------------------------------------------------------- senha padrão: troca obrigatória no primeiro acesso
alter table public.perfis add column if not exists trocar_senha boolean not null default false;

-- A própria pessoa só pode desligar o aviso (depois de trocar a senha); quem liga é o servidor ao criar ou resetar.
create or replace function public.guarda_trocar_senha() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null and new.trocar_senha and not old.trocar_senha then new.trocar_senha := old.trocar_senha; end if;
  return new;
end $$;
drop trigger if exists guarda_trocar_senha on public.perfis;
create trigger guarda_trocar_senha before update of trocar_senha on public.perfis for each row execute function public.guarda_trocar_senha();

-- ---------------------------------------------------------------- dados pessoais (só a própria pessoa vê)
-- CPF, RG, endereço, estado civil, matrícula etc. Ficam fora da tabela perfis, que todos da equipe leem.
create table if not exists public.dados_pessoais (
  id uuid primary key references public.perfis (id) on delete cascade,
  dados jsonb not null default '{}' check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 8000),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
drop trigger if exists carimbo on public.dados_pessoais;
create trigger carimbo before insert or update on public.dados_pessoais for each row execute function public.carimbo();
alter table public.dados_pessoais enable row level security;
revoke all on public.dados_pessoais from anon;
grant select, insert, update, delete on public.dados_pessoais to authenticated;
drop policy if exists "dados: ver" on public.dados_pessoais;
drop policy if exists "dados: criar" on public.dados_pessoais;
drop policy if exists "dados: mudar" on public.dados_pessoais;
drop policy if exists "dados: apagar" on public.dados_pessoais;
create policy "dados: ver" on public.dados_pessoais for select to authenticated using (id = (select auth.uid()));
create policy "dados: criar" on public.dados_pessoais for insert to authenticated with check (id = (select auth.uid()));
create policy "dados: mudar" on public.dados_pessoais for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "dados: apagar" on public.dados_pessoais for delete to authenticated using (id = (select auth.uid()));

-- ---------------------------------------------------------------- informes: título, cor e curtidas
alter table public.informes add column if not exists titulo text not null default '';
alter table public.informes add column if not exists cor text not null default 'azul';
alter table public.informes drop constraint if exists informes_titulo_check;
alter table public.informes add constraint informes_titulo_check check (char_length(titulo) <= 120);
alter table public.informes drop constraint if exists informes_cor_check;
alter table public.informes add constraint informes_cor_check check (cor in ('azul', 'verde', 'amarelo', 'laranja', 'rosa', 'roxo'));

create table if not exists public.informe_reacoes (
  informe_id uuid not null references public.informes (id) on delete cascade,
  usuario_id uuid not null references public.perfis (id) on delete cascade default auth.uid(),
  tipo text not null check (tipo in ('gostei', 'nao_gostei')),
  criado_em timestamptz not null default now(),
  primary key (informe_id, usuario_id)
);
alter table public.informe_reacoes enable row level security;
revoke all on public.informe_reacoes from anon;
grant select, insert, update, delete on public.informe_reacoes to authenticated;
drop policy if exists "reacoes: ver" on public.informe_reacoes;
drop policy if exists "reacoes: criar" on public.informe_reacoes;
drop policy if exists "reacoes: mudar" on public.informe_reacoes;
drop policy if exists "reacoes: apagar" on public.informe_reacoes;
create policy "reacoes: ver" on public.informe_reacoes for select to authenticated using (public.liberado());
create policy "reacoes: criar" on public.informe_reacoes for insert to authenticated with check (public.liberado() and usuario_id = (select auth.uid()));
create policy "reacoes: mudar" on public.informe_reacoes for update to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
create policy "reacoes: apagar" on public.informe_reacoes for delete to authenticated using (usuario_id = (select auth.uid()));

-- ---------------------------------------------------------------- post-its: só quem é da equipe (ou o autor) vê
create or replace function public.sou_da_equipe(eq uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and p.equipe_id = eq)
$$;
grant execute on function public.sou_da_equipe(uuid) to authenticated;
drop policy if exists "postits: ver" on public.postits;
drop policy if exists "postits: criar" on public.postits;
drop policy if exists "postits: mudar" on public.postits;
drop policy if exists "postits: apagar" on public.postits;
create policy "postits: ver" on public.postits for select to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.sou_da_equipe(equipe_id))));
create policy "postits: criar" on public.postits for insert to authenticated
  with check (public.liberado() and (equipe_id is null or public.ve_equipe(equipe_id)));
create policy "postits: mudar" on public.postits for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.sou_da_equipe(equipe_id))))
  with check (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.ve_equipe(equipe_id))));
create policy "postits: apagar" on public.postits for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.sou_da_equipe(equipe_id) and public.pode_moderar())));

-- ---------------------------------------------------------------- histórico: só o Administrador vê
drop policy if exists "atividades: ver" on public.atividades;
create policy "atividades: ver" on public.atividades for select to authenticated using (public.meu_nivel() = 'administrador');

-- ---------------------------------------------------------------- retornos: o número da regra vale só para as próximas inclusões
-- Cada retorno guarda o número que valia quando foi incluído; mudar a regra não mexe nos que já existem.
alter table public.retornos add column if not exists dias_extra int;
update public.retornos set dias_extra = coalesce(data_retorno - data_vistoria - dias_retorno, public.dias_extra_retorno()) where dias_extra is null;
alter table public.retornos drop constraint if exists retornos_dias_extra_check;
alter table public.retornos add constraint retornos_dias_extra_check check (dias_extra between 0 and 30);
create or replace function public.calcular_retorno() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.dias_extra is null then new.dias_extra := public.dias_extra_retorno(); end if;
  new.data_retorno := new.data_vistoria + new.dias_retorno + new.dias_extra;
  return new;
end $$;
drop trigger if exists calcular_retorno on public.retornos;
create trigger calcular_retorno before insert or update of data_vistoria, dias_retorno on public.retornos
  for each row execute function public.calcular_retorno();
drop trigger if exists recalcular_retornos on public.configuracoes;

-- ---------------------------------------------------------------- aba Arquivos (compartilhados com todos)
create table if not exists public.arquivos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 200),
  pasta text not null default '' check (char_length(pasta) <= 80),
  caminho text not null unique check (caminho ~ '^[0-9a-f-]{36}/'),
  tamanho bigint not null default 0 check (tamanho between 0 and 26214400),
  tipo text not null default '',
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists arquivos_pasta_idx on public.arquivos (pasta, criado_em desc);
drop trigger if exists carimbo on public.arquivos;
create trigger carimbo before insert or update on public.arquivos for each row execute function public.carimbo();
drop trigger if exists historico on public.arquivos;
create trigger historico after insert or update or delete on public.arquivos for each row execute function public.registrar_atividade();
alter table public.arquivos enable row level security;
revoke all on public.arquivos from anon;
grant select, insert, update, delete on public.arquivos to authenticated;
drop policy if exists "arquivos: ver" on public.arquivos;
drop policy if exists "arquivos: criar" on public.arquivos;
drop policy if exists "arquivos: mudar" on public.arquivos;
drop policy if exists "arquivos: apagar" on public.arquivos;
create policy "arquivos: ver" on public.arquivos for select to authenticated using (public.liberado());
create policy "arquivos: criar" on public.arquivos for insert to authenticated
  with check (public.liberado() and split_part(caminho, '/', 1) = (select auth.uid())::text);
create policy "arquivos: mudar" on public.arquivos for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar())) with check (public.liberado());
create policy "arquivos: apagar" on public.arquivos for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar()));

-- Armazenamento privado "arquivos": até 25 MB por arquivo, pasta <id de quem enviou>/. Todos os liberados baixam.
insert into storage.buckets (id, name, public, file_size_limit)
values ('arquivos', 'arquivos', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
drop policy if exists "arquivos: baixar" on storage.objects;
drop policy if exists "arquivos: enviar" on storage.objects;
drop policy if exists "arquivos: tirar" on storage.objects;
create policy "arquivos: baixar" on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and public.liberado());
create policy "arquivos: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and public.liberado() and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "arquivos: tirar" on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and public.liberado() and ((storage.foldername(name))[1] = (select auth.uid())::text or public.pode_moderar()));

-- ---------------------------------------------------------------- ruas de Indaial (sugestão de endereço)
create table if not exists public.enderecos (
  id bigint generated always as identity primary key,
  logradouro text not null check (char_length(logradouro) between 2 and 160),
  bairro text not null default '' check (char_length(bairro) <= 80),
  cidade text not null default 'Indaial',
  unique (logradouro, bairro, cidade)
);
alter table public.enderecos enable row level security;
revoke all on public.enderecos from anon;
grant select, insert, delete on public.enderecos to authenticated;
drop policy if exists "enderecos: ver" on public.enderecos;
drop policy if exists "enderecos: criar" on public.enderecos;
drop policy if exists "enderecos: apagar" on public.enderecos;
create policy "enderecos: ver" on public.enderecos for select to authenticated using (public.liberado());
create policy "enderecos: criar" on public.enderecos for insert to authenticated with check (public.ve_tudo());
create policy "enderecos: apagar" on public.enderecos for delete to authenticated using (public.pode_moderar());

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'informe_reacoes') then
      alter publication supabase_realtime add table public.informe_reacoes;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'arquivos') then
      alter publication supabase_realtime add table public.arquivos;
    end if;
  end if;
end $$;
