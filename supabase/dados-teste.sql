-- Dados de TESTE (fictícios): 2 fiscais em cada equipe, com agenda, retornos, informes e post-its.
-- Rodar no SQL Editor depois do configuracoes-arquivos-informes.sql. Pode rodar de novo: o que já existe é mantido.
-- Todos os nomes têm "Teste" e os estabelecimentos são inventados. Senha de todos: 12345678 (troca obrigatória ao entrar).
-- Para tirar tudo depois: apagar-dados-teste.sql.

do $$
declare
  p record;
  uid uuid;
  eq uuid;
  semana date := current_date - ((extract(isodow from current_date)::int) - 1); -- segunda desta semana
begin
  for p in select * from (values
    ('paula.tr',    'Paula Teste Ramos',      'Alimentos'),
    ('rafael.tm',   'Rafael Teste Moura',     'Alimentos'),
    ('juliana.tk',  'Juliana Teste Kraus',    'Interesse à Saúde'),
    ('marcos.tl',   'Marcos Teste Lenz',      'Interesse à Saúde'),
    ('beatriz.th',  'Beatriz Teste Hoffmann', 'Saúde'),
    ('diego.ts',    'Diego Teste Schmitt',    'Saúde')
  ) as t(usuario, nome, equipe) loop
    select id into eq from public.equipes where nome = p.equipe;
    if eq is null then raise exception 'Equipe % não existe.', p.equipe; end if;
    select id into uid from auth.users where email = p.usuario || '@fiscaliza.local';
    if uid is null then
      uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                              raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                              confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', p.usuario || '@fiscaliza.local',
              extensions.crypt('12345678', extensions.gen_salt('bf')), now(),
              jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'criado_pelo_app', 'sim', 'teste', 'sim'),
              jsonb_build_object('nome', p.nome, 'usuario', p.usuario), now(), now(), '', '', '', '');
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text,
              jsonb_build_object('sub', uid::text, 'email', p.usuario || '@fiscaliza.local', 'email_verified', true),
              'email', now(), now(), now());
    end if;
    update public.perfis set nome = p.nome, nivel = 'fiscal', equipe_id = eq, ativo = true, trocar_senha = true where id = uid;
  end loop;

  -- Só cria a agenda, os retornos e o resto na primeira vez.
  if exists (select 1 from public.retornos r join public.perfis f on f.id = r.criado_por where f.usuario = 'paula.tr') then return; end if;

  insert into public.agendamentos (titulo, dia, hora, duracao_min, equipe_id, equipes, endereco, observacao, criado_por)
  select a.titulo, semana + a.d, a.h::time, a.dur, e.id, array[e.id], a.endereco, a.obs, f.id
  from (values
    ('Vistoria Padaria Exemplo Pão Quente', 0, '08:30', 60, 'Alimentos', 'paula.tr', 'Rua Tiradentes, 1200, Centro', 'Levar termômetro'),
    ('Coleta de amostras - Mercado Fictício Bom Preço', 1, '09:00', 90, 'Alimentos', 'rafael.tm', 'Rua Marechal Floriano, 450, Centro', ''),
    ('Vistoria Restaurante Teste Sabor do Vale', 3, '14:00', 60, 'Alimentos', 'paula.tr', 'Avenida Brasil, 800', 'Retorno da notificação'),
    ('Salão de Beleza Teste Bella', 1, '13:30', 60, 'Interesse à Saúde', 'juliana.tk', 'Rua Getúlio Vargas, 300, Centro', ''),
    ('Academia Exemplo Forma Livre', 2, '10:00', 60, 'Interesse à Saúde', 'marcos.tl', 'Rua das Palmeiras, 150', 'Alvará sanitário novo'),
    ('Creche Exemplo Arco-Íris', 4, '08:00', 120, 'Interesse à Saúde', 'juliana.tk', 'Rua Blumenau, 990', ''),
    ('Clínica Odontológica Exemplo Sorriso', 2, '13:00', 90, 'Saúde', 'beatriz.th', 'Rua Tiradentes, 2100', 'Conferir autoclave'),
    ('Farmácia Teste Vida', 3, '09:30', 60, 'Saúde', 'diego.ts', 'Rua Marechal Floriano, 1500', ''),
    ('Reunião da equipe', 4, '15:00', 60, 'Saúde', 'diego.ts', '', 'Sala da Vigilância'),
    ('Vistoria Lanchonete Exemplo Cantinho', 7, '08:30', 60, 'Alimentos', 'rafael.tm', 'Rua Getúlio Vargas, 1750', ''),
    ('Estúdio de Tatuagem Teste Arte', 8, '14:00', 60, 'Interesse à Saúde', 'marcos.tl', 'Rua Blumenau, 220', ''),
    ('Laboratório Exemplo Análises', 9, '10:00', 90, 'Saúde', 'beatriz.th', 'Avenida Brasil, 2500', '')
  ) as a(titulo, d, h, dur, equipe, usuario, endereco, obs)
  join public.equipes e on e.nome = a.equipe join public.perfis f on f.usuario = a.usuario;

  insert into public.retornos (estabelecimento, endereco, data_vistoria, dias_retorno, observacao, equipe_id, fiscal_id, criado_por, em_contato)
  select r.est, r.endereco, current_date - r.antes, r.dias, r.obs, e.id, f.id, f.id, r.contato
  from (values
    ('Padaria Exemplo Pão Quente', 'Rua Tiradentes, 1200, Centro', 40, 30, 'Enviar análise da água', 'Alimentos', 'paula.tr', true),
    ('Mercado Fictício Bom Preço', 'Rua Marechal Floriano, 450, Centro', 20, 10, 'Trocar o termômetro da câmara fria', 'Alimentos', 'rafael.tm', false),
    ('Restaurante Teste Sabor do Vale', 'Avenida Brasil, 800', 5, 15, 'Carteiras de saúde dos funcionários', 'Alimentos', 'paula.tr', false),
    ('Salão de Beleza Teste Bella', 'Rua Getúlio Vargas, 300, Centro', 35, 30, 'Registro da esterilização', 'Interesse à Saúde', 'juliana.tk', false),
    ('Academia Exemplo Forma Livre', 'Rua das Palmeiras, 150', 3, 30, 'Responsável técnico', 'Interesse à Saúde', 'marcos.tl', false),
    ('Clínica Odontológica Exemplo Sorriso', 'Rua Tiradentes, 2100', 25, 15, 'Laudo da autoclave', 'Saúde', 'beatriz.th', false),
    ('Farmácia Teste Vida', 'Rua Marechal Floriano, 1500', 10, 60, 'Plano de gerenciamento de resíduos', 'Saúde', 'diego.ts', false)
  ) as r(est, endereco, antes, dias, obs, equipe, usuario, contato)
  join public.equipes e on e.nome = r.equipe join public.perfis f on f.usuario = r.usuario;

  insert into public.informes (titulo, texto, cor, criado_por)
  select i.titulo, i.texto, i.cor, f.id from (values
    ('Reunião geral', 'Reunião geral da Vigilância na sexta às 9h, na sala de reuniões. (teste)', 'azul', 'diego.ts'),
    ('Termômetros novos', 'Chegaram os termômetros novos. Retirar com a Paula. (teste)', 'verde', 'paula.tr')
  ) as i(titulo, texto, cor, usuario) join public.perfis f on f.usuario = i.usuario;

  insert into public.postits (texto, cor, equipe_id, criado_por)
  select pt.texto, pt.cor, e.id, f.id from (values
    ('Ligar para a Padaria Exemplo sobre a análise da água', 'amarelo', null, 'paula.tr'),
    ('Escala de plantão do mês no mural', 'verde', 'Alimentos', 'rafael.tm'),
    ('Levar o roteiro de inspeção de salões', 'azul', 'Interesse à Saúde', 'juliana.tk'),
    ('Pedir lacres novos', 'rosa', 'Saúde', 'beatriz.th')
  ) as pt(texto, cor, equipe, usuario) join public.perfis f on f.usuario = pt.usuario left join public.equipes e on e.nome = pt.equipe;
end $$;
