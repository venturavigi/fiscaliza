// Aba Empresas: leitura dos arquivos da Receita (linhas inventadas no mesmo formato), repasse e, com Postgres local, as regras do banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as E from '../public/app/empresas-regras.js';
import * as F from '../public/app/empresas-fatos-regras.js';
import { onRequestGet } from '../functions/receita/[[caminho]].js';

const csv = (...c) => c.map((x) => `"${x}"`).join(';');
const est = (raiz, o = {}) => csv(raiz, '0001', '91', '1', o.fantasia ?? 'PADARIA ""DO ZÉ""; CAFÉ', o.sit ?? '02', '20100406', '00', '', '', '20100406', '5611201', '4729602,5620104',
  'RUA', 'DAS FLORES', '10', 'SALA 01', 'CENTRO', '89080126', o.uf ?? 'SC', o.mun ?? '8147', '47', '33080000', '', '', '', '', 'ZE@EXEMPLO.COM', '', '');
const codigos = { cnaes: { 5611201: 'Restaurantes e similares', 4729602: 'Loja de conveniência', 5620104: 'Fornecimento de alimentos', 1111111: 'Não usado' }, motivos: { '00': 'SEM MOTIVO' },
  naturezas: { 2062: 'Sociedade Empresária Limitada' }, qualificacoes: { 49: 'Sócio-Administrador' }, paises: {} };
const texto = [est('11111111'), est('22222222', { mun: '8047' }), est('3333333A', { fantasia: '', sit: '08' }), est('44444444', { uf: 'PR' })].join('\n') + '\n';
const base = () => E.montarBase({ mes: '2026-12', codigos, estabelecimentos: E.linhasDeIndaial(texto),
  empresas: E.linhasDasRaizes(`${csv('11111111', 'ZE LTDA', '2062', '49', '10000,00', '03', '')}\r\n${csv('22222222', 'OUTRA', '2062', '49', '1,00', '03', '')}\n${csv('3333333A', 'LETRA LTDA', '2062', '49', '0,00', '01', '')}`, new Set(['11111111', '3333333A'])),
  simples: [['11111111', 'S', '20100406', '00000000', 'N', '00000000', '00000000']], socios: [['11111111', '2', 'JOSE EXEMPLO', '***123456**', '49', '20111121', '', '***000000**', '', '00', '5']] });

test('fica só com Indaial, também com aspas, ponto e vírgula no nome e CNPJ com letra', () => {
  const b = base();
  assert.deepEqual(b.itens.map(([e]) => e[0]), ['11111111', '3333333A']);
  assert.equal(b.itens[0][0][4], 'PADARIA "DO ZÉ"; CAFÉ');
  assert.equal(b.codigos.cnaes[1111111], undefined);
  assert.equal(E.contaAtivas(b), 1); assert.equal(E.soAtivas(b).itens.length, 1);
});
test('ficha, busca e arquivo .txt', () => {
  const b = base(), f = Object.fromEntries(E.ficha(b.itens[0], b.codigos).flatMap(([, l]) => l)), l = E.preparar(b);
  assert.equal(f.CNPJ, '11.111.111/0001-91'); assert.equal(f['Capital social'], 'R$ 10.000,00'); assert.equal(f.Abertura, '06/04/2010'); assert.equal(f.Telefone, '(47) 3308-0000');
  assert.equal(f.Principal, '5611-2/01 Restaurantes e similares'); assert.equal(f['Optante pelo Simples'], 'Sim'); assert.equal(f['Saída do Simples'], undefined);
  assert.equal(f['JOSE EXEMPLO'], 'Pessoa física · Sócio-Administrador · CPF ***123456** · desde 21/11/2011 · 41 a 50 anos');
  for (const t of ['ze cafe', '11.111.111/0001', 'flores jose', 'padaria 10', '11111111']) assert.deepEqual(E.procurar(l, t).map((r) => r.id), ['11111111000191'], t);
  assert.equal(E.procurar(l, 'padaria 4729').length, 0);
  assert.deepEqual(E.procurar(l, '', 'outras').map((r) => r.nome), ['LETRA LTDA']);
  assert.match(E.emTexto(b).join(''), /2 empresas\r\n[\s\S]*CNPJ: 11\.111\.111\/0001-91\r\n/);
});
const tabelaRisco = 'ESTADO\nCódigo CNAE | Descrição | Nível de Risco\n5611-2/01 | Restaurantes | II - Médio\n4729-6/02 | Conveniência, produto artesanal | I - Baixo\nConveniência, produto não artesanal | III - Alto\n0111-3/01 | Arroz | I - Baixo\nobservação solta\noutra | III - Alto';
test('grau de risco: condições diferentes viram "depende", vale o mais importante e o que não está na tabela não é baixo', () => {
  const r = E.lerRisco(tabelaRisco), item = (p, s = '') => [Object.assign(Array(28).fill(''), { 11: p, 12: s })];
  assert.deepEqual(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.nivel])), { 5611201: 'medio', 4729602: 'depende', '0111301': 'baixo' });
  assert.deepEqual(r[4729602].opcoes.map((o) => o.nivel), ['baixo', 'alto']);
  assert.equal(E.riscoDaEmpresa(item('0111301', '4729602,5611201'), r), 'medio'); assert.equal(E.riscoDaEmpresa(item('0111301', '4729602'), r), 'depende');
  assert.equal(E.riscoDaEmpresa(item('0111301'), r), 'baixo'); assert.equal(E.riscoDaEmpresa(item('9999999'), r), '');
  assert.equal(E.NOME_RISCO[E.riscoDaEmpresa(item('9999999'), r)], 'Não consta');
  assert.deepEqual(E.atividadesDe(base().itens[0], codigos, r).map((a) => a.nivel), ['medio', 'depende', '']);
});
test('endereço numa linha só, com e sem complemento', () => {
  const [a] = base().itens;
  assert.equal(E.enderecoDe(a), 'Rua das Flores, 10 - Centro, Indaial - SC, 89080-126');
  assert.equal(E.enderecoDe(a, true), 'Rua das Flores, 10, Sala 01 - Centro, Indaial - SC, 89080-126');
  assert.equal(E.enderecoDe([Object.assign([...a[0]], { 13: 'RODOVIA', 14: 'RODOVIA BR-470', 15: 'SN', 16: '' })]), 'Rodovia BR-470 - Centro, Indaial - SC, 89080-126');
  assert.equal(E.bonito("PADARIA D'AVILA E FILHOS LTDA"), "Padaria D'Avila e Filhos Ltda");
});
test('busca fina procura só no campo escolhido', () => {
  const b = base(), l = E.preparar(b, E.lerRisco(tabelaRisco)), f = (...c) => E.procurarFino(l, c.map(([campo, valor]) => ({ campo, valor })), b.codigos).map((r) => r.nome.slice(0, 5));
  assert.equal(f(['numero', '10']).length, 2); assert.equal(f(['numero', '1']).length, 0); assert.equal(f(['cep', '89080-1']).length, 2); assert.equal(f(['rua', 'centro']).length, 0);
  assert.deepEqual(f(['socio', 'josé']), ['PADAR']); assert.deepEqual(f(['capital', '5.000']), ['PADAR']); assert.deepEqual(f(['numero', '10'], ['situacao', 'Baixada']), ['LETRA']);
  assert.equal(f(['telefone', '3308-0000']).length, 2); assert.equal(f(['risco', 'Médio']).length, 2); assert.equal(f(['numero', ' ']).length, 2);
  for (const c of E.CAMPOS_FINOS) assert.doesNotThrow(() => f([c.id, c.opcoes?.[0] || 'x']), c.id);
});
test('tabela: a mais nova primeiro, ordem e filtro por coluna', () => {
  const b = base(), modelo = b.itens[0], nova = (raiz, abertura, nome) => [Object.assign([...modelo[0]], { 0: raiz, 4: nome, 10: abertura }), ...modelo.slice(1)];
  b.itens = [nova('40000000', '20200101', 'BETA'), nova('30000000', '20251130', 'DELTA'), nova('20000000', '', 'ALFA'), nova('10000000', '20200101', 'ÁGUIA')];
  const l = E.preparar(b, E.lerRisco(tabelaRisco)), nomes = (x) => x.map((r) => r.nome), por = (coluna, desce) => nomes(E.ordenar(l, { coluna, desce })), f = (o) => nomes(E.filtrarColunas(l, o));
  assert.deepEqual(nomes(E.ordenar(l, E.ORDEM_PADRAO)), ['DELTA', 'ÁGUIA', 'BETA', 'ALFA']); // sem data no fim; empate pelo nome
  assert.deepEqual(por('inicio', false), ['ÁGUIA', 'BETA', 'DELTA', 'ALFA']); assert.deepEqual(por('nome', true), ['DELTA', 'BETA', 'ALFA', 'ÁGUIA']); assert.equal(por('cnpj', false)[0], 'ÁGUIA');
  assert.deepEqual(f({ inicio: { de: '2020-01-01', ate: '2020-12-31' } }), ['ÁGUIA', 'BETA']); assert.deepEqual(f({ inicio: { de: '2025-01-01' } }), ['DELTA']);
  assert.deepEqual(f({ nome: 'aguia' }), ['ÁGUIA']); assert.deepEqual(f({ cnpj: '30.000' }), ['DELTA']); assert.equal(f({ atividade: '5611-2', endereco: 'flores centro' }).length, 4);
  assert.equal(f({ risco: ['baixo'] }).length, 0); assert.equal(f({ risco: ['medio', ''] }).length, 4); assert.equal(f({ risco: [], nome: ' ', inicio: {} }).length, 4);
  for (const c of E.COLUNAS) assert.equal(por(c.id, true).length, 4, c.id);
});
test('sugestões na Agenda e nos Retornos, campos extras e fatos', () => {
  const b = base(), l = E.preparar(b, E.lerRisco(tabelaRisco));
  assert.equal(E.sugerir(l, 'pad').itens.length, 1); assert.equal(E.sugerir(l, 'pa').itens.length, 0); assert.equal(E.sugerir(l, '11.111.1').itens[0].id, '11111111000191');
  assert.equal(E.sugerir(l, 'Vistoria padaria').itens.length, 0);
  const s = E.sugerir(l, 'Vistoria padaria do', true); assert.equal(s.prefixo, 'Vistoria '); assert.equal(s.itens.length, 1);
  assert.deepEqual(E.candidatas(l, 'Zé').map((r) => r.id), ['11111111000191']); assert.deepEqual(E.candidatas(l, 'Letra').map((r) => r.id), ['3333333A000191']); assert.equal(E.candidatas(l, 'Mercado').length, 0);
  assert.deepEqual(E.extrasDaEmpresa(l.find((r) => r.ativa), [{ id: 'a', rotulo: 'CNPJ', tipo: 'texto' }, { id: 'b', rotulo: 'Processo', tipo: 'texto' }], { b: '7' }), { a: '11.111.111/0001-91', b: '7' });
  const f = E.fatos(l, '2026-12', b.codigos);
  assert.equal(f.ativas, 1); assert.equal(f.atividades[0].n, 1); assert.equal(f.capitais[0].valor, 'R$ 10.000,00'); assert.equal(f.simples, 1); assert.equal(f.risco.medio, 1);
  assert.doesNotThrow(() => E.fatos([], '2026-12', b.codigos));
});
test('fatos e curiosidades: fiscalização, cidade, aniversários e frases', () => {
  const cod = { cnaes: { 5611201: 'Restaurantes', 4771701: 'Farmácias' }, motivos: {}, naturezas: {}, qualificacoes: {}, paises: {} };
  const emp = (raiz, o) => [Object.assign(Array(28).fill(''), { 0: raiz, 1: '0001', 2: '91', 3: '1', 5: '02', 11: '5611201', 13: 'RUA', 14: 'A', 15: '7', 17: 'CENTRO' }, o), [o.razao || 'X LTDA', '', '', '1,00'], ['N', '', '', 'N'], []];
  const b = { mes: '2026-12', codigos: cod, itens: [emp('00000001', { 4: 'BAR DO ZE', 10: '20161222', 11: '4771701' }), emp('00000002', { 4: 'BAR AZUL', 10: '20260801', 11: '4771701' }), emp('00000003', { 10: '20200105', razao: 'MARIA 12345678901' }),
    emp('00000004', { 5: '08', 6: '20210105', 10: '20110105' }), emp('00000005', { 5: '08', 6: '20260905', 10: '20190905' })] };
  const l = E.preparar(b, E.lerRisco('5611-2/01 | R | II - Médio\n4771-7/01 | F | III - Alto'));
  const f = F.fiscalizacao(l, '2026-12', [{ cnpj: null, estabelecimento: 'Bar do Zé' }]);
  assert.equal(f.alto, 2); assert.deepEqual(f.bairros, [{ nome: 'Centro', n: 2, total: 3 }]); assert.equal(f.comRetorno, 1); assert.deepEqual(f.semRetorno.map((r) => r.nome), ['BAR AZUL']);
  assert.deepEqual(f.novas.map((r) => r.nome), ['BAR AZUL']); assert.equal(f.enderecos[0].nome, 'Rua A, 7'); assert.equal(f.enderecos[0].n, 2);
  assert.deepEqual(f.setores[0], { nome: 'Restaurantes e lanchonetes', n: 1, abertas: 0, fechadas: 1, alto: 0 });
  const c = F.cidade(l, '2026-12', cod), a = (x) => c.anos.find((y) => y.ano === x);
  assert.deepEqual([a(2020).abertas, a(2021).fechadas, a(2026).fechadas], [1, 1, 1]); assert.ok(Math.abs(c.mediaAnos - 8.5) < 0.01);
  assert.equal(c.alta[0].dif, 1); assert.equal(c.queda[0].dif, -1); assert.equal(c.queda[0].antes, 2);
  const k = F.curiosidades(l, cod, new Date(2026, 11, 22));
  assert.deepEqual(k.aniversarios.map((x) => x.anos), [10]); assert.deepEqual(k.palavras, [{ nome: 'Bar', n: 2 }]); assert.deepEqual(k.raras.map((x) => x.nome), ['Restaurantes']);
  assert.equal(F.nomeLimpo(l.find((r) => r.id.startsWith('00000003'))), 'Maria'); assert.equal(F.mesesAntes('2026-03', 6), '20250901');
  const t = F.frases(l, { mes: '2026-12' }, cod); assert.ok(t.length > 8); assert.ok(!t.some((x) => /undefined|NaN|Maria|Azul/.test(x)), t.join('|'));
  assert.notEqual(F.doDia(t, new Date(2026, 11, 22)), F.doDia(t, new Date(2026, 11, 23))); assert.deepEqual(F.frases([], { mes: '2026-12' }, cod), []);
  assert.doesNotThrow(() => { F.cidade([], '2026-12', cod); F.fiscalizacao([], '2026-12'); F.curiosidades([], cod); });
});
test('andamento em .txt: vai e volta igual, e o que ficou pela metade não vale', () => {
  const cod = { 'Cnaes.zip': codigos.cnaes, 'Motivos.zip': codigos.motivos, 'Naturezas.zip': codigos.naturezas, 'Qualificacoes.zip': codigos.qualificacoes, 'Paises.zip': {} };
  const arquivos = Object.fromEntries(E.TODOS_ARQUIVOS.map((n) => [n, { tamanho: 9, linhas: Object.entries(cod[n] || {}) }]));
  arquivos['Estabelecimentos3.zip'].linhas = E.linhasDeIndaial(texto); arquivos['Empresas1.zip'].linhas = [['11111111', 'ZE LTDA', '2062', '49', '10000,00', '03', '']];
  const t = E.textoDoAndamento({ mes: '2026-12', arquivos }), a = E.lerAndamento(t);
  assert.ok(a.completo); assert.deepEqual(a.arquivos, arquivos); assert.deepEqual(E.lerAndamento(t.replace(/\r/g, '')).arquivos, arquivos);
  assert.equal(E.conferirBase(E.baseDoAndamento(a)).itens[0][0][4], 'PADARIA "DO ZÉ"; CAFÉ');
  const meio = E.lerAndamento(t.slice(0, t.indexOf('#FIM Empresas1.zip')));
  assert.ok(!meio.completo && meio.arquivos['Empresas0.zip'] && !meio.arquivos['Empresas1.zip']);
  const semUm = E.lerAndamento(t.replace('#FIM Estabelecimentos3.zip 9 2', '#FIM Estabelecimentos3.zip 9 5')); // linha apagada à mão: refaz a lista e o que depende dela
  assert.ok(!semUm.arquivos['Estabelecimentos3.zip'] && semUm.arquivos['Estabelecimentos4.zip'] && !semUm.arquivos['Empresas1.zip']);
  assert.equal(E.lerAndamento('qualquer texto'), null); assert.throws(() => E.conferirBase({ formato: 1, mes: '2026-12', codigos: {}, itens: [1] }), /alterados/);
});
test('repasse da Receita: só os arquivos certos, em pedaços, e o mês mais novo completo', async () => {
  const antes = globalThis.fetch, pedidos = [];
  const ir = (caminho, headers = {}) => onRequestGet({ request: new Request('https://x.dev/receita/' + caminho.join('/'), { headers }), params: { caminho } });
  const xml = (l) => l.map(([h, t]) => `<d:response><d:href>/x/${h}</d:href><d:getcontentlength>${t}</d:getcontentlength></d:response>`).join('');
  globalThis.fetch = async (u, o) => {
    pedidos.push([u, o]);
    if (o.method !== 'PROPFIND') return new Response('abc', { status: 206, headers: { 'content-range': 'bytes 0-2/9', 'set-cookie': 'a=b' } });
    return new Response(u.endsWith('2027-01/') ? xml([['Cnaes.zip', 5]]) : u.endsWith('2026-12/') ? xml(E.TODOS_ARQUIVOS.map((n) => [n, 9])) : xml([['2026-12/', 0], ['2027-01/', 0]]), { status: 207 });
  };
  try {
    const l = await (await ir(['arquivos'])).json(); assert.equal(l.mes, '2026-12'); assert.equal(Object.keys(l.arquivos).length, 36);
    assert.equal((await (await ir(['arquivos', '2026-12'])).json()).mes, '2026-12'); assert.equal((await ir(['arquivos', '2020-01'])).status, 502);
    const r = await ir(['2026-12', 'Simples.zip'], { range: 'bytes=0-2' });
    assert.equal(r.status, 206); assert.equal(await r.text(), 'abc'); assert.equal(r.headers.get('set-cookie'), null);
    const n = pedidos.length;
    assert.equal((await ir(['2026-12', 'Simples.zip'])).status, 416);
    assert.equal((await ir(['2026-12', 'Simples.zip'], { range: 'bytes=0-99999999' })).status, 416);
    assert.equal((await ir(['2026-12', 'outro.zip'], { range: 'bytes=0-2' })).status, 404);
    assert.equal((await ir(['..', 'Simples.zip'], { range: 'bytes=0-2' })).status, 404);
    assert.equal((await ir(['arquivos'], { 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal(pedidos.length, n);
  } finally { globalThis.fetch = antes; }
});
test('banco: só o Administrador grava, a versão nova apaga a antiga e o envio incompleto não vale', { skip: !process.env.PGTESTE && 'defina PGTESTE="/tmp/pg 5544" para rodar' }, () => {
  const [host, port] = process.env.PGTESTE.split(' ');
  const psql = (args) => execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const db = ['-d', 'fiscaliza_empresas'];
  psql(['-c', 'drop database if exists fiscaliza_empresas', '-c', 'create database fiscaliza_empresas']);
  for (const f of ['tests/sql/supabase-simulado', 'supabase/setup', 'supabase/vigilancia', 'supabase/empresas', 'supabase/empresas']) psql([...db, '-f', f + '.sql']);
  const adm = '00000000-0000-4000-8000-000000000001', fis = '00000000-0000-4000-8000-000000000002', v = (n) => `'10000000-0000-4000-8000-00000000000${n}'`;
  psql([...db, '-c', `insert into auth.users (id, email) values ('${adm}', 'a@x.local')`, '-c', `insert into auth.users (id, email) values ('${fis}', 'f@x.local')`,
    '-c', `update public.perfis set nivel = 'administrador', ativo = true where id = '${adm}'`, '-c', `update public.perfis set nivel = 'fiscal', ativo = true where id = '${fis}'`]);
  const como = (u, sql) => psql([...db, '-At', '-c', `set role authenticated; select set_config('request.jwt.claim.sub', '${u}', false); ${sql}`]).trim().split('\n').pop();
  const nega = (u, sql, m) => assert.throws(() => como(u, sql), (e) => m.test(e.stderr));
  const publicar = (n, bytes) => `select public.empresas_publicar(${v(n)}, '2026-12', 1, 1, false, ${bytes}, 1);`;
  nega(fis, `select public.empresas_gravar(${v(1)}, 0, 'YWJj');`, /Administrador/);
  como(adm, `select public.empresas_gravar(${v(1)}, 0, 'YWJj');`);
  nega(adm, publicar(1, 9), /incompleto/);
  como(adm, publicar(1, 3));
  assert.equal(como(fis, `select public.empresas_ler(versao, 0) from public.empresas_base;`), 'YWJj');
  como(adm, `select public.empresas_gravar(${v(2)}, 0, 'YWJjZA=='); ${publicar(2, 4)}`);
  assert.equal(psql([...db, '-At', '-c', 'select count(*) from public.empresas_partes']).trim(), '1');
  nega(fis, `select * from public.empresas_partes;`, /permission denied/); nega(fis, `select public.empresas_apagar();`, /Administrador/);
  como(adm, `select public.empresas_apagar();`);
  assert.equal(psql([...db, '-At', '-c', 'select count(*) from public.empresas_partes']).trim(), '0');
});

test('sugestões: marca o pedaço procurado, com acento, e diz por que a empresa apareceu', () => {
  assert.deepEqual(E.realce('Padaria São João', 'sao pad'), [['Pad', true], ['aria ', false], ['São', true], [' João', false]]);
  assert.deepEqual(E.realce('Rua 15, 415', '15'), [['Rua ', false], ['15', true], [', 415', false]]); // número só no começo da palavra
  const r = { nome: 'PÃO QUENTE', razao: 'SILVA ALIMENTOS LTDA', cnpj: '11.222.333/0001-44', id: '11222333000144', endereco: 'RUA DAS FLORES, 10', atividade: 'Padaria', bairro: 'CENTRO', item: [[], 0, 0, []] };
  assert.equal(E.porque(r, 'pao', { cnaes: {} }), null);
  assert.deepEqual(E.porque(r, 'silva', { cnaes: {} }), ['Razão social', 'SILVA ALIMENTOS LTDA']);
});
