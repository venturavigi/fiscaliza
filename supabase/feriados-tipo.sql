-- Calendário: diferencia feriado de ponto facultativo (o facultativo não conta como 24 horas no Sobreaviso).
-- Rodar depois do calendario-feriados-manuais.sql.
alter table public.feriados_excecoes add column if not exists tipo text not null default 'feriado';
alter table public.feriados_excecoes drop constraint if exists feriados_excecoes_tipo_check;
alter table public.feriados_excecoes add constraint feriados_excecoes_tipo_check check (tipo in ('feriado', 'facultativo'));
