-- Excluir uma conta: o que a pessoa criou para a equipe continua, só fica sem o autor.
-- Rodar depois do modo-administrador.sql (e de novo se rodar o vigilancia.sql ou o modo-administrador.sql).
-- Antes, a exclusão parava com "Database error deleting user": ao tirar o autor, o carimbo colocava de volta
-- a pessoa que já não existe, e o histórico tentava registrar em nome dela.

-- O banco está tirando desta linha uma pessoa cuja conta acabou de ser excluída?
create or replace function public.tirou_excluido(antes uuid, depois uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select antes is not null and depois is null and not exists (select 1 from public.perfis p where p.id = antes)
$$;
revoke all on function public.tirou_excluido(uuid, uuid) from public, anon, authenticated;

create or replace function public.carimbo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sem_autor boolean;
begin
  if current_setting('app.recalculo', true) = '1' then return new; end if;
  -- Conta excluída: só sai o autor; a data da última mudança continua a mesma.
  if tg_op = 'UPDATE' then
    if public.tirou_excluido(old.atualizado_por, new.atualizado_por) then return new; end if;
    if tg_table_name <> 'perfis' then
      if public.tirou_excluido(old.criado_por, new.criado_por) then return new; end if;
    end if;
    if tg_table_name = 'retornos' then
      if public.tirou_excluido(old.fiscal_id, new.fiscal_id) then return new; end if;
    end if;
  end if;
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

create or replace function public.registrar_atividade() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  quem uuid := coalesce(auth.uid(), (r ->> 'atualizado_por')::uuid);
  nome text;
  resumo text;
  v jsonb;
begin
  if tg_table_name = 'norma_dispositivos' or current_setting('app.recalculo', true) = '1' then return null; end if;
  -- Conta excluída: tirar o autor das linhas e apagar os post-its dela não é uma mudança feita por alguém.
  if tg_op = 'UPDATE' then
    v := to_jsonb(old);
    if public.tirou_excluido((v ->> 'criado_por')::uuid, (r ->> 'criado_por')::uuid)
       or public.tirou_excluido((v ->> 'atualizado_por')::uuid, (r ->> 'atualizado_por')::uuid)
       or public.tirou_excluido((v ->> 'fiscal_id')::uuid, (r ->> 'fiscal_id')::uuid) then return null; end if;
  elsif tg_op = 'DELETE' and public.tirou_excluido((r ->> 'criado_por')::uuid, null) then return null;
  end if;
  select coalesce(nullif(p.nome, ''), p.email) into nome from public.perfis p where p.id = quem;
  if tg_table_name = 'configuracoes' then resumo := (r ->> 'chave') || ' = ' || (r ->> 'valor'); end if;
  resumo := coalesce(resumo, left(coalesce(r ->> 'titulo', r ->> 'estabelecimento', r ->> 'nome',
                          nullif(btrim(coalesce(r ->> 'tipo', '') || ' ' || coalesce(r ->> 'numero', '')), ''), r ->> 'texto', ''), 140));
  if tg_table_name = 'perfis' and tg_op = 'UPDATE' then
    resumo := coalesce(r ->> 'nome', '') || ': nível ' || (r ->> 'nivel') || ', equipe ' ||
              coalesce((select e.nome from public.equipes e where e.id = (r ->> 'equipe_id')::uuid), 'nenhuma') ||
              case when (r ->> 'ativo')::boolean then '' else ', desativado' end;
  end if;
  insert into public.atividades (usuario_id, usuario_nome, tabela, acao, registro_id, resumo)
  values (quem, coalesce(nome, case when quem is null then 'Coleta automática' else '' end), tg_table_name,
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'mudou' else 'apagou' end, r ->> 'id', resumo);
  return null;
end $$;
