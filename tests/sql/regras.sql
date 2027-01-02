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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'ana@exemplo.com');
-- As outras contas são criadas pelo app (função do servidor), com nome e usuário.
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000b', 'bruno.s@fiscaliza.local', '{"criado_pelo_app":"sim"}', '{"nome":"Bruno Souza","usuario":"bruno.s"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@exemplo.com', '{"criado_pelo_app":"sim"}', '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'davi@exemplo.com', '{"criado_pelo_app":"sim"}', '{}');
select teste.falha($$insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ee', 'intruso@exemplo.com')$$, 'cadastro pela tela do Supabase depois da primeira conta');
-- O servidor libera o e-mail antes de criar (o Supabase só marca criado_pelo_app depois de gravar a conta).
insert into contas_liberadas (email) values ('eva.l@fiscaliza.local');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'eva.l@fiscaliza.local');
select teste.igual((select count(*) from contas_liberadas), 0::bigint, 'a liberação vale uma vez só');
select teste.falha($$insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e2', 'eva.l@fiscaliza.local')$$, 'mesmo e-mail de novo sem liberar');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
select teste.igual((select usuario from perfis where id = '00000000-0000-0000-0000-00000000000b'), 'bruno.s', 'conta criada pelo app guarda o usuário');
select teste.igual((select nome from perfis where id = '00000000-0000-0000-0000-00000000000b'), 'Bruno Souza', 'e o nome');

select teste.igual((select nivel from perfis where email = 'ana@exemplo.com'), 'administrador', 'primeira conta vira Administrador');
select teste.igual((select nivel from perfis where email = 'bruno.s@fiscaliza.local'), 'pendente', 'contas seguintes ficam pendentes');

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
update perfis set nivel = 'fiscal', nome = 'Bruno', equipe_id = (select id from equipes where nome = 'Alimentos') where email = 'bruno.s@fiscaliza.local';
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
select teste.falha($$insert into agendamentos (titulo, dia, hora, equipe_id, equipes) values ('Conjunta', '2026-12-17', '09:00', (select id from equipes where nome = 'Alimentos'), array[(select id from equipes where nome = 'Alimentos'), (select id from equipes where nome = 'Saúde')])$$, 'fiscal agendando junto com outra equipe');
select teste.falha($$insert into agendamentos (titulo, dia, hora, equipe_id, equipes) values ('Outra', '2026-12-17', '09:00', (select id from equipes where nome = 'Saúde'), array[(select id from equipes where nome = 'Saúde')])$$, 'fiscal agendando para outra equipe');
insert into postits (texto) values ('lembrete pessoal do Bruno');
insert into postits (texto, equipe_id) values ('recado para Alimentos', (select id from equipes where nome = 'Alimentos'));
insert into informes (texto, criado_por) values ('Reunião sexta', '00000000-0000-0000-0000-00000000000c');
select teste.igual((select criado_por from informes where texto = 'Reunião sexta'), '00000000-0000-0000-0000-00000000000b'::uuid, 'autor vem do login, não do que foi enviado');
update perfis set equipe_id = null where email = 'carla@exemplo.com';
select teste.igual((select equipe_id is not null from perfis where email = 'carla@exemplo.com'), true, 'fiscal não muda a equipe de outra pessoa');
select teste.falha($$update perfis set equipe_id = null where email = 'bruno.s@fiscaliza.local'$$, 'fiscal saindo da própria equipe');
update perfis set nome = 'Bruno S.' where id = '00000000-0000-0000-0000-00000000000b';

select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from retornos), 0::bigint, 'fiscal da Saúde não vê retornos de Alimentos');
select teste.igual((select count(*) from agendamentos), 0::bigint, 'fiscal da Saúde não vê agenda de Alimentos');
select teste.igual((select count(*) from postits), 0::bigint, 'fiscal da Saúde não vê post-its de Alimentos nem pessoais');
select teste.igual((select count(*) from informes), 1::bigint, 'informes são de todos');
delete from informes where texto = 'Reunião sexta';
select teste.igual((select count(*) from informes), 1::bigint, 'informe continua lá');

-- Número somado na data de retorno: Fiscal não muda; Administrativo muda e vale só para os próximos retornos.
update configuracoes set valor = '0' where chave = 'retorno_dias_extra';
select teste.igual((select valor #>> '{}' from configuracoes where chave = 'retorno_dias_extra'), '1', 'fiscal não muda a configuração');
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.falha($$update configuracoes set valor = '"x"' where chave = 'retorno_dias_extra'$$, 'valor que não é número');
update configuracoes set valor = '0' where chave = 'retorno_dias_extra';
select teste.igual((select data_retorno from retornos where estabelecimento = 'Mercado Exemplo'), '2026-12-02'::date, 'retorno já incluído não muda');
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id) values ('Novo com +0', '2026-11-01', 30, (select id from equipes where nome = 'Alimentos'));
select teste.igual((select data_retorno from retornos where estabelecimento = 'Novo com +0'), '2026-12-01'::date, 'retorno novo usa +0');
update retornos set dias_retorno = 31 where estabelecimento = 'Mercado Exemplo';
select teste.igual((select data_retorno from retornos where estabelecimento = 'Mercado Exemplo'), '2026-12-03'::date, 'mudar os dias mantém o +1 do retorno');
update retornos set dias_retorno = 30 where estabelecimento = 'Mercado Exemplo';
delete from retornos where estabelecimento = 'Novo com +0';
update configuracoes set valor = '1' where chave = 'retorno_dias_extra';
select teste.como('00000000-0000-0000-0000-00000000000c');

-- Administrativo vê tudo das equipes, mas não o post-it pessoal; não dá nível de Administrador.
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.igual((select count(*) from retornos), 1::bigint, 'administrativo vê retornos de todas as equipes');
select teste.igual((select count(*) from postits), 0::bigint, 'administrativo fora da equipe não vê o post-it dela nem o pessoal');
insert into equipes (nome) values ('Ambiental');
select teste.falha($$update perfis set nivel = 'administrador' where email = 'carla@exemplo.com'$$, 'administrativo dando nível de Administrador');
update perfis set equipe_id = (select id from equipes where nome = 'Ambiental') where email = 'carla@exemplo.com';

-- Administrativo (e Coordenação) dentro de uma equipe continua vendo e gravando em todas.
select teste.como('00000000-0000-0000-0000-00000000000a');
update perfis set equipe_id = (select id from equipes where nome = 'Saúde') where email = 'davi@exemplo.com';
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.igual((select count(*) from retornos where equipe_id = (select id from equipes where nome = 'Alimentos')), 1::bigint, 'administrativo numa equipe vê retornos de outra');
select teste.igual((select count(*) from agendamentos), 1::bigint, 'administrativo numa equipe vê agenda de outra');
insert into agendamentos (titulo, dia, hora, equipe_id, equipes) values ('Reunião Alimentos', '2026-12-18', '09:00', (select id from equipes where nome = 'Alimentos'), array[(select id from equipes where nome = 'Alimentos')]);
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id) values ('Incluído pelo Davi', '2026-11-01', 30, (select id from equipes where nome = 'Alimentos'));
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from agendamentos where titulo = 'Reunião Alimentos'), 1::bigint, 'fiscal vê o que o administrativo incluiu para a equipe dele');
select teste.igual((select count(*) from retornos where estabelecimento = 'Incluído pelo Davi'), 1::bigint, 'fiscal vê o retorno incluído para a equipe dele');
select teste.como('00000000-0000-0000-0000-00000000000d');
delete from agendamentos where titulo = 'Reunião Alimentos';
delete from retornos where estabelecimento = 'Incluído pelo Davi';
select teste.como('00000000-0000-0000-0000-00000000000a');
update perfis set equipe_id = null where email = 'davi@exemplo.com';
select teste.como('00000000-0000-0000-0000-00000000000d');

-- Folha de pagamento continua só do dono.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into recibos (name, size_bytes, object_path) values ('r.pdf', 10, '00000000-0000-0000-0000-00000000000b/x.pdf');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from recibos), 0::bigint, 'administradora não vê os recibos de outra pessoa');

-- Histórico com o nome de quem fez.
select teste.igual((select usuario_nome from atividades where tabela = 'retornos' and acao = 'criou' order by quando limit 1), 'Bruno', 'histórico guarda o nome');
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

-- Agenda com mais de uma equipe: só quem vê tudo marca várias equipes (Davi agenda Alimentos com a Ambiental); Carla (Ambiental) passa a ver.
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.falha($$insert into agendamentos (titulo, dia, hora, equipes) values ('Conjunta do Bruno', '2026-12-18', '09:00', array[(select id from equipes where nome = 'Alimentos'), (select id from equipes where nome = 'Ambiental')])$$, 'fiscal agendando junto com outra equipe');
select teste.como('00000000-0000-0000-0000-00000000000d');
insert into agendamentos (titulo, dia, hora, equipes, endereco) values ('Vistoria conjunta', '2026-12-18', '09:00',
  array[(select id from equipes where nome = 'Alimentos'), (select id from equipes where nome = 'Ambiental')], 'Rua das Flores, 100, Indaial');
select teste.igual((select equipe_id from agendamentos where titulo = 'Vistoria conjunta'), (select id from equipes where nome = 'Alimentos'), 'primeira equipe vira a cor');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from agendamentos where titulo = 'Vistoria conjunta'), 1::bigint, 'fiscal vê o agendamento conjunto que inclui a equipe dele');
update agendamentos set titulo = 'mudado' where titulo = 'Vistoria conjunta';
select teste.igual((select count(*) from agendamentos where titulo = 'Vistoria conjunta'), 1::bigint, 'fiscal não muda agendamento conjunto com outra equipe');
select teste.falha($$insert into agendamentos (titulo, dia, hora, equipes) values ('Sem equipe', '2026-12-18', '09:00', '{}')$$, 'agendamento sem equipe');
select teste.falha($$insert into agendamentos (titulo, dia, hora, equipes) values ('Só Saúde', '2026-12-18', '09:00', array[(select id from equipes where nome = 'Saúde')])$$, 'fiscal agendando só para outra equipe');
select teste.igual((select equipes from agendamentos where titulo = 'Vistoria padaria'), array[(select id from equipes where nome = 'Alimentos')], 'agendamento antigo ganhou a lista de equipes');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from agendamentos), 1::bigint, 'Carla vê só o agendamento em que a equipe dela está');
-- Retorno "Em contato".
select teste.como('00000000-0000-0000-0000-00000000000b');
update retornos set em_contato = true where estabelecimento = 'Mercado Exemplo';
select teste.igual((select em_contato from retornos where estabelecimento = 'Mercado Exemplo'), true, 'fiscal marca o retorno como em contato');
-- Usuário não muda pelo app.
select teste.falha($$update perfis set usuario = 'outro.nome' where id = '00000000-0000-0000-0000-00000000000b'$$, 'mudar o próprio usuário pelo app');
-- Alertas do Diário Oficial: cada pessoa vê e apaga só os próprios; a mesma palavra pode ser alerta de outra pessoa.
insert into doe_alertas (termo) values ('vigilância sanitária');
select teste.falha($$insert into doe_alertas (termo) values ('Vigilância Sanitária ')$$, 'alerta repetido da mesma pessoa');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from doe_alertas), 0::bigint, 'outra fiscal não vê o alerta');
delete from doe_alertas;
insert into doe_alertas (termo) values ('vigilância sanitária');
select teste.igual((select count(*) from doe_alertas), 1::bigint, 'outra fiscal cria o mesmo alerta para ela');
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.igual((select count(*) from doe_alertas), 0::bigint, 'nem quem vê tudo vê o alerta dos outros');
delete from doe_alertas;
set role postgres;
select teste.igual((select count(*) from doe_alertas), 2::bigint, 'ninguém apagou o alerta dos outros');
set role authenticated;
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into mensagens (destino, para_pessoa, texto, cor) values ('pessoa', '00000000-0000-0000-0000-00000000000c', 'Oi Carla', 'vermelho');
select teste.falha($$insert into mensagens (destino, para_pessoa, texto, cor) values ('pessoa', '00000000-0000-0000-0000-00000000000c', 'x', 'preto')$$, 'cor de mensagem fora da lista');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select cor from mensagens where texto = 'Oi Carla'), 'vermelho', 'quem recebe vê a cor escolhida (vermelha também)');
select teste.como('00000000-0000-0000-0000-00000000000b');
delete from mensagens where texto = 'Oi Carla';
select teste.como('00000000-0000-0000-0000-00000000000d');
insert into doe_edicoes (cd_jornal, numero, data, pdf_url) values (1, '1', current_date - 40, 'https://portal.doe.sea.sc.gov.br/repositorio/x.pdf'), (2, '2', current_date, 'https://portal.doe.sea.sc.gov.br/repositorio/y.pdf');
insert into doe_publicacoes (id, data, termos) values (77, current_date - 40, '{Indaial}');
select teste.igual(limpar_doe(30), 1, 'apaga as publicações com mais de 30 dias');
select teste.igual((select count(*) from doe_edicoes), 1::bigint, 'e as edições antigas');
-- Post-it da equipe: só quem é da equipe (ou quem escreveu) vê; o Administrativo sem a equipe não vê mais.
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from postits where equipe_id is not null), 1::bigint, 'quem é da equipe vê o post-it');
insert into postits (texto, equipe_id) values ('para apagar', (select id from equipes where nome = 'Alimentos'));
delete from postits where texto = 'para apagar';
select teste.igual((select count(*) from postits where texto = 'para apagar'), 0::bigint, 'quem criou apaga o post-it da equipe');
-- Histórico: só o Administrador.
select teste.como('00000000-0000-0000-0000-00000000000d');
select teste.igual((select count(*) from atividades), 0::bigint, 'administrativo não vê o histórico');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) > 0 from atividades), true, 'administrador vê o histórico');
-- Senha padrão: a pessoa só desliga o aviso de troca, não liga.
update perfis set trocar_senha = true where id = '00000000-0000-0000-0000-00000000000a';
select teste.igual((select trocar_senha from perfis where id = '00000000-0000-0000-0000-00000000000a'), false, 'usuário não liga o aviso de troca de senha');
-- Dados pessoais: só a própria pessoa vê.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into dados_pessoais (id, dados) values ('00000000-0000-0000-0000-00000000000b', '{"cpf":"000.000.000-00"}');
select teste.falha($$insert into dados_pessoais (id, dados) values ('00000000-0000-0000-0000-00000000000c', '{}')$$, 'gravar dados pessoais de outra pessoa');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from dados_pessoais), 0::bigint, 'nem o administrador vê os dados pessoais dos outros');
-- Informes: curtidas de cada um.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into informe_reacoes (informe_id, tipo) select id, 'gostei' from informes limit 1;
select teste.falha($$insert into informe_reacoes (informe_id, usuario_id, tipo) select id, '00000000-0000-0000-0000-00000000000c', 'gostei' from informes limit 1$$, 'curtir no nome de outra pessoa');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from informe_reacoes), 1::bigint, 'todos veem quem curtiu');
delete from informe_reacoes;
select teste.igual((select count(*) from informe_reacoes), 1::bigint, 'não apaga a curtida de outro');
-- Arquivos: o caminho começa pelo id de quem envia.
insert into arquivos (nome, caminho) values ('roteiro.pdf', '00000000-0000-0000-0000-00000000000c/1-roteiro.pdf');
select teste.falha($$insert into arquivos (nome, caminho) values ('x.pdf', '00000000-0000-0000-0000-00000000000b/2-x.pdf')$$, 'arquivo na pasta de outra pessoa');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from arquivos), 1::bigint, 'todos veem os arquivos');
delete from arquivos;
select teste.igual((select count(*) from arquivos), 1::bigint, 'fiscal não apaga o arquivo de outro');
-- Ruas: só quem vê tudo cadastra.
select teste.falha($$insert into enderecos (logradouro) values ('Rua Teste')$$, 'fiscal cadastrando rua');
select teste.como('00000000-0000-0000-0000-00000000000d');
insert into enderecos (logradouro) values ('Rua Tiradentes');
select teste.igual((select count(*) from enderecos), 1::bigint, 'administrativo cadastra rua');
-- Aba Arquivos: só quem não é Fiscal muda nome e descrição; o texto de arquivo antigo qualquer liberado guarda uma vez.
select teste.como('00000000-0000-0000-0000-00000000000b');
update arquivos set nome = 'mudado.pdf', descricao = 'tentativa';
select teste.igual((select nome from arquivos limit 1), 'roteiro.pdf', 'fiscal não muda o nome na aba Arquivos');
select arquivo_guardar_texto((select id from arquivos limit 1), '4721-1/02 | Padaria');
select arquivo_guardar_texto((select id from arquivos limit 1), 'outro texto');
select teste.igual((select texto from arquivos limit 1), '4721-1/02 | Padaria', 'texto guardado só quando estava vazio');
select teste.como('00000000-0000-0000-0000-00000000000d');
update arquivos set nome = 'Roteiro de padarias.pdf', descricao = 'Usado nas vistorias de padaria';
select teste.igual((select descricao from arquivos limit 1), 'Usado nas vistorias de padaria', 'administrativo muda nome e descrição');
select teste.falha($$update arquivos set descricao = repeat('x', 2001)$$, 'descrição até 2000 letras');
update arquivos set aba = 'legislacao';
-- Arquivos da Legislação: qualquer liberado ajusta área e título (tabela editável).
select teste.como('00000000-0000-0000-0000-00000000000b');
update arquivos set area = 'Alimentos', titulo = 'Roteiro de inspeção';
select teste.igual((select area from arquivos limit 1), 'Alimentos', 'fiscal ajusta a área de um arquivo');
select teste.falha($$update arquivos set aba = 'outra'$$, 'aba só arquivos ou legislacao');
update arquivos set texto = 'Art. 5º A área de manipulação deve ter lavatório exclusivo.';
select teste.igual((select count(*) from buscar_arquivos('MANIPULACAO lavatorio', 'legislacao')), 1::bigint, 'busca dentro do arquivo sem acento');
select teste.igual((select count(*) from buscar_arquivos('manipulação geladeira', 'legislacao')), 0::bigint, 'busca exige todas as palavras');
select teste.igual((select count(*) from buscar_arquivos('lavatório', 'arquivos')), 0::bigint, 'busca só na aba pedida');
select teste.igual((select trecho like '%manipulação%' from buscar_arquivos('manipulacao', 'legislacao')), true, 'trecho do achado');
select teste.falha($$update arquivos set aba = 'arquivos'$$, 'fiscal não traz arquivo para a aba Arquivos');
select teste.como('00000000-0000-0000-0000-00000000000d');
update arquivos set aba = 'arquivos';
select teste.como('00000000-0000-0000-0000-00000000000b');
-- Modelos de Documentos RH: Fiscal usa, mas não inclui.
select teste.falha($$insert into rh_modelos (nome, texto) values ('Modelo X', 'Eu {{Nome completo}}')$$, 'fiscal incluindo modelo de documento');
select teste.como('00000000-0000-0000-0000-00000000000d');
insert into rh_modelos (nome, texto) values ('Modelo X', 'Eu {{Nome completo}}');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from rh_modelos), 1::bigint, 'fiscal vê os modelos');
delete from rh_modelos;
select teste.igual((select count(*) from rh_modelos), 1::bigint, 'fiscal não apaga modelo');
-- Histórico de documentos gerados: só a própria pessoa vê.
insert into rh_documentos (modelo, modelo_nome, valores) values ('ferias', 'Férias', '{"cpf":"000.000.000-00"}');
select teste.falha($$insert into rh_documentos (usuario_id, modelo) values ('00000000-0000-0000-0000-00000000000c', 'ferias')$$, 'documento no nome de outra pessoa');
select teste.igual((select count(*) from rh_documentos), 1::bigint, 'a pessoa vê os próprios documentos');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from rh_documentos), 0::bigint, 'nem o administrador vê os documentos dos outros');

-- Mensagens: para uma pessoa, uma equipe ou todos; quem enviou vê quem leu.
select teste.como('00000000-0000-0000-0000-00000000000a');
insert into mensagens (id, destino, para_pessoa, assunto, texto) values ('00000000-0000-0000-0000-0000000000f1', 'pessoa', '00000000-0000-0000-0000-00000000000b', 'Oi', 'só para o Bruno');
insert into mensagens (destino, para_equipe, texto) values ('equipe', (select id from equipes where nome = 'Alimentos'), 'para Alimentos');
insert into mensagens (destino, texto) values ('todos', 'para todos');
select teste.falha($$insert into mensagens (remetente, destino, texto) values ('00000000-0000-0000-0000-00000000000b', 'todos', 'em nome de outro')$$, 'mensagem em nome de outra pessoa');
select teste.falha($$insert into mensagens (destino, texto) values ('pessoa', 'sem destinatário')$$, 'mensagem para pessoa sem dizer quem');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from mensagens), 3::bigint, 'Bruno recebe a dele, a da equipe e a de todos');
insert into mensagem_leituras (mensagem_id) select id from mensagens where destino = 'pessoa';
select teste.falha($$insert into mensagem_leituras (mensagem_id, usuario_id) select id, '00000000-0000-0000-0000-00000000000c' from mensagens where destino = 'todos'$$, 'marcar leitura no nome de outra pessoa');
delete from mensagens;
select teste.igual((select count(*) from mensagens), 3::bigint, 'quem recebeu não apaga a mensagem dos outros');
select teste.como('00000000-0000-0000-0000-00000000000c');
select teste.igual((select count(*) from mensagens), 1::bigint, 'Carla, de outra equipe, só vê a de todos');
select teste.falha($$insert into mensagem_leituras (mensagem_id) values ('00000000-0000-0000-0000-0000000000f1')$$, 'marcar como lida mensagem que não recebeu');
insert into mensagem_leituras (mensagem_id) select id from mensagens;
select teste.igual((select count(*) from mensagem_leituras), 1::bigint, 'Carla só vê a própria leitura');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from mensagem_leituras), 2::bigint, 'quem enviou vê quem leu');
select teste.igual((select count(*) from mensagens), 3::bigint, 'quem enviou vê as próprias mensagens');
delete from mensagens where destino = 'todos';
select teste.igual((select count(*) from mensagens), 2::bigint, 'quem enviou apaga');

-- Post-its: quem vê todas as equipes não cria nem vê post-it de equipe que não é a dele.
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.falha($$insert into postits (texto, equipe_id) values ('recado', (select id from equipes where nome = 'Alimentos'))$$, 'administrador criando post-it de equipe que não é a dele');
insert into postits (texto, cor) values ('lembrete da Ana', 'vermelho');
select teste.igual((select count(*) from postits), 1::bigint, 'administrador só vê o próprio post-it');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select count(*) from postits where texto = 'lembrete da Ana'), 0::bigint, 'post-it pessoal só para quem criou');
-- Ruas de Indaial (OpenStreetMap): só o Administrador grava; todos os liberados leem.
select teste.falha($$select osm_gravar('ruas', '[{"logradouro":"Rua X"}]', gen_random_uuid())$$, 'fiscal gravando ruas');
select teste.como('00000000-0000-0000-0000-00000000000a');
select osm_gravar('ruas', '[{"logradouro":"Rua Tiradentes","bairro":"Centro","tipo":"Residencial","extensao_m":1990,"bairros":["Centro"],"osm_ids":[10,11],"geometria":{"type":"MultiLineString","coordinates":[]}},{"logradouro":"BR-470","ref":"BR-470","rodovia":"Federal"}]', '00000000-0000-0000-0000-0000000000c1');
select osm_gravar('numeros', '[{"osm_id":"n100","rua":"Rua Tiradentes","numero":"120","cep":"89082-000","complemento":"Sala 2","bairro":"Centro","lat":-26.93,"lon":-49.23}]', '00000000-0000-0000-0000-0000000000c1');
select osm_gravar('bairros', '[{"osm_id":"r500","nome":"Centro","tipo":"Bairro","limites":true,"area_km2":27.5,"ruas":1}]', '00000000-0000-0000-0000-0000000000c1');
select teste.igual((osm_finalizar('00000000-0000-0000-0000-0000000000c1')->>'rodovias'), '1', 'rodovia guardada');
select teste.igual((select count(*) from enderecos), 2::bigint, 'ruas antigas apagadas, novas guardadas');
select teste.igual((select bairros from enderecos where logradouro = 'Rua Tiradentes'), array['Centro'], 'bairros da rua');
select teste.falha($$select osm_finalizar(gen_random_uuid())$$, 'finalizar sem ter gravado nada não apaga tudo');
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.igual((select cep from endereco_numeros where rua = 'Rua Tiradentes'), '89082-000', 'fiscal lê os endereços');
select teste.igual((select count(*) from bairros), 1::bigint, 'fiscal lê os bairros');
select teste.falha($$insert into bairros (osm_id, nome) values ('x', 'y')$$, 'fiscal gravando bairro direto');

-- Colinhas: todos os liberados criam e editam; apagar só quem criou ou quem vê tudo.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into colinhas (categoria, titulo, linhas) values ('Alimentos', 'Legislação de alimentos', '[{"t":"h","p":[{"x":"Lei 121/11","b":1}]},{"t":"p","p":[{"x":"Carteira de saúde: "},{"x":"art. 87","b":1}]}]');
select teste.igual((select texto from colinhas where titulo = 'Legislação de alimentos'), E'Lei 121/11\nCarteira de saúde: art. 87', 'texto simples para a busca');
select teste.igual((select criado_por from colinhas where titulo = 'Legislação de alimentos'), '00000000-0000-0000-0000-00000000000b'::uuid, 'colinha guarda quem criou');
select teste.como('00000000-0000-0000-0000-00000000000c');
update colinhas set linhas = '[{"t":"p","p":[{"x":"mudado pela Carla"}]}]' where titulo = 'Legislação de alimentos';
select teste.igual((select atualizado_por from colinhas where titulo = 'Legislação de alimentos'), '00000000-0000-0000-0000-00000000000c'::uuid, 'fiscal de outra equipe edita a colinha');
delete from colinhas where titulo = 'Legislação de alimentos';
select teste.igual((select count(*) from colinhas), 1::bigint, 'quem não criou e é Fiscal não apaga');
select teste.falha($$insert into colinhas (categoria, titulo, linhas) values ('', 'x', '[]')$$, 'colinha sem categoria');
select teste.falha($$insert into colinhas (categoria, titulo, linhas) values ('A', 'x', '{}')$$, 'linhas que não são lista');
select teste.como('00000000-0000-0000-0000-00000000000d');
delete from colinhas where titulo = 'Legislação de alimentos';
select teste.igual((select count(*) from colinhas), 0::bigint, 'Administrativo apaga');

-- Áreas novas da Legislação e conferência de arquivo com o mesmo conteúdo.
select teste.como('00000000-0000-0000-0000-00000000000b');
insert into areas (nome) values ('Água para consumo');
select teste.falha($$insert into areas (nome) values ('agua PARA consumo')$$, 'área repetida (sem acento, maiúsculas)');
select teste.igual((select criado_por from areas), '00000000-0000-0000-0000-00000000000b'::uuid, 'área guarda quem criou');
insert into arquivos (aba, nome, caminho, texto) values ('legislacao', 'rdc216.pdf', '00000000-0000-0000-0000-00000000000b/9-rdc216.pdf',
  'RESOLUÇÃO RDC Nº 216, DE 15 DE SETEMBRO DE 2004. Dispõe sobre Regulamento Técnico de Boas Práticas para Serviços de Alimentação. ' || repeat('Art. 1º Os manipuladores devem lavar as mãos. Art. 2º As instalações sanitárias não se comunicam com a área de preparação. ', 20) || 'Art. 50. Esta resolução entra em vigor na data de sua publicação.');
select teste.igual((select igual from arquivos_iguais('Ministério da Saúde - Página 1
Resolução RDC nº 216, de 15 de setembro de 2004 - Dispõe sobre   Regulamento Técnico de Boas Práticas para Serviços de Alimentação.
' || repeat('Art. 1º Os manipu-
ladores devem lavar as mãos.
Art. 2º As instalações sanitárias não se comunicam com a área de preparação.
', 20) || 'Art. 50. Esta resolução entra em vigor na data de sua publicação.')), false, 'mesmo teor em outro formato: parecido');
select teste.igual((select igual from arquivos_iguais((select texto from arquivos where nome = 'rdc216.pdf'))), true, 'texto idêntico');
select teste.igual((select count(*) from arquivos_iguais(repeat('Art. 9º Texto bem diferente sobre piscinas e academias de ginástica. ', 20))), 0::bigint, 'texto diferente não acusa');
select teste.igual((select count(*) from arquivos_iguais((select texto from arquivos where nome = 'rdc216.pdf'), 'arquivos')), 0::bigint, 'só compara na mesma aba');
select teste.como('00000000-0000-0000-0000-00000000000a');
delete from areas;
select teste.igual((select count(*) from areas), 0::bigint, 'quem vê tudo apaga a área');


-- Aviso de aniversário: só quem vê tudo marca; o informe sai no dia (dia e mês), uma vez por ano.
select teste.como('00000000-0000-0000-0000-00000000000b');
select teste.falha($$update perfis set aniversario = true where id = '00000000-0000-0000-0000-00000000000b'$$, 'Fiscal marca o próprio aniversário');
insert into dados_pessoais (id, dados) values ('00000000-0000-0000-0000-00000000000b',
  jsonb_build_object('nascimento', '1990-' || to_char((now() at time zone 'America/Sao_Paulo')::date, 'MM-DD')))
  on conflict (id) do update set dados = excluded.dados;
select teste.igual((select count(*) from aniversarios()), 0::bigint, 'Fiscal não vê os aniversários');
select teste.igual(postar_aniversarios(), 0, 'Fiscal não posta');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select dia_mes from aniversarios() where id = '00000000-0000-0000-0000-00000000000b'), null::text, 'sem o aviso marcado, o dia não aparece');
select teste.igual((select tem_data from aniversarios() where id = '00000000-0000-0000-0000-00000000000b'), true, 'mas mostra que há data');
update perfis set aniversario = true where id = '00000000-0000-0000-0000-00000000000b';
select teste.igual((select dia_mes from aniversarios() where id = '00000000-0000-0000-0000-00000000000b'), to_char((now() at time zone 'America/Sao_Paulo')::date, 'MM-DD'), 'com o aviso marcado, dia e mês');
select teste.igual((select count(*) from informes where automatico = 'aniversario'), 1::bigint, 'ao marcar a caixa no dia, os parabéns saem na hora');
select teste.igual(postar_aniversarios(), 0, 'não repete no mesmo ano');
select teste.como('00000000-0000-0000-0000-00000000000b');
update dados_pessoais set dados = dados || '{"cpf":"1"}' where id = '00000000-0000-0000-0000-00000000000b';
select teste.igual((select count(*) from informes where automatico = 'aniversario'), 1::bigint, 'salvar o perfil de novo não repete');
select teste.como('00000000-0000-0000-0000-00000000000a');
select teste.igual((select count(*) from informes where automatico = 'aniversario' and criado_por is null and texto not like '%1990%'), 1::bigint, 'informe sem autor e sem o ano');
select teste.igual((select titulo from informes where automatico = 'aniversario'), 'Parabéns, ' || (select nome from perfis where id = '00000000-0000-0000-0000-00000000000b') || '!', 'título com o nome');
reset role;
delete from informes where automatico = 'aniversario';
update dados_pessoais set dados = '{}' where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
select teste.igual((select count(*) from informes where automatico = 'aniversario'), 0::bigint, 'sem data, sem parabéns');
select teste.como('00000000-0000-0000-0000-00000000000b');
update dados_pessoais set dados = jsonb_build_object('nascimento', '1990-' || to_char((now() at time zone 'America/Sao_Paulo')::date, 'MM-DD')) where id = '00000000-0000-0000-0000-00000000000b';
select teste.igual((select count(*) from informes where automatico = 'aniversario'), 1::bigint, 'preencher a data depois de marcada a caixa também posta na hora');
select teste.como('00000000-0000-0000-0000-00000000000a');
reset role;
delete from informes where automatico = 'aniversario';
set role authenticated;
update perfis set aniversario = false where id = '00000000-0000-0000-0000-00000000000b';

reset role;
select teste.igual((select count(*) from atividades where tabela = 'colinhas'), 3::bigint, 'colinhas entram no histórico');

-- Manutenção: ajustes e tabelas só o Administrador; textos dos modelos, quem vê tudo; campos extras; saúde do app.
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'fabio.f@fiscaliza.local', '{"criado_pelo_app":"sim"}', '{}'), ('00000000-0000-0000-0000-0000000000f2', 'celia.c@fiscaliza.local', '{"criado_pelo_app":"sim"}', '{}');
update perfis set nivel = 'fiscal', ativo = true, equipe_id = (select id from equipes order by nome limit 1) where id = '00000000-0000-0000-0000-0000000000f1';
update perfis set nivel = 'coordenacao', ativo = true where id = '00000000-0000-0000-0000-0000000000f2';
set role authenticated;
select teste.como('00000000-0000-0000-0000-0000000000f2');
select teste.falha($$update configuracoes set valor = '{"cor":"#1d4ed8"}' where chave = 'ajustes'$$, 'Coordenação não muda os ajustes do app');
select teste.falha($$update configuracoes set valor = '{"inss":[]}' where chave = 'folha_tabelas'$$, 'Coordenação não muda as tabelas da Folha');
update configuracoes set valor = '{"ferias":{"nome":"Férias"}}' where chave = 'rh_modelos_ajustes';
select teste.igual((select valor #>> '{ferias,nome}' from configuracoes where chave = 'rh_modelos_ajustes'), 'Férias', 'Coordenação muda o texto dos modelos');
select teste.falha($$select saude_do_app()$$, 'saúde do app só para o Administrador');
select teste.como('00000000-0000-0000-0000-0000000000f1');
update configuracoes set valor = '{}' where chave = 'rh_modelos_ajustes';
select teste.igual((select valor #>> '{ferias,nome}' from configuracoes where chave = 'rh_modelos_ajustes'), 'Férias', 'Fiscal não muda o texto dos modelos');
insert into retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id, extras) values ('Extra Teste', '2026-12-01', 30, (select equipe_id from perfis where id = '00000000-0000-0000-0000-0000000000f1'), '{"c_1":"123"}');
select teste.igual((select extras ->> 'c_1' from retornos where estabelecimento = 'Extra Teste'), '123', 'Fiscal preenche o campo extra');
select teste.falha($$update retornos set extras = '[]' where estabelecimento = 'Extra Teste'$$, 'extras precisa ser um objeto');
select teste.como('00000000-0000-0000-0000-00000000000a');
update configuracoes set valor = '{"cor":"#1d4ed8"}' where chave = 'ajustes';
select teste.igual((select valor ->> 'cor' from configuracoes where chave = 'ajustes'), '#1d4ed8', 'Administrador muda os ajustes');
select teste.falha($$update configuracoes set valor = '"x"' where chave = 'ajustes'$$, 'ajuste que não é objeto');
select teste.igual((select (saude_do_app() ->> 'banco')::bigint > 0), true, 'Administrador vê a saúde do app');
reset role;
select teste.igual((select resumo from atividades where tabela = 'configuracoes' order by id desc limit 1), 'Ajustes do app', 'o histórico mostra o nome do ajuste, não o conteúdo');
select 'regras ok';
