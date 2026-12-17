-- Criação de contas pelo app: o Supabase grava a conta antes de marcar "criado_pelo_app", por isso o cadastro fechado
-- recusava toda conta nova ("Database error creating new user"). Agora a função do servidor avisa antes qual e-mail vai criar
-- (tabela contas_liberadas, que só o servidor grava) e o banco aceita esse e-mail por 10 minutos, uma vez só.
-- Rodar no SQL Editor depois do ruas-postits.sql. Pode rodar de novo sem problema.

create table if not exists public.contas_liberadas (
  email text primary key check (char_length(email) <= 200),
  criado_em timestamptz not null default now()
);
alter table public.contas_liberadas enable row level security; -- sem regras: só a chave do servidor lê e grava
revoke all on public.contas_liberadas from anon, authenticated;
grant select, insert, update, delete on public.contas_liberadas to service_role; -- a função do servidor grava aqui

create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  primeira boolean := not exists (select 1 from public.perfis where nivel = 'administrador');
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  liberada boolean;
begin
  delete from public.contas_liberadas where criado_em < now() - interval '10 minutes';
  delete from public.contas_liberadas where email = lower(coalesce(new.email, ''));
  liberada := found;
  if not primeira and not liberada and coalesce(new.raw_app_meta_data ->> 'criado_pelo_app', '') <> 'sim' then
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
