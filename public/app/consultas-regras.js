/* Consultas do Portal da Transparência que o app não consegue buscar sozinho (o portal pede uma verificação contra robôs): o guia, com o link de cada uma,
   e a leitura da planilha que a pessoa salva lá. Serve para qualquer consulta: as colunas são reconhecidas pelo conteúdo. Sem tela, testado. */
import { dinheiro, dia, letras } from './transparencia-regras.js?v=6abe74c9';
export const PORTAL = 'https://indaial.atende.net/transparencia/item/';
/* `so`: 'link' só abre o portal: a fila de espera e os medicamentos ficam em outro site, que só responde a quem tem a autorização dele e mostra linhas de pacientes. Os nomes de servidores ficam como o portal publica (a aba é só do Administrador); CPF nunca. */
export const GUIA = [
  ['Contratos e compras', [['contratos-e-seus-aditivos', 'Contratos e aditivos', 'Todos os contratos, com valor e prazo. O que sai no Diário Oficial já aparece sozinho em "Contratos".'], ['compras', 'Compras', 'As compras feitas pela Prefeitura.'], ['convenios', 'Convênios', 'Acordos firmados pela Prefeitura: a lista dos documentos, com o endereço de cada um.'], ['termos-de-fomento-colaboracao', 'Parcerias com associações', 'Termos de fomento e colaboração: a lista dos documentos, com o endereço de cada um.']]],
  ['Saúde', [['fila-de-espera-examesconsultascirurgias', 'Fila de espera', 'Consultas, exames e cirurgias.', 'link'], ['medicamentos-disponiveis', 'Medicamentos disponíveis', 'O que há na rede pública.', 'link'], ['portal-da-transparencia-do-hbr', 'Hospital Beatriz Ramos', 'Contas, auditorias e relatórios. Desde julho de 2022 ficam no site do hospital; o link está na página.', 'link']]],
  ['Obras', [['obras', 'Obras', 'Obras feitas ou em andamento.'], ['obras-paralisadas', 'Obras paralisadas', 'As que estão paradas.']]],
  ['Receitas', [['receitas-orcamentarias', 'Receitas orçamentárias', 'Tudo o que entrou, por tipo de receita.'], ['tributos-arrecadados', 'Tributos arrecadados', 'Impostos e taxas do município.'], ['valores-entregues-pela-uniao', 'Repasses da União', 'Já aparecem sozinhos em "Repasses".', 'link'], ['valores-entregues-pelo-estado', 'Repasses do Estado', 'Já aparecem sozinhos em "Repasses".', 'link'], ['emenda-parlamentar', 'Emendas parlamentares', 'As federais já aparecem sozinhas em "Repasses". Esta planilha só acrescenta as estaduais.'], ['convenios-de-receita-estadouniao-e-emendas', 'Convênios de receita', 'Os federais já aparecem sozinhos em "Repasses". Esta planilha só acrescenta os do Estado.']]],
  ['Despesas', [['pagamentos', 'Pagamentos feitos', 'Cada pagamento, com a data, o credor e o valor.'], ['empenho-emitido', 'Empenhos emitidos', 'O que foi reservado para pagar, por credor.'], ['restos-a-pagar', 'Restos a pagar', 'Contas de anos anteriores ainda abertas.'], ['transf-terceiros-convenios-com-repasse', 'Repasses a entidades', 'Dinheiro passado a associações e entidades.'], ['despesas-com-diarias', 'Diárias', 'Quem viajou, para onde e quanto recebeu.'], ['despesas-com-pessoal', 'Despesas com pessoal', 'Quanto a Prefeitura gasta com pessoal.']]],
  ['Servidores', [['resumo-funcionario-por-regime', 'Servidores por regime', 'Quantas vagas ocupadas em cada regime.'], ['relacao-de-funcionarios', 'Relação de servidores', 'Nome, cargo e setor de cada servidor.'], ['agentes-publicos-terceirizados', 'Terceirizados', 'Quem trabalha por empresa contratada.']]],
  ['Metas e documentos', [['programas-e-acoes', 'Programas e ações', 'A meta e o que foi feito.'], ['plano-plurianual-ppa', 'Plano Plurianual (PPA)', 'O plano de 4 anos.'], ['lei-diretrizes-orcamentarias-ldo', 'Diretrizes do orçamento (LDO)', 'As prioridades do ano.'], ['lei-orcamentaria-anual-loa', 'Orçamento do ano (LOA)', 'Quanto cada área pode gastar.'], ['gestao-fiscal', 'Gestão fiscal', 'Relatórios da Lei de Responsabilidade Fiscal.'], ['prestacao-de-contas-anual', 'Prestação de contas', 'O que foi enviado ao Tribunal de Contas, com os pareceres.'], ['inspecoes-e-auditorias-internas', 'Auditorias internas', 'Inspeções e auditorias.']]],
].map(([grupo, l]) => ({ grupo, itens: l.map(([slug, nome, para, so]) => ({ slug, nome, para, so: so || '', link: PORTAL + slug })) }));
/* As que não têm ano no portal: vem tudo numa lista só, que troca a anterior. */
export const SEM_ANO = new Set(['emenda-parlamentar', 'restos-a-pagar', 'convenios', 'termos-de-fomento-colaboracao', 'plano-plurianual-ppa', 'lei-diretrizes-orcamentarias-ldo', 'lei-orcamentaria-anual-loa', 'gestao-fiscal', 'prestacao-de-contas-anual', 'inspecoes-e-auditorias-internas']);
export const consulta = (slug) => GUIA.flatMap((g) => g.itens).find((x) => x.slug === slug);

const limpo = (v) => (typeof v === 'number' ? v : String(v ?? '').replace(/\s+/g, ' ').trim()), semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* Onze números seguidos com os dígitos de conferência certos: é um CPF sem pontos. */
const ehCpf = (d) => { const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += d[i] * (n + 1 - i); return ((t * 10) % 11) % 10; }; return !/^(\d)\1+$/.test(d) && dv(9) === Number(d[9]) && dv(10) === Number(d[10]); };
const semCpf = (s) => (typeof s === 'string' ? s.replace(/(?<!\d)\d{11}(?!\d)/g, (d) => (ehCpf(d) ? '' : d)).replace(/(?<![\d.])[\d*xX]{3}\.[\d*xX]{3}\.[\d*xX]{3}-[\d*xX]{2}(?!\d)/g, '').replace(/^[\s\-–:|()]+|[\s\-–:|()]+$/g, '') : s);
const NUMERO = /^-?\(?(R\$ ?)?-?[\d.]*\d(,\d+)?\)?-?$/, PESSOAL = /\bcpf\b|\brg\b|\bpis\b|nascimento|conta (corrente|bancaria)|\bagencia\b|\bbanco\b|e-?mail|telefone/;
const total = (l) => /^(sub)?tota(l|is)\b|^soma\b/i.test(String(l.find((x) => x !== '') ?? ''));

/* ---------- de qual consulta é este arquivo? ---------- */
/* As colunas que cada consulta costuma ter: [consulta, precisa ter (todas), ajuda, não pode ter]. O nome da consulta escrito no arquivo vale mais que elas. */
const SINAIS = [
  ['pagamentos', [/credor/, /^valor pago$/, /ordem de pagamento/], /tipo pagamento|historico/, /servidor/],
  ['contratos-e-seus-aditivos', [/contrato/, /contratad|fornecedor|vigencia|aditivo|credor/], /vigencia|aditivo|objeto|assinatura/, /obra|servidor|cargo/], ['compras', [/compra|solicitacao|produto|material|\bitem\b/, /fornecedor|quantidade|valor/], /produto|unitario|modalidade/, /contrato|servidor/],
  ['obras-paralisadas', [/obra/, /paralis/], /motivo/, /servidor/], ['obras', [/obra/], /situacao|andamento|execu|percentual|contratad|empresa/, /paralis|servidor/],
  ['tributos-arrecadados', [/tributo|imposto|taxa/, /arrecad|valor|lancad/], /iptu|issqn|itbi/, /credor|servidor/], ['receitas-orcamentarias', [/receita|rubrica/, /previs|arrecad|realizad|orcad/], /natureza|fonte|atualizad/, /credor|convenio|servidor/],
  ['emenda-parlamentar', [/emenda|parlamentar/], /autor|objeto/, /servidor/], ['convenios-de-receita-estadouniao-e-emendas', [/convenio/, /concedente|contrapartida|repasse/], /uniao|estado/, /servidor/],
  ['restos-a-pagar', [/restos|processad/], /credor|empenho|cancelad/, /servidor/], ['transf-terceiros-convenios-com-repasse', [/entidade|beneficiari|convenente/, /repasse|transferid|concedid/], /convenio|termo/, /servidor|cargo/], ['empenho-emitido', [/empenho/, /credor|fornecedor/], /emissao|empenhad|elemento/, /a pagar|servidor|processad|diaria/],
  ['despesas-com-diarias', [/diaria|destino|viagem/], /servidor|motivo|periodo|quantidade/, null], ['agentes-publicos-terceirizados', [/terceirizad/], /empresa|funcao|cargo/, null], ['resumo-funcionario-por-regime', [/regime/, /quantidade|vagas|total|ocupad|funcionarios/], /vagas/, /nome|matricula|servidor$/],
  ['relacao-de-funcionarios', [/servidor|funcionari|matricula|^nome/, /cargo|funcao|lotacao/], /admissao|regime|matricula|setor/, /diaria|destino|terceirizad/], ['despesas-com-pessoal', [/pessoal|vencimentos|remuneracao|folha|encargos/, /valor|mes|total|liquid|empenhad|bruto/], /encargos|mes/, /matricula|nome|diaria/], ['programas-e-acoes', [/programa|\bacao\b/], /meta|executad|unidade de medida/, /servidor|credor/],
];
const FILTRO = /^[^:]{2,40}:\s*\S/; // "Exercício: 2026", acima da tabela, não é título de coluna
const chaveLivre = (s) => semAcento(s).replace(/[^a-z0-9]+/g, ' ').trim(), cabecalho = (l) => { const cheias = (x) => x.filter((v) => v != null && v !== '').length, largura = Math.max(0, ...l.slice(0, 200).map(cheias)); return l.findIndex((x, i) => cheias(x) >= Math.max(2, largura * 0.6) && !x.some((v) => v !== '' && v != null && (typeof v === 'number' || FILTRO.test(v) || NUMERO.test(limpo(v)) || dia(v))) && l[i + 1] && cheias(l[i + 1]) >= 2); };
/* → { certeza: 'certa' | 'provavel' | '', slug, opcoes: [slug…] }. 'certa': o arquivo traz o nome da consulta. Sem certeza, a tela pergunta. */
export function reconhecer(brutas, arquivo = '') {
  const itens = GUIA.flatMap((g) => g.itens).filter((x) => x.so !== 'link'), l = brutas.slice(0, 200), k = cabecalho(l), acima = l.slice(0, Math.max(0, k)).flat().map((v) => ` ${chaveLivre(v ?? '')} `), titulos = (l[k] || []).map(chaveLivre).filter(Boolean), arq = ' ' + chaveLivre(arquivo) + ' ';
  const nomes = (x) => [chaveLivre(x.nome), x.slug.replace(/-/g, ' ')], maior = (t) => itens.filter((x) => nomes(x).some((n) => t.includes(' ' + n + ' '))).sort((a, b) => Math.max(...nomes(b).filter((n) => t.includes(' ' + n + ' ')).map((n) => n.length)) - Math.max(...nomes(a).filter((n) => t.includes(' ' + n + ' ')).map((n) => n.length)))[0]?.slug;
  const pontos = SINAIS.map(([slug, precisa, ajuda, nao]) => { const tem = (r) => titulos.some((t) => r.test(t)); return { slug, p: !precisa.every(tem) || (nao && tem(nao)) ? 0 : precisa.length * 2 + Math.min(3, titulos.filter((t) => ajuda.test(t)).length) }; }).filter((x) => x.p).sort((a, b) => b.p - a.p), opcoes = pontos.map((x) => x.slug);
  // Nome de uma palavra só ("Obras", "Compras") precisa estar sozinho na linha: "Secretaria de Obras" não é a consulta Obras.
  const escrito = acima.map((t) => { const s = maior(t); return s && (nomes(itens.find((x) => x.slug === s)).some((n) => n.includes(' ') && t.includes(` ${n} `)) || /^ (relatorio |consulta |listagem )?(de |das? |dos? )?\w+ $/.test(t)) ? s : ''; }).find(Boolean); if (escrito) return { certeza: 'certa', slug: escrito, opcoes: [escrito] };
  const noNome = maior(arq); if (noNome && (!opcoes.length || opcoes.includes(noNome))) return { certeza: 'provavel', slug: noNome, opcoes: [noNome] };
  return pontos.length && (pontos.length === 1 || pontos[0].p > pontos[1].p) && !noNome ? { certeza: 'provavel', slug: pontos[0].slug, opcoes } : { certeza: '', slug: '', opcoes: [...new Set([noNome, ...opcoes].filter(Boolean))] };
}
/* A entidade e o ano que o próprio arquivo diz, acima da tabela. */
export function filtroDoArquivo(brutas) {
  const t = brutas.slice(0, Math.max(0, cabecalho(brutas))).flat().map((v) => limpo(v ?? '')).join(' | '), s = semAcento(t).toUpperCase(), ano = s.match(/(?:EXERCICIO|\bANO\b|PERIODO)[^\d]{0,14}(?:\d{2}\/\d{2}\/)?(20\d{2})\b/);
  const k = cabecalho(brutas), col = k < 0 ? -1 : brutas[k].findIndex((v) => /^(entidade|unidade gestora)$/.test(chaveLivre(v ?? ''))), varias = col >= 0 && new Set(brutas.slice(k + 1).map((l) => limpo(l[col] ?? '')).filter(Boolean)).size > 1; // o arquivo inteiro traz mais de uma: é a consulta de todas
  return { entidade: varias || /TODAS AS ENTIDADES/.test(s) ? 'TODAS AS ENTIDADES' : /FUNDO MUNICIPAL DE SAUDE/.test(s) ? 'FUNDO MUNICIPAL DE SAUDE' : /MUNICIPIO DE INDAIAL|PREFEITURA/.test(s) ? 'MUNICIPIO DE INDAIAL' : '', ano: ano ? Number(ano[1]) : null };
}

/* As linhas da planilha → { colunas: [{ t, tipo }], linhas }. O título é a primeira linha cheia de textos; tipos: dinheiro, numero, data, texto. */
export function lerConsulta(brutas) {
  const l = brutas.map((x) => x.map(limpo)).filter((x) => x.some((v) => v !== '')), cheias = (x) => x.filter((v) => v !== '').length, largura = Math.max(0, ...l.map(cheias));
  const valor = (v) => typeof v === 'number' || NUMERO.test(v) || dia(v), cab = l.findIndex((x, i) => cheias(x) >= Math.max(2, largura * 0.6) && !x.some((v) => v !== '' && (valor(v) || FILTRO.test(v))) && l[i + 1] && cheias(l[i + 1]) >= 2);
  if (cab < 0) throw new Error('Não achei uma tabela com títulos nas colunas neste arquivo.');
  const titulos = l[cab], corpo = l.slice(cab + 1).filter((x) => cheias(x) >= 2 && !total(x) && x.some((v, i) => v !== '' && v !== titulos[i]));
  const colunas = titulos.map((t, i) => {
    const vs = corpo.map((x) => x[i]).filter((v) => v != null && v !== ''), quase = (f) => vs.length && vs.filter(f).length >= vs.length * 0.9, nome = semAcento(t), codigo = /cnpj|codigo|^cod|numero|^n[ºo°.]|empenho|processo|contrato$|ano$|cep/.test(nome) && !/^valor/.test(nome), longo = vs.some((v) => /^[\d.\-/ ]+$/.test(v) && !/[eE]/.test(v) && String(v).replace(/\D/g, '').length >= 13); // 13 dígitos ou mais é código (conta, vínculo): como número perderia o fim
    const tipo = quase((v) => typeof v === 'string' && dia(v)) || (/^data|vencimento|\binicio\b|\bfim\b/.test(nome) && quase((v) => dia(v))) ? 'data' : !codigo && !longo && quase((v) => typeof v === 'number' || NUMERO.test(v)) ? (/valor|r\$|saldo|total|pago|empenhad|liquidad|previst|arrecad|realizad|salario|remunera|custo|orcad|atualizad/.test(nome) || vs.some((v) => typeof v === 'string' && /,\d{2}\)?$/.test(v)) ? 'dinheiro' : 'numero') : 'texto';
    return { i, t: String(t).slice(0, 80), nome, tipo, n: vs.length };
  }).filter((c) => c.t && c.n && !PESSOAL.test(c.nome));
  const linhas = corpo.map((x) => colunas.map((c) => { const v = x[c.i]; return v == null || v === '' ? null : c.tipo === 'data' ? dia(v) : c.tipo === 'texto' ? (/^https:\/\/\S+$/.test(v) ? String(v) : semCpf(letras(v))).slice(0, 300) || null : dinheiro(v); })).filter((x) => x.some((v) => v != null));
  if (!linhas.length || !colunas.length) throw new Error('O arquivo tem os títulos, mas nenhuma linha com dados.');
  return { colunas: colunas.map(({ t, tipo }) => ({ t, tipo })), linhas };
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
