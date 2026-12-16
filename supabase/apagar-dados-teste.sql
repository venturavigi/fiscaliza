-- Apaga as contas de TESTE criadas pelo dados-teste.sql e o que elas criaram (agenda, retornos, informes, post-its).
-- Rodar no SQL Editor quando não precisar mais delas.
do $$
declare ids uuid[];
begin
  select array_agg(id) into ids from auth.users where raw_app_meta_data ->> 'teste' = 'sim';
  if ids is null then return; end if;
  delete from public.agendamentos where criado_por = any (ids);
  delete from public.retornos where criado_por = any (ids);
  delete from public.informes where criado_por = any (ids);
  delete from public.postits where criado_por = any (ids);
  delete from auth.users where id = any (ids);
end $$;
