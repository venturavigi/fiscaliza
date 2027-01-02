/* O que a função diario-dados tirou do Diário Oficial (supabase/diario-dados.sql), pronto para as telas da aba Transparência: orçamento, pessoal e licitações.
   Aqui também fica o que evita contar duas vezes: decreto republicado ou revogado, publicação corrigida e o contrato que está no Diário e na planilha do portal. Sem tela, testado. */
import { nomeIgual, chaveTitulo, dia } from './transparencia-regras.js?v=1bb4eb46';
import { mesmoNome } from './conferencia-regras.js?v=d1e4545e';
const cent = (v) => Math.round(v * 100) / 100, numeroDecreto = (t) => { const m = String(t).match(/(\d{1,5})\s*\/\s*(\d{2,4})/); return m ? `${Number(m[1])}/${m[2].slice(-2)}` : ''; };
export const ORIGENS = { excesso: 'Arrecadou mais que o previsto', superavit: 'Sobra do ano anterior', emprestimo: 'Empréstimo', anulacao: 'Tirado de outra área', outra: 'Outra origem' };
/* "Secretaria Municipal de Educação" e "Secretaria de Educação" são a mesma. */
export const orgaoCurto = (o) => String(o || 'Sem divisão no decreto').replace(/^Secretaria (Municipal )?d[aeo]s? /i, '').replace(/^Fundo Municipal d[aeo] Saúde.*/i, 'Saúde').replace(/ Prefeito Victor Petters.*| Vereador Maro.*| – FME$/i, '');

/* Os decretos de crédito, sem repetir número e sem os revogados, e quanto cada órgão ou área ganhou e perdeu. */
export function orcamento(l, { por = 'o', de = '', ate = '' } = {}) {
  const revogados = new Set(l.filter((x) => x.t === 'revoga').map((x) => x.decreto)), vistos = new Set(), decretos = [];
  for (const x of [...l].sort((a, b) => b.id - a.id)) { if (x.t !== 'orcamento') continue; const n = numeroDecreto(x.titulo); if ((n && vistos.has(n)) || (de && x.d < de) || (ate && x.d > ate)) continue; if (n) vistos.add(n); decretos.push({ ...x, n, revogado: revogados.has(n) }); }
  const valem = decretos.filter((x) => !x.revogado), g = new Map(), meses = {}, origens = {};
  for (const x of valem) {
    const novo = x.origem !== 'anulacao', m = (meses[x.d.slice(0, 7)] ||= { mes: x.d.slice(0, 7), novo: 0, movido: 0, n: 0 }); m[novo ? 'novo' : 'movido'] = cent(m[novo ? 'novo' : 'movido'] + x.v); m.n++;
    origens[x.origem] = cent((origens[x.origem] || 0) + x.v);
    for (const p of x.partes.length ? x.partes : [{ s: 1, o: x.fundo ? 'Saúde' : '', f: x.fundo || 'Sem divisão no decreto', v: novo ? x.v : 0 }]) { const nome = por === 'o' ? orgaoCurto(p.o) : p.f || 'Sem divisão no decreto', y = g.get(nome) || { nome, entra: 0, sai: 0, n: 0 }; y[p.s > 0 ? 'entra' : 'sai'] = cent(y[p.s > 0 ? 'entra' : 'sai'] + p.v); y.n++; g.set(nome, y); }
  }
  const soma = (f) => cent(valem.filter(f).reduce((s, x) => s + x.v, 0));
  return { decretos, valem: valem.length, revogados: decretos.length - valem.length, semDivisao: valem.filter((x) => !x.ok).length, novo: soma((x) => x.origem !== 'anulacao'), movido: soma((x) => x.origem === 'anulacao'), origens: Object.entries(origens).map(([k, v]) => ({ id: k, nome: ORIGENS[k] || k, v })).sort((a, b) => b.v - a.v),
    grupos: [...g.values()].map((x) => ({ ...x, saldo: cent(x.entra - x.sai) })).filter((x) => x.entra || x.sai).sort((a, b) => b.saldo - a.saldo), meses: Object.values(meses).sort((a, b) => (a.mes < b.mes ? -1 : 1)) };
}

/* Entradas e saídas por mês, área e cargo. l: [{ m, ato, vinculo, cargo, area, n }]. */
export function pessoal(l, mes = '') {
  const vale = l.filter((x) => !mes || x.m === mes), conta = (f) => l.filter(f).reduce((s, x) => s + x.n, 0), total = (ls, ato) => ls.filter((x) => x.ato === ato).reduce((s, x) => s + x.n, 0);
  const junta = (campo) => { const g = new Map(); for (const x of vale) { const nome = x[campo] || 'Cargo não informado', y = g.get(nome) || { nome, area: x.area, entradas: 0, saidas: 0 }; y[x.ato === 'entrada' ? 'entradas' : 'saidas'] += x.n; g.set(nome, y); } return [...g.values()].sort((a, b) => b.entradas + b.saidas - a.entradas - a.saidas || (a.nome < b.nome ? -1 : 1)); };
  return { entradas: total(vale, 'entrada'), saidas: total(vale, 'saida'), areas: junta('area'), cargos: junta('cargo'), vinculos: junta('vinculo').filter((x) => x.entradas),
    meses: [...new Set(l.map((x) => x.m))].sort().map((m) => ({ mes: m, entradas: conta((x) => x.m === m && x.ato === 'entrada'), saidas: conta((x) => x.m === m && x.ato === 'saida') })) };
}

/* As publicações de cada licitação juntas, da primeira à última. O edital e o resultado se acham pelo número do processo ou pelo da modalidade
   (a homologação às vezes erra ou esquece um dos dois). A Saúde e as fundações numeram as delas à parte. */
export const FASES = { edital: 'Edital', alteracao: 'Edital alterado', prorrogacao: 'Prazo prorrogado', suspensao: 'Suspensa ou revogada', resultado: 'Resultado' };
const ORGAOS = { s: 'Saúde', f: 'Fundação de Cultura', a: 'Assistência Social' };
export function licitacoes(l, hoje) {
  const pai = new Map(), raiz = (k) => { while (pai.get(k) !== k) k = pai.get(k); return k; }, une = (a, b) => { for (const k of [a, b]) if (!pai.has(k)) pai.set(k, k); pai.set(raiz(a), raiz(b)); };
  const chaves = (x) => { const c = [x.p && `${x.org}|p|${x.p}`, x.num && `${x.org}|${x.mod}|${x.num}`].filter(Boolean); return c.length ? c : ['id|' + x.id]; };
  for (const x of l) { const c = chaves(x); une(c[0], c[1] || c[0]); }
  const g = new Map(); for (const x of l) { const k = raiz(chaves(x)[0]); (g.get(k) || g.set(k, []).get(k)).push(x); }
  return [...g].map(([chave, ls]) => {
    const passos = ls.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id)), ult = passos.at(-1), achar = (c) => [...passos].reverse().find((x) => x[c])?.[c] || '', res = [...passos].reverse().find((x) => x.fase === 'resultado'), edital = passos.find((x) => x.fase === 'edital'), abre = achar('abre') || null;
    const situacao = ult.fase === 'suspensao' ? 'Suspensa ou revogada' : res && ult.fase === 'resultado' ? 'Com resultado' : abre && abre >= hoje ? 'Recebendo propostas' : abre ? 'Aguardando resultado' : res ? 'Com resultado' : 'Em andamento';
    return { chave, org: ORGAOS[ult.org] || '', saude: passos.some((x) => x.saude), p: edital?.p || achar('p'), mod: achar('mod'), num: achar('num'), obj: achar('obj'), abre, situacao, passos, v: res?.v ?? null, venc: res?.venc || [], itens: res?.ni || 0, mudancas: passos.filter((x) => x.fase === 'alteracao' || x.fase === 'prorrogacao').length,
      dias: edital && res ? Math.round((Date.parse(res.d) - Date.parse(edital.d)) / 864e5) : null, ultima: ult.d };
  }).sort((a, b) => (a.ultima < b.ultima ? 1 : a.ultima > b.ultima ? -1 : b.passos.at(-1).id - a.passos.at(-1).id));
}

/* ---------- contratos: Diário Oficial + planilha do portal ---------- */
const numeroContrato = (t) => { const m = String(t ?? '').match(/(\d{1,6})\s*\/\s*(\d{4}|\d{2})(?!\d)/); return m ? `${Number(m[1])}/${m[2].slice(-2)}` : ''; };
const COLUNAS = { numero: /^(n |no |numero |num )?(do |de )?contrato( no| n| numero)?$|^contrato ano|^(numero|n|no)$/, ano: /^ano( do contrato)?$/, cnpj: /cnpj/, empresa: /contratad|fornecedor|credor|razao social|^empresa/, objeto: /objeto|descricao/, tipo: /^tipo|aditivo|especie/, valor: /^valor (total|global|atual|do contrato|contratado)|^valor$|^total/, inicio: /inicio|^data (da )?assinatura/, fim: /^fim|termino|final|vencimento|validade|vigencia fim/, secretaria: /secretaria|unidade|orgao/ };
/* A mesma consulta e o mesmo ano guardados para uma entidade e para todas: vale a de todas, que já traz a outra dentro. → Set com os ids das que não contam. */
export const repetidas = (tabelas) => { const de = (t) => t.consulta + '|' + t.ano, todas = (t) => /^TODAS AS ENTIDADES/.test(nomeIgual(t.entidade)), k = new Set(tabelas.filter(todas).map(de)); return new Set(tabelas.filter((t) => !todas(t) && k.has(de(t))).map((t) => t.id)); };
/* A planilha "Contratos e aditivos" do portal → a mesma forma das publicações. */
export function contratosDaPlanilha(t) {
  const nomes = t.colunas.map((c) => chaveTitulo(c.t)), c = {}, usadas = new Set(), separado = [['ano', 'contrato ano'], ['numero', 'contrato numero'], ['adit', 'aditivo numero'], ['aditAno', 'aditivo ano']].map(([k, x]) => [k, nomes.indexOf(x)]);
  if (separado[0][1] >= 0 && separado[1][1] >= 0) for (const [k, i] of separado) if (i >= 0) { c[k] = i; usadas.add(i); } // o portal separa "Contrato - Ano" e "Contrato - Número"
  for (const [k, r] of Object.entries(COLUNAS)) if (c[k] == null) { const i = nomes.findIndex((n, j) => !usadas.has(j) && r.test(n)); if (i >= 0) { c[k] = i; usadas.add(i); } }
  if (c.numero == null || c.empresa == null) return [];
  return t.linhas.map((l, i) => { const v = (k) => (c[k] == null ? null : l[c[k]]), bruto = String(v('numero') ?? ''), numero = numeroContrato(bruto) || (/^\d+$/.test(bruto) ? `${Number(bruto)}/${String(v('ano') || t.ano).slice(-2)}` : ''), cnpj = String(v('cnpj') || '').replace(/\D/g, ''), tipo = String(v('tipo') || '');
    const data = (k) => { const x = v(k); return typeof x === 'number' ? dia(x) : x; }; // o Excel do portal traz a data como número
    return { id: `p-${t.ano}-${i}`, portal: true, mudou: v('adit') ? tipo : '', adit: v('adit') ? `${v('adit')}/${v('aditAno') || ''}` : '', licitacao: false, categoria: 'Contratos', titulo: `Contrato ${c.adit != null || c.ano != null ? numero || bruto : bruto}`, numero, tipo: v('adit') || /aditi|apostil/i.test(tipo + bruto) ? 'Aditivo' : /ata|registro de pre/i.test(tipo) ? 'Registro de preços' : /rescis/i.test(tipo) ? 'Rescisão' : 'Contrato', empresa: String(v('empresa') || '').replace(/^\d+ - /, ''), cnpj: cnpj.length === 14 ? cnpj : null, objeto: v('objeto') || '', valor: typeof v('valor') === 'number' ? v('valor') : null, data: data('inicio') || `${t.ano}-01-01`, semData: !data('inicio'), fim: data('fim') || null, secretaria: String(v('secretaria') || ''), saude: /sa[úu]de/i.test(`${v('secretaria') || ''} ${t.entidade || ''}`), original: '' }; }).filter((x) => x.numero && x.empresa);
}
const mesmaEmpresa = (a, b) => (a.cnpj && b.cnpj ? a.cnpj === b.cnpj : !a.empresa || !b.empresa || mesmoNome(a.empresa, b.empresa));
/* A publicação corrigida (errata) e o contrato que está nas duas fontes viram um só, com o que cada uma tem. → { lista, juntos, soPortal }.
   Número igual com empresa diferente não é o mesmo contrato: ficam os dois. */
export function juntarContratos(diario, portal) {
  const porChave = new Map(), lista = [], soma = (velho, novo) => { for (const k of ['empresa', 'cnpj', 'objeto', 'valor', 'fim', 'secretaria', 'assinado']) if ((velho[k] == null || velho[k] === '') && novo[k] != null && novo[k] !== '') velho[k] = novo[k]; };
  let juntos = 0, soPortal = 0, repetidos = 0;
  for (const x of [...diario, ...portal]) {
    const k = x.licitacao || !x.numero ? '' : `${x.tipo}|${numeroContrato(x.numero) || x.numero}`, iguais = (k && porChave.get(k)) || [], y = iguais.find((z) => mesmaEmpresa(z, x) && !(x.portal && z.adit != null && z.adit !== x.adit)); // dois aditivos do mesmo contrato são duas linhas do portal
    // Dois aditivos com o mesmo número são de contratos diferentes quando nada mais confirma que são o mesmo.
    if (y && !(x.tipo === 'Aditivo' && !x.portal && y.data !== x.data)) { soma(y, x); if (x.portal) { if (!y.noPortal && !y.portal) juntos++; y.noPortal = true; y.adit = x.adit; } else repetidos++; continue; }
    const novo = { ...x }; lista.push(novo); if (x.portal) soPortal++; if (k) porChave.set(k, [...iguais, novo]);
  }
  return { lista: lista.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)), juntos, soPortal, repetidos };
}

/* ---------- o que o app tem e o que falta ---------- */
const ENTIDADES = [['Município', /^MUNICIPIO DE INDAIAL/, 'Município de Indaial'], ['Fundo Municipal de Saúde', /FUNDO MUNICIPAL DE SAUDE/, 'Fundo Municipal de Saúde']];
/* Só o combinado com o dono conta como necessário: bens e serviços, das duas entidades, todo mês, e os contratos a cada 3 meses. Locações, obras, anos anteriores e as outras consultas são opcionais e nunca aparecem como falta. */
const TODO_MES = [['I - Fornecimento de Bens', 'bens'], ['III - Prestação de Serviços', 'serviços']];
/* → { arquivos: [{ slug, nome, para, entidade?, categoria?, escolher, formato, situacao, em }], tem, velhos, faltam, total }. Situação: 'tem', 'velho' ou 'falta'. escolher: [[campo do portal, valor]]. */
export function conferirDocumentos({ envios, tabelas, hoje }) {
  const ano = Number(hoje.slice(0, 4)), ver = (x, dias) => ({ em: x?.criado_em || null, situacao: !x ? 'falta' : x.ano < ano || Math.round((Date.parse(hoje) - Date.parse(String(x.criado_em).slice(0, 10))) / 864e5) > dias ? 'velho' : 'tem' });
  const arquivos = ENTIDADES.flatMap(([entidade, r, noPortal]) => TODO_MES.map(([categoria, nome]) => ({ slug: 'ordem-cronologica-para-pagamento', nome: `Pagamentos de ${nome}, ${entidade}`, para: 'Todo mês.', entidade, categoria, escolher: [['Entidade', noPortal], ['Categoria', categoria], ['Ano', ano]], formato: 'PDF', ...ver(envios.find((e) => e.tipo === 'ordem' && e.ano === ano && e.categoria === categoria && r.test(nomeIgual(e.entidade))), 31) })));
  const contratos = tabelas.filter((t) => t.consulta === 'contratos-e-seus-aditivos').sort((a, b) => b.ano - a.ano || (a.criado_em < b.criado_em ? 1 : -1))[0];
  arquivos.push({ slug: 'contratos-e-seus-aditivos', nome: 'Contratos e aditivos', para: 'A cada 3 meses. Traz o valor e o fim de cada contrato, que o Diário Oficial quase nunca publica.', escolher: [['Entidade', 'Todas as entidades'], ['Ano', ano]], formato: 'XLSX ou CSV', ...ver(contratos, 92) });
  const conta = (s) => arquivos.filter((x) => x.situacao === s).length;
  return { arquivos, tem: conta('tem'), velhos: conta('velho'), faltam: conta('falta'), total: arquivos.length };
}
/* Qual linha da lista um arquivo de pagamentos atende. → a linha, ou null (opcional ou de outro ano). */
export const linhaDoEnvio = (arquivos, e, hoje) => (e.tipo === 'ordem' && Number(e.ano) === Number(hoje.slice(0, 4)) && arquivos.find((x) => x.categoria === e.categoria && ENTIDADES.find(([n]) => n === x.entidade)?.[1].test(nomeIgual(e.entidade)))) || null;
/* O que não entra nos totais dos pagamentos: as categorias não enviadas de cada entidade e ano e a entidade principal sem nenhum envio. → ['Município, 2026: locações e obras', …] */
export function foraDosTotais(envios, { entidade = '', ano = null } = {}) {
  const curto = (c) => ({ I: 'bens', II: 'locações', III: 'serviços', IV: 'obras' })[c.split(' - ')[0]], g = new Map();
  for (const e of envios) if (e.tipo === 'ordem' && (!entidade || e.entidade === entidade) && (!ano || e.ano === ano)) { const k = nomeIgual(e.entidade) + '|' + e.ano; if (!g.has(k)) g.set(k, { nome: `${ENTIDADES.find(([, r]) => r.test(nomeIgual(e.entidade)))?.[0] || e.entidade}, ${e.ano}`, tem: new Set() }); g.get(k).tem.add(curto(e.categoria)); }
  if (!g.size) return [];
  const l = [...g.values()].map((x) => [x.nome, ['bens', 'locações', 'serviços', 'obras'].filter((c) => !x.tem.has(c))]).filter(([, f]) => f.length).map(([nome, f]) => `${nome}: ${f.length > 1 ? f.slice(0, -1).join(', ') + ' e ' + f.at(-1) : f[0]}`);
  return entidade ? l : [...l, ...ENTIDADES.filter(([, r]) => !envios.some((e) => r.test(nomeIgual(e.entidade)))).map(([nome]) => `${nome}: tudo`)];
}

/* O arquivo já foi enviado? novo: { chave, marca }; guardados: [{ chave, marca, … }]. → { igual } o mesmo lugar com o mesmo conteúdo, { outro } o mesmo conteúdo em outro lugar, { antes } outro conteúdo no mesmo lugar. */
export function envioRepetido(novo, guardados) {
  const antes = guardados.find((x) => x.chave === novo.chave), mesmo = novo.marca && guardados.filter((x) => x.marca === novo.marca);
  return antes && antes.marca && antes.marca === novo.marca ? { igual: antes } : mesmo?.length ? { outro: mesmo[0] } : antes ? { antes } : {};
}

/* Novidades da Saúde: o que tem código maior que o último visto (o código cresce a cada publicação). Na primeira vez, os últimos 7 dias. */
export const novidadesSaude = (l, visto, hoje) => { const semana = new Date(Date.parse(hoje) - 7 * 864e5).toISOString().slice(0, 10); return l.filter((x) => (visto ? x.id > visto : x.d >= semana)); };
