-- Excluir contas (supabase/excluir-conta.sql). Dados inventados. Rodado por tests/excluir-conta.test.mjs.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
create schema if not exists teste;
create or replace function teste.como(u int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce('00000000-0000-4000-8000-00000000000' || u, ''), false); end $$;
create or replace function teste.igual(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'Falhou: % (veio %, esperado %)', msg, a, b; end if; end $$;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'adm@exemplo.com');
insert into auth.users (id, email, raw_app_meta_data) select ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@fiscaliza.local', '{"criado_pelo_app":"sim"}' from generate_series(2, 4) n;
update perfis set nivel = 'fiscal', nome = 'Sai Teste', equipe_id = (select id from equipes order by nome limit 1) where id::text like '%2';
update perfis set nivel = 'fiscal', nome = 'Fica Teste', equipe_id = (select id from equipes order by nome limit 1) where id::text like '%3';
update perfis set nivel = 'coordenacao', nome = 'Chefe Teste' where id::text like '%4';

-- A pessoa 2 cria um pouco de tudo.
select teste.como(2);
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id, fiscal_id) select x, '2026-12-10', 15, p.equipe_id, p.id from perfis p, unnest(array['So dela', 'Mudado por outro']) x where p.id::text like '%2';
insert into agendamentos (titulo, dia, hora, equipe_id) select 'Vistoria', '2026-12-10', '09:00', equipe_id from perfis where id::text like '%2';
insert into postits (texto, equipe_id) select 'Lembrete', equipe_id from perfis where id::text like '%2';
insert into colinhas (categoria, titulo) values ('Alimentos', 'Colinha');
insert into areas (nome) values ('Area nova');
insert into informes (titulo, texto) values ('Informe', 'Texto');
insert into dados_pessoais (id, dados) values ('00000000-0000-4000-8000-000000000002', '{}');
insert into mensagens (remetente, para_pessoa, destino, texto) values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 'pessoa', 'Oi');
select teste.como(3);
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id) select 'De outro, mudado por ela', '2026-12-10', 15, equipe_id from perfis where id::text like '%3';
update retornos set em_contato = true where estabelecimento = 'Mudado por outro';
select teste.como(2);
update retornos set em_contato = true where estabelecimento = 'De outro, mudado por ela';
select teste.como(4);
update perfis set nome = 'Fica Teste 2' where id::text like '%3';

create table teste.antes as select id, atualizado_em from retornos;
create table teste.historico as select count(*) n from atividades;

-- O Supabase exclui a conta sem login de ninguém.
select teste.como(null);
delete from auth.users where id::text like '%2';
select teste.igual((select count(*) from perfis where id::text like '%2'), 0::bigint, 'a conta saiu');
select teste.igual((select count(*) from retornos), 3::bigint, 'os retornos ficam');
select teste.igual((select count(*) from retornos where estabelecimento <> 'De outro, mudado por ela' and criado_por is null and fiscal_id is null), 2::bigint, 'sem o autor nem o fiscal');
select teste.igual((select atualizado_por::text from retornos where estabelecimento = 'Mudado por outro'), '00000000-0000-4000-8000-000000000003', 'quem mudou por último continua');
select teste.igual((select criado_por::text from retornos where estabelecimento like 'De outro%'), '00000000-0000-4000-8000-000000000003', 'o autor que ficou continua');
select teste.igual((select count(*) from retornos r join teste.antes a using (id) where r.atualizado_em = a.atualizado_em), 3::bigint, 'a data da última mudança não muda');
select teste.igual((select count(*) from agendamentos where criado_por is null) + (select count(*) from colinhas where titulo = 'Colinha' and criado_por is null)
  + (select count(*) from areas where nome = 'Area nova' and criado_por is null) + (select count(*) from informes where titulo = 'Informe' and criado_por is null), 4::bigint, 'agenda, colinha, área e informe ficam sem autor');
select teste.igual((select count(*) from postits) + (select count(*) from mensagens) + (select count(*) from dados_pessoais), 0::bigint, 'post-its, mensagens e dados pessoais saem');
select teste.igual((select count(*) from atividades), (select n from teste.historico), 'o histórico não ganha nem perde linhas');
select teste.igual((select count(*) from atividades where usuario_nome = 'Sai Teste' and usuario_id is null) > 0, true, 'o histórico guarda o nome');

-- Quem mudou o perfil de outra pessoa também pode ser excluído.
delete from auth.users where id::text like '%4';
select teste.igual((select nome from perfis where id::text like '%3' and atualizado_por is null), 'Fica Teste 2', 'o perfil mudado continua igual');

-- No uso normal nada muda: o autor não pode ser tirado e a mudança vai para o histórico.
select teste.como(3);
update retornos set criado_por = null, em_contato = false where estabelecimento like 'De outro%';
select teste.igual((select criado_por::text from retornos where estabelecimento like 'De outro%'), '00000000-0000-4000-8000-000000000003', 'o autor não é apagado à mão');
select teste.igual((select usuario_nome || ' ' || acao from atividades order by id desc limit 1), 'Fica Teste 2 mudou', 'a mudança entra no histórico');
select 'regras de excluir conta ok';
