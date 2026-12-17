-- Cor do aviso de mensagem na Visão Geral (quem envia escolhe) e alertas do Diário Oficial só de quem criou.
-- Rodar depois do agenda-so-equipe.sql. Pode rodar de novo sem problema.
alter table public.mensagens add column if not exists cor text not null default 'amarelo';
alter table public.mensagens drop constraint if exists mensagens_cor_check;
alter table public.mensagens add constraint mensagens_cor_check check (cor in ('amarelo', 'verde', 'azul', 'rosa', 'laranja'));

-- Alertas do Diário Oficial: cada pessoa vê, muda e apaga só os próprios; a mesma palavra pode ser alerta de várias pessoas.
drop index if exists public.doe_alertas_termo_idx;
create unique index if not exists doe_alertas_dono_termo_idx on public.doe_alertas (criado_por, lower(btrim(termo)));
drop policy if exists "alertas: ver" on public.doe_alertas;
drop policy if exists "alertas: criar" on public.doe_alertas;
drop policy if exists "alertas: mudar" on public.doe_alertas;
drop policy if exists "alertas: apagar" on public.doe_alertas;
create policy "alertas: ver" on public.doe_alertas for select to authenticated using (public.liberado() and criado_por = (select auth.uid()));
create policy "alertas: criar" on public.doe_alertas for insert to authenticated with check (public.liberado());
create policy "alertas: mudar" on public.doe_alertas for update to authenticated using (criado_por = (select auth.uid())) with check (criado_por = (select auth.uid()));
create policy "alertas: apagar" on public.doe_alertas for delete to authenticated using (criado_por = (select auth.uid()));
