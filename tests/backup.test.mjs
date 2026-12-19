// Planilhas do backup: Retornos e Agenda em Excel, um arquivo por equipe com o nome da equipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planilhasDoBackup, nomeArquivoWin } from '../public/app/backup-planilhas.js';
import { nomeAba } from '../public/app/planilha.js';

const texto = (bytes) => new TextDecoder().decode(bytes);

test('um Excel de retornos e um de agenda por equipe, com o nome da equipe', () => {
  const equipes = [{ id: 'a', nome: 'Alimentos' }, { id: 's', nome: 'Saúde' }];
  const perfis = [{ id: 'u1', nome: 'Ana Souza', nivel: 'fiscal' }, { id: 'u9', nome: 'Chefe', nivel: 'administrador' }];
  const retornos = [
    { equipe_id: 'a', estabelecimento: 'Padaria & Sol', data_vistoria: '2026-12-01', dias_retorno: 5, data_retorno: '2026-12-07', fiscal_id: 'u1', criado_por: 'u9' },
    { equipe_id: 'a', estabelecimento: 'Mercado Feito', data_vistoria: '2026-11-01', dias_retorno: 5, data_retorno: '2026-11-07', concluido_em: '2026-11-08' },
    { equipe_id: 's', estabelecimento: 'Clínica', data_vistoria: '2026-12-10', dias_retorno: 30, data_retorno: '2027-01-10' },
  ];
  const agendamentos = [{ equipes: ['a', 's'], equipe_id: 'a', titulo: 'Vistoria conjunta', dia: '2026-12-20', hora: '09:00:00', duracao_min: 90 }];
  const out = planilhasDoBackup({ equipes, perfis, retornos, agendamentos, hoje: '2026-12-19' });
  assert.deepEqual(out.map((x) => x.pasta + '/' + x.nome), ['Retornos/Alimentos.xlsx', 'Agenda/Alimentos.xlsx', 'Retornos/Saúde.xlsx', 'Agenda/Saúde.xlsx']);
  const ret = texto(out[0].bytes);
  assert.match(ret, /Padaria &amp; Sol/);
  assert.match(ret, /Atrasado há 12 dias/);
  assert.match(ret, /01\/12\/2026/);
  assert.match(ret, /Bot/); // o Administrador aparece como Bot
  assert.doesNotMatch(ret, /Clínica/); // só a própria equipe
  assert.match(ret, /name="Concluídos"/);
  for (const i of [1, 3]) { const ag = texto(out[i].bytes); assert.match(ag, /Vistoria conjunta/); assert.match(ag, /10:30/); }
});

test('nomes que o Windows e o Excel aceitam', () => {
  assert.equal(nomeArquivoWin('Interesse: à Saúde?'), 'Interesse_ à Saúde_');
  const u = new Set();
  assert.equal(nomeAba('Abertos', u), 'Abertos');
  assert.equal(nomeAba('Abertos', u), 'Abertos 2');
  assert.equal(nomeAba('a/b[c]', u), 'a b c');
});
