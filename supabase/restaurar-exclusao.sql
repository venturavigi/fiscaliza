-- Lixeira: o histórico passa a aceitar a ação "restaurou" (rodar depois do usuarios-backup-exclusoes.sql). Pode rodar de novo sem problema.
-- Sem isto, restaurar_exclusao grava "restaurou" em atividades, a trava antiga recusa e nada volta.
alter table public.atividades drop constraint if exists atividades_acao_check;
alter table public.atividades add constraint atividades_acao_check check (acao in ('criou', 'mudou', 'apagou', 'restaurou'));
