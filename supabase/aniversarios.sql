-- Aviso de aniversário (rodar depois do coleta-agendada.sql). Pode rodar de novo sem problema.
-- Em Configurações, quem vê tudo marca "Aniversário" em cada pessoa (perfis.aniversario). No dia do aniversário
-- (dia e mês da data de nascimento que a pessoa preencheu no Meu perfil, em dados_pessoais), o banco posta um informe
-- para todos. É o único informe que o sistema posta sozinho. O ano de nascimento nunca aparece.

alter table public.perfis add column if not exists aniversario boolean not null default false;

-- Informes automáticos: tipo ('aniversario') e uma chave para não repetir o mesmo aviso no mesmo ano.
alter table public.informes add column if not exists automatico text;
alter table public.informes add column if not exists chave text;
create unique index if not exists informes_chave_idx on public.informes (chave) where chave is not null;

-- Só Administrativo, Coordenação e Administrador marcam ou desmarcam o aniversário (nem a própria pessoa).
create or replace function public.guarda_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu text := public.meu_nivel();
begin
  if auth.uid() is null then return new; end if; -- SQL Editor / servidor
  new.email := old.email;
  if new.id <> auth.uid() and eu not in ('administrativo', 'coordenacao', 'administrador') then
    raise exception 'Sem permissão para mudar outro usuário.';
  end if;
  if new.nivel is distinct from old.nivel then
    if new.id = auth.uid() then raise exception 'Você não pode mudar o próprio nível.'; end if;
    if eu not in ('administrativo', 'coordenacao', 'administrador') then raise exception 'Sem permissão para mudar níveis.'; end if;
    if (new.nivel = 'administrador' or old.nivel = 'administrador') and eu <> 'administrador' then
      raise exception 'Só o Administrador dá ou tira o nível de Administrador.';
    end if;
  end if;
  if (new.equipe_id is distinct from old.equipe_id or new.ativo is distinct from old.ativo)
     and eu not in ('administrativo', 'coordenacao', 'administrador') then
    raise exception 'Só Administrativo, Coordenação e Administrador colocam pessoas em equipes.';
  end if;
  if new.aniversario is distinct from old.aniversario and eu not in ('administrativo', 'coordenacao', 'administrador') then
    raise exception 'Só Administrativo, Coordenação e Administrador marcam o aviso de aniversário.';
  end if;
  if new.ativo is distinct from old.ativo and old.nivel = 'administrador' and eu <> 'administrador' then
    raise exception 'Só o Administrador desativa outro Administrador.';
  end if;
  if new.ativo = false and new.id = auth.uid() then raise exception 'Você não pode desativar a própria conta.'; end if;
  return new;
end $$;

-- Dia e mês do aniversário ('MM-DD') tirados da data de nascimento guardada como 'AAAA-MM-DD'.
create or replace function public.aniversario_mmdd(d jsonb) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(d ->> 'nascimento', '') ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
              then substr(d ->> 'nascimento', 6, 5) end
$$;

-- Para a tela de Configurações (só quem vê tudo): quem preencheu a data de nascimento e, para quem está com o
-- aviso marcado, o dia e o mês (que o informe vai mostrar a todos de qualquer jeito). O ano não sai daqui.
create or replace function public.aniversarios() returns table (id uuid, tem_data boolean, dia_mes text)
language sql stable security definer set search_path = '' as $$
  select p.id, public.aniversario_mmdd(d.dados) is not null,
         case when p.aniversario then public.aniversario_mmdd(d.dados) end
  from public.perfis p left join public.dados_pessoais d on d.id = p.id
  where public.ve_tudo()
$$;
revoke all on function public.aniversarios() from public, anon;
grant execute on function public.aniversarios() to authenticated;

-- Posta o informe de parabéns de quem faz aniversário hoje (horário de Brasília); com quem, só dessa pessoa.
-- Quem nasceu em 29/02 é lembrado em 28/02 nos anos que não são bissextos. A chave impede repetir no mesmo ano.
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
    where p.aniversario and p.ativo and p.nivel <> 'pendente' and (quem is null or p.id = quem)
      and (public.aniversario_mmdd(d.dados) = mmdd or (not bissexto and mmdd = '02-28' and public.aniversario_mmdd(d.dados) = '02-29'))
  loop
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

-- Para o agendamento e o SQL Editor (no app, só quem vê tudo).
create or replace function public.postar_aniversarios() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.ve_tudo() then return 0; end if;
  return public.aniversarios_postar(null);
end $$;
revoke all on function public.postar_aniversarios() from public, anon;
grant execute on function public.postar_aniversarios() to authenticated;

-- Na hora: ao marcar a caixa em Configurações ou ao preencher a data de nascimento no Meu perfil, se o aniversário é hoje.
create or replace function public.aniversario_na_hora() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.aniversarios_postar(new.id);
  return null;
end $$;
drop trigger if exists aniversario_na_hora on public.perfis;
create trigger aniversario_na_hora after update of aniversario on public.perfis
  for each row when (new.aniversario and not old.aniversario) execute function public.aniversario_na_hora();
drop trigger if exists aniversario_na_hora on public.dados_pessoais;
create trigger aniversario_na_hora after insert or update of dados on public.dados_pessoais
  for each row execute function public.aniversario_na_hora();

-- Roda logo depois da meia-noite e de novo às 7h (horário de Brasília = 3h05 e 10h UTC), caso o banco estivesse parado.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('aniversarios-madrugada', 'aniversarios-manha');
    perform cron.schedule('aniversarios-madrugada', '5 3 * * *', 'select public.postar_aniversarios();');
    perform cron.schedule('aniversarios-manha', '0 10 * * *', 'select public.postar_aniversarios();');
  end if;
end $$;
