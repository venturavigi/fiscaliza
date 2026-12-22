/* Consultas do Portal da Transparência que o app não consegue buscar sozinho (o portal pede uma verificação contra robôs): o guia, com o link de cada uma,
   e a leitura da planilha que a pessoa salva lá. Serve para qualquer consulta: as colunas são reconhecidas pelo conteúdo. Sem tela, testado. */
import { dinheiro, dia } from './transparencia-regras.js?v=1';
export const PORTAL = 'https://indaial.atende.net/transparencia/item/';
/* `so`: 'link' só abre o portal; 'totais' guarda as somas, sem nome de ninguém. */
export const GUIA = [
  ['Contratos e compras', [['contratos-e-seus-aditivos', 'Contratos e aditivos', 'Todos os contratos, com valor e prazo. O que sai no Diário Oficial já aparece sozinho em "Contratos e licitações".'], ['compras', 'Compras', 'As compras feitas pela Prefeitura.'], ['convenios', 'Convênios', 'Acordos firmados pela Prefeitura.', 'link'], ['termos-de-fomento-colaboracao', 'Parcerias com entidades', 'Termos de fomento e colaboração com associações.', 'link']]],
  ['Saúde', [['fila-de-espera-examesconsultascirurgias', 'Fila de espera', 'Consultas, exames e cirurgias.', 'link'], ['medicamentos-disponiveis', 'Medicamentos disponíveis', 'O que há na rede pública.', 'link'], ['portal-da-transparencia-do-hbr', 'Hospital Beatriz Ramos', 'Contas, auditorias e relatórios. Desde julho de 2022 ficam no site do hospital; o link está na página.', 'link']]],
  ['Obras', [['obras', 'Obras', 'Obras feitas ou em andamento.'], ['obras-paralisadas', 'Obras paralisadas', 'As que estão paradas.']]],
  ['Receitas', [['receitas-orcamentarias', 'Receitas orçamentárias', 'Tudo o que entrou, por tipo de receita.'], ['tributos-arrecadados', 'Tributos arrecadados', 'Impostos e taxas do município.'], ['valores-entregues-pela-uniao', 'Repasses da União', 'Mês a mês e no ano.'], ['valores-entregues-pelo-estado', 'Repasses do Estado', 'Mês a mês e no ano.'], ['emenda-parlamentar', 'Emendas parlamentares', 'Dinheiro indicado por deputados e senadores.'], ['convenios-de-receita-estadouniao-e-emendas', 'Convênios de receita', 'Convênios com o Estado e a União.']]],
  ['Despesas', [['empenho-emitido', 'Empenhos emitidos', 'O que foi reservado para pagar, por credor.'], ['restos-a-pagar', 'Restos a pagar', 'Contas de anos anteriores ainda abertas.'], ['transf-terceiros-convenios-com-repasse', 'Repasses a entidades', 'Dinheiro passado a associações e entidades.'], ['despesas-com-diarias', 'Diárias', 'Só os totais: o app não guarda o nome de quem viajou.', 'totais'], ['despesas-com-pessoal', 'Despesas com pessoal', 'Só os totais.', 'totais']]],
  ['Servidores', [['resumo-funcionario-por-regime', 'Servidores por regime', 'Quantas vagas ocupadas em cada regime.', 'totais'], ['relacao-de-funcionarios', 'Relação de servidores', 'Só quantos são por cargo e setor, sem nomes.', 'totais'], ['agentes-publicos-terceirizados', 'Terceirizados', 'Só os totais, sem nomes.', 'totais']]],
  ['Metas e documentos', [['programas-e-acoes', 'Programas e ações', 'A meta e o que foi feito.'], ['plano-plurianual-ppa', 'Plano Plurianual (PPA)', 'O plano de 4 anos.', 'link'], ['lei-diretrizes-orcamentarias-ldo', 'Diretrizes do orçamento (LDO)', 'As prioridades do ano.', 'link'], ['lei-orcamentaria-anual-loa', 'Orçamento do ano (LOA)', 'Quanto cada área pode gastar.', 'link'], ['gestao-fiscal', 'Gestão fiscal', 'Relatórios da Lei de Responsabilidade Fiscal.', 'link'], ['prestacao-de-contas-anual', 'Prestação de contas', 'O que foi enviado ao Tribunal de Contas, com os pareceres.', 'link'], ['inspecoes-e-auditorias-internas', 'Auditorias internas', 'Inspeções e auditorias.', 'link']]],
].map(([grupo, l]) => ({ grupo, itens: l.map(([slug, nome, para, so]) => ({ slug, nome, para, so: so || '', link: PORTAL + slug })) }));
export const consulta = (slug) => GUIA.flatMap((g) => g.itens).find((x) => x.slug === slug);

const limpo = (v) => (typeof v === 'number' ? v : String(v ?? '').replace(/\s+/g, ' ').trim()), semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const semCpf = (s) => (typeof s === 'string' ? s.replace(/(?<![\d.])[\d*xX]{3}\.[\d*xX]{3}\.[\d*xX]{3}-[\d*xX]{2}(?!\d)/g, '').replace(/^[\s\-–:|()]+|[\s\-–:|()]+$/g, '') : s);
const NUMERO = /^-?\(?(R\$ ?)?-?[\d.]*\d(,\d+)?\)?-?$/, PESSOAL = /\bcpf\b|\brg\b|\bpis\b|nascimento|conta (corrente|bancaria)|\bagencia\b|\bbanco\b|e-?mail|telefone/, IDENTIFICA = /nome|servidor|funcionari|agente|matricula|favorecid|beneficiari|credor|empregad|terceirizad[oa]$|estagiari|viajante|motivo|historico|descricao|empenho/;
const total = (l) => /^(sub)?tota(l|is)\b|^soma\b/i.test(String(l.find((x) => x !== '') ?? ''));

/* As linhas da planilha → { colunas: [{ t, tipo }], linhas }. O título é a primeira linha cheia de textos; tipos: dinheiro, numero, data, texto. */
export function lerConsulta(brutas, { totais = false } = {}) {
  const l = brutas.map((x) => x.map(limpo)).filter((x) => x.some((v) => v !== '')), cheias = (x) => x.filter((v) => v !== '').length, largura = Math.max(0, ...l.map(cheias));
  const valor = (v) => typeof v === 'number' || NUMERO.test(v) || dia(v), cab = l.findIndex((x, i) => cheias(x) >= Math.max(2, largura * 0.6) && !x.some((v) => v !== '' && valor(v)) && l[i + 1] && cheias(l[i + 1]) >= 2);
  if (cab < 0) throw new Error('Não achei uma tabela com títulos nas colunas neste arquivo.');
  const titulos = l[cab], corpo = l.slice(cab + 1).filter((x) => cheias(x) >= 2 && !total(x) && x.some((v, i) => v !== '' && v !== titulos[i]));
  let colunas = titulos.map((t, i) => {
    const vs = corpo.map((x) => x[i]).filter((v) => v != null && v !== ''), quase = (f) => vs.length && vs.filter(f).length >= vs.length * 0.9, nome = semAcento(t), codigo = /cnpj|codigo|^cod|numero|^n[ºo°.]|empenho|processo|contrato$|ano$|cep/.test(nome);
    const tipo = quase((v) => typeof v === 'string' && dia(v)) || (/^data|vencimento|^inicio|^fim/.test(nome) && quase((v) => dia(v))) ? 'data' : !codigo && quase((v) => typeof v === 'number' || NUMERO.test(v)) ? (/valor|r\$|saldo|total|pago|empenhad|liquidad|previst|arrecad|realizad|salario|remunera|custo|orcad|atualizad/.test(nome) || vs.some((v) => typeof v === 'string' && /,\d{2}\)?$/.test(v)) ? 'dinheiro' : 'numero') : 'texto';
    return { i, t: String(t).slice(0, 80), nome, tipo, n: vs.length };
  }).filter((c) => c.t && c.n && !PESSOAL.test(c.nome) && !(totais && c.tipo === 'texto' && IDENTIFICA.test(c.nome) && !/cargo|setor|secretaria|lotacao|regime|empresa/.test(c.nome)));
  let linhas = corpo.map((x) => colunas.map((c) => { const v = x[c.i]; return v == null || v === '' ? null : c.tipo === 'data' ? dia(v) : c.tipo === 'texto' ? semCpf(String(v)).slice(0, 300) || null : dinheiro(v); })).filter((x) => x.some((v) => v != null));
  if (!linhas.length || !colunas.length) throw new Error('O arquivo tem os títulos, mas nenhuma linha com dados.');
  if (totais) ({ colunas, linhas } = somar(colunas, linhas));
  return { colunas: colunas.map(({ t, tipo }) => ({ t, tipo })), linhas };
}
/* Junta as pessoas: sobra uma linha por cargo, setor, regime…, com a quantidade e as somas. Coluna que quase não se repete identifica alguém e sai. */
function somar(colunas, linhas) {
  const repete = (c, k) => { const s = new Set(linhas.map((l) => l[k])); return s.size <= Math.max(1, linhas.length / 2) || linhas.length <= 12; };
  const chaves = colunas.map((c, k) => ({ c, k })).filter(({ c, k }) => c.tipo === 'texto' && repete(c, k)).slice(0, 2), somas = colunas.map((c, k) => ({ c, k })).filter(({ c }) => c.tipo === 'dinheiro' || (c.tipo === 'numero' && /qtd|quantidade|vagas|total|ocupad/.test(c.nome)));
  if (!chaves.length) throw new Error('Este arquivo só tem dados de pessoas, sem uma coluna de cargo, setor ou regime para somar. Nada foi lido.');
  const g = new Map();
  for (const l of linhas) { const nomes = chaves.map(({ k }) => l[k] || 'Não informado'), k = nomes.join('|'), x = g.get(k) || { nomes, n: 0, v: somas.map(() => 0) }; x.n++; somas.forEach((s, i) => { x.v[i] = Math.round((x.v[i] + (l[s.k] || 0)) * 100) / 100; }); g.set(k, x); }
  return { colunas: [...chaves.map(({ c }) => c), { t: 'Linhas', tipo: 'numero' }, ...somas.map(({ c }) => c)], linhas: [...g.values()].map((x) => [...x.nomes, x.n, ...x.v]) };
}
/* O melhor gráfico para a tabela: a coluna de texto que mais agrupa e a soma mais provável. Índices, ou null. */
export function sugerirGrafico({ colunas, linhas }) {
  const boa = colunas.map((c, i) => ({ c, i, n: new Set(linhas.map((l) => l[i])).size })).filter((x) => x.c.tipo === 'texto' && x.n > 1 && (x.n <= linhas.length * 0.7 || linhas.length <= 15)).sort((a, b) => Math.abs(a.n - 12) - Math.abs(b.n - 12))[0];
  const soma = colunas.findIndex((c) => c.tipo === 'dinheiro' && /pago|total|global|realizad|arrecad/i.test(c.t)), qual = soma >= 0 ? soma : colunas.findIndex((c) => c.tipo === 'dinheiro');
  return boa ? { por: boa.i, soma: qual } : null;
}
/* soma < 0: só conta as linhas. */
export function agrupar(linhas, por, soma, max = 12) {
  const g = new Map(); for (const l of linhas) { const k = l[por] ?? 'Não informado', x = g.get(k) || { nome: String(k), v: 0, n: 0 }; x.n++; x.v += soma < 0 ? 1 : l[soma] || 0; g.set(k, x); }
  return [...g.values()].map((x) => ({ ...x, v: Math.round(x.v * 100) / 100 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, max);
}
