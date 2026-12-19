-- Aba Arquivos: pastas criadas pelos usuários (também as vazias). Rodar depois do areas-arquivos-iguais.sql. Pode rodar de novo sem problema.
-- As pastas que já têm arquivos continuam valendo pela coluna arquivos.pasta; esta tabela guarda as pastas criadas pelo botão "Nova pasta".
-- Todos veem; qualquer pessoa liberada cria; apaga quem criou ou quem vê tudo (o app só oferece apagar pasta vazia);
-- renomear só quem vê tudo, pela função renomear_pasta (muda também a pasta dos arquivos que estão nela).

create table if not exists public.arquivo_pastas (
  nome text primary key check (char_length(btrim(nome)) between 2 and 80),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists arquivo_pastas_nome_unico on public.arquivo_pastas (public.sem_acento(btrim(nome)));

drop trigger if exists carimbo on public.arquivo_pastas;
create trigger carimbo before insert or update on public.arquivo_pastas for each row execute function public.carimbo();
drop trigger if exists historico on public.arquivo_pastas;
create trigger historico after insert or update or delete on public.arquivo_pastas for each row execute function public.registrar_atividade();
alter table public.arquivo_pastas enable row level security;
revoke all on public.arquivo_pastas from anon;
grant select, insert, delete on public.arquivo_pastas to authenticated;
grant all on public.arquivo_pastas to service_role;

drop policy if exists "arquivo_pastas: ver" on public.arquivo_pastas;
drop policy if exists "arquivo_pastas: criar" on public.arquivo_pastas;
drop policy if exists "arquivo_pastas: apagar" on public.arquivo_pastas;
create policy "arquivo_pastas: ver" on public.arquivo_pastas for select to authenticated using (public.liberado());
create policy "arquivo_pastas: criar" on public.arquivo_pastas for insert to authenticated
  with check (public.liberado() and public.sem_acento(btrim(nome)) <> 'colinhas');
create policy "arquivo_pastas: apagar" on public.arquivo_pastas for delete to authenticated
  using (public.liberado() and (criado_por = (select auth.uid()) or public.ve_tudo()));

-- Renomear uma pasta (com ou sem registro na tabela) e levar junto os arquivos da aba Arquivos que estão nela.
create or replace function public.renomear_pasta(p_antigo text, p_novo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_novo text := btrim(regexp_replace(coalesce(p_novo, ''), '\s+', ' ', 'g'));
begin
  if not public.ve_tudo() then raise exception 'Só Administrativo, Coordenação e Administrador renomeiam pastas.'; end if;
  if char_length(v_novo) < 2 or char_length(v_novo) > 80 then raise exception 'O nome da pasta precisa ter de 2 a 80 letras.'; end if;
  if public.sem_acento(v_novo) = 'colinhas' then raise exception 'Já existe a pasta Colinhas.'; end if;
  if exists (select 1 from public.arquivo_pastas where public.sem_acento(btrim(nome)) = public.sem_acento(v_novo) and nome <> p_antigo) then
    raise exception 'Já existe uma pasta com esse nome.';
  end if;
  delete from public.arquivo_pastas where nome = p_antigo;
  insert into public.arquivo_pastas (nome) values (v_novo) on conflict (nome) do nothing;
  update public.arquivos set pasta = v_novo where aba = 'arquivos' and pasta = p_antigo;
end $$;
revoke all on function public.renomear_pasta(text, text) from public, anon;
grant execute on function public.renomear_pasta(text, text) to authenticated;
