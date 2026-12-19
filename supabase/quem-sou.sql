-- Para a função backup: quem é o dono do token (o banco confere a assinatura).
create or replace function public.quem_sou() returns uuid language sql stable set search_path = '' as $$ select auth.uid() $$;
revoke all on function public.quem_sou() from public, anon;
grant execute on function public.quem_sou() to authenticated;
