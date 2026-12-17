-- Cor vermelha nos post-its e nas mensagens; aba Arquivos com descrição, texto lido de cada arquivo e
-- nome/descrição editáveis só por quem não é Fiscal. Rodar depois do mensagens-cor-alertas.sql. Pode rodar de novo sem problema.
alter table public.postits drop constraint if exists postits_cor_check;
alter table public.postits add constraint postits_cor_check check (cor in ('amarelo', 'verde', 'azul', 'rosa', 'laranja', 'vermelho'));
alter table public.mensagens drop constraint if exists mensagens_cor_check;
alter table public.mensagens add constraint mensagens_cor_check check (cor in ('amarelo', 'verde', 'azul', 'rosa', 'laranja', 'vermelho'));

alter table public.arquivos add column if not exists descricao text not null default '';
alter table public.arquivos drop constraint if exists arquivos_descricao_check;
alter table public.arquivos add constraint arquivos_descricao_check check (char_length(descricao) <= 2000);

-- Na aba Arquivos só Administrativo, Coordenação e Administrador mudam nome e descrição; na Legislação segue como era.
drop policy if exists "arquivos: mudar" on public.arquivos;
create policy "arquivos: mudar" on public.arquivos for update to authenticated
  using (public.liberado() and (aba = 'legislacao' or public.ve_tudo()))
  with check (public.liberado() and (aba = 'legislacao' or public.ve_tudo()));

-- Texto de um arquivo antigo que ainda não foi lido: qualquer pessoa liberada que abrir o arquivo guarda o texto (só se estava vazio).
create or replace function public.arquivo_guardar_texto(p_id uuid, p_texto text)
returns void language sql security definer set search_path = '' as $$
  update public.arquivos set texto = left(coalesce(p_texto, ''), 200000)
  where id = p_id and public.liberado() and coalesce(texto, '') = '' and coalesce(p_texto, '') <> '';
$$;
revoke all on function public.arquivo_guardar_texto(uuid, text) from public, anon;
grant execute on function public.arquivo_guardar_texto(uuid, text) to authenticated, service_role;
