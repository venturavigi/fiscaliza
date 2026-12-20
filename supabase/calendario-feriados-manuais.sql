-- Permite cadastrar feriados e datas especiais manuais no Calendário.
alter table public.feriados_excecoes add column if not exists manual boolean not null default false;

