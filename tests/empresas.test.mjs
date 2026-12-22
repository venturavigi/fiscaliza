// Aba Empresas: leitura dos arquivos da Receita (linhas inventadas no mesmo formato), repasse e, com Postgres local, as regras do banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as E from '../public/app/empresas-regras.js';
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
