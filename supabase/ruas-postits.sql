-- Ruas, endereços, bairros e rodovias de Indaial (OpenStreetMap) e post-its só da própria pessoa ou da própria equipe.
-- Rodar no SQL Editor do Supabase depois do mensagens.sql. Pode rodar de novo sem problema.

-- ---------------------------------------------------------------- post-its
-- "Meus post-its": só quem criou vê. "Post-its da equipe": só quem é da equipe vê (nem quem vê todas as equipes vê os das outras).
drop policy if exists "postits: ver" on public.postits;
drop policy if exists "postits: criar" on public.postits;
drop policy if exists "postits: mudar" on public.postits;
drop policy if exists "postits: apagar" on public.postits;
create policy "postits: ver" on public.postits for select to authenticated
  using (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.sou_da_equipe(equipe_id))));
create policy "postits: criar" on public.postits for insert to authenticated
  with check (public.liberado() and (equipe_id is null or public.sou_da_equipe(equipe_id)));
create policy "postits: mudar" on public.postits for update to authenticated
  using (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.sou_da_equipe(equipe_id))))
  with check (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.sou_da_equipe(equipe_id))));
create policy "postits: apagar" on public.postits for delete to authenticated
  using (public.liberado() and ((equipe_id is null and criado_por = (select auth.uid())) or (equipe_id is not null and public.sou_da_equipe(equipe_id) and public.pode_moderar())));

-- ---------------------------------------------------------------- ruas e rodovias (tabela enderecos, já usada nas sugestões)
alter table public.enderecos add column if not exists tipo text not null default '' check (char_length(tipo) <= 60);
alter table public.enderecos add column if not exists ref text not null default '' check (char_length(ref) <= 80);
alter table public.enderecos add column if not exists rodovia text not null default '' check (rodovia in ('', 'Federal', 'Estadual', 'Municipal'));
alter table public.enderecos add column if not exists extensao_m integer;
alter table public.enderecos add column if not exists geometria jsonb;
alter table public.enderecos add column if not exists bairros text[] not null default '{}';
alter table public.enderecos add column if not exists osm_ids bigint[] not null default '{}';
alter table public.enderecos add column if not exists carga uuid;
alter table public.enderecos add column if not exists atualizado_em timestamptz not null default now();
create index if not exists enderecos_rodovia_idx on public.enderecos (rodovia) where rodovia <> '';

-- ---------------------------------------------------------------- endereços com número (rua, número, CEP, complemento)
create table if not exists public.endereco_numeros (
  id bigint generated always as identity primary key,
  osm_id text not null unique check (char_length(osm_id) <= 30),
  rua text not null check (char_length(rua) between 1 and 160),
  numero text not null check (char_length(numero) between 1 and 20),
  cep text not null default '' check (char_length(cep) <= 12),
  complemento text not null default '' check (char_length(complemento) <= 120),
  bairro text not null default '' check (char_length(bairro) <= 80),
  nome text not null default '' check (char_length(nome) <= 160),
  lat double precision, lon double precision,
  carga uuid,
  atualizado_em timestamptz not null default now()
);
create index if not exists endereco_numeros_rua_idx on public.endereco_numeros (rua);

-- ---------------------------------------------------------------- bairros (nome e limites)
create table if not exists public.bairros (
  id bigint generated always as identity primary key,
  osm_id text not null unique check (char_length(osm_id) <= 30),
  nome text not null check (char_length(nome) between 1 and 120),
  tipo text not null default 'Bairro' check (char_length(tipo) <= 40),
  limites boolean not null default false,
  area_km2 numeric,
  lat double precision, lon double precision,
  geometria jsonb,
  ruas integer not null default 0,
  carga uuid,
  atualizado_em timestamptz not null default now()
);

alter table public.endereco_numeros enable row level security;
alter table public.bairros enable row level security;
revoke all on public.endereco_numeros, public.bairros from anon;
grant select on public.endereco_numeros, public.bairros to authenticated;
drop policy if exists "endereco_numeros: ver" on public.endereco_numeros;
drop policy if exists "bairros: ver" on public.bairros;
create policy "endereco_numeros: ver" on public.endereco_numeros for select to authenticated using (public.liberado());
create policy "bairros: ver" on public.bairros for select to authenticated using (public.liberado());

-- ---------------------------------------------------------------- gravação pela busca do Administrador (em lotes)
create or replace function public.osm_gravar(p_tabela text, p_linhas jsonb, p_carga uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador atualiza as ruas.'; end if;
  if p_tabela = 'ruas' then
    insert into public.enderecos as e (logradouro, bairro, cidade, tipo, ref, rodovia, extensao_m, geometria, bairros, osm_ids, carga, atualizado_em)
    select left(x.logradouro, 160), left(coalesce(x.bairro, ''), 80), 'Indaial', left(coalesce(x.tipo, ''), 60), left(coalesce(x.ref, ''), 80),
           coalesce(x.rodovia, ''), x.extensao_m, x.geometria, coalesce(x.bairros, '{}'), coalesce(x.osm_ids, '{}'), p_carga, now()
      from jsonb_to_recordset(p_linhas) as x(logradouro text, bairro text, tipo text, ref text, rodovia text, extensao_m integer, geometria jsonb, bairros text[], osm_ids bigint[])
     where char_length(x.logradouro) between 2 and 160
    on conflict (logradouro, bairro, cidade) do update set tipo = excluded.tipo, ref = excluded.ref, rodovia = excluded.rodovia, extensao_m = excluded.extensao_m,
      geometria = excluded.geometria, bairros = excluded.bairros, osm_ids = excluded.osm_ids, carga = excluded.carga, atualizado_em = now();
  elsif p_tabela = 'numeros' then
    insert into public.endereco_numeros as e (osm_id, rua, numero, cep, complemento, bairro, nome, lat, lon, carga, atualizado_em)
    select x.osm_id, left(x.rua, 160), left(x.numero, 20), left(coalesce(x.cep, ''), 12), left(coalesce(x.complemento, ''), 120), left(coalesce(x.bairro, ''), 80),
           left(coalesce(x.nome, ''), 160), x.lat, x.lon, p_carga, now()
      from jsonb_to_recordset(p_linhas) as x(osm_id text, rua text, numero text, cep text, complemento text, bairro text, nome text, lat double precision, lon double precision)
     where x.osm_id is not null and coalesce(x.rua, '') <> '' and coalesce(x.numero, '') <> ''
    on conflict (osm_id) do update set rua = excluded.rua, numero = excluded.numero, cep = excluded.cep, complemento = excluded.complemento, bairro = excluded.bairro,
      nome = excluded.nome, lat = excluded.lat, lon = excluded.lon, carga = excluded.carga, atualizado_em = now();
  elsif p_tabela = 'bairros' then
    insert into public.bairros as e (osm_id, nome, tipo, limites, area_km2, lat, lon, geometria, ruas, carga, atualizado_em)
    select x.osm_id, left(x.nome, 120), left(coalesce(x.tipo, 'Bairro'), 40), coalesce(x.limites, false), x.area_km2, x.lat, x.lon, x.geometria, coalesce(x.ruas, 0), p_carga, now()
      from jsonb_to_recordset(p_linhas) as x(osm_id text, nome text, tipo text, limites boolean, area_km2 numeric, lat double precision, lon double precision, geometria jsonb, ruas integer)
     where x.osm_id is not null and coalesce(x.nome, '') <> ''
    on conflict (osm_id) do update set nome = excluded.nome, tipo = excluded.tipo, limites = excluded.limites, area_km2 = excluded.area_km2, lat = excluded.lat,
      lon = excluded.lon, geometria = excluded.geometria, ruas = excluded.ruas, carga = excluded.carga, atualizado_em = now();
  else raise exception 'Tabela desconhecida: %', p_tabela;
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- Depois de gravar tudo: apaga o que não veio nesta busca (ruas que mudaram de nome, endereços removidos do mapa…).
create or replace function public.osm_finalizar(p_carga uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if public.meu_nivel() <> 'administrador' then raise exception 'Só o Administrador atualiza as ruas.'; end if;
  if not exists (select 1 from public.enderecos where carga = p_carga) then raise exception 'Nenhuma rua foi gravada nesta busca; nada foi apagado.'; end if;
  delete from public.enderecos where cidade = 'Indaial' and carga is distinct from p_carga;
  delete from public.endereco_numeros where carga is distinct from p_carga;
  delete from public.bairros where carga is distinct from p_carga;
  return jsonb_build_object('ruas', (select count(*) from public.enderecos), 'rodovias', (select count(*) from public.enderecos where rodovia <> ''),
    'numeros', (select count(*) from public.endereco_numeros), 'bairros', (select count(*) from public.bairros));
end $$;
revoke all on function public.osm_gravar(text, jsonb, uuid), public.osm_finalizar(uuid) from public, anon;
grant execute on function public.osm_gravar(text, jsonb, uuid), public.osm_finalizar(uuid) to authenticated;
