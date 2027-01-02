-- Modo administrador numa conta comum (supabase/modo-administrador.sql). Dados inventados. Rodado por tests/modo.test.mjs.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
create schema if not exists teste;
create or replace function teste.como(u int, sessao text default 's') returns void language plpgsql as $$
declare id text := '00000000-0000-4000-8000-00000000000' || u;
begin
  perform set_config('request.jwt.claim.sub', id, false), set_config('request.jwt.claims', jsonb_build_object('sub', id, 'session_id', sessao || u)::text, false);
end $$;
create or replace function teste.falha(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'Deveria ter sido barrado: %', msg;
end $$;
create or replace function teste.igual(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'Falhou: % (veio %, esperado %)', msg, a, b; end if; end $$;
grant usage on schema teste to authenticated;

insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'adm@exemplo.com');
insert into auth.users (id, email, raw_app_meta_data) select ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'p' || n || '@fiscaliza.local', '{"criado_pelo_app":"sim"}' from generate_series(2, 4) n;
update perfis set nivel = 'fiscal', nome = 'Fabio Teste', equipe_id = (select id from equipes order by nome limit 1) where id::text like '%2';
update perfis set nivel = 'coordenacao', nome = 'Celia Teste' where id::text like '%3';
update perfis set nivel = 'fiscal', nome = 'Outra Teste', equipe_id = (select id from equipes order by nome limit 1) where id::text like '%4';
set role authenticated;

-- O Administrador não vai para o navegador dos outros.
select teste.como(3);
select teste.igual((select count(*) from perfis), 3::bigint, 'Coordenação não recebe o Administrador');
select teste.igual((select count(*) from aniversarios()), 3::bigint, 'nem o aniversário dele');
select teste.falha($$select modo_marcar('00000000-0000-4000-8000-000000000002', 'segredo1')$$, 'só o Administrador marca');
select teste.falha($$select * from modo_acesso$$, 'ninguém lê a lista direto');
select teste.falha($$select * from modo_sessoes$$, 'nem as sessões');
select teste.como(1);
select teste.igual((select count(*) from perfis), 4::bigint, 'o Administrador vê todos');
select teste.falha($$select modo_marcar('00000000-0000-4000-8000-000000000002', '123')$$, 'código curto');
select modo_marcar('00000000-0000-4000-8000-000000000002', 'segredo1');
select teste.igual((select count(*) from modo_lista()), 1::bigint, 'o Administrador vê quem está marcado');

select teste.como(3);
select teste.igual((select count(*) from modo_lista()), 0::bigint, 'a Coordenação não descobre quem está marcado');
select teste.igual((select nivel from perfis where id::text like '%2'), 'fiscal', 'para os outros continua Fiscal');
select teste.como(4);
select teste.igual(meu_modo(), '{"pode":false,"ativo":false}'::jsonb, 'quem não foi marcado não tem o botão');
select teste.igual((modo_ligar('segredo1') ->> 'ok')::boolean, false, 'nem com o código certo');

-- Ligar: só com o código, só neste navegador.
select teste.como(2);
select teste.igual(meu_nivel(), 'fiscal', 'desligado é Fiscal');
select teste.igual((modo_ligar('errado') ->> 'ok')::boolean, false, 'código errado');
select teste.igual(meu_nivel(), 'fiscal', 'continua Fiscal');
select teste.igual((modo_ligar('segredo1') ->> 'ok')::boolean, true, 'código certo');
select teste.igual(meu_nivel(), 'administrador', 'ligado é Administrador');
select teste.igual((select count(*) from perfis), 4::bigint, 'ligado vê todos');
select (saude_do_app() ->> 'banco')::bigint > 0;
update configuracoes set valor = '{"cor":"#123456"}' where chave = 'ajustes';
select teste.igual((select valor ->> 'cor' from configuracoes where chave = 'ajustes'), '#123456', 'ligado muda os ajustes');
select teste.igual((select atualizado_por from configuracoes where chave = 'ajustes'), null::uuid, 'sem deixar o autor à vista');
update perfis set sobreaviso_acesso = true where id::text like '%4';
select teste.igual((select atualizado_por::text like '%2' from perfis where id::text like '%4'), null::boolean, 'nem no perfil que mudou');
insert into informes (titulo, texto) values ('Aviso', 'Texto');
select teste.igual((select criado_por::text from informes where titulo = 'Aviso'), '00000000-0000-4000-8000-000000000002', 'a postagem sai com o nome da conta');
insert into informes_ocultos (chave) values ('inmet:1');
select teste.igual((select ocultado_por from informes_ocultos where chave = 'inmet:1'), null::uuid, 'alerta apagado sem autor');
select teste.igual((select count(*) from atividades where modo and tabela = 'informes'), 1::bigint, 'o histórico marca o que foi feito no modo');
select teste.como(2, 'outro');
select teste.igual(meu_nivel(), 'fiscal', 'outro aparelho continua Fiscal');
select teste.igual((select count(*) from atividades), 0::bigint, 'e não vê o histórico');
select teste.como(2);
select modo_desligar();
select teste.igual(meu_nivel(), 'fiscal', 'desligou');
select teste.falha($$select saude_do_app()$$, 'desligado não vê a saúde do app');

-- Sem uso: cai sozinho e fica anotado.
select modo_ligar('segredo1');
reset role; update modo_sessoes set visto_em = now() - interval '36 minutes'; set role authenticated;
select teste.igual(meu_nivel(), 'fiscal', 'caiu por falta de uso');
select teste.igual(modo_renovar(), false, 'não renova depois de cair');
select teste.igual(meu_modo(), '{"pode":true,"ativo":false}'::jsonb, 'o botão continua');

-- Reset de senha: funciona para quem resetou, e o acesso some.
select modo_ligar('segredo1');
reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);
update perfis set trocar_senha = true where id::text like '%2';
set role authenticated;
select teste.como(2);
select teste.igual(meu_nivel(), 'pendente', 'reset desliga na hora, e falta criar a senha');
select teste.igual(meu_modo(), '{"pode":false,"ativo":false}'::jsonb, 'e tira o botão');
select teste.igual((modo_ligar('segredo1') ->> 'ok')::boolean, false, 'o código não basta');
select teste.como(1);
select teste.igual((select ligado from modo_lista()), false, 'o Administrador vê que desligou');
select modo_marcar('00000000-0000-4000-8000-000000000002', 'segredo2');

-- Cinco códigos errados: espera, mesmo com o certo.
select teste.como(2);
select modo_ligar('x') from generate_series(1, 5);
select teste.igual((modo_ligar('segredo2') ->> 'ok')::boolean, false, 'espera depois de 5 erros');
select teste.como(1);
select modo_tirar('00000000-0000-4000-8000-000000000002');
select teste.igual((select count(*) from modo_lista()), 0::bigint, 'tirado');
reset role;
select teste.igual((select string_agg(acao, ',' order by id) from atividades where tabela = 'modo_acesso'),
  'mudou,errou,entrou,saiu,entrou,saiu,entrou,mudou,mudou,errou,errou,errou,errou,errou,mudou', 'tudo anotado');
select 'regras do modo ok';
