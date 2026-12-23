-- A aba Transparência é só do Administrador, também no banco: ela guarda os nomes dos servidores, como o portal publica.
-- Rodar depois do diario-dados.sql; pode rodar de novo. Os arquivos transparencia.sql, transparencia-consultas.sql e diario-dados.sql já trazem a mesma regra para um banco novo.
do $$
declare t text; f record;
begin
  foreach t in array array['transp_envios', 'transp_itens', 'transp_tabelas', 'transp_tabela_partes'] loop
    execute format('drop policy if exists %I on public.%I', t || ': ver', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.meu_nivel() = ''administrador''))', t || ': ver', t);
  end loop;
  -- As funções que leem por conta própria: a mesma função, trocando quem pode.
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('transp_uso', 'transp_diario', 'transp_precos', 'transp_saude_novidades') and p.prosrc like '%public.liberado()%' loop
    execute replace(pg_get_functiondef(f.oid), 'public.liberado()', 'public.meu_nivel() = ''administrador''');
  end loop;
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'transp_contratos' and p.prosrc not like '%meu_nivel()%' loop
    execute replace(pg_get_functiondef(f.oid), 'where p.categoria in', 'where public.meu_nivel() = ''administrador'' and p.categoria in');
  end loop;
end $$;
