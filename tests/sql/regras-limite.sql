-- Regras do arquivos-limite.sql. Roda depois do regras-uso.sql, no mesmo banco. O armazenamento grava sem o login da pessoa: vale a pasta.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
alter table storage.objects add column if not exists metadata jsonb;
select id as adm from perfis where nivel = 'administrador' and ativo limit 1 \gset
create or replace function teste.envio(balde text, pessoa uuid, meta jsonb) returns text language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values (balde, pessoa || '/a.pdf', meta);
  return 'ok';
exception when insufficient_privilege then return 'barrado';
end $$;
select teste.igual(teste.envio('arquivos', '00000000-0000-0000-0000-0000000000f1', '{"size":2097152}'), 'ok', 'Fiscal com 2 MB certos');
select teste.igual(teste.envio('arquivos', '00000000-0000-0000-0000-0000000000f1', '{"size":2097153}'), 'barrado', 'Fiscal acima de 2 MB');
select teste.igual(teste.envio('arquivos', '00000000-0000-0000-0000-0000000000f2', '{"contentLength":9000000}'), 'barrado', 'Coordenação acima de 2 MB');
select teste.igual(teste.envio('arquivos', :'adm', '{"size":20000000}'), 'ok', 'Administrador acima de 2 MB');
select teste.igual(teste.envio('recibos', '00000000-0000-0000-0000-0000000000f1', '{"size":3000000}'), 'ok', 'recibos têm o limite próprio');
select teste.igual(teste.envio('arquivos', '00000000-0000-0000-0000-0000000000f1', null), 'ok', 'a conferência de permissão vem sem tamanho');
do $$ begin
  update storage.objects set metadata = '{"size":3000000}' where bucket_id = 'arquivos' and metadata is null;
  raise exception 'Falhou: o tamanho gravado depois também é conferido';
exception when insufficient_privilege then null; end $$;
select 'regras do limite ok';
