-- Post-it da equipe: quem criou também pode apagar (antes, só a Coordenação e o Administrador).
-- Rodar depois do ruas-postits.sql, e de novo sempre que rodar ele. Pode rodar de novo sem problema.
drop policy if exists "postits: apagar" on public.postits;
create policy "postits: apagar" on public.postits for delete to authenticated
  using (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid()))
    or (equipe_id is not null and public.sou_da_equipe(equipe_id) and (criado_por = (select auth.uid()) or public.pode_moderar()))));
