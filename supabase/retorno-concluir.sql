-- Concluir um retorno e, se a pessoa pedir, lançar o novo prazo ligado a ele: os dois numa gravação só. Se um falhar, nenhum fica.
-- Vale a regra de acesso de quem chama (security invoker): o Fiscal só conclui os da própria equipe.
-- Rodar depois do empresas-ligacao.sql. Pode rodar de novo.
create or replace function public.concluir_retorno(p_id uuid, p_data date, p_dias int default null, p_observacao text default '')
returns uuid language plpgsql security invoker set search_path = public as $$
declare r public.retornos; novo uuid;
begin
  if p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'O retorno não pode ser concluído com data futura.';
  end if;
  update public.retornos set concluido_em = p_data where id = p_id and concluido_em is null returning * into r;
  if not found then
    raise exception 'Este retorno já foi concluído ou apagado. Atualize a tela para conferir.';
  end if;
  if p_dias is not null then
    insert into public.retornos (estabelecimento, endereco, cnpj, data_vistoria, dias_retorno, observacao, equipe_id, fiscal_id, anterior_id, extras)
      values (r.estabelecimento, r.endereco, r.cnpj, p_data, p_dias, coalesce(p_observacao, ''), r.equipe_id, r.fiscal_id, r.id, r.extras)
      returning id into novo;
  end if;
  return novo;
end $$;
revoke all on function public.concluir_retorno(uuid, date, int, text) from public, anon;
grant execute on function public.concluir_retorno(uuid, date, int, text) to authenticated;
