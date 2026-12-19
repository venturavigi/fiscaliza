-- Administrador como "Bot" (rodar depois do usuarios-backup-exclusoes.sql): o Administrador não aparece para os outros
-- (o app tira ele das listas e mostra o autor como "Bot"), então o banco também não posta o aniversário dele.
create or replace function public.aniversarios_postar(quem uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  mmdd text := to_char(hoje, 'MM-DD');
  bissexto boolean := extract(day from (date_trunc('year', hoje) + interval '2 month' - interval '1 day')) = 29;
  r record;
  n integer := 0;
begin
  for r in
    select p.id, coalesce(nullif(btrim(p.nome), ''), p.usuario, 'colega') as nome
    from public.perfis p join public.dados_pessoais d on d.id = p.id
    where p.aniversario and p.ativo and p.nivel not in ('pendente', 'administrador') and (quem is null or p.id = quem)
      and (public.aniversario_mmdd(d.dados) = mmdd or (not bissexto and mmdd = '02-28' and public.aniversario_mmdd(d.dados) = '02-29'))
  loop
    -- Sem autor (é o app que posta), mesmo quando a gravação que disparou veio de alguém logado.
    perform set_config('app.recalculo', '1', true);
    insert into public.informes (titulo, texto, cor, automatico, chave)
    values (left('Parabéns, ' || r.nome || '!', 120),
            'Feliz aniversário, ' || r.nome || '! Hoje é o seu dia, e toda a equipe da Vigilância Sanitária deseja muita saúde, alegria e um ótimo dia.',
            'rosa', 'aniversario', 'aniversario:' || r.id || ':' || extract(year from hoje))
    on conflict (chave) where chave is not null do nothing;
    if found then n := n + 1; end if;
    perform set_config('app.recalculo', '', true);
  end loop;
  return n;
end $$;
revoke all on function public.aniversarios_postar(uuid) from public, anon, authenticated;
update public.perfis set aniversario = false where nivel = 'administrador';
