// Regras de acesso e conclusão de retornos no banco. Roda se houver um Postgres local (variável PGTESTE="host porta").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('segurança: senha por criar, níveis, backup, Diário do Estado, duas etapas e retorno concluído de uma vez', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), banco = ['-d', 'fiscaliza_seg'];
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  psql(['-c', 'drop database if exists fiscaliza_seg', '-c', 'create database fiscaliza_seg']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'mensagens', 'ruas-postits',
    'contas-liberadas', 'arquivos-legislacao', 'permissoes-servidor', 'busca-arquivos', 'agenda-so-equipe', 'mensagens-cor-alertas', 'arquivos-descricao-vermelho',
    'areas-arquivos-iguais', 'diario-municipal', 'colinhas', 'arquivo-pastas', 'aniversarios', 'usuarios-backup-exclusoes', 'bot-administrador', 'sobreaviso', 'sobreaviso-acesso-feriados',
    'calendario-feriados-manuais', 'feriados-tipo', 'mensagens-conversa-informes', 'manutencao', 'empresas', 'restaurar-exclusao',
    'empresas-ligacao', 'retorno-concluir', 'modo-administrador', 'excluir-conta', 'seguranca', 'seguranca', 'ajustes-banco', 'ajustes-banco'].map((x) => 'supabase/' + x), 'tests/sql/regras-seguranca']) {
    const saida = psql([...banco, '-f', f + '.sql']);
    if (f.endsWith('regras-seguranca')) assert.match(saida, /regras de segurança ok/);
  }
});
