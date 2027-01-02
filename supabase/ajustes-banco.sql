-- Ajustes finos do banco. Não muda nenhum dado e pode ser rodado de novo.
-- Rodar por último, e de novo sempre que rodar outra vez algum arquivo que crie as funções abaixo.

-- 1. Índices das colunas que apontam para outra tabela: excluir uma conta, uma equipe ou uma norma não precisa ler a tabela inteira.
do $$ declare t text; colunas text; c text; begin
  for t, colunas in select * from (values
    ('agendamentos', 'atualizado_por criado_por equipe_id'),
    ('areas', 'atualizado_por criado_por'),
    ('arquivo_pastas', 'atualizado_por criado_por'),
    ('arquivos', 'atualizado_por criado_por norma_id'),
    ('atividades', 'usuario_id'),
    ('avisos', 'atualizado_por criado_por'),
    ('colinhas', 'atualizado_por criado_por'),
    ('configuracoes', 'atualizado_por criado_por'),
    ('dados_pessoais', 'atualizado_por criado_por'),
    ('doe_alertas', 'atualizado_por'),
    ('doe_publicacoes', 'coletado_por'),
    ('empresas_base', 'criado_por'),
    ('equipes', 'atualizado_por criado_por'),
    ('exclusoes', 'excluido_por'),
    ('feriados_excecoes', 'atualizado_por criado_por'),
    ('informe_reacoes', 'usuario_id'),
    ('informes', 'atualizado_por criado_por'),
    ('informes_ocultos', 'ocultado_por'),
    ('legis_coletas', 'quem'),
    ('legis_fontes', 'atualizado_por criado_por'),
    ('mensagem_leituras', 'usuario_id'),
    ('mensagens', 'para_equipe'),
    ('norma_eventos', 'atualizado_por criado_por norma_relacionada_id'),
    ('normas', 'atualizado_por criado_por'),
    ('perfis', 'atualizado_por'),
    ('postits', 'atualizado_por'),
    ('retornos', 'anterior_id atualizado_por criado_por fiscal_id'),
    ('rh_modelos', 'atualizado_por criado_por'),
    ('sinonimos', 'atualizado_por criado_por'),
    ('sobreaviso', 'atualizado_por criado_por'),
    ('transp_envios', 'criado_por'),
    ('transp_tabelas', 'criado_por'),
    ('uso_acessos', 'perfil_id')
  ) x loop
    continue when to_regclass('public.' || t) is null;
    foreach c in array string_to_array(colunas, ' ') loop
      execute format('create index if not exists %I on public.%I (%I)', t || '_' || c || '_idx', t, c);
    end loop;
  end loop;
end $$;

-- 2. Funções com o caminho de busca fixo.
-- liberado, ve_tudo, pode_moderar e ve_equipe ficam de fora de propósito: são usadas nas regras de acesso, linha por linha,
-- já escrevem public. em tudo o que chamam, e com o caminho fixo o banco deixa de embuti-las na consulta e fica três vezes mais lento (medido).
do $$ declare f text; begin
  foreach f in array array['transp_hoje()', 'transp_limite()'] loop
    if to_regprocedure('public.' || f) is not null then execute 'alter function public.' || f || ' set search_path = '''''; end if;
  end loop;
end $$;

-- 3. Funções de gatilho: só o próprio banco usa; ninguém precisa chamar de fora. O gatilho continua funcionando.
do $$ declare f text; begin
  foreach f in array array['aniversario_na_hora', 'carimbo', 'guarda_config_backup', 'guarda_equipe_icone', 'guarda_perfil', 'guarda_perfil_backup', 'guarda_perfil_sobreaviso', 'guarda_usuario', 'guardar_exclusao', 'novo_perfil', 'recalcular_retornos', 'registrar_atividade', 'situacao_por_evento'] loop
    if to_regprocedure('public.' || f || '()') is not null then
      execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
    end if;
  end loop;
end $$;

-- 4. Funções das regras de acesso: só quem entrou no app.
do $$ declare f text; begin
  foreach f in array array['dias_extra_retorno()', 'meu_nivel()', 'minha_equipe()', 'sou_da_equipe(uuid)'] loop
    if to_regprocedure('public.' || f) is not null then
      execute 'revoke execute on function public.' || f || ' from public, anon';
      execute 'grant execute on function public.' || f || ' to authenticated, service_role';
    end if;
  end loop;
end $$;
