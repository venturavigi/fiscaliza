/* Transparência: as contas da Visão geral, Entradas, Saídas, Dívidas e Empresas. Sem tela, testado em tests/visao.test.mjs.
   Junta receitas, empenhos, contas de anos anteriores (restos a pagar) e a fila de fornecedores (Ordem Cronológica) sem contar nada duas vezes:
   - o dinheiro que um órgão do município paga a outro (previdência e plano de saúde dos servidores) sai dos dois lados;
   - a fila de fornecedores é um pedaço dos empenhos: dela vêm os prazos e vencimentos, nunca uma segunda soma;
   - a mesma empresa escrita de jeitos diferentes vira uma só (chaveNome). */
import { chaveTitulo } from './transparencia-regras.js?v=1bb4eb46';
import { chaveNome, consertar } from './conferencia-regras.js?v=d1e4545e';
const cent = (v) => Math.round(v * 100) / 100, num = (v) => Number(v) || 0;

/* ---------- em que foi gasto ---------- */
/* O portal tem mais de 200 descrições de despesa. A ordem importa: vale a primeira que servir. */
const GASTOS = [
  ['Processos na Justiça', /sentenca|precatorio|judiciari/], ['Aposentadorias e pensões', /provento|pensoes|pensionista|inativo|compensacoes a regimes/],
  ['Empréstimos: parcelas e juros', /divida contrat|^juros$/],
  ['Salários e benefícios', /vencimento|salario|gratificac|adicionais|servicos extraordinarios|auxilio (alimentacao|transporte|funeral)|ferias|abono|trabalhista|substituicao de mao|tempo determinado|estagiario|jeton/],
  ['Encargos dos salários', /\binss\b|\bfgts\b|pasep|previdenciaria|patrona|previdencia privada/], ['Diárias e viagens', /diaria|passage|hospedagens$|locomocao(?! pessoa)/],
  ['Atendimento de saúde e remédios', /medic|hospitalar|odontolog|laborator|assistencial em saude/], ['Informática', /software|\btic\b|tecnologia|sistemas|processamento de dados|digitaliza|nuvens/],
  ['Veículos, combustível e transporte', /veiculo|combusti|transporte|frete|automove/], ['Aluguéis', /locacao(?! de mao)/], ['Obras, ruas e prédios', /(?<!mao de )\bobras?\b|reforma|estrada|imoveis?$|bens imoveis|terreno|sinalizacao|uso comum|estudos e projetos/],
  ['Limpeza, lixo e vigilância', /limpeza|lixo|vigilancia|copa e cozinha$/], ['Alimentação', /aliment/], ['Energia, água, telefone e internet', /energia|agua e|telefon|comunicacao|\bgas\b/],
  ['Educação, cultura e esporte', /didatic|educa|ensino|treinamento|cultura|festividade|exposicoes|esport|desportiva/], ['Repasses a entidades e auxílios', /entidades de direito|assisten|auxilio|consorcio|contribuico|premia/],
  ['Outros serviços', /servico|mao de obra|seguro|assessoria|auditoria/], ['Materiais e equipamentos', /material|materiais|equipament|aparelho|maquina|mobiliario|ferramenta|utensilio/],
];
export const grupoDoGasto = (d) => { const k = chaveTitulo(d); return GASTOS.find(([, r]) => r.test(k))?.[0] || 'Outros'; };
/* O que um órgão do município paga a outro: aposentadoria (INDAPREV) e plano de saúde (FASSPI) dos servidores. */
export const gastoInterno = (d) => /patronal para rpps|deficit atuarial|patronais fasspi/.test(chaveTitulo(d));
export const receitaInterna = (conta) => /^\d[78]/.test(String(conta ?? ''));
/* O credor é a própria Prefeitura, um órgão dela (em geral, a folha de pagamento) ou o governo federal (INSS, impostos): não entra na lista de empresas. */
export const credorInterno = (nome) => /^(indaprev|fasspi|municipio de indaial|prefeitura municipal|secretaria (municipal|da receita)|inss|instituto nacional do seguro|receita federal|ministerio|uniao federal|indaial camara|camara (municipal|de vereadores)|fund(o|acao)? (municipal|indaialense|de assistencia a saude))/.test(chaveTitulo(nome));
const deOutroOrgao = (nome) => /^(indaprev|fasspi)/.test(chaveTitulo(nome));

/* ---------- de onde veio ---------- */
const FONTES = { 11: 'Impostos e taxas', 12: 'Contribuições (servidores e iluminação)', 13: 'Rendimentos e aluguéis', 16: 'Serviços', 21: 'Empréstimos', 22: 'Venda de bens' };
/* As contas que começam com 9 são descontos e diminuem o mesmo grupo: a parte do Fundeb sai dos repasses de quem mandou. */
export function origemDaReceita(conta) {
  const c = String(conta ?? '').replace(/\D/g, ''), g = c.slice(1, 3); if (receitaInterna(c)) return 'Entre órgãos do município';
  if (g === '17' || g === '24') return { 1: 'União', 2: 'Estado', 5: 'Fundeb' }[c[3]] || 'Outros repasses';
  return FONTES[g] || 'Outras receitas';
}
export const ORGAOS = [[/^municipio de indaial/, 'Prefeitura'], [/^fundo municipal de saude/, 'Saúde (Fundo Municipal)'], [/^indaprev/, 'INDAPREV (aposentadorias)'], [/^fasspi/, 'FASSPI (plano de saúde dos servidores)'], [/camara/, 'Câmara de Vereadores'], [/esporte/, 'Esporte'], [/cultura/, 'Cultura'], [/assistencia social/, 'Assistência Social']];
export const orgaoBonito = (e) => { const k = chaveTitulo(e); return ORGAOS.find(([r]) => r.test(k))?.[1] || e; };

/* ---------- junta tudo ---------- */
/* receitas: [{ ano, entidade, conta, desc, previsto, v }] · diasEmpenho: [{ ano, l: [[[entidade, credor], último dia]] }] · credores, despesas: [{ ano, l: [[[entidade, nome], n, [empenhado, liquidado, pago]]] }] · restos: [{ ano, l: [[[entidade, credor], n, [pago, falta]]] }]
   filas: resposta de transp_filas(). */
export function juntarTudo({ receitas = [], credores = [], despesas = [], restos = [], filas = null, diasEmpenho = [] }) {
  const emps = new Map(), acha = (nome, chave) => { const k = chaveNome(nome) || chave || 'SEM NOME'; let x = emps.get(k); if (!x) emps.set(k, (x = { chave: k, nome: consertar(nome), nomes: new Set(), filas: new Set(), interno: credorInterno(nome), linhas: [] })); x.nomes.add(nome); if (chave) x.filas.add(chave); return x; };
  for (const { ano, l } of credores) for (const [[entidade, nome], n, [empenhado, liquidado, pago]] of l) if (nome) acha(nome).linhas.push({ t: 'empenho', ano, entidade, n, empenhado: num(empenhado), falta: cent(num(liquidado) - num(pago)), pago: num(pago) });
  for (const { ano, l } of restos) for (const [[entidade, nome], n, [pago, falta]] of l) if (nome) acha(nome).linhas.push({ t: 'resto', ano, entidade, n, pago: num(pago), falta: num(falta) });
  for (const [chave, nome, entidade, n, v, nv, venc, antigo] of filas?.abertos || []) acha(nome, chave).linhas.push({ t: 'aberto', entidade, n, v: num(v), nv, venc: num(venc), antigo });
  for (const [chave, nome, entidade, ano, n, v, nd, dias, ultimo] of filas?.pagos || []) acha(nome, chave).linhas.push({ t: 'pagamento', ano, entidade, n, v: num(v), nd, dias: num(dias), ultimo });
  for (const { ano, l } of diasEmpenho) for (const [[entidade, nome], d] of l) if (nome) acha(nome).linhas.push({ t: 'dia', ano, entidade, d });
  const gastos = despesas.flatMap(({ ano, l }) => l.filter(([[, d]]) => d).map(([[entidade, d], n, [empenhado, liquidado, pago]]) => ({ ano, entidade, d, n, empenhado: num(empenhado), falta: cent(num(liquidado) - num(pago)), pago: num(pago), interno: gastoInterno(d) })));
  const anos = [...new Set([...receitas.map((x) => x.ano), ...despesas.map((x) => x.ano)])].sort((a, b) => b - a);
  return { receitas, gastos, empresas: [...emps.values()].map((x) => ({ ...x, nomes: [...x.nomes], filas: [...x.filas] })), anos, anosEmpenho: despesas.map((x) => x.ano).sort((a, b) => b - a), anosRestos: restos.map((x) => x.ano).sort((a, b) => b - a), hoje: filas?.hoje || '', medias: filas?.anos || [],
    entidades: [...new Set([...receitas.map((x) => x.entidade), ...gastos.map((x) => x.entidade)])].filter(Boolean).sort() };
}
const agrupa = (l, de, v = 'v') => { const g = new Map(); for (const x of l) { const nome = de(x), y = g.get(nome) || { nome, v: 0, itens: [] }; y.v = cent(y.v + x[v]); y.itens.push(x); g.set(nome, y); } return [...g.values()].filter((x) => x.v).sort((a, b) => b.v - a.v); };
const difDias = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5), soma = (l, k) => cent(l.reduce((s, x) => s + x[k], 0));

/* O que já foi reservado (empenhado) e ainda não foi entregue, por tipo de despesa. Não é conta a pagar: pode ser entregue ou cancelado. */
const reservas = (gastos) => gastos.map((x) => ({ d: x.d, entidade: x.entidade, empenhado: x.empenhado, entregue: cent(x.pago + x.falta), v: cent(x.empenhado - x.pago - x.falta) })).filter((x) => x.v).sort((a, b) => b.v - a.v);

/* Os números de um ano e de um órgão ('' = todos). O que falta pagar é sempre o de hoje, seja qual for o ano escolhido. */
export function resumir(m, { ano, entidade = '' }) {
  const da = (x) => !entidade || x.entidade === entidade, conta = (x) => entidade || !x.interno; // com um órgão só, o que ele paga a outro é gasto dele
  const receitasDe = (a) => m.receitas.filter((x) => x.ano === a && da(x)), todas = receitasDe(ano), entradas = todas.filter((x) => entidade || !receitaInterna(x.conta)), gastos = m.gastos.filter((x) => x.ano === ano && da(x)), saidas = gastos.filter(conta);
  const atual = m.anosEmpenho[0], ultimo = m.anosRestos[0], temResto = ultimo != null && ultimo >= atual;
  const restosDe = (a) => m.empresas.flatMap((e) => e.linhas.filter((x) => x.t === 'resto' && x.ano === a && da(x) && (entidade || !deOutroOrgao(e.nome) || deOutroOrgao(x.entidade))));
  // Com os restos do ano, os empenhos dos anos anteriores já estão neles.
  const abertoNosEmpenhos = m.gastos.filter((x) => da(x) && conta(x) && (temResto ? x.ano === atual : true)), restosHoje = temResto ? restosDe(ultimo) : [], restosPagos = restosDe(ano);
  const empresas = m.empresas.filter((e) => !e.interno).map((e) => {
    const l = e.linhas.filter(da), t = (k, a) => l.filter((x) => x.t === k && (a == null || x.ano === a)), pagos = t('pagamento', ano), todosPagos = t('pagamento'), abertos = t('aberto'), nd = soma(pagos, 'nd'), ndTodos = soma(todosPagos, 'nd');
    const antigo = abertos.map((x) => x.antigo).filter(Boolean).sort()[0] || null, doEmpenho = cent(soma(t('empenho', temResto ? atual : null), 'falta') + (temResto ? soma(t('resto', ultimo), 'falta') : 0)), naFila = soma(abertos, 'v');
    const porAno = new Map(); for (const x of l) if (x.t === 'empenho' || x.t === 'resto') porAno.set(x.ano, cent((porAno.get(x.ano) || 0) + x.pago)); for (const x of todosPagos) if (!porAno.has(x.ano) || !m.anosEmpenho.includes(x.ano)) porAno.set(x.ano, cent((porAno.get(x.ano) || 0) + x.v));
    return { chave: e.chave, nome: e.nome, nomes: e.nomes, filas: e.filas, porAno: [...porAno].sort((a, b) => a[0] - b[0]), recebeu: porAno.get(ano) || 0, total: cent([...porAno.values()].reduce((a, b) => a + b, 0)), empenhado: soma(t('empenho', ano), 'empenhado'), empenhos: soma(t('empenho', ano), 'n'),
      falta: Math.max(doEmpenho, naFila), naFila, contas: soma(abertos, 'n'), vencido: soma(abertos, 'venc'), nVencido: soma(abertos, 'nv'), antigo: antigo && m.hoje > antigo ? antigo : null, atraso: antigo && m.hoje ? Math.max(0, difDias(m.hoje, antigo)) : 0,
      pagamentos: soma(pagos, 'n'), pagoNaFila: soma(pagos, 'v'), dias: nd ? soma(pagos, 'dias') / nd : null, nPrazo: nd, diasTodos: ndTodos ? soma(todosPagos, 'dias') / ndTodos : null, ultimo: todosPagos.map((x) => x.ultimo).sort().at(-1) || null, ultimoNoAno: pagos.map((x) => x.ultimo).sort().at(-1) || null, ultimoEmpenho: t('dia', ano).map((x) => x.d).sort().at(-1) || null };
  }).filter((e) => e.recebeu || e.falta || e.total || e.empenhado || e.pagamentos);
  const prazo = empresas.reduce((s, e) => [s[0] + (e.dias || 0) * e.nPrazo, s[1] + e.nPrazo], [0, 0]), saiuDoAno = soma(saidas, 'pago'), saiuDeAntes = soma(restosPagos, 'pago');
  const entrou = soma(entradas, 'v'), falta = cent(soma(abertoNosEmpenhos, 'falta') + soma(restosHoje, 'falta'));
  return { ano, entidade, entrou, previsto: soma(entradas, 'previsto'), saiu: cent(saiuDoAno + saiuDeAntes), saiuDoAno, saiuDeAntes, semRestos: !m.anosRestos.includes(ano), falta, reservas: reservas(m.gastos.filter((x) => x.ano === atual && da(x) && conta(x))), faltaDoAno: soma(abertoNosEmpenhos, 'falta'), faltaDeAntes: soma(restosHoje, 'falta'), anoAberto: atual, anoRestos: temResto ? ultimo : null,
    vencido: soma(empresas, 'vencido'), nVencido: soma(empresas, 'nVencido'), credoresVencidos: empresas.filter((e) => e.vencido > 0).length, naFila: soma(empresas, 'naFila'), maisAntigo: Math.max(0, ...empresas.map((e) => e.atraso)),
    internoEntrou: soma(todas.filter((x) => receitaInterna(x.conta)), 'v'), internoSaiu: soma(gastos.filter((x) => x.interno), 'pago'), internoFalta: soma(m.gastos.filter((x) => da(x) && x.interno && (temResto ? x.ano === atual : true)), 'falta'),
    entradas: agrupa(entradas, (x) => origemDaReceita(x.conta)), saidas: agrupa(saidas, (x) => grupoDoGasto(x.d), 'pago'), empresas, fornecedores: soma(empresas, 'recebeu'),
    media: prazo[1] ? prazo[0] / prazo[1] : null, meio: entidade ? null : m.medias.find((x) => x[0] === ano)?.[1] ?? null };
}
/* Quem recebeu mais rápido: pelo menos 3 pagamentos e R$ 10 mil no ano, para uma conta pequena paga na hora não enganar. */
export const MINIMO = { pagamentos: 3, valor: 10000 };
export const maisRapidas = (l) => l.filter((e) => e.dias != null && e.nPrazo >= MINIMO.pagamentos && e.pagoNaFila >= MINIMO.valor).sort((a, b) => Math.round(a.dias) - Math.round(b.dias) || b.pagoNaFila - a.pagoNaFila);
export const esperando = (l) => l.filter((e) => e.vencido > 0).sort((a, b) => b.atraso - a.atraso || b.vencido - a.vencido);
/* Fila de pedidos: no máximo n andando ao mesmo tempo; os outros esperam a vez aqui, e não no banco, que corta o que passa de 8 segundos. */
export function emFila(n) {
  const espera = []; let andando = 0;
  const proximo = () => { while (andando < n && espera.length) { const { f, sim, nao } = espera.shift(); andando++; Promise.resolve().then(f).then(sim, nao).finally(() => { andando--; proximo(); }); } };
  return (f) => new Promise((sim, nao) => { espera.push({ f, sim, nao }); proximo(); });
}
