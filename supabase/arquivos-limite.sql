-- Tamanho máximo dos arquivos das abas Arquivos e Legislação: 2 MB por arquivo, e 25 MB só para o Administrador.
-- Rodar depois do configuracoes-arquivos-informes.sql (pode rodar de novo). Os mesmos números estão em public/app/arquivo-limite.js.
-- O limite de 25 MB do armazenamento continua valendo para todos; aqui entra o menor, conferido pelo tamanho real do arquivo,
-- mesmo que o envio não venha da tela do app. Arquivos já guardados não são afetados.
create or replace function public.conferir_tamanho_arquivo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  bytes bigint := greatest(coalesce((new.metadata ->> 'size')::bigint, 0), coalesce((new.metadata ->> 'contentLength')::bigint, 0));
begin
  if new.bucket_id <> 'arquivos' or bytes <= 2097152 then return new; end if;
  if tg_op = 'UPDATE' and old.bucket_id = new.bucket_id and new.metadata is not distinct from old.metadata then return new; end if;
  -- A pasta é sempre o id de quem envia (regra "arquivos: enviar"). O armazenamento grava o tamanho sem o login da pessoa.
  if exists (select 1 from public.perfis p where p.id::text = split_part(new.name, '/', 1) and p.nivel = 'administrador' and p.ativo) then return new; end if;
  raise exception 'O arquivo passa do limite de 2 MB. Só o Administrador envia arquivos maiores.' using errcode = '42501';
end $$;
revoke all on function public.conferir_tamanho_arquivo() from public, anon, authenticated;
drop trigger if exists conferir_tamanho_arquivo on storage.objects;
create trigger conferir_tamanho_arquivo before insert or update on storage.objects
  for each row execute function public.conferir_tamanho_arquivo();
