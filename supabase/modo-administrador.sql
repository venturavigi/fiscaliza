-- Modo administrador numa conta comum (rodar por último, depois do transparencia-diagnostico.sql e do diarios-guardar-usados.sql; pode rodar de novo.
-- Se rodar de novo o vigilancia.sql, o aniversarios.sql, o arquivos-limite.sql, o mensagens-conversa-informes.sql, o restaurar-exclusao.sql,
-- o manutencao.sql ou o uso-recursos.sql, rode este depois).
-- 1. modo_acesso: quem pode abrir o app como Administrador, com um código próprio. O nível no perfil não muda, e só o Administrador vê a lista.
-- 2. modo_sessoes: o modo ligado agora, só no navegador em que o código foi digitado; cai após 35 minutos sem uso (o app desliga aos 30).
-- 3. meu_nivel() devolve 'administrador' enquanto o modo está ligado: todas as regras do banco seguem daí.
-- 4. Reset de senha desliga o acesso, sem avisar quem resetou; só o Administrador liga de novo.
-- 5. O nome, o e-mail e o nível do Administrador deixam de ir para o navegador dos outros.

create table if not exists public.modo_acesso (
  perfil_id uuid primary key references public.perfis (id) on delete cascade,
  codigo text not null,                    -- só o resumo (bcrypt)
  ligado boolean not null default true,
  desligado_em timestamptz,                -- quando a senha foi resetada
  erros int not null default 0,
  espera_ate timestamptz,                  -- 5 códigos errados: 15 minutos
  criado_em timestamptz not null default now()
);
create table if not exists public.modo_sessoes (
  sessao text primary key,
  perfil_id uuid not null references public.modo_acesso (perfil_id) on delete cascade,
  inicio timestamptz not null default now(),
  visto_em timestamptz not null default now()
);
create index if not exists modo_sessoes_perfil_idx on public.modo_sessoes (perfil_id);
alter table public.modo_acesso enable row level security;
alter table public.modo_sessoes enable row level security;
revoke all on public.modo_acesso, public.modo_sessoes from anon, authenticated;

-- A sessão do login (cada aparelho tem a sua), tirada do token conferido pelo Supabase.
create or replace function public.minha_sessao() returns text
language sql stable set search_path = '' as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id', '')
$$;
create or replace function public.em_modo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modo_sessoes s join public.modo_acesso a on a.perfil_id = s.perfil_id
    where s.sessao = public.minha_sessao() and s.perfil_id = auth.uid() and a.ligado and s.visto_em > now() - interval '35 minutes')
$$;
create or replace function public.meu_nivel() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when nivel <> 'pendente' and public.em_modo() then 'administrador' else nivel end
    from public.perfis where id = auth.uid() and ativo), 'pendente')
$$;

-- ---------------------------------------------------------------- histórico: o que foi feito no modo fica marcado
alter table public.atividades add column if not exists modo boolean not null default false;
alter table public.atividades alter column modo set default public.em_modo();
alter table public.atividades drop constraint if exists atividades_acao_check;
alter table public.atividades add constraint atividades_acao_check check (acao in ('criou', 'mudou', 'apagou', 'restaurou', 'entrou', 'saiu', 'errou'));

create or replace function public.modo_anotar(quem uuid, o_que text, detalhe text, momento timestamptz default now()) returns void
language sql security definer set search_path = '' as $$
  insert into public.atividades (usuario_id, usuario_nome, tabela, acao, registro_id, resumo, quando, modo)
  values (quem, coalesce((select coalesce(nullif(p.nome, ''), p.email) from public.perfis p where p.id = quem), ''), 'modo_acesso', o_que, quem::text, detalhe, momento,
          o_que in ('entrou', 'saiu'))
$$;

-- ---------------------------------------------------------------- usado pela própria pessoa
-- Se a conta pode usar o modo e se ele está ligado aqui. Fecha (e anota) o que passou do tempo.
create or replace function public.meu_modo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if not exists (select 1 from public.modo_acesso a join public.perfis p on p.id = a.perfil_id where a.perfil_id = auth.uid() and a.ligado and p.ativo and p.nivel not in ('pendente', 'administrador')) then
    return jsonb_build_object('pode', false, 'ativo', false);
  end if;
  for s in delete from public.modo_sessoes where perfil_id = auth.uid() and visto_em <= now() - interval '35 minutes' returning visto_em loop
    perform public.modo_anotar(auth.uid(), 'saiu', 'Desligado sozinho, sem uso', s.visto_em);
  end loop;
  return jsonb_build_object('pode', true, 'ativo', public.em_modo());
end $$;

create or replace function public.modo_ligar(p_codigo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.modo_acesso; s text := public.minha_sessao();
begin
  if s is null or not (public.meu_modo() ->> 'pode')::boolean then return jsonb_build_object('ok', false, 'motivo', 'Não disponível.'); end if;
  select * into a from public.modo_acesso where perfil_id = auth.uid() for update;
  if a.espera_ate > now() then return jsonb_build_object('ok', false, 'motivo', 'Muitos códigos errados. Espere 15 minutos.'); end if;
  if a.codigo <> extensions.crypt(coalesce(p_codigo, ''), a.codigo) then
    update public.modo_acesso set erros = case when erros >= 4 then 0 else erros + 1 end,
      espera_ate = case when erros >= 4 then now() + interval '15 minutes' end where perfil_id = a.perfil_id;
    perform public.modo_anotar(a.perfil_id, 'errou', 'Código errado');
    return jsonb_build_object('ok', false, 'motivo', 'Código errado.');
  end if;
  update public.modo_acesso set erros = 0, espera_ate = null where perfil_id = a.perfil_id;
  insert into public.modo_sessoes (sessao, perfil_id) values (s, a.perfil_id)
    on conflict (sessao) do update set perfil_id = excluded.perfil_id, inicio = now(), visto_em = now();
  perform public.modo_anotar(a.perfil_id, 'entrou', 'Ligado');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.modo_renovar() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.em_modo() then return false; end if;
  update public.modo_sessoes set visto_em = now() where sessao = public.minha_sessao() and perfil_id = auth.uid();
  return true;
end $$;

create or replace function public.modo_desligar(p_sozinho boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.modo_sessoes where sessao = public.minha_sessao() and perfil_id = auth.uid();
  if found then perform public.modo_anotar(auth.uid(), 'saiu', case when p_sozinho then 'Desligado sozinho, sem uso' else 'Desligado' end); end if;
end $$;

-- ---------------------------------------------------------------- usado pelo Administrador, em Configurações
create or replace function public.modo_lista() returns table (perfil_id uuid, ligado boolean, desligado_em timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.perfil_id, a.ligado, a.desligado_em from public.modo_acesso a where public.meu_nivel() = 'administrador'
$$;
create or replace function public.modo_marcar(quem uuid, p_codigo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Sem permissão para isso.'; end if;
  if length(coalesce(p_codigo, '')) not between 6 and 60 then raise exception 'O código precisa ter pelo menos 6 caracteres.'; end if;
  if not exists (select 1 from public.perfis p where p.id = quem and p.ativo and p.nivel not in ('pendente', 'administrador')) then
    raise exception 'Escolha uma conta ativa que não seja de Administrador.';
  end if;
  insert into public.modo_acesso (perfil_id, codigo) values (quem, extensions.crypt(p_codigo, extensions.gen_salt('bf', 10)))
    on conflict (perfil_id) do update set codigo = excluded.codigo, ligado = true, desligado_em = null, erros = 0, espera_ate = null;
  delete from public.modo_sessoes where perfil_id = quem and sessao is distinct from public.minha_sessao();
  perform public.modo_anotar(quem, 'mudou', 'Acesso liberado');
end $$;
create or replace function public.modo_tirar(quem uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Sem permissão para isso.'; end if;
  delete from public.modo_acesso where perfil_id = quem;
  if found then perform public.modo_anotar(quem, 'mudou', 'Acesso tirado'); end if;
end $$;

-- Senha resetada por alguém: o acesso desliga na hora.
create or replace function public.modo_senha_resetada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.modo_acesso set ligado = false, desligado_em = now() where perfil_id = new.id and ligado;
  if found then
    delete from public.modo_sessoes where perfil_id = new.id;
    perform public.modo_anotar(new.id, 'mudou', 'Acesso desligado: a senha da conta foi resetada');
  end if;
  return null;
end $$;
drop trigger if exists modo_senha_resetada on public.perfis;
create trigger modo_senha_resetada after update of trocar_senha on public.perfis for each row when (new.trocar_senha) execute function public.modo_senha_resetada();

-- ---------------------------------------------------------------- conferências que liam o nível direto do perfil
do $$
declare f record; d text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('guarda_ajustes', 'saude_do_app', 'uso_do_app') loop
    execute replace(pg_get_functiondef(f.oid),
      'not exists (select 1 from public.perfis p where p.id = auth.uid() and p.ativo and p.nivel = ''administrador'')', 'public.meu_nivel() <> ''administrador''');
  end loop;
  -- O armazenamento grava o tamanho do arquivo sem o login: vale o modo ligado em qualquer aparelho da pessoa.
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'conferir_tamanho_arquivo';
  if d is not null and d not like '%modo_sessoes%' then
    execute replace(d, 'p.nivel = ''administrador'' and p.ativo',
      'p.ativo and (p.nivel = ''administrador'' or exists (select 1 from public.modo_sessoes s where s.perfil_id = p.id and s.visto_em > now() - interval ''35 minutes''))');
  end if;
end $$;

-- ---------------------------------------------------------------- o que os outros recebem
-- O Administrador só aparece na lista para ele mesmo e para outro Administrador; o app mostra "Bot".
drop policy if exists "perfis: ver" on public.perfis;
create policy "perfis: ver" on public.perfis for select to authenticated
  using (id = (select auth.uid()) or (public.liberado() and (nivel <> 'administrador' or public.meu_nivel() = 'administrador')));

do $$ begin
  if to_regprocedure('public.aniversarios()') is not null then
    execute $f$ create or replace function public.aniversarios() returns table (id uuid, tem_data boolean, dia_mes text)
    language sql stable security definer set search_path = '' as $q$
      select p.id, public.aniversario_mmdd(d.dados) is not null, case when p.aniversario then public.aniversario_mmdd(d.dados) end
      from public.perfis p left join public.dados_pessoais d on d.id = p.id
      where public.ve_tudo() and (p.nivel <> 'administrador' or public.meu_nivel() = 'administrador')
    $q$ $f$;
  end if;
end $$;

-- Carimbo: igual ao de antes, mas no modo as telas que o Fiscal não muda ficam sem o autor (só o histórico guarda quem foi).
create or replace function public.carimbo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sem_autor boolean;
begin
  if current_setting('app.recalculo', true) = '1' then return new; end if;
  sem_autor := tg_table_name in ('perfis', 'configuracoes', 'equipes', 'sobreaviso', 'feriados_excecoes', 'rh_modelos') and public.em_modo();
  if tg_op = 'INSERT' then
    if tg_table_name <> 'perfis' then new.criado_por := case when sem_autor then null else coalesce(auth.uid(), new.criado_por) end; end if;
    new.criado_em := now();
  else
    if tg_table_name <> 'perfis' then new.criado_por := old.criado_por; end if;
    new.criado_em := old.criado_em;
  end if;
  if not sem_autor then new.atualizado_por := coalesce(auth.uid(), new.atualizado_por);
  elsif tg_op = 'INSERT' then new.atualizado_por := null;
  else new.atualizado_por := old.atualizado_por; end if;
  new.atualizado_em := now();
  return new;
end $$;

create or replace function public.modo_sem_autor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.em_modo() then
    if tg_table_name = 'informes_ocultos' then new.ocultado_por := null; else new.criado_por := null; end if;
  end if;
  return new;
end $$;
do $$ begin
  if to_regclass('public.empresas_base') is not null then
    drop trigger if exists modo_sem_autor on public.empresas_base;
    create trigger modo_sem_autor before insert or update on public.empresas_base for each row execute function public.modo_sem_autor();
  end if;
  if to_regclass('public.informes_ocultos') is not null then
    drop trigger if exists modo_sem_autor on public.informes_ocultos;
    create trigger modo_sem_autor before insert or update on public.informes_ocultos for each row execute function public.modo_sem_autor();
    drop policy if exists "ocultos: apagar alerta" on public.informes_ocultos;
    create policy "ocultos: apagar alerta" on public.informes_ocultos for insert to authenticated
      with check (public.liberado() and public.pode_moderar() and chave like 'inmet:%' and (ocultado_por = (select auth.uid()) or (ocultado_por is null and public.em_modo())));
  end if;
end $$;

revoke all on function public.minha_sessao(), public.em_modo(), public.meu_modo(), public.modo_ligar(text), public.modo_renovar(), public.modo_desligar(boolean),
  public.modo_lista(), public.modo_marcar(uuid, text), public.modo_tirar(uuid), public.modo_anotar(uuid, text, text, timestamptz), public.modo_senha_resetada(), public.modo_sem_autor() from public, anon, authenticated;
grant execute on function public.minha_sessao(), public.em_modo(), public.meu_modo(), public.modo_ligar(text), public.modo_renovar(), public.modo_desligar(boolean),
  public.modo_lista(), public.modo_marcar(uuid, text), public.modo_tirar(uuid) to authenticated;
