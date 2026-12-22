-- Liga o agendamento e o retorno à empresa escolhida na lista de Indaial (aba Empresas), pelo CNPJ.
-- Rodar depois do empresas.sql. O CNPJ é só a chave: os dados da empresa continuam vindo da lista.
alter table public.agendamentos add column if not exists cnpj text;
alter table public.retornos add column if not exists cnpj text;
alter table public.agendamentos drop constraint if exists agendamentos_cnpj_valido;
alter table public.agendamentos add constraint agendamentos_cnpj_valido check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$');
alter table public.retornos drop constraint if exists retornos_cnpj_valido;
alter table public.retornos add constraint retornos_cnpj_valido check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$');
notify pgrst, 'reload schema';
