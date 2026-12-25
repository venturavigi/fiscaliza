-- Regras do diarios-guardar-usados.sql: a limpeza não leva o que a Transparência usa.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
set role postgres;
delete from dom_publicacoes; delete from dom_dias; delete from doe_alertas;
insert into dom_publicacoes (id, titulo, categoria, entidade, data, resumo, texto)
  select g, c.titulo, c.categoria, c.entidade, teste.hoje() - 400, 'resumo', 'palavra comum' from (values
    (1, 'Portaria com dados', 'Portarias', 'Prefeitura Municipal de Indaial'), (2, 'Portaria lida, sem nada', 'Portarias', 'Prefeitura Municipal de Indaial'),
    (3, 'Contrato', 'Contratos', 'Prefeitura Municipal de Indaial'), (4, 'Contrato da Câmara', 'Contratos', 'Câmara de Vereadores de Indaial'),
    (5, 'Decreto na fila', 'Decretos', 'Prefeitura Municipal de Indaial'), (6, 'Decreto que falhou uma vez', 'Decretos', 'Prefeitura Municipal de Indaial'),
    (7, 'Decreto que falhou três vezes', 'Decretos', 'Prefeitura Municipal de Indaial'), (8, 'Lei', 'Leis', 'Prefeitura Municipal de Indaial')) c(g, titulo, categoria, entidade);
insert into dom_publicacoes (id, titulo, categoria, entidade, data, resumo, texto) values (9, 'Lei nova', 'Leis', 'Prefeitura Municipal de Indaial', teste.hoje() - 365, 'resumo', 'palavra comum');
insert into dom_dados (id, v, dados, falhou, tentativas) values (1, 1, '{"t":"pessoal","ato":"entrada"}', false, 0), (2, 1, null, false, 0), (6, 1, null, true, 1), (7, 1, null, true, 3);
insert into dom_dias (data) values (teste.hoje() - 400), (teste.hoje());
select teste.igual(limpar_diarios(), 4, 'saem só as quatro que ninguém usa');
select teste.igual((select array_agg(id order by id) from dom_publicacoes), '{1,3,5,6,9}'::bigint[], 'ficam as usadas, as da fila e as do último ano');
select teste.igual((select count(*) from dom_dados where dados is not null), 1::bigint, 'e o que foi tirado delas');
set role authenticated;
select teste.falha('select dom_usada(1, ''Leis'', ''x'')', 'conta usando a função da limpeza');
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into doe_alertas (termo) values ('palavra comum');
select teste.igual((select array_agg(id) from listar_dom('palavra comum')), '{9}'::bigint[], 'a aba Diário mostra só o último ano');
select teste.igual((select count(*) from listar_dom('palavra comum', tudo => true)), 5::bigint, 'a Transparência acha as antigas');
select teste.igual((select sum(total) from dom_tipos()), 1::numeric, 'os tipos contam só o último ano');
select teste.igual((select dom_resumo() -> 'alertas' ->> 'palavra comum'), '1', 'os alertas também');
delete from doe_alertas;
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual(jsonb_array_length(transp_contratos()), 1, 'contrato antigo continua na Transparência');
select teste.igual((transp_diario() -> 'situacao' ->> 'desde')::date, teste.hoje() - 400, 'desde a publicação mais antiga usada');
reset role;
select 'regras dos Diários usados ok';
