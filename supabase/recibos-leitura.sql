-- Folha: o app guarda o que leu de cada recibo (verbas e o desenho da página: textos, linhas e imagens), para abrir o recibo
-- dentro do app sem abrir o PDF. Só a própria pessoa lê e grava (regras de recibos no setup.sql); ninguém mais, nem o Administrador.
alter table public.recibos add column if not exists leitura jsonb check (leitura is null or octet_length(leitura::text) < 1500000);

drop policy if exists "recibos: guardar a leitura dos seus" on public.recibos;
create policy "recibos: guardar a leitura dos seus" on public.recibos
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Só a coluna da leitura muda: nome, dono e caminho do arquivo continuam como foram enviados.
revoke update on public.recibos from authenticated, anon;
grant update (leitura) on public.recibos to authenticated;
