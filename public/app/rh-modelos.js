/* Modelos dos Documentos RH, feitos a partir dos arquivos Word usados pela Vigilância Sanitária em 2026.
   Cada modelo diz quais campos pedir (os marcados com "perfil" vêm sozinhos dos dados da pessoa) e monta o documento
   em blocos (título, parágrafo, tabela, assinatura…). A mesma lista de blocos vira a prévia na tela e o PDF (rh-pdf.js).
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
const cidadeLinha = (data) => 'Indaial, ' + (data ? dataLonga(data) : BRANCO) + '.';

/* Campos do perfil (dados_pessoais) usados nos documentos. */
export const CAMPOS_PERFIL = [
  ['nome_completo', 'Nome completo'], ['cpf', 'CPF'], ['rg', 'RG'], ['rg_orgao', 'Órgão emissor do RG'], ['nascimento', 'Data de nascimento', 'date'],
  ['estado_civil', 'Estado civil', ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Separado(a)', 'Viúvo(a)']],
  ['nacionalidade', 'Nacionalidade', ['brasileiro', 'brasileira', 'brasileiro(a)']],
  ['naturalidade', 'Naturalidade (cidade/UF)'], ['endereco', 'Endereço (rua e número)'], ['bairro', 'Bairro'], ['cidade', 'Cidade onde mora'], ['cep', 'CEP'],
  ['telefone', 'Telefone'], ['email_pessoal', 'E-mail pessoal'], ['matricula', 'Matrícula'], ['cargo', 'Cargo'], ['lotacao', 'Lotação / setor'],
  ['admissao', 'Data de admissão', 'date'], ['pis', 'PIS/PASEP'],
];

const COORD = (depto) => ({ t: 'esq', linhas: ['Da Coordenação da Vigilância Sanitária,', 'Ao ' + depto + '.'] });
const ASSIN = (...nomes) => nomes.flatMap((n) => [{ t: 'espaco', h: 46 }, { t: 'assinatura', texto: n }]);

export const MODELOS = [
  {
    id: 'ferias', nome: 'Solicitação de Férias', icone: '🏖️', cabecalho: 'saude',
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
    montar: (d) => [
      { t: 'esq', linhas: ['Exmo. Sr.', 'Prefeito Municipal de Indaial.'] },
      { t: 'espaco', h: 18 },
      { t: 'p', recuo: true, texto: `Eu **${v(d.nome_completo)}**, ${nac(d.nacionalidade)}, estado civil: ${v(d.estado_civil)?.toLowerCase()}, residente e domiciliado(a) na cidade de ${v(d.cidade)}, inscrito(a) no CPF sob n° ${v(d.cpf)}, servidor(a) público(a) municipal, ocupante do cargo de ${v(d.cargo)}, venho mui respeitosamente requerer **${v(d.dias)} (${extenso(d.dias) || BRANCO}) dias de férias em gozo**, de acordo com o artigo 93º da Lei 105/10, com início em ${d.inicio ? dataBR(d.inicio) : BRANCO}.` },
      { t: 'p', texto: 'Telefone: ' + v(d.telefone) },
      { t: 'p', texto: cidadeLinha(d.data_doc) },
      { t: 'espaco', h: 10 },
      { t: 'p', texto: 'No aguardo de deferimento,' },
      ...ASSIN('Requerente', 'Chefia Imediata'),
      { t: 'espaco', h: 18 },
      { t: 'opcoes', texto: '(   ) Deferido                    (   ) Indeferido' },
    ],
  },
  {
    id: 'licenca', nome: 'Solicitação de Licença Prêmio', icone: '🎖️', cabecalho: 'saude',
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
    montar: (d) => [
      { t: 'esq', linhas: ['Exmo. Sr.', 'Prefeito Municipal de Indaial.', 'Ilma Sra.', v(d.destino), 'Departamento de Gestão de Pessoas'] },
      { t: 'espaco', h: 18 },
      { t: 'p', recuo: true, texto: `Eu **${v(d.nome_completo)}**, ${nac(d.nacionalidade)}, residente e domiciliado(a) ${naRua(d.endereco, d.bairro)}, Indaial – SC, inscrito(a) no CPF sob n° ${v(d.cpf)}, servidor(a) público(a) municipal, ocupante do cargo de ${v(d.cargo)}, venho mui respeitosamente requerer **30 dias de Licença Prêmio Por Assiduidade, em gozo**, de acordo com o artigo 88 da Lei 105/10, com início em ${d.inicio ? dataBR(d.inicio) : BRANCO}. Telefone: ${v(d.telefone)}.` },
      { t: 'p', texto: cidadeLinha(d.data_doc) },
      { t: 'espaco', h: 10 },
      { t: 'p', texto: 'No aguardo de deferimento,' },
      ...ASSIN('Profissional', 'CHEFIA IMEDIATA'),
      { t: 'espaco', h: 6 },
      { t: 'opcoes', texto: '(   ) Defiro                    (   ) Indefiro' },
    ],
  },
  {
    id: 'hora_extra', nome: 'Autorização de Horas Extras (BH)', icone: '⏱️', cabecalho: 'saude',
    descricao: 'Horas extraordinárias para banco de horas ou pecúnia.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'linhas', rotulo: 'Horas extras', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Data', tipo: 'data' }, { k: 'horario', rotulo: 'Horário', dica: 'ex.: 17:00 às 20:00' },
        { k: 'motivo', rotulo: 'Motivo' }, { k: 'compensacao', rotulo: 'Compensação', opcoes: ['Banco de horas', 'Pecúnia'], padrao: 'Banco de horas' }] },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    montar: (d) => [
      { t: 'titulo', texto: 'AUTORIZAÇÃO PARA HORAS EXTRAS' },
      COORD('Departamento de Recursos Humanos'),
      { t: 'espaco', h: 8 },
      { t: 'p', texto: `Informamos que o(a) servidor(a) **${v(d.nome_completo)}**, ocupante do cargo de ${v(d.cargo)}, foi autorizado(a) a realizar horas extraordinárias, conforme descrito a seguir:` },
      { t: 'tabela', colunas: ['DATA', 'Horário', 'Motivo', 'Compensação (banco de horas ou pecúnia)'], larguras: [0.15, 0.22, 0.4, 0.23],
        linhas: (d.linhas?.length ? d.linhas : [{}]).map((l) => [dataBR(l.data), l.horario || '', l.motivo || '', l.compensacao || '']) },
      { t: 'espaco', h: 8 },
      { t: 'p', texto: cidadeLinha(d.data_doc) },
      ...ASSIN('Chefia Imediata', 'Servidor'),
    ],
  },
  {
    id: 'folgas', nome: 'Notificação de Folgas', icone: '📅', cabecalho: 'saude',
    descricao: 'Folgas adquiridas (banco de horas) e os dias em que serão usufruídas.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'cargo', rotulo: 'Cargo', perfil: true },
      { k: 'linhas', rotulo: 'Dias de folga', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Dia', tipo: 'data' }, { k: 'periodo', rotulo: 'Período', opcoes: ['Dia inteiro', 'Manhã', 'Tarde'], padrao: 'Dia inteiro' }] },
      { k: 'motivo', rotulo: 'A folga foi adquirida em consequência de', padrao: 'BANCO DE HORAS' },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    montar: (d) => {
      const dias = (d.linhas || []).filter((l) => l.data);
      const total = dias.reduce((s, l) => s + (l.periodo && l.periodo !== 'Dia inteiro' ? 0.5 : 1), 0);
      const qtd = !total ? BRANCO : total === 1 ? '1 (um) dia' : Number.isInteger(total) ? `${total} (${extenso(total)}) dias` : String(total).replace('.', ',') + ' dias';
      return [
        { t: 'titulo', texto: 'NOTIFICAÇÃO DE FOLGAS' },
        COORD('Departamento de Gestão de Pessoas'),
        { t: 'espaco', h: 8 },
        { t: 'p', texto: `Informamos que o(a) servidor(a) **${v(d.nome_completo)}**, ocupante do cargo de ${v(d.cargo)}, atualmente lotado(a) na Vigilância Sanitária, tem direito a **${qtd}** de folga, que deverá(ão) ser usufruída(s):` },
        { t: 'esq', linhas: dias.length ? dias.map((l) => `(X) Dia ${dataBR(l.data)}${l.periodo && l.periodo !== 'Dia inteiro' ? ' – ' + l.periodo.toLowerCase() : ''}`) : ['(X) Dia ' + BRANCO] },
        { t: 'espaco', h: 8 },
        { t: 'p', texto: `Obs.: A referida folga foi adquirida em consequência de: **${v(d.motivo)}**.` },
        { t: 'p', texto: cidadeLinha(d.data_doc) },
        ...ASSIN('Chefe Imediato', 'Servidor'),
      ];
    },
  },
  {
    id: 'escala', nome: 'Alteração da Escala / Ajuste do Ponto', icone: '🕘', cabecalho: 'saude',
    descricao: 'Comunicado de alteração de ponto com os horários corrigidos.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome do(a) servidor(a)', perfil: true },
      { k: 'motivo', rotulo: 'A escala foi alterada por', dica: 'ex.: vistoria fora do horário, plantão, evento' },
      { k: 'linhas', rotulo: 'Horários', tipo: 'linhas', colunas: [
        { k: 'data', rotulo: 'Data', tipo: 'data' }, { k: 'entrada', rotulo: 'Entrada', tipo: 'hora' }, { k: 'descanso_ini', rotulo: 'Saída p/ descanso', tipo: 'hora' },
        { k: 'descanso_fim', rotulo: 'Volta do descanso', tipo: 'hora' }, { k: 'saida', rotulo: 'Saída', tipo: 'hora' }] },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    montar: (d) => [
      { t: 'titulo', texto: 'COMUNICADO DE ALTERAÇÃO DE PONTO' },
      { t: 'esq', linhas: ['Da Coordenação da Vigilância Sanitária', 'Ao Departamento de Gestão de Pessoas'] },
      { t: 'espaco', h: 8 },
      { t: 'p', texto: `Informamos que o(a) servidor(a) **${v(d.nome_completo)}**, atualmente lotado(a) na Vigilância Sanitária, teve alteração da escala por ${v(d.motivo)}.` },
      { t: 'p', texto: 'Desta forma, para fins de correção no ponto do servidor, ficam registrados os seguintes horários:' },
      { t: 'tabela', colunas: ['Data', 'Entrada', 'Descanso', 'Saída'], larguras: [0.25, 0.2, 0.35, 0.2],
        linhas: (d.linhas?.length ? d.linhas : [{}]).map((l) => [dataBR(l.data), l.entrada || '', l.descanso_ini || l.descanso_fim ? `${l.descanso_ini || '—'} às ${l.descanso_fim || '—'}` : '', l.saida || '']) },
      { t: 'espaco', h: 8 },
      { t: 'p', texto: cidadeLinha(d.data_doc) },
      ...ASSIN('Chefe Imediato', 'Servidor'),
    ],
  },
  {
    id: 'estagiario', nome: 'Ajuste de Ponto – Estagiário', icone: '🎓', cabecalho: 'prefeitura',
    descricao: 'Esquecimento do registro biométrico ou falta com justificativa.',
    campos: [
      { k: 'nome_completo', rotulo: 'Nome completo do(a) estagiário(a)', perfil: true },
      { k: 'caso', rotulo: 'O que aconteceu', opcoes: ['Esqueceu de registrar o ponto', 'Não compareceu (abono com justificativa)'], padrao: 'Esqueceu de registrar o ponto' },
      { k: 'dia', rotulo: 'Dia', tipo: 'data' },
      { k: 'hora', rotulo: 'Horário que não foi registrado', tipo: 'hora', se: (d) => !String(d.caso || '').startsWith('Não') },
      { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true },
    ],
    montar: (d) => {
      const falta = String(d.caso || '').startsWith('Não'), dia = d.dia ? dataBR(d.dia) : '____/____/______';
      return [
        { t: 'espaco', h: 10 },
        { t: 'titulo', texto: 'SOLICITAÇÃO DE AJUSTE DE PONTO', centro: true, tamanho: 14 },
        { t: 'titulo', texto: 'ESTAGIÁRIO', centro: true, tamanho: 14, sublinhado: true },
        { t: 'espaco', h: 8 },
        { t: 'direita', texto: cidadeLinha(d.data_doc) },
        { t: 'espaco', h: 8 },
        { t: 'p', texto: `Nome: **${v(d.nome_completo).toUpperCase()}**` },
        { t: 'p', texto: `( ${falta ? '  ' : 'X'} ) Em ${falta ? '____/____/______' : dia}, o(a) referido(a) estagiário(a), esqueceu-se de realizar o registro biométrico às ${falta ? '____' : v(d.hora)} sendo que o(a) mesmo(a) encontrava-se no local de trabalho, tendo cumprido sua jornada diária, conforme minha supervisão.` },
        { t: 'p', texto: `( ${falta ? 'X' : '  '} ) Em ${falta ? dia : '____/____/______'}, o(a) referido(a) estagiário(a), não compareceu ao local de trabalho, sendo assim, solicito o abono dos registros de ponto nesta data, conforme justificativa anexa* por mim verificada e aceita.` },
        { t: 'p', italico: true, texto: '**\\* ciente de que neste caso, também deve ser anexado o documento comprobatório a exemplo de declaração escolar ou atestado médico.**' },
        { t: 'p', texto: 'Assim encaminho para análise do Setor de Gestão de Pessoal e nestes termos peço deferimento.' },
        { t: 'p', texto: 'Atenciosamente,' },
        ...ASSIN('Supervisor(a) de Estágio', 'Estagiário(a)'),
        { t: 'espaco', h: 24 },
        { t: 'nota', texto: 'Importante: só serão aceitas comunicações com carimbo e assinatura; ou assinadas digitalmente, mediante validação online.' },
      ];
    },
  },
];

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
