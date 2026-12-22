-- Regras do uso-recursos.sql. Roda depois do regras-diarios.sql, no mesmo banco.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
truncate uso_acessos, uso_dias;
select public.coleta_chamar('dom_coletar');
set role authenticated;
select teste.como('00000000-0000-0000-0000-0000000000f1');
select registrar_uso(true, 3); select registrar_uso(true, 0); select registrar_uso(false, 2);
select teste.falha($$select uso_do_app()$$, 'uso do app só para o Administrador');
select teste.falha($$select * from uso_acessos$$, 'ninguém lê os acessos direto');
select teste.falha($$insert into uso_dias (dia) values ('2020-01-01')$$, 'ninguém grava os números direto');
reset role;
select teste.igual((select vezes from uso_acessos), 2, 'duas aberturas da mesma pessoa');
select teste.igual((select funcao from uso_dias), 6, 'chamadas do app e das tarefas do banco');
select teste.igual((select banco > 0 from uso_dias), true, 'mede o banco mesmo quando a tarefa criou o dia');
select id as adm from perfis where nivel = 'administrador' and ativo limit 1 \gset
set role authenticated;
select teste.como(:'adm');
select registrar_uso(true, 0);
select teste.igual((select (uso_do_app() ->> 'pessoas30')::int), 2, 'duas pessoas em 30 dias');
select teste.igual((select (uso_do_app() -> 'acessos' -> 0 ->> 'vezes')::int), 3, 'três aberturas no dia');
select teste.igual((select (uso_do_app() ->> 'funcao')::int), 6, 'chamadas do mês');
select teste.igual((select (uso_do_app() -> 'tabelas' ->> 'retornos')::bigint > 0), true, 'tamanho das tabelas');
reset role;
select 'regras do uso ok';
