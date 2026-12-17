-- Dá à chave do servidor (service_role, que só existe dentro da função "legislacao") acesso às tabelas do app,
-- como é o padrão do Supabase. Sem isso a função não marca a troca de senha obrigatória nem grava a coleta.
-- Rodar depois do arquivos-legislacao.sql. Pode rodar de novo sem problema.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
