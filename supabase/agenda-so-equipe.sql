-- Fiscal só inclui ou muda agendamento da própria equipe (sem marcar outras equipes junto).
-- Administrativo, Coordenação e Administrador continuam gravando para qualquer equipe.
-- Rodar depois do busca-arquivos.sql. Pode rodar de novo sem problema.
create or replace function public.grava_equipes(es uuid[]) returns boolean
language sql stable set search_path = '' as $$
  select public.liberado() and cardinality(coalesce(es, '{}')) > 0
    and (public.ve_tudo() or (public.minha_equipe() is not null and coalesce(es, '{}') <@ array[public.minha_equipe()]))
$$;
grant execute on function public.grava_equipes(uuid[]) to authenticated, service_role;
drop policy if exists "agenda: criar" on public.agendamentos;
drop policy if exists "agenda: mudar" on public.agendamentos;
drop policy if exists "agenda: apagar" on public.agendamentos;
create policy "agenda: criar" on public.agendamentos for insert to authenticated with check (public.grava_equipes(equipes));
create policy "agenda: mudar" on public.agendamentos for update to authenticated using (public.grava_equipes(equipes)) with check (public.grava_equipes(equipes));
create policy "agenda: apagar" on public.agendamentos for delete to authenticated using (public.grava_equipes(equipes));
