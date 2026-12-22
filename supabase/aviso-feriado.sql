-- Informe automático de feriado (rodar depois do feriados-tipo.sql e do mensagens-conversa-informes.sql). Pode rodar de novo.
-- No último dia útil antes do feriado (na sexta, quando ele cai na segunda), o banco posta um informe para todos,
-- desejando bom descanso; com três dias ou mais de folga seguidos, bom feriadão. Ponto facultativo não conta.

-- Os mesmos nacionais de public/app/feriados-regras.js (nacionaisDoAno): mudou lá, mude aqui (o teste compara os dois).
create or replace function public.feriados_nacionais(ano integer) returns table (dia date, nome text)
language plpgsql immutable set search_path = '' as $$
declare
  a integer := ano % 19; b integer := ano / 100; c integer := ano % 100;
  h integer; l integer; m integer; s integer; pascoa date;
begin
  h := (19 * a + b - b / 4 - (8 * b + 13) / 25 + 15) % 30;
  l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  s := h + l - 7 * m + 114;
  pascoa := make_date(ano, s / 31, s % 31 + 1);
  return query
    select make_date(ano, x.mes, x.d), x.n from (values
      (1, 1, 'Confraternização Universal'), (4, 21, 'Tiradentes'), (5, 1, 'Dia do Trabalho'), (9, 7, 'Independência do Brasil'),
      (10, 12, 'Nossa Senhora Aparecida'), (11, 2, 'Finados'), (11, 15, 'Proclamação da República'), (12, 25, 'Natal')) as x (mes, d, n)
    union all select pascoa - 2, 'Sexta-feira Santa'
    union all select make_date(ano, 11, 20), 'Dia da Consciência Negra' where ano >= 2024
    order by 1;
end $$;
revoke all on function public.feriados_nacionais(integer) from public, anon, authenticated;

-- Os feriados que valem no período: nacionais (menos os que alguém tirou) e os incluídos no Calendário.
create or replace function public.feriados_ativos(de date, ate date) returns table (dia date, nome text)
language sql stable security definer set search_path = '' as $$
  select n.dia, n.nome
  from generate_series(extract(year from de)::integer, extract(year from ate)::integer) a, public.feriados_nacionais(a) n
  where n.dia between de and ate
    and not exists (select 1 from public.feriados_excecoes e where e.dia = n.dia and not e.ativo)
  union all
  select e.dia, e.nome from public.feriados_excecoes e
  where e.dia between de and ate and e.ativo and e.manual and e.tipo = 'feriado'
    and not exists (select 1 from public.feriados_nacionais(extract(year from e.dia)::integer) n where n.dia = e.dia)
  order by 1
$$;
revoke all on function public.feriados_ativos(date, date) from public, anon, authenticated;

create or replace function public.feriado_avisar(hoje date default (now() at time zone 'America/Sao_Paulo')::date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  semana text[] := array['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'];
  dias date[]; nomes text[]; primeiro date; folga integer := 0; d date := hoje; aviso text; quando text; feito integer;
begin
  select array_agg(f.dia order by f.dia), array_agg(f.nome order by f.dia) into dias, nomes from public.feriados_ativos(hoje, hoje + 15) f;
  -- Só num dia de trabalho: no fim de semana ou no próprio feriado a equipe não está lendo.
  if dias is null or extract(isodow from hoje) > 5 or hoje = any (dias) then return 0; end if;
  -- Os dias de folga seguidos que começam amanhã.
  loop
    d := d + 1;
    exit when extract(isodow from d) <= 5 and not d = any (dias);
    folga := folga + 1;
    if d = any (dias) then
      primeiro := coalesce(primeiro, d);
      aviso := concat_ws('; ', aviso, semana[extract(isodow from d)::integer] || ', ' || to_char(d, 'DD/MM') || ' (' || nomes[array_position(dias, d)] || ')');
    end if;
  end loop;
  if primeiro is null or exists (select 1 from public.informes_ocultos o where o.chave = 'feriado:' || primeiro) then return 0; end if;
  quando := case when primeiro = hoje + 1 then 'Amanhã' else initcap(split_part(semana[extract(isodow from primeiro)::integer], '-', 1)) end;
  perform set_config('app.recalculo', '1', true); -- sem autor: é o app que posta
  insert into public.informes (titulo, texto, cor, automatico, chave)
  values (left(quando || ' é feriado: ' || nomes[array_position(dias, primeiro)], 120),
          'Feriado: ' || aviso || '. ' || case when folga >= 3
            then 'Bom feriadão a toda a equipe da Vigilância Sanitária! Aproveitem os ' || folga || ' dias para descansar.'
            else 'Bom descanso a toda a equipe da Vigilância Sanitária!' end,
          'verde', 'feriado', 'feriado:' || primeiro)
  on conflict (chave) where chave is not null do nothing;
  get diagnostics feito = row_count;
  perform set_config('app.recalculo', '', true);
  return feito;
end $$;
revoke all on function public.feriado_avisar(date) from public, anon, authenticated;

-- Logo depois da meia-noite e de novo às 7h (horário de Brasília = 3h10 e 10h05 UTC), caso o banco estivesse parado.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('feriado-madrugada', 'feriado-manha');
    perform cron.schedule('feriado-madrugada', '10 3 * * *', 'select public.feriado_avisar();');
    perform cron.schedule('feriado-manha', '5 10 * * *', 'select public.feriado_avisar();');
  end if;
end $$;
