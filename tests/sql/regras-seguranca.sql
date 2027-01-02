-- Regras de supabase/seguranca.sql e supabase/retorno-concluir.sql. Dados inventados. Rodado por tests/seguranca.test.mjs.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
create schema if not exists teste;
create or replace function teste.como(u int, aal text default 'aal1') returns void language plpgsql as $$
declare id text := '00000000-0000-4000-8000-00000000000' || u;
begin
  perform set_config('request.jwt.claim.sub', id, false), set_config('request.jwt.claims', jsonb_build_object('sub', id, 'session_id', 's' || u, 'aal', aal)::text, false);
end $$;
create or replace function teste.falha(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'Deveria ter sido barrado: %', msg;
end $$;
create or replace function teste.igual(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'Falhou: % (veio %, esperado %)', msg, a, b; end if; end $$;
-- Quantas linhas um comando mudou (a regra de acesso não dá erro: só não acha a linha).
create or replace function teste.mudou(sql text) returns int language plpgsql as $$ declare n int; begin execute sql; get diagnostics n = row_count; return n; end $$;
grant usage on schema teste to authenticated;

-- 1 Administrador, 2 e 7 Coordenação, 3 e 8 Administrativo, 4 Fiscal, 5 Fiscal com senha por criar, 6 Fiscal
insert into auth.users (id, email, encrypted_password) values ('00000000-0000-4000-8000-000000000001', 'adm@exemplo.com', extensions.crypt('inicial-1', extensions.gen_salt('bf', 4)));
insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data) select ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'pessoa' || n || '@fiscaliza.local', extensions.crypt('12345678', extensions.gen_salt('bf', 4)), '{"criado_pelo_app":"sim"}', jsonb_build_object('usuario', 'pessoa' || n) from generate_series(2, 8) n;
update perfis set nome = 'Teste ' || right(id::text, 1), equipe_id = (select id from equipes order by nome limit 1);
update perfis set nivel = 'coordenacao' where right(id::text, 1) in ('2', '7');
update perfis set nivel = 'administrativo' where right(id::text, 1) in ('3', '8');
update perfis set nivel = 'fiscal' where right(id::text, 1) in ('4', '5', '6');
update perfis set trocar_senha = true where right(id::text, 1) = '5';
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id, extras) select 'Padaria ' || n, current_date - 10, 5, (select id from equipes order by nome limit 1), '{"a":"b"}' from generate_series(1, 3) n;
insert into mensagens (remetente, destino, texto) values ('00000000-0000-4000-8000-000000000001', 'todos', 'Aviso');
insert into mensagens (remetente, destino, para_pessoa, texto) values ('00000000-0000-4000-8000-000000000001', 'pessoa', '00000000-0000-4000-8000-000000000005', 'Só para você');
insert into doe_publicacoes (id, data, resumo) values (1, current_date, 'Original');
set role authenticated;

-- Senha por criar: entra, vê o próprio perfil e mais nada da equipe.
select teste.como(5);
select teste.igual(meu_nivel(), 'pendente', 'senha por criar não libera');
select teste.igual((select count(*) from perfis), 1::bigint, 'só o próprio perfil');
select teste.igual((select count(*) from retornos), 0::bigint, 'não lê os retornos');
select teste.igual((select count(*) from mensagens), 0::bigint, 'nem as mensagens');
select teste.falha($$insert into mensagens (remetente, destino, texto) values ('00000000-0000-4000-8000-000000000005', 'todos', 'x')$$, 'nem escreve');
update perfis set trocar_senha = false where id = '00000000-0000-4000-8000-000000000005';
select teste.igual((select trocar_senha from perfis), true, 'a própria pessoa não tira a exigência');
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
update auth.users set encrypted_password = extensions.crypt('pessoa5', extensions.gen_salt('bf', 4)) where id::text like '%5';
select teste.igual((select trocar_senha from perfis where id::text like '%5'), true, 'o usuário como senha não serve');
update auth.users set encrypted_password = extensions.crypt('12345678', extensions.gen_salt('bf', 4)) where id::text like '%5';
select teste.igual((select trocar_senha from perfis where id::text like '%5'), true, 'nem a padrão de novo');
update auth.users set encrypted_password = extensions.crypt('uma-senha-boa', extensions.gen_salt('bf', 4)) where id::text like '%5';
select teste.igual((select trocar_senha from perfis where id::text like '%5'), false, 'a senha nova tira a exigência');
set role authenticated; select teste.como(5);
select teste.igual(meu_nivel(), 'fiscal', 'e libera');
select teste.igual((select count(*) from retornos), 3::bigint, 'já lê os retornos');
select teste.igual((select count(*) from mensagens), 2::bigint, 'e as mensagens');
-- Resetar a senha volta a exigir.
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
update auth.users set encrypted_password = extensions.crypt('12345678', extensions.gen_salt('bf', 4)) where id::text like '%5';
select teste.igual((select trocar_senha from perfis where id::text like '%5'), true, 'senha padrão volta a exigir');
set role authenticated;

-- Níveis: cada um só mexe em quem está abaixo.
select teste.como(3);
select teste.falha($$update perfis set nivel = 'fiscal' where id::text like '%2'$$, 'Administrativo rebaixa a Coordenação');
select teste.falha($$update perfis set ativo = false where id::text like '%2'$$, 'Administrativo desativa a Coordenação');
select teste.falha($$update perfis set ativo = false where id::text like '%8'$$, 'Administrativo desativa outro Administrativo');
select teste.falha($$update perfis set nivel = 'coordenacao' where id::text like '%4'$$, 'Administrativo promove a Coordenação');
select teste.falha($$update perfis set nivel = 'administrativo' where id::text like '%4'$$, 'Administrativo promove ao próprio nível');
select teste.falha($$update perfis set nivel = 'fiscal' where id::text like '%3'$$, 'o próprio nível');
select teste.igual(teste.mudou($$update perfis set ativo = false where id::text like '%4'$$), 1, 'Administrativo desativa Fiscal');
select teste.igual(teste.mudou($$update perfis set ativo = true, equipe_id = null where id::text like '%4'$$), 1, 'e reativa');
select teste.como(2);
select teste.igual(teste.mudou($$update perfis set nivel = 'administrativo' where id::text like '%4'$$), 1, 'Coordenação promove a Administrativo');
select teste.falha($$update perfis set nivel = 'coordenacao' where id::text like '%4'$$, 'mas não a Coordenação');
select teste.falha($$update perfis set nivel = 'fiscal' where id::text like '%7'$$, 'nem rebaixa outra Coordenação');
select teste.igual(teste.mudou($$update perfis set sobreaviso_acesso = true where id::text like '%7'$$), 1, 'o sobreaviso continua para todos');
select teste.como(6);
select teste.falha($$update perfis set equipe_id = null where id::text like '%6'$$, 'Fiscal não troca a própria equipe');

-- Backup: nunca para Fiscal; quem vira Fiscal perde a marca.
select teste.como(2);
select teste.falha($$update perfis set backup = true where id::text like '%6'$$, 'backup para Fiscal');
select teste.igual(teste.mudou($$update perfis set backup = true where id::text like '%4'$$), 1, 'backup para Administrativo');
update perfis set nivel = 'fiscal' where id::text like '%4';
select teste.igual((select backup from perfis where id::text like '%4'), false, 'virou Fiscal, perdeu o backup');
select teste.como(1);
select teste.igual(teste.mudou($$update perfis set nivel = 'administrador' where id::text like '%7'$$), 1, 'o Administrador dá qualquer nível');
select teste.igual(teste.mudou($$update perfis set nivel = 'coordenacao' where id::text like '%7'$$), 1, 'e tira');

-- Diário do Estado: as pessoas só leem.
select teste.como(6);
select teste.igual((select count(*) from doe_publicacoes), 1::bigint, 'lê as publicações');
select teste.falha($$update doe_publicacoes set texto = 'trocado' where id = 1$$, 'mudar o texto de uma publicação');
select teste.falha($$insert into doe_publicacoes (id, data) values (2, current_date)$$, 'incluir uma publicação');
select teste.falha($$insert into doe_edicoes (cd_jornal, numero, data, pdf_url) values (1, '1', current_date, 'https://portal.doe.sea.sc.gov.br/x')$$, 'incluir uma edição');
reset role; set role service_role; update doe_publicacoes set texto = 'do servidor' where id = 1; reset role; set role authenticated;

-- Duas etapas: sem celular ligado nada muda; com ele, só depois do código.
select teste.como(1);
insert into preferencias (data) values ('{"a":1}');
select teste.igual(meu_nivel(), 'administrador', 'sem celular, basta a senha');
reset role; insert into auth.mfa_factors (user_id, status) values ('00000000-0000-4000-8000-000000000001', 'unverified'); set role authenticated;
select teste.igual(meu_nivel(), 'administrador', 'celular ainda não conferido não tranca');
reset role; update auth.mfa_factors set status = 'verified'; set role authenticated;
select teste.igual(meu_nivel(), 'pendente', 'só com a senha não entra mais');
select teste.igual((select count(*) from preferencias), 0::bigint, 'nem no que é só dele');
select teste.como(1, 'aal2');
select teste.igual(meu_nivel(), 'administrador', 'com o código entra');
select teste.igual((select count(*) from preferencias), 1::bigint, 'e vê o que é dele');
select teste.como(6);
select teste.igual(meu_nivel(), 'fiscal', 'os outros não mudam');

-- Concluir um retorno com novo prazo: os dois juntos, ou nenhum.
create temp table alvo as select id, row_number() over (order by estabelecimento) n from retornos;
select teste.falha(format('select concluir_retorno(%L, current_date + 2)', (select id from alvo where n = 1)), 'data futura');
select teste.falha(format('select concluir_retorno(%L, current_date, -5)', (select id from alvo where n = 1)), 'prazo inválido');
select teste.igual((select concluido_em from retornos where id = (select id from alvo where n = 1)), null::date, 'nada ficou pela metade');
select concluir_retorno((select id from alvo where n = 1), current_date - 1, 7, 'Voltar') is not null;
select teste.igual((select count(*) from retornos r where anterior_id = (select id from alvo where n = 1) and r.data_vistoria = current_date - 1 and r.dias_retorno = 7 and r.observacao = 'Voltar' and r.extras = '{"a":"b"}'), 1::bigint, 'o novo prazo saiu ligado ao antigo');
select teste.falha(format('select concluir_retorno(%L, current_date, 7)', (select id from alvo where n = 1)), 'concluir duas vezes');
select concluir_retorno((select id from alvo where n = 2), current_date - 1);
select teste.igual((select count(*) from retornos), 4::bigint, 'sem novo prazo não cria outro');
select teste.como(5);
select teste.falha(format('select concluir_retorno(%L, current_date)', (select id from alvo where n = 3)), 'quem não vê o retorno não conclui');
reset role;
select 'regras de segurança ok';
