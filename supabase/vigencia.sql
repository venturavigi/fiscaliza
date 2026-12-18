-- Legislação: conferência de vigência pelo botão "Conferir se estão em vigor" (qualquer pessoa liberada).
-- Quem grava é a função legislacao (ação "vigencia", com a chave do servidor): ela procura nas normas guardadas quem revogou
-- cada uma e, nas leis e decretos federais, confere o texto oficial do Planalto. Rodar depois do areas-arquivos-iguais.sql.
-- Pode rodar de novo sem problema.
alter table public.normas add column if not exists vigencia text;
alter table public.normas add column if not exists vigencia_nota text not null default '';
alter table public.normas add column if not exists vigencia_fonte text;
alter table public.normas add column if not exists vigencia_em timestamptz;
alter table public.normas drop constraint if exists normas_vigencia_check;
alter table public.normas add constraint normas_vigencia_check check (vigencia is null or vigencia in ('vigente', 'alterada', 'revogada', 'conferir'));
alter table public.normas drop constraint if exists normas_vigencia_nota_check;
alter table public.normas add constraint normas_vigencia_nota_check check (char_length(vigencia_nota) <= 1000);
