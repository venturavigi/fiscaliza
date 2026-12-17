-- Separa os arquivos de uso comum (aba Arquivos) dos arquivos de legislação (aba Legislação).
-- Rodar depois do contas-liberadas.sql. Os arquivos já classificados por área ou ligados a uma norma vão para a Legislação.
alter table public.arquivos add column if not exists aba text not null default 'arquivos';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'arquivos_aba_check') then
    alter table public.arquivos add constraint arquivos_aba_check check (aba in ('arquivos', 'legislacao'));
  end if;
end $$;
update public.arquivos set aba = 'legislacao' where aba = 'arquivos' and (norma_id is not null or coalesce(area, '') <> '' or coalesce(tipo_doc, '') <> '');
create index if not exists arquivos_aba_idx on public.arquivos (aba, criado_em desc);
