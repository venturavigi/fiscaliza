-- Regras do mensagens-conversa-informes.sql. Roda depois do regras.sql, no mesmo banco (as contas e funções de teste vêm de lá).
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
delete from informes where automatico = 'aniversario';
delete from mensagens;
grant usage on schema teste to authenticated; grant execute on all functions in schema teste to authenticated;
set role authenticated;

select teste.como('00000000-0000-0000-0000-00000000000a');
update perfis set equipe_id = (select id from equipes where nome = 'Alimentos'), aniversario = false where id = '00000000-0000-0000-0000-00000000000b';
insert into mensagens (id, destino, para_pessoa, texto) values ('00000000-0000-0000-0000-0000000000f1', 'pessoa', '00000000-0000-0000-0000-00000000000b', 'só para o Bruno');
insert into mensagens (destino, para_equipe, texto) values ('equipe', (select id from equipes where nome = 'Alimentos'), 'para Alimentos');
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into mensagem_leituras (mensagem_id) values ('00000000-0000-0000-0000-0000000000f1');

-- Resposta guarda a conversa; quem lê gera a confirmação para quem enviou.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into mensagens (id, destino, para_pessoa, texto, responde_a, conversa) values ('00000000-0000-0000-0000-0000000000f2', 'pessoa', '00000000-0000-0000-0000-00000000000a', 'resposta', '00000000-0000-0000-0000-0000000000f1', gen_random_uuid());
select teste.igual((select conversa from mensagens where texto = 'resposta'), '00000000-0000-0000-0000-0000000000f1'::uuid, 'a conversa vem do banco, não do que foi enviado');
select teste.falha($$update mensagem_leituras set avisado = true$$, 'quem leu escondendo a confirmação');
select teste.falha($$insert into mensagem_leituras (mensagem_id, avisado) select id, true from mensagens where destino = 'equipe'$$, 'ler sem avisar quem enviou');
insert into mensagem_leituras (mensagem_id, usuario_id, arquivada) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000b', true)
  on conflict (mensagem_id, usuario_id) do update set mensagem_id = excluded.mensagem_id, usuario_id = excluded.usuario_id, arquivada = excluded.arquivada;
select confirmacao_vista('00000000-0000-0000-0000-0000000000f1', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
select teste.igual((select avisado from mensagem_leituras where mensagem_id = '00000000-0000-0000-0000-0000000000f1'), false, 'só quem enviou dá o Ok na confirmação');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.falha($$insert into mensagens (destino, para_pessoa, texto, responde_a) values ('pessoa', '00000000-0000-0000-0000-00000000000a', 'x', '00000000-0000-0000-0000-0000000000f1')$$, 'responder mensagem que não recebeu');
select teste.como('00000000-0000-0000-0000-00000000000a');
insert into mensagens (destino, para_pessoa, texto, responde_a) values ('pessoa', '00000000-0000-0000-0000-00000000000b', 'tréplica', '00000000-0000-0000-0000-0000000000f2');
select teste.igual((select count(*) from mensagens where conversa = '00000000-0000-0000-0000-0000000000f1'), 3::bigint, 'as três na mesma conversa');
select confirmacao_vista('00000000-0000-0000-0000-0000000000f1', array['00000000-0000-0000-0000-00000000000b']::uuid[]);
select teste.igual((select avisado from mensagem_leituras where mensagem_id = '00000000-0000-0000-0000-0000000000f1'), true, 'quem enviou deu o Ok');
delete from mensagens where id = '00000000-0000-0000-0000-0000000000f1';
select teste.igual((select count(*) from mensagens where conversa = '00000000-0000-0000-0000-0000000000f1'), 2::bigint, 'apagar a primeira não desmancha a conversa');

-- Informes do sistema: a Coordenação apaga, o Fiscal não, e o que foi apagado não volta.
select teste.como('00000000-0000-0000-0000-00000000000a');
update perfis set aniversario = true where id = '00000000-0000-0000-0000-00000000000b';
update perfis set nivel = 'coordenacao' where email = 'davi@exemplo.com';
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into informes (texto) values ('do Bruno');
delete from informes where automatico = 'aniversario';
select teste.igual((select count(*) from informes where automatico = 'aniversario'), 1::bigint, 'Fiscal não apaga informe do sistema');
select teste.falha($$insert into informes_ocultos (chave) values ('inmet:1')$$, 'Fiscal apagando alerta');
select teste.como('00000000-0000-0000-0000-00000000000d');
delete from informes where automatico = 'aniversario' or texto = 'do Bruno';
select teste.igual((select count(*) from informes where automatico = 'aniversario' or texto = 'do Bruno'), 0::bigint, 'Coordenação apaga informe dos outros e do sistema');
select teste.igual(postar_aniversarios(), 0, 'aniversário apagado não volta no mesmo ano');
insert into informes_ocultos (chave) values ('inmet:1');
select teste.falha($$insert into informes_ocultos (chave) values ('aniversario:x')$$, 'só alerta entra direto na lista');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from informes_ocultos where chave = 'inmet:1'), 1::bigint, 'o alerta apagado some para todos');

select 'regras das mensagens ok';
