-- CEPs das ruas de Indaial tirados do ViaCEP (base pública dos Correios), guardados à parte da busca no OpenStreetMap
-- (a atualização das ruas pelo mapa não apaga estes CEPs). Rodar depois do ruas-postits.sql. Pode rodar de novo sem problema.
-- Uma rua pode ter vários CEPs: as ruas longas têm um CEP por trecho (complemento "até 999/1000", "de 1001/1002 ao fim", "lado ímpar").

create table if not exists public.ruas_ceps (
  id bigint generated always as identity primary key,
  rua text not null check (char_length(rua) between 1 and 160),          -- nome igual ao de enderecos.logradouro
  cep text not null check (cep ~ '^[0-9]{5}-[0-9]{3}$'),
  complemento text not null default '' check (char_length(complemento) <= 120),
  bairro text not null default '' check (char_length(bairro) <= 80),
  logradouro_fonte text not null default '' check (char_length(logradouro_fonte) <= 160), -- nome como está no ViaCEP
  fonte text not null default 'ViaCEP' check (char_length(fonte) <= 40),
  atualizado_em timestamptz not null default now(),
  unique (rua, cep)
);
create index if not exists ruas_ceps_rua_idx on public.ruas_ceps (rua);

alter table public.ruas_ceps enable row level security;
drop policy if exists "ruas_ceps: ver" on public.ruas_ceps;
drop policy if exists "ruas_ceps: gravar" on public.ruas_ceps;
create policy "ruas_ceps: ver" on public.ruas_ceps for select to authenticated using (public.liberado());
create policy "ruas_ceps: gravar" on public.ruas_ceps for all to authenticated
  using (public.meu_nivel() = 'administrador') with check (public.meu_nivel() = 'administrador');
grant select on public.ruas_ceps to authenticated;
grant insert, update, delete on public.ruas_ceps to authenticated;
grant all on public.ruas_ceps to service_role;
