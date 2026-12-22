-- Regras do diarios-um-ano.sql. Roda depois do regras.sql, no mesmo banco (as contas e funções de teste vêm de lá).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
grant usage on schema teste to authenticated, service_role; grant execute on all functions in schema teste to authenticated, service_role;
delete from dom_publicacoes; delete from doe_publicacoes; delete from doe_edicoes; delete from dom_dias; delete from doe_alertas;
create or replace function teste.hoje() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
grant execute on function teste.hoje() to authenticated, service_role;

-- 9 mil publicações, 20 por dia, por 450 dias: 366 dias ficam (hoje e os 365 de trás) e o resto sai.
insert into dom_publicacoes (id, titulo, categoria, entidade, data, resumo, texto, termos)
  select g, 'PORTARIA ' || g, case when g % 4 = 0 then 'Decretos' else 'Portarias' end,
    case g % 20 when 0 then 'INDAPREV - Instituto' when 1 then 'Indaial' when 2 then 'Câmara de Vereadores de Indaial' else 'Prefeitura Municipal de Indaial' end,
    teste.hoje() - ((9000 - g) / 20), 'resumo', case when g = 9000 then '' when g % 1000 = 7 then 'Alvará  Sanitário nº 12/2026. ' else 'nomeia servidor ' end || case when g = 9000 then '' else repeat('texto do ato número ' || g || ' ', 150) end,
    case when g % 1000 = 7 then '{alvará}'::text[] else '{}' end
  from generate_series(1, 9000) g;
insert into dom_dias (data) select teste.hoje() - g from generate_series(0, 449) g;
insert into doe_publicacoes (id, edicao, data, resumo, termos) select g, g::text, teste.hoje() - (400 - g), 'convênio ' || g, '{Indaial}' from generate_series(1, 400) g;
insert into doe_edicoes (cd_jornal, numero, data, pdf_url) values (1, '1', teste.hoje() - 366, 'https://portal.doe.sea.sc.gov.br/repositorio/x.pdf'), (2, '2', teste.hoje() - 365, 'https://portal.doe.sea.sc.gov.br/repositorio/y.pdf');
analyze dom_publicacoes;

set role authenticated;
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.falha('select limpar_diarios()', 'conta apagando os Diários');
select teste.falha('select limpar_doe(7)', 'conta usando a limpeza antiga');
select teste.falha('select diarios_historico()', 'conta chamando a busca dos meses passados');
set role service_role;
select teste.igual(limpar_doe(30), (450 - 366) * 20 + 34, 'a limpeza antiga também respeita 1 ano');
select teste.igual(limpar_diarios(), 0, 'nada mais a apagar');
set role postgres;
select teste.igual((select min(data) from dom_publicacoes), teste.hoje() - 365, 'fica 1 ano dos Municípios');
select teste.igual((select count(*) from dom_dias), 366::bigint, 'e os dias conferidos do mesmo ano');
select teste.igual((select min(data) from doe_publicacoes), teste.hoje() - 365, 'fica 1 ano do Estado');
select teste.igual((select count(*) from doe_edicoes), 1::bigint, 'e as edições do mesmo ano');

set role authenticated;
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into doe_alertas (termo) values ('alvará');
-- Partes: a segunda começa logo depois da primeira, sem repetir nem pular, mesmo no meio de um dia.
create temp table parte1 as select * from listar_dom(limite => 50);
create temp table parte2 as select l.* from (select data, id from parte1 order by data, id limit 1) f, lateral listar_dom(depois_data => f.data, depois_id => f.id, limite => 100) l;
select teste.igual((select array_agg(id order by id desc) from (select id from parte1 union all select id from parte2) x), (select array_agg(g::bigint order by g desc) from generate_series(8851, 9000) g), 'as partes se completam');
select teste.igual((select inicio from parte1 where id = 9000), 'resumo', 'sem texto lido, vai o resumo');
select teste.igual((select max(char_length(inicio)) from parte1), 700, 'só o começo do texto');
select teste.igual((select count(*) from listar_dom(limite => 5000)), 201::bigint, 'uma parte tem limite');
-- A busca acha no ano inteiro, com os filtros.
select teste.igual((select count(*) from listar_dom('alvara')), 7::bigint, 'busca sem acento no ano inteiro');
select teste.igual((select count(*) from listar_dom('ALVARÁ sanitário nº 12/2026')), 7::bigint, 'a frase digitada');
select teste.igual((select count(*) from listar_dom('sanitário alvará')), 0::bigint, 'na mesma ordem');
select teste.igual((select count(*) from listar_dom('alvarás')), 0::bigint, 'sem variação da palavra');
select teste.igual((select count(*) from listar_dom('alvar')), 0::bigint, 'só palavra inteira');
select teste.igual((select count(*) from listar_dom('%')), 0::bigint, 'só pontuação não acha nada');
select teste.igual((select count(*) from listar_dom('alvara', categorias => '{Decretos}')), 0::bigint, 'com o tipo');
select teste.igual((select count(*) from listar_dom(quem => 'INDAPREV', limite => 5) where entidade = 'INDAPREV - Instituto'), 5::bigint, 'INDAPREV pelo nome curto');
select teste.igual((select count(*) from listar_dom(quem => 'Convênio de Trânsito', limite => 5) where entidade = 'Indaial'), 5::bigint, 'Convênio de Trânsito');
select teste.igual((select count(*) from listar_dom(quem => 'Câmara de Vereadores de Indaial', limite => 5) where entidade like 'Câmara%'), 5::bigint, 'Câmara');
select teste.igual((select count(*) from listar_dom(quem => ''' or true --')), 0::bigint, 'texto estranho no filtro não vira comando');
select teste.igual((dom_resumo() -> 'alertas' ->> 'alvará')::int, 7, 'conta o alerta da pessoa');
select teste.igual((select count(*) from listar_doe('convenio', 'Indaial', limite => 201)), 201::bigint, 'Estado: busca e limite');
select teste.igual((select max(l.data) from listar_doe(depois_data => teste.hoje() - 5, depois_id => 395) l), teste.hoje() - 6, 'Estado: a parte seguinte');
-- Quem não foi liberado não vê nada, e a busca do ano é rápida.
select teste.como(null);
select teste.igual((select count(*) from listar_dom()), 0::bigint, 'sem conta liberada, nada');
select teste.como('00000000-0000-0000-0000-00000000000b');
set statement_timeout = '2s';
select count(*) from listar_dom('palavra que não existe'); select count(*) from listar_dom('alvara'); select dom_resumo(); select * from dom_tipos();
reset statement_timeout;
delete from doe_alertas;
set role postgres;
-- Busca dos meses passados: chama a função enquanto falta algum dia ou texto, e se desliga quando o ano está completo.
create schema if not exists cron;
create or replace function cron.unschedule(nome text) returns boolean language sql as $$ select true $$;
create or replace function public.coleta_chamar(acao text default 'coletar') returns bigint language sql as $$ select 1::bigint $$;
select teste.igual(diarios_historico(), 'terminou', 'ano completo: desliga');
delete from dom_dias where data = teste.hoje() - 200;
select teste.igual(diarios_historico(), 'chamou', 'falta um dia');
insert into dom_dias (data) values (teste.hoje() - 200);
update dom_publicacoes set texto = null where id = 5000;
select teste.igual(diarios_historico(), 'chamou', 'falta um texto');
update configuracoes set valor = to_jsonb(now() - interval '16 days') where chave = 'diarios_historico';
select teste.igual(diarios_historico(), 'terminou', 'desiste depois de 15 dias');
drop schema cron cascade;
select 'regras dos Diários ok';
