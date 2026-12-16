-- Vigilância Sanitária: usuários com nível e equipe, visão geral, agenda, retornos e legislação.
-- Rodar DEPOIS do setup.sql, uma vez (SQL Editor → New query → colar tudo → Run). Pode rodar de novo sem problema.
--
-- Níveis: pendente (acabou de se cadastrar, ainda não liberado), fiscal, administrativo, coordenacao, administrador.
-- - Fiscal: vê e grava só o que é da sua equipe (uma equipe só).
-- - Administrativo, Coordenação e Administrador: veem e gravam o de todas as equipes, criam equipes e põem pessoas nelas.
-- - Só o Administrador dá ou tira o nível de Administrador.
-- - A primeira pessoa que se cadastrar vira Administrador.
-- Tudo que é gravado guarda quem criou e quem mudou por último (criado_por, atualizado_por) e entra no histórico.
-- A Folha de Pagamento (tabelas recibos e preferencias do setup.sql) continua só do dono: ninguém mais vê.

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------- equipes e perfis
create table if not exists public.equipes (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (char_length(nome) between 1 and 60),
  cor text not null default '#2563eb' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  criado_por uuid default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '' check (char_length(nome) <= 80),
  email text not null default '',
  nivel text not null default 'pendente' check (nivel in ('pendente', 'fiscal', 'administrativo', 'coordenacao', 'administrador')),
  equipe_id uuid references public.equipes (id) on delete set null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_em timestamptz not null default now()
);
create index if not exists perfis_equipe_idx on public.perfis (equipe_id);

alter table public.equipes drop constraint if exists equipes_criado_por_fkey;
alter table public.equipes add constraint equipes_criado_por_fkey foreign key (criado_por) references public.perfis (id) on delete set null;
alter table public.equipes drop constraint if exists equipes_atualizado_por_fkey;
alter table public.equipes add constraint equipes_atualizado_por_fkey foreign key (atualizado_por) references public.perfis (id) on delete set null;
alter table public.perfis drop constraint if exists perfis_atualizado_por_fkey;
alter table public.perfis add constraint perfis_atualizado_por_fkey foreign key (atualizado_por) references public.perfis (id) on delete set null;

insert into public.equipes (nome, cor) values ('Alimentos', '#16a34a'), ('Interesse à Saúde', '#7c3aed'), ('Saúde', '#2563eb')
on conflict (nome) do nothing;

-- Perfil criado sozinho no cadastro. A primeira conta vira Administrador.
create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, email, nome, nivel)
  values (new.id, coalesce(new.email, ''), split_part(coalesce(new.email, ''), '@', 1),
          case when exists (select 1 from public.perfis where nivel = 'administrador') then 'pendente' else 'administrador' end)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists novo_perfil on auth.users;
create trigger novo_perfil after insert on auth.users for each row execute function public.novo_perfil();

-- Contas que já existiam antes deste arquivo.
insert into public.perfis (id, email, nome)
select u.id, coalesce(u.email, ''), split_part(coalesce(u.email, ''), '@', 1) from auth.users u
on conflict (id) do nothing;
update public.perfis set nivel = 'administrador'
where id = (select id from public.perfis order by criado_em limit 1)
  and not exists (select 1 from public.perfis where nivel = 'administrador');

-- Funções usadas nas regras (rodam com permissão própria para ler o perfil sem cair nas regras).
create or replace function public.meu_nivel() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nivel from public.perfis where id = auth.uid() and ativo), 'pendente')
$$;
create or replace function public.minha_equipe() returns uuid
language sql stable security definer set search_path = '' as $$
  select equipe_id from public.perfis where id = auth.uid() and ativo
$$;
create or replace function public.liberado() returns boolean
language sql stable as $$ select public.meu_nivel() <> 'pendente' $$;
create or replace function public.ve_tudo() returns boolean
language sql stable as $$ select public.meu_nivel() in ('administrativo', 'coordenacao', 'administrador') $$;
create or replace function public.pode_moderar() returns boolean
language sql stable as $$ select public.meu_nivel() in ('coordenacao', 'administrador') $$;
create or replace function public.ve_equipe(e uuid) returns boolean
language sql stable as $$ select public.liberado() and (public.ve_tudo() or (e is not null and e = public.minha_equipe())) $$;

-- Carimbo de autor e data em toda gravação. O autor vem do login; a coleta automática (sem login) passa o próprio valor.
create or replace function public.carimbo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('app.recalculo', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if tg_table_name <> 'perfis' then new.criado_por := coalesce(auth.uid(), new.criado_por); end if;
    new.criado_em := now();
  else
    if tg_table_name <> 'perfis' then new.criado_por := old.criado_por; end if;
    new.criado_em := old.criado_em;
  end if;
  new.atualizado_por := coalesce(auth.uid(), new.atualizado_por);
  new.atualizado_em := now();
  return new;
end $$;

-- Quem pode mudar o quê num perfil.
create or replace function public.guarda_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare eu text := public.meu_nivel();
begin
  if auth.uid() is null then return new; end if; -- SQL Editor / servidor
  new.email := old.email;
  if new.id <> auth.uid() and eu not in ('administrativo', 'coordenacao', 'administrador') then
    raise exception 'Sem permissão para mudar outro usuário.';
  end if;
  if new.nivel is distinct from old.nivel then
    if new.id = auth.uid() then raise exception 'Você não pode mudar o próprio nível.'; end if;
    if eu not in ('administrativo', 'coordenacao', 'administrador') then raise exception 'Sem permissão para mudar níveis.'; end if;
    if (new.nivel = 'administrador' or old.nivel = 'administrador') and eu <> 'administrador' then
      raise exception 'Só o Administrador dá ou tira o nível de Administrador.';
    end if;
  end if;
  if (new.equipe_id is distinct from old.equipe_id or new.ativo is distinct from old.ativo)
     and eu not in ('administrativo', 'coordenacao', 'administrador') then
    raise exception 'Só Administrativo, Coordenação e Administrador colocam pessoas em equipes.';
  end if;
  if new.ativo is distinct from old.ativo and old.nivel = 'administrador' and eu <> 'administrador' then
    raise exception 'Só o Administrador desativa outro Administrador.';
  end if;
  if new.ativo = false and new.id = auth.uid() then raise exception 'Você não pode desativar a própria conta.'; end if;
  return new;
end $$;

-- ---------------------------------------------------------------- visão geral
create table if not exists public.informes (
  id uuid primary key default gen_random_uuid(),
  texto text not null check (char_length(texto) between 1 and 4000),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.avisos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 160),
  texto text not null default '' check (char_length(texto) <= 4000),
  importancia text not null default 'informativo' check (importancia in ('informativo', 'atencao', 'urgente')),
  validade date,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.postits (
  id uuid primary key default gen_random_uuid(),
  texto text not null check (char_length(texto) between 1 and 1000),
  cor text not null default 'amarelo' check (cor in ('amarelo', 'verde', 'azul', 'rosa', 'laranja')),
  equipe_id uuid references public.equipes (id) on delete cascade, -- vazio = só para quem criou
  arquivado boolean not null default false,
  criado_por uuid references public.perfis (id) on delete cascade,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists postits_equipe_idx on public.postits (equipe_id);
create index if not exists postits_autor_idx on public.postits (criado_por);

-- ---------------------------------------------------------------- agenda e retornos
create table if not exists public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 160),
  dia date not null,
  hora time not null,
  duracao_min int not null default 30 check (duracao_min between 30 and 600),
  equipe_id uuid not null references public.equipes (id) on delete cascade,
  participantes text not null default '' check (char_length(participantes) <= 300),
  observacao text not null default '' check (char_length(observacao) <= 2000),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists agendamentos_dia_idx on public.agendamentos (dia, equipe_id);

create table if not exists public.retornos (
  id uuid primary key default gen_random_uuid(),
  estabelecimento text not null check (char_length(estabelecimento) between 1 and 200),
  endereco text not null default '' check (char_length(endereco) <= 300),
  data_vistoria date not null,
  dias_retorno int not null check (dias_retorno between 0 and 3650),
  data_retorno date, -- vistoria + dias + o número da configuração 'retorno_dias_extra' (1 = como a planilha); calculada pelo banco
  concluido_em date,
  observacao text not null default '' check (char_length(observacao) <= 2000),
  equipe_id uuid not null references public.equipes (id) on delete cascade,
  fiscal_id uuid references public.perfis (id) on delete set null,
  anterior_id uuid references public.retornos (id) on delete set null,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists retornos_equipe_idx on public.retornos (equipe_id, data_retorno);
alter table public.retornos alter column data_retorno drop expression if exists;

-- Configurações que valem para todos (hoje: o número somado na conta da data de retorno).
create table if not exists public.configuracoes (
  chave text primary key,
  valor jsonb not null,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes (chave, valor) values ('retorno_dias_extra', '1') on conflict (chave) do nothing;

create or replace function public.dias_extra_retorno() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (valor #>> '{}')::int from public.configuracoes where chave = 'retorno_dias_extra'), 1)
$$;
create or replace function public.calcular_retorno() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.data_retorno := new.data_vistoria + new.dias_retorno + public.dias_extra_retorno();
  return new;
end $$;
drop trigger if exists calcular_retorno on public.retornos;
create trigger calcular_retorno before insert or update of data_vistoria, dias_retorno on public.retornos
  for each row execute function public.calcular_retorno();
update public.retornos set data_retorno = data_vistoria + dias_retorno + public.dias_extra_retorno()
  where data_retorno is distinct from data_vistoria + dias_retorno + public.dias_extra_retorno();

-- Ao mudar o número, todas as linhas são recalculadas (sem mudar o autor nem encher o histórico).
create or replace function public.recalcular_retornos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.chave = 'retorno_dias_extra' and new.valor is distinct from old.valor then
    perform set_config('app.recalculo', '1', true);
    update public.retornos set data_retorno = data_vistoria + dias_retorno + (new.valor #>> '{}')::int
      where data_retorno is distinct from data_vistoria + dias_retorno + (new.valor #>> '{}')::int;
    perform set_config('app.recalculo', '', true);
  end if;
  return null;
end $$;
drop trigger if exists recalcular_retornos on public.configuracoes;
create trigger recalcular_retornos after update on public.configuracoes for each row execute function public.recalcular_retornos();

-- ---------------------------------------------------------------- legislação
-- Busca em português sem acento: "sanitario" acha "sanitário", "alimentos" acha "alimento".
do $$ begin
  if not exists (select 1 from pg_ts_config where cfgname = 'pt_busca') then
    create text search configuration public.pt_busca (copy = pg_catalog.portuguese);
    alter text search configuration public.pt_busca alter mapping for hword, hword_part, word with extensions.unaccent, portuguese_stem;
  end if;
end $$;

create or replace function public.sem_acento(t text) returns text
language sql immutable parallel safe set search_path = '' as $$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))) $$;

create table if not exists public.normas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (char_length(tipo) between 1 and 60),          -- Lei, Decreto, RDC, Portaria, Resolução...
  numero text not null default '' check (char_length(numero) <= 40),
  ano int check (ano between 1800 and 2200),
  data date,
  esfera text not null default 'federal' check (esfera in ('federal', 'sc', 'municipal')),
  orgao text not null default '' check (char_length(orgao) <= 120),
  ementa text not null default '' check (char_length(ementa) <= 4000),
  situacao text not null default 'vigente' check (situacao in ('vigente', 'alterada', 'revogada')),
  url text check (url is null or url ~ '^https?://'),
  assuntos text[] not null default '{}',
  fonte text not null default 'manual',     -- manual, endereço importado ou nome da coleta
  texto_hash text,
  texto_conferido_em timestamptz,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now(),
  busca tsvector generated always as (
    setweight(to_tsvector('public.pt_busca', coalesce(tipo, '') || ' ' || coalesce(numero, '')), 'A') ||
    setweight(to_tsvector('public.pt_busca', coalesce(ementa, '')), 'A')) stored
);
create unique index if not exists normas_url_idx on public.normas (url) where url is not null;
create index if not exists normas_busca_idx on public.normas using gin (busca);

-- Cada artigo (ou título, capítulo, seção, anexo) é uma linha: a busca diz em qual artigo achou.
-- Trechos revogados ficam entre ~~ e ~~ (aparecem riscados).
create table if not exists public.norma_dispositivos (
  id uuid primary key default gen_random_uuid(),
  norma_id uuid not null references public.normas (id) on delete cascade,
  ordem int not null,
  tipo text not null default 'artigo' check (tipo in ('preambulo', 'titulo', 'capitulo', 'secao', 'artigo', 'anexo', 'texto')),
  rotulo text not null default '' check (char_length(rotulo) <= 120),
  texto text not null default '',
  revogado boolean not null default false,
  busca tsvector generated always as (to_tsvector('public.pt_busca', replace(coalesce(rotulo, '') || ' ' || coalesce(texto, ''), '~~', ' '))) stored
);
create index if not exists dispositivos_norma_idx on public.norma_dispositivos (norma_id, ordem);
create index if not exists dispositivos_busca_idx on public.norma_dispositivos using gin (busca);

-- Linha do tempo da norma: publicação, alterações, revogações, regulamentações.
create table if not exists public.norma_eventos (
  id uuid primary key default gen_random_uuid(),
  norma_id uuid not null references public.normas (id) on delete cascade,
  tipo text not null check (tipo in ('publicacao', 'altera', 'inclui', 'revoga', 'revoga_parcial', 'regulamenta', 'texto_atualizado', 'outro')),
  data date,
  ano int,
  ato text not null default '' check (char_length(ato) <= 300),       -- ex.: "Lei nº 13.097, de 2015"
  ato_url text check (ato_url is null or ato_url ~ '^https?://'),
  norma_relacionada_id uuid references public.normas (id) on delete set null,
  dispositivos text not null default '' check (char_length(dispositivos) <= 2000),
  descricao text not null default '' check (char_length(descricao) <= 2000),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create index if not exists eventos_norma_idx on public.norma_eventos (norma_id);

-- Revogação total muda a situação da norma; alteração marca como "alterada".
create or replace function public.situacao_por_evento() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tipo = 'revoga' then update public.normas set situacao = 'revogada' where id = new.norma_id;
  elsif new.tipo in ('altera', 'inclui', 'revoga_parcial') then update public.normas set situacao = 'alterada' where id = new.norma_id and situacao = 'vigente';
  end if;
  return new;
end $$;
drop trigger if exists situacao_por_evento on public.norma_eventos;
create trigger situacao_por_evento after insert on public.norma_eventos for each row execute function public.situacao_por_evento();

-- Palavras que querem dizer a mesma coisa na busca (banheiro = sanitário...). Cada linha é um grupo.
create table if not exists public.sinonimos (
  id uuid primary key default gen_random_uuid(),
  termos text[] not null check (cardinality(termos) between 2 and 30),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);

insert into public.sinonimos (termos)
select t from (values
  (array['banheiro', 'sanitário', 'instalação sanitária', 'instalações sanitárias', 'vaso sanitário', 'toalete', 'WC', 'vestiário']),
  (array['cozinha', 'área de manipulação', 'manipulação de alimentos', 'área de preparo', 'preparação de alimentos', 'preparo de alimentos']),
  (array['funcionário', 'manipulador', 'manipuladores', 'colaborador', 'trabalhador', 'empregado']),
  (array['geladeira', 'refrigerador', 'câmara fria', 'freezer', 'congelador', 'equipamento de refrigeração']),
  (array['lixo', 'resíduo', 'resíduos sólidos', 'lixeira', 'coletor de resíduos', 'rejeito']),
  (array['pia', 'lavatório', 'cuba', 'lavabo']),
  (array['dedetização', 'controle de pragas', 'controle integrado de vetores e pragas urbanas', 'desinsetização', 'desratização', 'pragas urbanas']),
  (array['caixa d''água', 'caixa de água', 'reservatório de água', 'reservatório']),
  (array['água potável', 'água para consumo humano', 'potabilidade']),
  (array['alvará sanitário', 'alvará', 'licença sanitária', 'licenciamento sanitário', 'licença de funcionamento']),
  (array['multa', 'penalidade', 'infração sanitária', 'auto de infração', 'sanção']),
  (array['interdição', 'interditar', 'interdição cautelar', 'suspensão de atividades']),
  (array['validade', 'prazo de validade', 'vencido', 'data de validade']),
  (array['rótulo', 'rotulagem', 'etiqueta', 'embalagem']),
  (array['boas práticas', 'manual de boas práticas', 'procedimento operacional padronizado', 'POP']),
  (array['restaurante', 'serviço de alimentação', 'lanchonete', 'estabelecimento de alimentação', 'refeição']),
  (array['açougue', 'casa de carnes', 'carne', 'produtos cárneos']),
  (array['farmácia', 'drogaria', 'medicamento', 'dispensação']),
  (array['salão de beleza', 'cabeleireiro', 'estética', 'manicure', 'barbearia']),
  (array['tatuagem', 'piercing', 'pigmentação']),
  (array['clínica', 'consultório', 'serviço de saúde', 'estabelecimento de saúde', 'ambulatório']),
  (array['hospital', 'serviço hospitalar', 'internação']),
  (array['uniforme', 'vestimenta', 'touca', 'avental']),
  (array['termômetro', 'controle de temperatura', 'temperatura']),
  (array['ralo', 'sifão', 'esgoto', 'rede de esgoto']),
  (array['higienização', 'limpeza', 'desinfecção', 'sanitização']),
  (array['creche', 'escola', 'instituição de ensino', 'educação infantil']),
  (array['instituição de longa permanência', 'ILPI', 'casa de repouso', 'asilo']),
  (array['academia', 'atividade física', 'ginástica']),
  (array['piscina', 'parque aquático']),
  (array['cosmético', 'produto de higiene pessoal', 'perfume', 'saneante'])
) v(t)
where not exists (select 1 from public.sinonimos);

-- Fontes que a coleta confere: páginas oficiais com a lista de atos novos. Só os atos que ainda não estão
-- guardados e que têm a ver com vigilância sanitária são baixados.
create table if not exists public.legis_fontes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 120),
  url text not null check (url ~ '^https?://'),
  esfera text not null default 'federal' check (esfera in ('federal', 'sc', 'municipal')),
  tipo_padrao text not null default 'Lei',
  filtro_links text not null default '', -- expressão regular opcional para os links dos atos
  ativa boolean not null default true,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);

create table if not exists public.legis_coletas (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  quem uuid references public.perfis (id) on delete set null,
  novas int not null default 0,
  atualizadas int not null default 0,
  resumo text not null default '' check (char_length(resumo) <= 8000)
);

-- Busca inteligente: sem acento, por radical (alimento/alimentos), começo de palavra e sinônimos.
-- Retorna o artigo onde achou, com o trecho; as palavras achadas vêm entre os sinais \x01 e \x02.
create or replace function public.expandir_busca(q text) returns tsquery
language plpgsql stable set search_path = '' as $$
declare
  qn text := ' ' || regexp_replace(public.sem_acento(q), '[^a-z0-9]+', ' ', 'g') || ' ';
  resto text;
  partes tsquery[] := '{}';
  g record;
  alt tsquery;
  achou boolean;
  t text;
  w text;
  res tsquery;
begin
  if btrim(qn) = '' then return null; end if;
  resto := qn;
  -- 1) grupos de sinônimos cujo termo aparece na busca (o mais longo primeiro)
  for g in select s.termos from public.sinonimos s loop
    achou := false; alt := null;
    for t in select x from unnest(g.termos) x order by char_length(x) desc loop
      w := ' ' || btrim(regexp_replace(public.sem_acento(t), '[^a-z0-9]+', ' ', 'g')) || ' ';
      if position(w in resto) > 0 then achou := true; resto := replace(resto, w, ' '); end if;
    end loop;
    if achou then
      foreach t in array g.termos loop
        alt := case when alt is null then phraseto_tsquery('public.pt_busca', t) else alt || phraseto_tsquery('public.pt_busca', t) end;
      end loop;
      partes := partes || alt;
    end if;
  end loop;
  -- 2) palavras que sobraram: cada uma por radical e como começo de palavra
  for w in select x from regexp_split_to_table(btrim(resto), '\s+') x where x <> '' loop
    alt := to_tsquery('public.pt_busca', quote_literal(w) || ':*');
    if alt is null or numnode(alt) = 0 then continue; end if; -- palavra comum (de, da, para...)
    partes := partes || (alt || plainto_tsquery('public.pt_busca', w));
  end loop;
  if cardinality(partes) = 0 then return null; end if;
  res := partes[1];
  for i in 2 .. cardinality(partes) loop res := res && partes[i]; end loop;
  return res;
end $$;

create or replace function public.buscar_normas(q text, f_esfera text default null, f_situacao text default null, limite int default 60)
returns table (norma_id uuid, dispositivo_id uuid, ordem int, rotulo text, trecho text, revogado boolean, nota real)
language plpgsql stable set search_path = '' as $$
declare tq tsquery := public.expandir_busca(q);
begin
  if tq is null then return; end if;
  return query
  with hits as (
    select d.norma_id, d.id as dispositivo_id, d.ordem, d.rotulo, d.texto, d.revogado,
           ts_rank_cd(d.busca, tq) * (case when d.revogado then 0.4 else 1 end)
             + case when d.busca @@ phraseto_tsquery('public.pt_busca', q) then 1 else 0 end as nota
    from public.norma_dispositivos d
    join public.normas n on n.id = d.norma_id
    where d.busca @@ tq
      and (f_esfera is null or n.esfera = f_esfera)
      and (f_situacao is null or n.situacao = f_situacao)
    union all
    select n.id, null::uuid, -1, 'Ementa', n.ementa, false,
           ts_rank_cd(n.busca, tq) * 1.5 + case when n.busca @@ phraseto_tsquery('public.pt_busca', q) then 1 else 0 end
    from public.normas n
    where n.busca @@ tq
      and (f_esfera is null or n.esfera = f_esfera)
      and (f_situacao is null or n.situacao = f_situacao)
  )
  select h.norma_id, h.dispositivo_id, h.ordem, h.rotulo,
         ts_headline('public.pt_busca', replace(h.texto, '~~', ''), tq,
                     'StartSel=' || chr(1) || ', StopSel=' || chr(2) || ', MaxWords=40, MinWords=15, MaxFragments=2, FragmentDelimiter=" … "'),
         h.revogado, h.nota::real
  from hits h
  order by h.nota desc
  limit greatest(1, least(limite, 200));
end $$;

-- Termos que a busca usou (para mostrar "também procurei por...").
create or replace function public.termos_da_busca(q text) returns text[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct t), '{}') from public.sinonimos s, unnest(s.termos) t
  where exists (select 1 from unnest(s.termos) x
                where position(' ' || btrim(regexp_replace(public.sem_acento(x), '[^a-z0-9]+', ' ', 'g')) || ' '
                               in ' ' || regexp_replace(public.sem_acento(q), '[^a-z0-9]+', ' ', 'g') || ' ') > 0)
$$;

-- ---------------------------------------------------------------- histórico (quem fez o quê)
create table if not exists public.atividades (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  usuario_id uuid references public.perfis (id) on delete set null,
  usuario_nome text not null default '',
  tabela text not null,
  acao text not null check (acao in ('criou', 'mudou', 'apagou')),
  registro_id text,
  resumo text not null default ''
);
create index if not exists atividades_quando_idx on public.atividades (quando desc);

create or replace function public.registrar_atividade() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  quem uuid := coalesce(auth.uid(), (r ->> 'atualizado_por')::uuid);
  nome text;
  resumo text;
begin
  if tg_table_name = 'norma_dispositivos' or current_setting('app.recalculo', true) = '1' then return null; end if;
  select coalesce(nullif(p.nome, ''), p.email) into nome from public.perfis p where p.id = quem;
  if tg_table_name = 'configuracoes' then resumo := (r ->> 'chave') || ' = ' || (r ->> 'valor'); end if;
  resumo := coalesce(resumo, left(coalesce(r ->> 'titulo', r ->> 'estabelecimento', r ->> 'nome',
                          nullif(btrim(coalesce(r ->> 'tipo', '') || ' ' || coalesce(r ->> 'numero', '')), ''), r ->> 'texto', ''), 140));
  if tg_table_name = 'perfis' and tg_op = 'UPDATE' then
    resumo := coalesce(r ->> 'nome', '') || ': nível ' || (r ->> 'nivel') || ', equipe ' ||
              coalesce((select e.nome from public.equipes e where e.id = (r ->> 'equipe_id')::uuid), 'nenhuma') ||
              case when (r ->> 'ativo')::boolean then '' else ', desativado' end;
  end if;
  insert into public.atividades (usuario_id, usuario_nome, tabela, acao, registro_id, resumo)
  values (quem, coalesce(nome, case when quem is null then 'Coleta automática' else '' end), tg_table_name,
          case tg_op when 'INSERT' then 'criou' when 'UPDATE' then 'mudou' else 'apagou' end, r ->> 'id', resumo);
  return null;
end $$;

-- ---------------------------------------------------------------- gatilhos e regras de acesso
do $$
declare t text;
begin
  foreach t in array array['equipes', 'perfis', 'informes', 'avisos', 'postits', 'agendamentos', 'retornos', 'normas',
                           'norma_eventos', 'sinonimos', 'legis_fontes', 'configuracoes'] loop
    execute format('drop trigger if exists carimbo on public.%I', t);
    execute format('create trigger carimbo before insert or update on public.%I for each row execute function public.carimbo()', t);
    execute format('drop trigger if exists historico on public.%I', t);
    execute format('create trigger historico after insert or update or delete on public.%I for each row execute function public.registrar_atividade()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
drop trigger if exists guarda_perfil on public.perfis;
create trigger guarda_perfil before update on public.perfis for each row execute function public.guarda_perfil();
-- O histórico de perfis só registra mudanças (o cadastro já aparece na lista de usuários).
drop trigger if exists historico on public.perfis;
create trigger historico after update on public.perfis for each row execute function public.registrar_atividade();

-- Regras de acesso (RLS) ligadas em todas as tabelas (o bloco acima já liga; repetido aqui por clareza).
alter table public.equipes enable row level security;
alter table public.perfis enable row level security;
alter table public.informes enable row level security;
alter table public.avisos enable row level security;
alter table public.postits enable row level security;
alter table public.agendamentos enable row level security;
alter table public.retornos enable row level security;
alter table public.configuracoes enable row level security;
alter table public.normas enable row level security;
alter table public.norma_eventos enable row level security;
alter table public.sinonimos enable row level security;
alter table public.legis_fontes enable row level security;
alter table public.norma_dispositivos enable row level security;
alter table public.atividades enable row level security;
alter table public.legis_coletas enable row level security;
revoke all on public.norma_dispositivos, public.atividades, public.legis_coletas from anon;

grant select, insert, update, delete on public.equipes, public.informes, public.avisos, public.postits, public.agendamentos,
  public.retornos, public.normas, public.norma_dispositivos, public.norma_eventos, public.sinonimos, public.legis_fontes to authenticated;
grant select, update on public.perfis to authenticated;
grant select on public.atividades, public.legis_coletas to authenticated;
grant select, update on public.configuracoes to authenticated;

-- Políticas (apaga e recria para poder rodar de novo).
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public'
           and tablename in ('equipes', 'perfis', 'informes', 'avisos', 'postits', 'agendamentos', 'retornos', 'normas',
                             'norma_dispositivos', 'norma_eventos', 'sinonimos', 'legis_fontes', 'atividades', 'legis_coletas', 'configuracoes') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- perfis: cada um vê o próprio; quem está liberado vê todos; quem pode muda (detalhes em guarda_perfil).
create policy "perfis: ver" on public.perfis for select to authenticated using (id = (select auth.uid()) or public.liberado());
create policy "perfis: mudar" on public.perfis for update to authenticated
  using (id = (select auth.uid()) or public.ve_tudo()) with check (id = (select auth.uid()) or public.ve_tudo());

-- equipes: todos veem; Administrativo, Coordenação e Administrador criam e mudam.
create policy "equipes: ver" on public.equipes for select to authenticated using (public.liberado());
create policy "equipes: criar" on public.equipes for insert to authenticated with check (public.ve_tudo());
create policy "equipes: mudar" on public.equipes for update to authenticated using (public.ve_tudo()) with check (public.ve_tudo());
create policy "equipes: apagar" on public.equipes for delete to authenticated using (public.pode_moderar());

-- informes e avisos: todos veem e publicam; o autor, a Coordenação e o Administrador mudam e apagam.
create policy "informes: ver" on public.informes for select to authenticated using (public.liberado());
create policy "informes: criar" on public.informes for insert to authenticated with check (public.liberado());
create policy "informes: mudar" on public.informes for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar())) with check (public.liberado());
create policy "informes: apagar" on public.informes for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar()));
create policy "avisos: ver" on public.avisos for select to authenticated using (public.liberado());
create policy "avisos: criar" on public.avisos for insert to authenticated with check (public.liberado());
create policy "avisos: mudar" on public.avisos for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar())) with check (public.liberado());
create policy "avisos: apagar" on public.avisos for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar()));

-- post-its: os pessoais só o autor; os de equipe, quem vê a equipe.
create policy "postits: ver" on public.postits for select to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.ve_equipe(equipe_id))));
create policy "postits: criar" on public.postits for insert to authenticated
  with check (public.liberado() and (equipe_id is null or public.ve_equipe(equipe_id)));
create policy "postits: mudar" on public.postits for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.ve_equipe(equipe_id))))
  with check (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.ve_equipe(equipe_id))));
create policy "postits: apagar" on public.postits for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or (equipe_id is not null and public.pode_moderar())));

-- agenda e retornos: o Fiscal só da sua equipe; os demais de todas.
create policy "agenda: ver" on public.agendamentos for select to authenticated using (public.ve_equipe(equipe_id));
create policy "agenda: criar" on public.agendamentos for insert to authenticated with check (public.ve_equipe(equipe_id));
create policy "agenda: mudar" on public.agendamentos for update to authenticated using (public.ve_equipe(equipe_id)) with check (public.ve_equipe(equipe_id));
create policy "agenda: apagar" on public.agendamentos for delete to authenticated using (public.ve_equipe(equipe_id));
create policy "retornos: ver" on public.retornos for select to authenticated using (public.ve_equipe(equipe_id));
create policy "retornos: criar" on public.retornos for insert to authenticated with check (public.ve_equipe(equipe_id));
create policy "retornos: mudar" on public.retornos for update to authenticated using (public.ve_equipe(equipe_id)) with check (public.ve_equipe(equipe_id));
create policy "retornos: apagar" on public.retornos for delete to authenticated using (public.ve_equipe(equipe_id));

-- legislação: todos veem e incluem; o autor e os níveis acima do Fiscal mudam; só Coordenação e Administrador apagam.
create policy "normas: ver" on public.normas for select to authenticated using (public.liberado());
create policy "normas: criar" on public.normas for insert to authenticated with check (public.liberado());
create policy "normas: mudar" on public.normas for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo())) with check (public.liberado());
create policy "normas: apagar" on public.normas for delete to authenticated using (public.pode_moderar());
create policy "dispositivos: ver" on public.norma_dispositivos for select to authenticated using (public.liberado());
create policy "dispositivos: gravar" on public.norma_dispositivos for all to authenticated
  using (public.liberado() and exists (select 1 from public.normas n where n.id = norma_id and (n.criado_por = (select auth.uid()) or public.ve_tudo())))
  with check (public.liberado() and exists (select 1 from public.normas n where n.id = norma_id and (n.criado_por = (select auth.uid()) or public.ve_tudo())));
create policy "eventos: ver" on public.norma_eventos for select to authenticated using (public.liberado());
create policy "eventos: criar" on public.norma_eventos for insert to authenticated with check (public.liberado());
create policy "eventos: mudar" on public.norma_eventos for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo())) with check (public.liberado());
create policy "eventos: apagar" on public.norma_eventos for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.pode_moderar()));
create policy "sinonimos: ver" on public.sinonimos for select to authenticated using (public.liberado());
create policy "sinonimos: criar" on public.sinonimos for insert to authenticated with check (public.liberado());
create policy "sinonimos: mudar" on public.sinonimos for update to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo())) with check (public.liberado());
create policy "sinonimos: apagar" on public.sinonimos for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo()));
create policy "fontes: ver" on public.legis_fontes for select to authenticated using (public.liberado());
create policy "fontes: gravar" on public.legis_fontes for all to authenticated using (public.ve_tudo()) with check (public.ve_tudo());
create policy "coletas: ver" on public.legis_coletas for select to authenticated using (public.liberado());

-- configurações: todos leem; Administrativo, Coordenação e Administrador mudam (só números de 0 a 30).
create policy "configuracoes: ver" on public.configuracoes for select to authenticated using (public.liberado());
create policy "configuracoes: mudar" on public.configuracoes for update to authenticated using (public.ve_tudo())
  with check (public.ve_tudo() and (chave <> 'retorno_dias_extra'
    or (jsonb_typeof(valor) = 'number' and (valor #>> '{}')::numeric between 0 and 30 and (valor #>> '{}')::numeric = floor((valor #>> '{}')::numeric))));

-- histórico: só Administrativo, Coordenação e Administrador veem.
create policy "atividades: ver" on public.atividades for select to authenticated using (public.ve_tudo());

grant execute on function public.buscar_normas(text, text, text, int), public.termos_da_busca(text), public.expandir_busca(text),
  public.meu_nivel(), public.minha_equipe(), public.liberado(), public.ve_tudo(), public.pode_moderar(), public.ve_equipe(uuid) to authenticated;
revoke execute on function public.buscar_normas(text, text, text, int), public.termos_da_busca(text), public.expandir_busca(text) from anon;

-- Tempo real: telas abertas se atualizam quando alguém grava (respeitando as mesmas regras de acesso).
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['informes', 'avisos', 'postits', 'agendamentos', 'retornos', 'normas', 'norma_eventos', 'configuracoes'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
