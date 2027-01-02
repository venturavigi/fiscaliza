-- Regras de acesso mais firmes (rodar depois do modo-administrador.sql e do excluir-conta.sql; pode rodar de novo.
-- Se rodar de novo o vigilancia.sql, o diario-oficial.sql, o contas-agenda-retornos.sql, o configuracoes-arquivos-informes.sql, o aniversarios.sql,
-- o usuarios-backup-exclusoes.sql ou o modo-administrador.sql, rode este depois. Antes dele, publique as funções legislacao e backup).
-- 1. Quem ainda precisa criar a própria senha não lê nem grava nada da equipe, e só a troca de verdade tira essa exigência.
-- 2. Cada nível só muda o nível, desativa e reativa quem está abaixo dele. O Administrador muda todos.
-- 3. O backup é só de Administrativo para cima.
-- 4. As publicações do Diário do Estado só são gravadas pela função do servidor.
-- 5. Administrador que ligou a verificação em duas etapas só entra de verdade depois do código do celular.

-- ---------------------------------------------------------------- verificação em duas etapas
-- Sem o celular ligado à conta, nada muda. Celular perdido: Supabase, Authentication, Users, a conta, "Remove MFA factors".
create or replace function public.segunda_etapa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke all on function public.segunda_etapa_ok() from public, anon;
grant execute on function public.segunda_etapa_ok() to authenticated;

-- ---------------------------------------------------------------- quem é quem: a mesma função do modo-administrador.sql, mais a senha por criar e a segunda etapa
create or replace function public.meu_nivel() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when nivel = 'administrador' and not public.segunda_etapa_ok() then 'pendente'
      when nivel <> 'pendente' and public.em_modo() then 'administrador' else nivel end
    from public.perfis where id = auth.uid() and ativo and not trocar_senha), 'pendente')
$$;

-- As regras destas tabelas só olhavam se o registro era da pessoa: agora também se a conta está liberada.
do $$ declare t text; begin
  foreach t in array array['agendamentos', 'doe_alertas', 'informe_reacoes', 'mensagens', 'mensagem_leituras', 'sobreaviso'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('drop policy if exists "só conta liberada" on public.%I', t);
    execute format('create policy "só conta liberada" on public.%I as restrictive for all to authenticated using ((select public.liberado())) with check ((select public.liberado()))', t);
  end loop;
  -- O que é só da própria pessoa: vale a segunda etapa, para quem a ligou.
  foreach t in array array['recibos', 'preferencias', 'dados_pessoais', 'rh_documentos'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('drop policy if exists "segunda etapa" on public.%I', t);
    execute format('create policy "segunda etapa" on public.%I as restrictive for all to authenticated using ((select public.segunda_etapa_ok())) with check ((select public.segunda_etapa_ok()))', t);
  end loop;
end $$;
drop policy if exists "recibos: segunda etapa" on storage.objects;
create policy "recibos: segunda etapa" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'recibos' or (select public.segunda_etapa_ok())) with check (bucket_id <> 'recibos' or (select public.segunda_etapa_ok()));

-- ---------------------------------------------------------------- troca de senha
-- Ninguém liga nem desliga o aviso pelo app; quem decide é a senha gravada.
create or replace function public.guarda_trocar_senha() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then new.trocar_senha := old.trocar_senha; end if;
  return new;
end $$;
-- Senha nova gravada no login: a exigência cai, menos quando a senha é a padrão ou o próprio usuário.
create or replace function public.senha_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; facil boolean;
begin
  select usuario into u from public.perfis where id = new.id;
  if not found then return null; end if;
  facil := extensions.crypt('12345678', new.encrypted_password) = new.encrypted_password
    or (coalesce(u, '') <> '' and extensions.crypt(u, new.encrypted_password) = new.encrypted_password);
  update public.perfis set trocar_senha = facil where id = new.id and trocar_senha is distinct from facil;
  return null;
end $$;
revoke all on function public.senha_mudou(), public.guarda_trocar_senha() from public, anon, authenticated;
drop trigger if exists senha_mudou on auth.users;
create trigger senha_mudou after update of encrypted_password on auth.users for each row
  when (new.encrypted_password is distinct from old.encrypted_password and coalesce(new.encrypted_password, '') <> '') execute function public.senha_mudou();

-- ---------------------------------------------------------------- cada nível cuida de quem está abaixo
create or replace function public.ordem_nivel(n text) returns int
language sql immutable set search_path = '' as $$
  select case n when 'administrador' then 4 when 'coordenacao' then 3 when 'administrativo' then 2 when 'fiscal' then 1 else 0 end
$$;
create or replace function public.guarda_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu text := public.meu_nivel(); ve_tudo boolean := eu in ('administrativo', 'coordenacao', 'administrador');
  pode boolean := eu = 'administrador' or (ve_tudo and public.ordem_nivel(old.nivel) < public.ordem_nivel(eu) and public.ordem_nivel(new.nivel) < public.ordem_nivel(eu));
begin
  if auth.uid() is null then return new; end if; -- SQL Editor / servidor
  new.email := old.email;
  if new.id <> auth.uid() and not ve_tudo then raise exception 'Sem permissão para mudar outro usuário.'; end if;
  if new.nivel is distinct from old.nivel then
    if new.id = auth.uid() then raise exception 'Você não pode mudar o próprio nível.'; end if;
    if not pode then raise exception 'Você só muda o nível de quem está abaixo do seu, e para um nível também abaixo do seu.'; end if;
  end if;
  if new.ativo is distinct from old.ativo then
    if new.id = auth.uid() then raise exception 'Você não pode desativar a própria conta.'; end if;
    if not pode then raise exception 'Você só desativa ou reativa quem está abaixo do seu nível.'; end if;
  end if;
  if new.equipe_id is distinct from old.equipe_id and not ve_tudo then
    raise exception 'Só Administrativo, Coordenação e Administrador colocam pessoas em equipes.';
  end if;
  if new.aniversario is distinct from old.aniversario and not ve_tudo then
    raise exception 'Só Administrativo, Coordenação e Administrador marcam o aviso de aniversário.';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- backup só de Administrativo para cima
-- O backup leva os dados de todas as equipes. Quem vira Fiscal perde a marca sozinho.
create or replace function public.guarda_perfil_backup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (new.backup is distinct from old.backup or new.backup_pasta is distinct from old.backup_pasta) and not public.pode_moderar() then
    raise exception 'Só a Coordenação e o Administrador marcam o backup e escolhem a pasta.';
  end if;
  if new.backup and new.nivel in ('fiscal', 'pendente') then
    if old.backup then new.backup := false;
    else raise exception 'O backup leva os dados de todas as equipes: só Administrativo, Coordenação e Administrador podem fazer.'; end if;
  end if;
  return new;
end $$;
drop trigger if exists guarda_perfil_backup on public.perfis;
create trigger guarda_perfil_backup before update of backup, backup_pasta, nivel on public.perfis for each row execute function public.guarda_perfil_backup();
update public.perfis set backup = false where backup and nivel in ('fiscal', 'pendente');
delete from public.backup_chaves c using public.perfis p where p.id = c.perfil_id and p.nivel in ('fiscal', 'pendente');

-- ---------------------------------------------------------------- Diário do Estado: só o servidor grava
drop policy if exists "doe: guardar" on public.doe_publicacoes;
drop policy if exists "doe: completar" on public.doe_publicacoes;
drop policy if exists "edicoes: guardar" on public.doe_edicoes;
drop policy if exists "edicoes: completar" on public.doe_edicoes;
revoke insert, update on public.doe_publicacoes, public.doe_edicoes from authenticated;
