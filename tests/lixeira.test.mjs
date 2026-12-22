// Lixeira: apagar um registro e restaurar. Roda se houver um Postgres local (variável PGTESTE="host porta").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('lixeira: o que foi apagado volta ao restaurar e fica no histórico', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' ');
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const banco = ['-d', 'fiscaliza_lixeira'];
  psql(['-c', 'drop database if exists fiscaliza_lixeira', '-c', 'create database fiscaliza_lixeira']);
  for (const f of ['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'mensagens', 'ruas-postits',
    'contas-liberadas', 'arquivos-legislacao', 'permissoes-servidor', 'busca-arquivos', 'agenda-so-equipe', 'mensagens-cor-alertas', 'arquivos-descricao-vermelho',
    'areas-arquivos-iguais', 'diario-municipal', 'colinhas', 'arquivo-pastas', 'aniversarios', 'usuarios-backup-exclusoes', 'manutencao', 'restaurar-exclusao']) {
    if (f === 'setup') psql([...banco, '-f', 'tests/sql/supabase-simulado.sql']);
    psql([...banco, '-f', `supabase/${f}.sql`]);
  }
  const r = psql([...banco, '-At', '-c', `
    insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'adm@fiscaliza.local');
    select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
    insert into public.retornos (estabelecimento, data_vistoria, dias_retorno, equipe_id) select 'Padaria Exemplo', '2026-12-10', 15, id from public.equipes order by nome limit 1;
    delete from public.retornos;`, '-c', `
    select 'apagado=' || count(*) from public.retornos;`, '-c', `
    select 'grupos=' || public.restaurar_exclusao(grupo) from (select distinct grupo from public.exclusoes) x;`, '-c', `
    select 'voltou=' || string_agg(estabelecimento, ',') from public.retornos;`, '-c', `
    select 'lixeira=' || (select count(*) from public.exclusoes) || ' historico=' || (select count(*) from public.atividades where acao = 'restaurou');`]);
  assert.match(r, /apagado=0\s+grupos=1\s+voltou=Padaria Exemplo\s+lixeira=0 historico=1/);
});
