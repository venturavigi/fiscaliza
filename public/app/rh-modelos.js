/* Modelos dos Documentos RH, feitos a partir dos arquivos Word usados pela Vigilância Sanitária em 2026.
   Cada modelo diz quais campos pedir (os marcados com "perfil" vêm sozinhos dos dados da pessoa) e monta o documento
   em blocos (título, parágrafo, tabela, assinatura…). A mesma lista de blocos vira a prévia na tela e o PDF (rh-pdf.js).
   Os textos têm "fichas" ({{Nome completo}}), trocadas pelos valores de "fichas(d)". Cada bloco com texto tem um nome fixo ("i"):
   é por ele que o app guarda o texto mudado em Documentos → Editar (configuracoes.rh_modelos_ajustes), então não renomeie.
   Em parágrafos, **texto** sai em negrito. Sem dependência da tela: testado em tests/vigilancia.test.mjs. */

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const dataBR = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : s || '');
export const dataLonga = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? Number(s.slice(8, 10)) + ' de ' + MESES[Number(s.slice(5, 7)) - 1] + ' de ' + s.slice(0, 4) : '');

const UNI = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze',
  'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
/* Número por extenso (0 a 999), para "30 (trinta) dias". */
export function extenso(n) {
  n = Math.floor(Number(n));
  if (!Number.isFinite(n) || n < 0 || n > 999) return '';
  if (n < 20) return UNI[n];
  if (n < 100) return DEZ[Math.floor(n / 10)] + (n % 10 ? ' e ' + UNI[n % 10] : '');
  if (n === 100) return 'cem';
  const CEN = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  return CEN[Math.floor(n / 100)] + (n % 100 ? ' e ' + extenso(n % 100) : '');
}

const BRANCO = '__________________';
const v = (x) => (String(x ?? '').trim() ? String(x).trim() : BRANCO);
const nac = (x) => (String(x || '').trim() ? String(x).trim().toLowerCase() : 'brasileiro(a)');
/* "Rua das Flores, 100" → "na Rua das Flores, 100"; sem o tipo da via, põe "rua". */
const naRua = (end, bairro) => {
  const e = String(end || '').trim();
  if (!e) return 'na rua ' + BRANCO;
  const tipo = /^(rua|r\.|avenida|av\.?|travessa|estrada|rodovia|alameda|servidão|servidao|praça|praca|via|largo)\b/i.test(e);
  return 'na ' + (tipo ? '' : 'rua ') + e + (String(bairro || '').trim() ? ', bairro ' + bairro.trim() : '');
};

/* Campos do perfil (dados_pessoais) usados nos documentos. */
export const CAMPOS_PERFIL = [
  ['nome_completo', 'Nome completo'], ['cpf', 'CPF'], ['rg', 'RG'], ['rg_orgao', 'Órgão emissor do RG'], ['nascimento', 'Data de nascimento', 'date'],
  ['estado_civil', 'Estado civil', ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Separado(a)', 'Viúvo(a)']],
  ['nacionalidade', 'Nacionalidade', ['brasileiro', 'brasileira', 'brasileiro(a)']],
  ['naturalidade', 'Naturalidade (cidade/UF)'], ['endereco', 'Endereço (rua e número)'], ['bairro', 'Bairro'], ['cidade', 'Cidade onde mora'], ['cep', 'CEP'],
  ['telefone', 'Telefone'], ['email_pessoal', 'E-mail pessoal'], ['matricula', 'Matrícula'], ['cargo', 'Cargo'], ['lotacao', 'Lotação / setor'],
  ['admissao', 'Data de admissão', 'date'], ['pis', 'PIS/PASEP'],
];

const coord = (depto) => ({ i: 'destino', t: 'esq', texto: 'Da Coordenação da Vigilância Sanitária,\nAo ' + depto + '.' });
const DATA = { i: 'data', t: 'p', texto: 'Indaial, {{Data do documento}}.' };
const dataDoc = (d) => (d.data_doc ? dataLonga(d.data_doc) : BRANCO);
const linhasDe = (d) => (d.linhas?.length ? d.linhas : [{}]);

const ORIGINAIS = [
  {
    id: 'ferias', nome: 'Solicitação de Férias', icone: 'ferias', cabecalho: 'saude',
    descricao: 'Requerimento de férias em gozo (art. 93 da Lei 105/10).',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome completo', perfil: true },
      { k: 'nacionalidade', rotulo: 'Nacionalidade', perfil: true, padrao: 'brasileiro(a)' },
      { k: 'estado_civil', rotulo: 'Estado civil', perfil: true },
      { k: 'cidade', rotulo: 'Cidade onde mora', perfil: true, padrao: 'Indaial' },
      { k: 'cpf', rotulo: 'CPF', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'dias', rotulo: 'Dias de férias', tipo: 'numero', padrao: '30' },
      { k: 'inicio', rotulo: 'Início das férias', tipo: 'data' },
      { k: 'telefone', rotulo: 'Telefone', perfil: true },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => ({ 'Nome completo': v(d.nome_completo), 'Nacionalidade': nac(d.nacionalidade), 'Estado civil': v(d.estado_civil).toLowerCase(), 'Cidade': v(d.cidade), 'CPF': v(d.cpf), 'Cargo': v(d.cargo),
      'Dias': v(d.dias), 'Dias por extenso': extenso(d.dias) || BRANCO, 'Início': d.inicio ? dataBR(d.inicio) : BRANCO, 'Telefone': v(d.telefone), 'Data do documento': dataDoc(d) }),
    blocos: [
      { i: 'destino', t: 'esq', texto: 'Exmo. Sr.\nPrefeito Municipal de Indaial.' },
      { t: 'espaco', h: 18 },
      { i: 'pedido', t: 'p', recuo: true, texto: 'Eu **{{Nome completo}}**, {{Nacionalidade}}, estado civil: {{Estado civil}}, residente e domiciliado(a) na cidade de {{Cidade}}, inscrito(a) no CPF sob n° {{CPF}}, servidor(a) público(a) municipal, ocupante do cargo de {{Cargo}}, venho mui respeitosamente requerer **{{Dias}} ({{Dias por extenso}}) dias de férias em gozo**, de acordo com o artigo 93º da Lei 105/10, com início em {{Início}}.' },
      { i: 'telefone', t: 'p', texto: 'Telefone: {{Telefone}}' },
      DATA,
      { t: 'espaco', h: 10 },
      { i: 'fecho', t: 'p', texto: 'No aguardo de deferimento,' },
      { i: 'ass1', t: 'assinatura', texto: 'Requerente' }, { i: 'ass2', t: 'assinatura', texto: 'Chefia Imediata' },
      { t: 'espaco', h: 18 },
      { i: 'opcoes', t: 'opcoes', texto: '(   ) Deferido                    (   ) Indeferido' },
    ],
  },
  {
    id: 'licenca', nome: 'Solicitação de Licença Prêmio', icone: 'premio', cabecalho: 'saude',
    descricao: '30 dias de Licença Prêmio por Assiduidade (art. 88 da Lei 105/10).',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome completo', perfil: true },
      { k: 'nacionalidade', rotulo: 'Nacionalidade', perfil: true, padrao: 'brasileiro(a)' },
      { k: 'endereco', rotulo: 'Endereço (rua e número)', perfil: true },
      { k: 'bairro', rotulo: 'Bairro', perfil: true },
      { k: 'cpf', rotulo: 'CPF', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'inicio', rotulo: 'Início da licença', tipo: 'data' },
      { k: 'telefone', rotulo: 'Telefone', perfil: true },
      { k: 'destino', rotulo: 'Aos cuidados de (Gestão de Pessoas)', padrao: 'Daniela Vogel' },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => ({ 'Nome completo': v(d.nome_completo), 'Nacionalidade': nac(d.nacionalidade), 'Endereço e bairro': naRua(d.endereco, d.bairro), 'CPF': v(d.cpf), 'Cargo': v(d.cargo),
      'Início': d.inicio ? dataBR(d.inicio) : BRANCO, 'Telefone': v(d.telefone), 'Aos cuidados de': v(d.destino), 'Data do documento': dataDoc(d) }),
    blocos: [
      { i: 'destino', t: 'esq', texto: 'Exmo. Sr.\nPrefeito Municipal de Indaial.\nIlma Sra.\n{{Aos cuidados de}}\nDepartamento de Gestão de Pessoas' },
      { t: 'espaco', h: 18 },
      { i: 'pedido', t: 'p', recuo: true, texto: 'Eu **{{Nome completo}}**, {{Nacionalidade}}, residente e domiciliado(a) {{Endereço e bairro}}, Indaial – SC, inscrito(a) no CPF sob n° {{CPF}}, servidor(a) público(a) municipal, ocupante do cargo de {{Cargo}}, venho mui respeitosamente requerer **30 dias de Licença Prêmio Por Assiduidade, em gozo**, de acordo com o artigo 88 da Lei 105/10, com início em {{Início}}. Telefone: {{Telefone}}.' },
      DATA,
      { t: 'espaco', h: 10 },
      { i: 'fecho', t: 'p', texto: 'No aguardo de deferimento,' },
      { i: 'ass1', t: 'assinatura', texto: 'Profissional' }, { i: 'ass2', t: 'assinatura', texto: 'CHEFIA IMEDIATA' },
      { t: 'espaco', h: 6 },
      { i: 'opcoes', t: 'opcoes', texto: '(   ) Defiro                    (   ) Indefiro' },
    ],
  },
  {
    id: 'hora_extra', nome: 'Autorização de Horas Extras (BH)', icone: 'relogio', cabecalho: 'saude',
    descricao: 'Horas extraordinárias para banco de horas ou pecúnia.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'linhas', rotulo: 'Horas extras', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Data', tipo: 'data' }, { k: 'horario', rotulo: 'Horário', dica: 'ex.: 17:00 às 20:00' },
        { k: 'motivo', rotulo: 'Motivo' }, { k: 'compensacao', rotulo: 'Compensação', opcoes: ['Banco de horas', 'Pecúnia'], padrao: 'Banco de horas' }] },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => ({ 'Nome completo': v(d.nome_completo), 'Cargo': v(d.cargo), 'Data do documento': dataDoc(d) }),
    blocos: [
      { i: 'titulo', t: 'titulo', texto: 'AUTORIZAÇÃO PARA HORAS EXTRAS' },
      coord('Departamento de Recursos Humanos'),
      { t: 'espaco', h: 8 },
      { i: 'texto', t: 'p', texto: 'Informamos que o(a) servidor(a) **{{Nome completo}}**, ocupante do cargo de {{Cargo}}, foi autorizado(a) a realizar horas extraordinárias, conforme descrito a seguir:' },
      { i: 'tabela', t: 'tabela', texto: 'DATA | Horário | Motivo | Compensação (banco de horas ou pecúnia)', larguras: [0.15, 0.22, 0.4, 0.23],
        linhas: (d) => linhasDe(d).map((l) => [dataBR(l.data), l.horario || '', l.motivo || '', l.compensacao || '']) },
      { t: 'espaco', h: 8 },
      DATA,
      { i: 'ass1', t: 'assinatura', texto: 'Chefia Imediata' }, { i: 'ass2', t: 'assinatura', texto: 'Servidor' },
    ],
  },
  {
    id: 'folgas', nome: 'Notificação de Folgas', icone: 'dias', cabecalho: 'saude',
    descricao: 'Folgas adquiridas (banco de horas) e os dias em que serão usufruídas.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'linhas', rotulo: 'Dias de folga', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Dia', tipo: 'data' }, { k: 'periodo', rotulo: 'Período', opcoes: ['Dia inteiro', 'Manhã', 'Tarde'], padrao: 'Dia inteiro' }] },
      { k: 'motivo', rotulo: 'A folga foi adquirida em consequência de', padrao: 'BANCO DE HORAS' },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => {
      const dias = (d.linhas || []).filter((l) => l.data);
      const total = dias.reduce((s, l) => s + (l.periodo && l.periodo !== 'Dia inteiro' ? 0.5 : 1), 0);
      return {
        'Nome completo': v(d.nome_completo), 'Cargo': v(d.cargo), 'Motivo': v(d.motivo), 'Data do documento': dataDoc(d),
        'Quantidade de dias': !total ? BRANCO : total === 1 ? '1 (um) dia' : Number.isInteger(total) ? `${total} (${extenso(total)}) dias` : String(total).replace('.', ',') + ' dias',
        // Lista: a linha do texto em que esta ficha está se repete, uma vez para cada dia.
        'Dias de folga': dias.length ? dias.map((l) => dataBR(l.data) + (l.periodo && l.periodo !== 'Dia inteiro' ? ' – ' + l.periodo.toLowerCase() : '')) : [BRANCO],
      };
    },
    blocos: [
      { i: 'titulo', t: 'titulo', texto: 'NOTIFICAÇÃO DE FOLGAS' },
      coord('Departamento de Gestão de Pessoas'),
      { t: 'espaco', h: 8 },
      { i: 'texto', t: 'p', texto: 'Informamos que o(a) servidor(a) **{{Nome completo}}**, ocupante do cargo de {{Cargo}}, atualmente lotado(a) na Vigilância Sanitária, tem direito a **{{Quantidade de dias}}** de folga, que deverá(ão) ser usufruída(s):' },
      { i: 'dias', t: 'esq', texto: '(X) Dia {{Dias de folga}}' },
      { t: 'espaco', h: 8 },
      { i: 'obs', t: 'p', texto: 'Obs.: A referida folga foi adquirida em consequência de: **{{Motivo}}**.' },
      DATA,
      { i: 'ass1', t: 'assinatura', texto: 'Chefe Imediato' }, { i: 'ass2', t: 'assinatura', texto: 'Servidor' },
    ],
  },
  {
    id: 'escala', nome: 'Alteração da Escala / Ajuste do Ponto', icone: 'troca', cabecalho: 'saude',
    descricao: 'Comunicado de alteração de ponto com os horários corrigidos.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'motivo', rotulo: 'A escala foi alterada por', dica: 'ex.: vistoria fora do horário, plantão, evento' },
      { k: 'linhas', rotulo: 'Horários', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Data', tipo: 'data' }, { k: 'entrada', rotulo: 'Entrada', tipo: 'hora' }, { k: 'descanso_ini', rotulo: 'Saída p/ descanso', tipo: 'hora' },
        { k: 'descanso_fim', rotulo: 'Volta do descanso', tipo: 'hora' }, { k: 'saida', rotulo: 'Saída', tipo: 'hora' }] },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => ({ 'Nome completo': v(d.nome_completo), 'Motivo': v(d.motivo), 'Data do documento': dataDoc(d) }),
    blocos: [
      { i: 'titulo', t: 'titulo', texto: 'COMUNICADO DE ALTERAÇÃO DE PONTO' },
      { i: 'destino', t: 'esq', texto: 'Da Coordenação da Vigilância Sanitária\nAo Departamento de Gestão de Pessoas' },
      { t: 'espaco', h: 8 },
      { i: 'texto', t: 'p', texto: 'Informamos que o(a) servidor(a) **{{Nome completo}}**, atualmente lotado(a) na Vigilância Sanitária, teve alteração da escala por {{Motivo}}.' },
      { i: 'texto2', t: 'p', texto: 'Desta forma, para fins de correção no ponto do servidor, ficam registrados os seguintes horários:' },
      { i: 'tabela', t: 'tabela', texto: 'Data | Entrada | Descanso | Saída', larguras: [0.25, 0.2, 0.35, 0.2],
        linhas: (d) => linhasDe(d).map((l) => [dataBR(l.data), l.entrada || '', l.descanso_ini || l.descanso_fim ? `${l.descanso_ini || '—'} às ${l.descanso_fim || '—'}` : '', l.saida || '']) },
      { t: 'espaco', h: 8 },
      DATA,
      { i: 'ass1', t: 'assinatura', texto: 'Chefe Imediato' }, { i: 'ass2', t: 'assinatura', texto: 'Servidor' },
    ],
  },
  {
    id: 'estagiario', nome: 'Ajuste de Ponto – Estagiário', icone: 'estudo', cabecalho: 'prefeitura',
    descricao: 'Esquecimento do registro biométrico ou falta com justificativa.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome completo do(a) estagiário(a)', perfil: true },
      { k: 'caso', rotulo: 'O que aconteceu', opcoes: ['Esqueceu de registrar o ponto', 'Não compareceu (abono com justificativa)'], padrao: 'Esqueceu de registrar o ponto' },
      { k: 'dia', rotulo: 'Dia', tipo: 'data' },
      { k: 'hora', rotulo: 'Horário que não foi registrado', tipo: 'hora', se: (d) => !String(d.caso || '').startsWith('Não') },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    fichas: (d) => {
      const falta = String(d.caso || '').startsWith('Não'), dia = d.dia ? dataBR(d.dia) : '____/____/______', vazio = '____/____/______';
      return { 'NOME COMPLETO': v(d.nome_completo).toUpperCase(), 'X do esquecimento': falta ? '  ' : 'X', 'Dia do esquecimento': falta ? vazio : dia, 'Hora': falta ? '____' : v(d.hora),
        'X da falta': falta ? 'X' : '  ', 'Dia da falta': falta ? dia : vazio, 'Data do documento': dataDoc(d) };
    },
    blocos: [
      { t: 'espaco', h: 10 },
      { i: 'titulo', t: 'titulo', texto: 'SOLICITAÇÃO DE AJUSTE DE PONTO', centro: true, tamanho: 14 },
      { i: 'titulo2', t: 'titulo', texto: 'ESTAGIÁRIO', centro: true, tamanho: 14, sublinhado: true },
      { t: 'espaco', h: 8 },
      { ...DATA, t: 'direita' },
      { t: 'espaco', h: 8 },
      { i: 'nome', t: 'p', texto: 'Nome: **{{NOME COMPLETO}}**' },
      { i: 'esqueceu', t: 'p', texto: '( {{X do esquecimento}} ) Em {{Dia do esquecimento}}, o(a) referido(a) estagiário(a), esqueceu-se de realizar o registro biométrico às {{Hora}} sendo que o(a) mesmo(a) encontrava-se no local de trabalho, tendo cumprido sua jornada diária, conforme minha supervisão.' },
      { i: 'faltou', t: 'p', texto: '( {{X da falta}} ) Em {{Dia da falta}}, o(a) referido(a) estagiário(a), não compareceu ao local de trabalho, sendo assim, solicito o abono dos registros de ponto nesta data, conforme justificativa anexa* por mim verificada e aceita.' },
      { i: 'ciente', t: 'p', italico: true, texto: '**\\* ciente de que neste caso, também deve ser anexado o documento comprobatório a exemplo de declaração escolar ou atestado médico.**' },
      { i: 'encaminho', t: 'p', texto: 'Assim encaminho para análise do Setor de Gestão de Pessoal e nestes termos peço deferimento.' },
      { i: 'fecho', t: 'p', texto: 'Atenciosamente,' },
      { i: 'ass1', t: 'assinatura', texto: 'Supervisor(a) de Estágio' }, { i: 'ass2', t: 'assinatura', texto: 'Estagiário(a)' },
      { t: 'espaco', h: 24 },
      { i: 'nota', t: 'nota', texto: 'Importante: só serão aceitas comunicações com carimbo e assinatura; ou assinadas digitalmente, mediante validação online.' },
    ],
  },
];

const FICHA = /\{\{([^{}]+)\}\}/g;
const colunasDe = (t) => String(t).split('|').map((c) => c.trim());
/* Blocos do modelo com os textos (os de fábrica ou os mudados pela equipe) e as fichas preenchidas. Texto apagado = bloco fora do documento;
   num parágrafo, uma linha em branco separa em dois. */
function montarBlocos(m, textos, d) {
  const f = m.fichas(d), trocar = (t) => t.replace(FICHA, (x, k) => { const y = f[k.trim()]; return y == null ? x : Array.isArray(y) ? y.join(', ') : y; });
  const linha = (t) => { // linha com uma ficha de lista: repete a linha para cada item
    const k = [...t.matchAll(FICHA)].map((x) => x[1].trim()).find((x) => Array.isArray(f[x]));
    return k ? f[k].map((item) => trocar(t.replace(FICHA, (x, y) => (y.trim() === k ? item : x)))) : [trocar(t)];
  };
  return m.blocos.flatMap(({ i, texto: original, linhas, ...b }) => {
    if (!i) return [b];
    const texto = textos?.[i] ?? original;
    if (!texto.trim()) return [];
    if (b.t === 'esq') return [{ ...b, linhas: texto.split('\n').flatMap(linha) }];
    if (b.t === 'tabela') { const c = colunasDe(texto); return [{ ...b, colunas: c.length === b.larguras.length ? c : colunasDe(original), linhas: linhas(d) }]; }
    if (b.t === 'p') return texto.split(/\n\s*\n/).filter((t) => t.trim()).map((t) => ({ ...b, texto: trocar(t.trim().replace(/\s*\n\s*/g, ' ')) }));
    if (b.t === 'assinatura') return [{ t: 'espaco', h: 46 }, { ...b, texto: trocar(texto) }];
    return [{ ...b, texto: trocar(b.t === 'opcoes' ? texto : texto.trim()) }];
  });
}
/* Um modelo original com o que a equipe mudou: { nome, descricao, textos: { bloco: texto }, padroes: { campo: valor } }. */
export function ajustarModelo(m, a) {
  return { ...m, nome: a?.nome || m.nome, descricao: a?.descricao || m.descricao, ajustado: !!a,
    campos: a?.padroes ? m.campos.map((c) => (a.padroes[c.k] != null && camposComPadrao(m).includes(c) ? { ...c, padrao: a.padroes[c.k] } : c)) : m.campos,
    montar: (d) => montarBlocos(m, a?.textos, d) };
}
/* Campos que já vêm preenchidos com um valor que a equipe pode trocar (não os dos dados da pessoa nem os de escolher). */
export const camposComPadrao = (m) => m.campos.filter((c) => c.padrao && !c.perfil && !c.opcoes);
export const MODELOS = ORIGINAIS.map((m) => ajustarModelo(m));
/* O que está errado num texto mudado: fichas que não existem neste modelo ou número de colunas diferente. '' = tudo certo. */
export function problemaNoTexto(m, bloco, texto) {
  const existem = Object.keys(m.fichas({}));
  const ruim = [...String(texto).matchAll(FICHA)].map((x) => x[1].trim()).find((k) => !existem.includes(k));
  if (ruim) return `O campo {{${ruim}}} não existe neste documento. Use só: ${existem.map((k) => '{{' + k + '}}').join(', ')}.`;
  if (/\{\{|\}\}/.test(String(texto).replace(FICHA, ''))) return 'Há um campo com as chaves incompletas. O certo é {{Nome do campo}}.';
  if (bloco.t === 'tabela' && texto.trim() && colunasDe(texto).length !== bloco.larguras.length) return `Esta tabela tem ${bloco.larguras.length} colunas, separadas por |.`;
  return '';
}

/* Valores iniciais de um modelo: dados da pessoa, padrões e a data de hoje. */
export function valoresIniciais(modelo, dados, hoje) {
  const out = {};
  for (const c of modelo.campos) {
    if (c.tipo === 'linhas') out[c.k] = [Object.fromEntries(c.colunas.map((x) => [x.k, x.padrao || '']))];
    else if (c.hoje) out[c.k] = hoje;
    else out[c.k] = (c.perfil && String(dados?.[c.k] || '').trim()) || c.padrao || '';
  }
  return out;
}

/* Partes de um parágrafo: "**negrito**" vira { texto, negrito: true }. "\*" é um asterisco comum. */
export function partes(texto) {
  const out = []; let negrito = false;
  for (const p of String(texto).replace(/\\\*/g, '\u0001').split('**')) {
    if (p) out.push({ texto: p.replace(/\u0001/g, '*'), negrito });
    negrito = !negrito;
  }
  return out;
}
