-- Leitura do recibo guardada no banco: só a própria pessoa lê e grava, e só essa coluna muda.
set role authenticated;
select teste.como('00000000-0000-0000-0000-0000000000f1');
insert into recibos (name, size_bytes, object_path) values ('meu.pdf', 10, '00000000-0000-0000-0000-0000000000f1/l.pdf');
update recibos set leitura = '{"v":"1.1","slips":[],"paginas":[]}' where name = 'meu.pdf';
select teste.igual((select leitura ->> 'v' from recibos where name = 'meu.pdf'), '1.1', 'a pessoa guarda a leitura do próprio recibo');
select teste.falha($$update recibos set name = 'outro.pdf' where name = 'meu.pdf'$$, 'o nome do recibo não muda');
select teste.falha($$update recibos set leitura = to_jsonb(repeat('x', 1600000)) where name = 'meu.pdf'$$, 'leitura grande demais');
select teste.como('00000000-0000-0000-0000-00000000000a');
update recibos set leitura = null;
select teste.igual((select count(*) from recibos where name = 'meu.pdf'), 0::bigint, 'o Administrador não vê a leitura de outra pessoa');
select teste.como('00000000-0000-0000-0000-0000000000f1');
select teste.igual((select leitura ->> 'v' from recibos where name = 'meu.pdf'), '1.1', 'ninguém apaga a leitura de outra pessoa');
delete from recibos where name = 'meu.pdf';
reset role;
select 'regras dos recibos ok';
