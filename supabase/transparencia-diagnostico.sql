-- Transparência: a parte da fila que não seguiu a ordem, para a aba "Diagnóstico" (rodar depois do transparencia-ultimos.sql; pode rodar de novo).
-- Nada é guardado: é só leitura. Só o Administrador lê.

-- Pagamentos feitos desde o dia 1º do mês, dois meses antes do último pagamento, comparados com a conta mais antiga que ainda está aberta no mesmo órgão, categoria e fonte de dinheiro.
-- Conta "fora" quando a paga foi liquidada mais de 30 dias depois da que ainda espera. A lei aceita exceções justificadas (Lei 14.133/2021, art. 141): não é prova de irregularidade.
-- → { desde, ate, n, fora, v, linhas: [[credor, descrição, liquidado, pago em, valor, órgão, categoria, fonte, quem espera, liquidado de quem espera], …] }
create or replace function public.transp_fora_da_ordem() returns jsonb
language sql stable set search_path = '' as $$
  with p as materialized (select i.credor, i.descricao, i.liquidado_em, i.pago_em, i.pago, i.vinculo, e.entidade, e.categoria from public.transp_itens i join public.transp_envios e on e.id = i.envio
      where e.publicado and e.tipo = 'ordem' and i.pago > 0 and i.pago_em <= public.transp_hoje() and i.liquidado_em is not null),
    b as (select max(pago_em) as ate, (date_trunc('month', max(pago_em)) - interval '2 months')::date as desde from p),
    a as materialized (select distinct on (entidade, categoria, vinculo) entidade, categoria, vinculo, credor, liquidado_em from public.transp_abertos where tipo = 'ordem' and liquidado_em is not null order by entidade, categoria, vinculo, liquidado_em),
    r as (select p.* from p where p.pago_em >= (select desde from b)),
    f as (select r.*, a.credor as espera, a.liquidado_em as espera_em from r join a using (entidade, categoria, vinculo) where a.liquidado_em < r.liquidado_em - 30)
  select case when public.meu_nivel() = 'administrador' then jsonb_build_object('desde', (select desde from b), 'ate', (select ate from b), 'n', (select count(*) from r), 'fora', (select count(*) from f), 'v', (select coalesce(sum(pago), 0) from f),
    'linhas', (select coalesce(jsonb_agg(jsonb_build_array(credor, descricao, liquidado_em, pago_em, pago, entidade, categoria, vinculo, espera, espera_em) order by pago_em desc, pago desc), '[]') from f)) end
$$;
revoke all on function public.transp_fora_da_ordem() from public, anon;
grant execute on function public.transp_fora_da_ordem() to authenticated;
