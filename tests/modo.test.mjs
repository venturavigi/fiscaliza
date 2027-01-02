// Modo administrador numa conta comum: regras do banco. Roda se houver um Postgres local (variável PGTESTE="host porta").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('modo administrador: código, só neste navegador, reset desliga e nada aparece para os outros', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' '), banco = ['-d', 'fiscaliza_modo'];
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  psql(['-c', 'drop database if exists fiscaliza_modo', '-c', 'create database fiscaliza_modo']);
  for (const f of ['tests/sql/supabase-simulado', ...['setup', 'vigilancia', 'diario-oficial', 'contas-agenda-retornos', 'configuracoes-arquivos-informes', 'rh-arquivos-areas', 'mensagens', 'ruas-postits',
    'contas-liberadas', 'arquivos-legislacao', 'permissoes-servidor', 'busca-arquivos', 'agenda-so-equipe', 'mensagens-cor-alertas', 'arquivos-descricao-vermelho',
    'areas-arquivos-iguais', 'diario-municipal', 'colinhas', 'arquivo-pastas', 'aniversarios', 'usuarios-backup-exclusoes', 'bot-administrador', 'sobreaviso', 'sobreaviso-acesso-feriados',
    'calendario-feriados-manuais', 'feriados-tipo', 'mensagens-conversa-informes', 'manutencao', 'empresas', 'restaurar-exclusao',
    'modo-administrador', 'modo-administrador', 'seguranca', 'seguranca', 'ajustes-banco', 'ajustes-banco'].map((x) => 'supabase/' + x), 'tests/sql/regras-modo']) {
    const saida = psql([...banco, '-f', f + '.sql']);
    if (f.endsWith('regras-modo')) assert.match(saida, /regras do modo ok/);
  }
});
