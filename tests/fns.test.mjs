/* Depósitos do Fundo Nacional de Saúde: a função que repassa, e as contas contra o que a Prefeitura registrou. Números inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrumarDepositos, somaDe, comparar, parcelas, depositoIgual, nomeDoPrograma, OBRAS } from '../public/app/fns-regras.js';

const MANUT = 'Manutenção das Ações e Serviços Públicos de Saúde', VISA = 'INCENTIVO FINANCEIRO AOS ESTADOS, DISTRITO FEDERAL E MUNICÍPIOS EXECUÇÃO AÇÕES VIGILÂNCIA SANITÁRIA';
const d = (em, v, area, mais = {}) => ({ em, v, desconto: 0, bloco: MANUT, area, programa: 'X', parcela: 'Única em 2026', cancelado: '', ...mais });
const visa = (em, n, ano = 2026) => d(em, 100, 'VIGILÂNCIA EM SAÚDE', { programa: VISA, parcela: `${n}/12 em ${ano}` });

test('Fundo Nacional de Saúde: compara por área até o mês do balancete, sem os cancelados nem as obras', () => {
  const l = arrumarDepositos([visa('2026-01-10', '01'), d('2026-11-30', 50.5, 'VIGILÂNCIA EM SAÚDE'), d('2026-12-05', 999, 'VIGILÂNCIA EM SAÚDE'),
    d('2026-02-01', 300, 'ATENÇÃO DE MÉDIA E ALTA COMPLEXIDADE AMBULATORIAL E HOSPITALAR'), d('2026-02-02', 80, 'ATENÇÃO DE MÉDIA E ALTA COMPLEXIDADE AMBULATORIAL E HOSPITALAR', { cancelado: 'CANCELAMENTO PARCIAL' }),
    d('2026-03-01', 10, 'ATENÇÃO PRIMÁRIA'), d('2026-03-01', 5, 'GESTÃO DO SUS'), d('2026-04-01', 7000, 'ATENÇÃO PRIMÁRIA', { bloco: 'Estruturação da Rede de Serviços Públicos de Saúde' })]);
  assert.equal(l[0].em, '2026-12-05'); assert.equal(l.find((x) => x.v === 7000).grupo, OBRAS); assert.equal(somaDe(l), 8464.5);
  const r = comparar(l, { mes: 11, uniao: [{ nome: 'SUS: Atenção Especializada', v: 300 }, { nome: 'SUS: Atenção Primária', v: 15 }, { nome: 'SUS: Vigilância em Saúde', v: 100 }, { nome: 'FPM', v: 1e6 }] });
  assert.deepEqual(r.map((x) => [x.mandou, x.registrou, x.dif, x.igual?.em]), [[300, 300, 0, undefined], [15, 15, 0, undefined], [150.5, 100, 50.5, '2026-11-30']]);
});

test('Vigilância Sanitária: parcelas que faltam e o depósito ainda não registrado', () => {
  const l = arrumarDepositos([visa('2026-04-02', '10', 2025), ...['01', '02', '04', '05'].map((n) => visa(`2026-${n}-10`, n))]).filter((x) => x.visa);
  assert.equal(l.length, 5); assert.deepEqual(parcelas(l, 2026), { vieram: 4, faltam: [3] }); assert.deepEqual(parcelas([], 2026), { vieram: 0, faltam: [] });
  assert.equal(depositoIgual(l, 100).em, '2026-05-10'); assert.equal(depositoIgual(l, 0), null); assert.equal(depositoIgual(l, -100), null);
  assert.equal(nomeDoPrograma(VISA), 'Ações de Vigilância Sanitária'); assert.equal(nomeDoPrograma('FAEC - TRATAMENTO DE DOENÇA MACULAR'), 'FAEC - tratamento de doença macular'); assert.equal(nomeDoPrograma('SAMU 192'), 'SAMU 192');
});

test('functions/fns: só o ano pedido de Indaial, sem conta bancária, e tenta de novo quando a conexão cai', async () => {
  const { onRequestGet } = await import('../functions/fns/[[caminho]].js'), pedir = async (c, site = 'same-origin') => { const r = await onRequestGet({ request: new Request('https://x/f', { headers: { 'sec-fetch-site': site } }), params: { caminho: c } }); return { s: r.status, j: await r.json() }; }, antes = globalThis.fetch;
  const linha = { id: { esferaAdministrativa: 'MUNICIPAL', programaFundo: { descricao: VISA }, processoFormatado: '1/2026' }, valorTotal: 100, valorDescontoTotal: 0, uf: 'SC', anoPagamento: '2026', dataCriacaoSiafi: '11/12/2026', competencia: '12/12 em 2026', numeroDocumentoSiafi: '9', codigoBanco: '001', codigoAgencia: '5', contaCorrente: '777' };
  let vezes = 0, dados = [linha]; globalThis.fetch = async (u) => { assert.ok(u.startsWith('https://consultafns.saude.gov.br/')); if (++vezes === 1) throw new Error('caiu'); return new Response(JSON.stringify({ resultado: { dados, total: dados.length } })); };
  try {
    const r = await pedir(['2026']); assert.equal(r.s, 200); assert.equal(vezes, 2); assert.deepEqual([r.j.itens[0].em, r.j.itens[0].v, r.j.itens[0].parcela], ['2026-12-11', 100, '12/12 em 2026']); assert.ok(!/777/.test(JSON.stringify(r.j)));
    dados = [{ ...linha, uf: 'PE' }]; assert.equal((await pedir(['2026'])).s, 502);
    for (const c of [[], ['x'], ['2018'], ['2099'], ['2026', '1']]) assert.equal((await pedir(c)).s, 404); assert.equal((await pedir(['2026'], 'cross-site')).s, 403);
  } finally { globalThis.fetch = antes; }
});
