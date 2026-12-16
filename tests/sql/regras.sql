-- Testes das regras de acesso, do carimbo de autor e da busca de legislação. Dados inventados.
-- Rodado por tests/banco.test.mjs num Postgres local, depois de supabase-simulado.sql, setup.sql e vigilancia.sql.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;
create schema if not exists teste;

create or replace function teste.como(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), false);
end $$;
create or replace function teste.falha(sql text, msg text) returns void language plpgsql as $$
begin
  begin execute sql; exception when others then return; end;
  raise exception 'Deveria ter sido barrado: %', msg;
end $$;
create or replace function teste.igual(a anyelement, b anyelement, msg text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'Falhou: % (veio %, esperado %)', msg, a, b; end if;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@exemplo.com'),
  ('00000000-0000-0000-0000-00000000000b', 'bruno@exemplo.com'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@exemplo.com'),
  ('00000000-0000-0000-0000-00000000000d', 'davi@exemplo.com');

select teste.igual((select nivel from perfis where email = 'ana@exemplo.com'), 'administrador', 'primeira conta vira Administrador');
select teste.igual((select nivel from perfis where email = 'bruno@exemplo.com'), 'pendente', 'contas seguintes ficam pendentes');

grant usage on schema teste to authenticated; grant execute on all functions in schema teste to authenticated;
set role authenticated;

-- Pendente não vê nada além do próprio perfil.
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from perfis), 1::bigint, 'pendente vê só o próprio perfil');
select teste.igual((select count(*) from equipes), 0::bigint, 'pendente não vê equipes');
select teste.falha($$insert into informes (texto) values ('oi')$$, 'pendente publicando informe');
select teste.falha($$update perfis set nivel = 'administrador' where id = '00000000-0000-0000-0000-00000000000b'$$, 'mudar o próprio nível');
select teste.falha($$insert into doe_publicacoes (id, data) values (1, '2026-12-16')$$, 'pendente guardando publicação do Diário Oficial');

-- Administradora libera as contas.
select teste.como('00000000-0000-0000-0000-00000000000a');
update perfis set nome = 'Ana' where id = '00000000-0000-0000-0000-00000000000a';
update perfis set nivel = 'fiscal', nome = 'Bruno', equipe_id = (select id from equipes where nome = 'Alimentos') where email = 'bruno@exemplo.com';
update perfis set nivel = 'fiscal', nome = 'Carla', equipe_id = (select id from equipes where nome = 'Saúde') where email = 'carla@exemplo.com';
update perfis set nivel = 'administrativo', nome = 'Davi' where email = 'davi@exemplo.com';
select teste.igual((select count(*) from perfis where nivel = 'fiscal'), 2::bigint, 'administradora liberou os fiscais');

-- Fiscal grava só na própria equipe e não vê as outras.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id)
values ('Mercado Exemplo', '2026-11-01', 30, (select id from equipes where nome = 'Alimentos'));
select teste.igual((select data_retorno from retornos where estabelecimento = 'Mercado Exemplo'), '2026-12-02'::date, 'data de retorno calculada como na planilha');
select teste.falha($$insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id)
  values ('Clínica Exemplo', '2026-11-01', 30, (select id from equipes where nome = 'Saúde'))$$, 'fiscal gravando em outra equipe');
insert into agendamentos (titulo, dia, hora, equipe_id) values ('Vistoria padaria', '2026-12-17', '08:30', (select id from equipes where nome = 'Alimentos'));
insert into postits (texto) values ('lembrete pessoal do Bruno');
insert into postits (texto, equipe_id) values ('recado para Alimentos', (select id from equipes where nome = 'Alimentos'));
insert into informes (texto, criado_por) values ('Reunião sexta', '00000000-0000-0000-0000-00000000000c');
select teste.igual((select criado_por from informes where texto = 'Reunião sexta'), '00000000-0000-0000-0000-00000000000b'::uuid, 'autor vem do login, não do que foi enviado');
update perfis set equipe_id = null where email = 'carla@exemplo.com';
select teste.igual((select equipe_id is not null from perfis where email = 'carla@exemplo.com'), true, 'fiscal não muda a equipe de outra pessoa');
select teste.falha($$update perfis set equipe_id = null where email = 'bruno@exemplo.com'$$, 'fiscal saindo da própria equipe');
update perfis set nome = 'Bruno S.' where id = '00000000-0000-0000-0000-00000000000b';

select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from retornos), 0::bigint, 'fiscal da Saúde não vê retornos de Alimentos');
select teste.igual((select count(*) from agendamentos), 0::bigint, 'fiscal da Saúde não vê agenda de Alimentos');
select teste.igual((select count(*) from postits), 0::bigint, 'fiscal da Saúde não vê post-its de Alimentos nem pessoais');
select teste.igual((select count(*) from informes), 1::bigint, 'informes são de todos');
delete from informes where texto = 'Reunião sexta';
select teste.igual((select count(*) from informes), 1::bigint, 'informe continua lá');

-- Número somado na data de retorno: Fiscal não muda; Administrativo muda e todas as linhas são recalculadas.
update configuracoes set valor = '0' where chave = 'retorno_dias_extra';
select teste.igual((select valor #>> '{}' from configuracoes where chave = 'retorno_dias_extra'), '1', 'fiscal não muda a configuração');
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.falha($$update configuracoes set valor = '"x"' where chave = 'retorno_dias_extra'$$, 'valor que não é número');
update configuracoes set valor = '0' where chave = 'retorno_dias_extra';
select teste.igual((select data_retorno from retornos where estabelecimento = 'Mercado Exemplo'), '2026-12-01'::date, 'recalculou com +0');
select teste.igual((select atualizado_por from retornos where estabelecimento = 'Mercado Exemplo'), '00000000-0000-0000-0000-00000000000b'::uuid, 'recalcular não troca o autor');
update configuracoes set valor = '1' where chave = 'retorno_dias_extra';
select teste.igual((select data_retorno from retornos where estabelecimento = 'Mercado Exemplo'), '2026-12-02'::date, 'voltou para +1');
select teste.como('00000000-0000-0000-0000-00000000000c');

-- Administrativo vê tudo das equipes, mas não o post-it pessoal; não dá nível de Administrador.
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.igual((select count(*) from retornos), 1::bigint, 'administrativo vê retornos de todas as equipes');
select teste.igual((select count(*) from postits), 1::bigint, 'administrativo vê o post-it da equipe, não o pessoal');
insert into equipes (nome) values ('Ambiental');
select teste.falha($$update perfis set nivel = 'administrador' where email = 'carla@exemplo.com'$$, 'administrativo dando nível de Administrador');
update perfis set equipe_id = (select id from equipes where nome = 'Ambiental') where email = 'carla@exemplo.com';

-- Folha de pagamento continua só do dono.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into recibos (name, size_bytes, object_path) values ('r.pdf', 10, '00000000-0000-0000-0000-00000000000b/x.pdf');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from recibos), 0::bigint, 'administradora não vê os recibos de outra pessoa');

-- Histórico com o nome de quem fez.
select teste.igual((select usuario_nome from atividades where tabela = 'retornos' and acao = 'criou'), 'Bruno', 'histórico guarda o nome');
select teste.igual((select count(*) from atividades where tabela = 'perfis' and resumo like 'Carla: nível fiscal, equipe Ambiental%'), 1::bigint, 'mudança de equipe no histórico');

-- Legislação: busca sem acento, por radical, por sinônimo e no artigo certo.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into normas (tipo, numero, ano, esfera, ementa) values
  ('RDC', '216', 2004, 'federal', 'Dispõe sobre Regulamento Técnico de Boas Práticas para Serviços de Alimentação.'),
  ('Lei', '6.320', 1983, 'sc', 'Dispõe sobre normas gerais de saúde, estabelece penalidades e dá outras providências.');
insert into norma_dispositivos (norma_id, ordem, tipo, rotulo, texto, revogado)
select id, 1, 'artigo', 'Art. 4.1.3', 'As instalações sanitárias e os vestiários não devem se comunicar diretamente com a área de preparação de alimentos.', false from normas where numero = '216'
union all select id, 2, 'artigo', 'Art. 4.2.1', 'As edificações devem ser mantidas limpas. O controle integrado de vetores e pragas urbanas deve ser feito.', false from normas where numero = '216'
union all select id, 3, 'artigo', 'Art. 4.6.1', 'Os manipuladores devem usar uniformes compatíveis à atividade.', false from normas where numero = '216'
union all select id, 1, 'artigo', 'Art. 10', 'Fica proibida ~~a venda de carne~~ sem inspeção.', true from normas where numero = '6.320';
insert into norma_eventos (norma_id, tipo, ato) select id, 'altera', 'Lei nº 1, de 2020' from normas where numero = '6.320';
select teste.igual((select situacao from normas where numero = '6.320'), 'alterada', 'evento de alteração muda a situação');

select teste.igual((select rotulo from buscar_normas('banheiro') limit 1), 'Art. 4.1.3', 'banheiro acha instalações sanitárias');
select teste.igual((select rotulo from buscar_normas('cozinha') limit 1), 'Art. 4.1.3', 'cozinha acha área de preparação de alimentos');
select teste.igual((select rotulo from buscar_normas('dedetização') limit 1), 'Art. 4.2.1', 'dedetização acha controle de pragas');
select teste.igual((select rotulo from buscar_normas('funcionario uniforme') limit 1), 'Art. 4.6.1', 'sem acento e dois sinônimos');
select teste.igual((select count(*) from buscar_normas('alimento') where rotulo = 'Ementa'), 1::bigint, 'radical: alimento acha Alimentação na ementa');
select teste.igual((select count(*) from buscar_normas('banheiro', 'sc')), 0::bigint, 'filtro por esfera');
select teste.igual((select count(*) from buscar_normas('de da para')), 0::bigint, 'só palavras comuns não quebra');
select teste.igual((select position(chr(1) in trecho) > 0 from buscar_normas('pragas') limit 1), true, 'trecho marca a palavra achada');
select teste.igual((select 'sanitário' = any(termos_da_busca('banheiro'))), true, 'mostra os sinônimos usados');

-- Diário Oficial de SC: fiscal guarda o que a busca achou; a lista filtra pela cidade.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into doe_publicacoes (id, edicao, data, assunto, categoria, resumo, termos) values
  (1254297, '22904', '2026-12-16', 'EXTRATO', 'Infraestrutura', 'Extrato do convênio com o Município de Indaial para pavimentação.', '{Indaial}'),
  (1254300, '22904', '2026-12-16', 'PORTARIA', 'Saúde', 'Portaria sobre vigilância sanitária em Blumenau.', '{Blumenau}');
select teste.igual((select coletado_por from doe_publicacoes where id = 1254297), '00000000-0000-0000-0000-00000000000b'::uuid, 'publicação guarda quem trouxe');
select teste.igual((select count(*) from buscar_doe(null, 'Indaial')), 1::bigint, 'padrão: só Indaial');
select teste.igual((select count(*) from buscar_doe(null, null)), 2::bigint, 'todas as cidades');
select teste.igual((select count(*) from buscar_doe('convenios', 'Indaial')), 1::bigint, 'busca sem acento e por radical');
select teste.igual((select count(*) from buscar_doe('banheiro', 'Indaial')), 0::bigint, 'busca que não acha');
select teste.igual((select count(*) from buscar_doe(null, 'Indaial', '2026-12-17')), 0::bigint, 'filtro de data');
delete from doe_publicacoes where id = 1254297;
select teste.igual((select count(*) from doe_publicacoes), 2::bigint, 'fiscal não apaga');
select teste.igual((select count(*) from legis_fontes where leitor = 'doe' and termos = 'Indaial'), 1::bigint, 'fonte do Diário Oficial cadastrada com Indaial');
select teste.igual((select count(*) from legis_fontes where leitor in ('senado', 'alesc', 'anvisa')), 5::bigint, 'fontes recomendadas cadastradas uma vez só');

reset role;
select 'regras ok';
