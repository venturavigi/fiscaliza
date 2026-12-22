/* O que dá para tirar das publicações do Diário Oficial dos Municípios para a aba Transparência: mudanças no orçamento (decretos),
   nomeações e exonerações (sem nome de ninguém) e o andamento das licitações, com vencedores e itens.
   Sem rede e sem banco: testado em tests/diario-dados.test.mjs. VERSAO sobe quando a leitura muda: a função lê tudo de novo sozinha. */
export const VERSAO = 1;

/* ---------- Word antigo (.doc) ---------- */
/* Lê a estrutura do arquivo (pastas dele e a lista de pedaços do texto): não perde as células curtas das tabelas, como os valores. '' quando não é um .doc. */
export function lerDoc(bytes) {
  try {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (i) => v.getUint32(i, true), FIM = 0xfffffffa;
    if (u32(0) !== 0xe011cfd0) return '';
    const setor = 1 << v.getUint16(30, true), fat = [], porSetor = setor / 4, pos = (s) => (s + 1) * setor;
    const doFat = (s) => { for (let k = 0; k < porSetor; k++) fat.push(u32(pos(s) + 4 * k)); };
    for (let i = 0; i < 109; i++) { const s = u32(76 + 4 * i); if (s < FIM) doFat(s); }
    for (let s = u32(68), n = 0; s < FIM && n < 1000; n++) { for (let k = 0; k < porSetor - 1; k++) { const x = u32(pos(s) + 4 * k); if (x < FIM) doFat(x); } s = u32(pos(s) + setor - 4); }
    const corrente = (s, tam = Infinity) => { const l = []; for (let n = 0; s < FIM && n * setor < tam && n <= fat.length; n++) { l.push(b.subarray(pos(s), pos(s) + setor)); s = fat[s]; } const o = new Uint8Array(l.length * setor); l.forEach((x, i) => o.set(x, i * setor)); return o; };
    const pastas = corrente(u32(48)), dv = new DataView(pastas.buffer), partes = {};
    for (let i = 0; i + 128 <= pastas.length; i += 128) { const n = dv.getUint16(i + 64, true); if (n > 2 && n <= 64) partes[new TextDecoder('utf-16le').decode(pastas.subarray(i, i + n - 2))] = [dv.getUint32(i + 116, true), dv.getUint32(i + 120, true)]; }
    const raiz = partes['Root Entry'], mini = raiz && corrente(raiz[0]), miniFat = corrente(u32(60)), mv = new DataView(miniFat.buffer);
    const abrir = (nome) => { const p = partes[nome]; if (!p) return new Uint8Array(0); if (p[1] >= 4096) return corrente(p[0], p[1]); const o = new Uint8Array(p[1]); for (let s = p[0], n = 0; s < FIM && n < p[1]; n += 64) { o.set(mini.subarray(s * 64, s * 64 + Math.min(64, p[1] - n)), n); s = mv.getUint32(s * 4, true); } return o; };
    const w = abrir('WordDocument'), wv = new DataView(w.buffer), t = abrir(wv.getUint16(10, true) & 0x200 ? '1Table' : '0Table'), tv = new DataView(t.buffer), corpo = wv.getUint32(76, true);
    let i = wv.getUint32(0x1a2, true); while (t[i] === 1) i += 3 + tv.getUint16(i + 1, true);
    if (t[i] !== 2) return '';
    const n = (tv.getUint32(i + 1, true) - 4) / 12, a = i + 5; let s = '';
    for (let k = 0; k < n; k++) {
      const tam = tv.getUint32(a + 4 * (k + 1), true) - tv.getUint32(a + 4 * k, true), fc = tv.getUint32(a + 4 * (n + 1) + 8 * k + 2, true), oito = fc & 0x40000000, de = oito ? (fc & 0x3fffffff) / 2 : fc;
      s += new TextDecoder(oito ? 'windows-1252' : 'utf-16le').decode(w.subarray(de, de + (oito ? tam : 2 * tam)));
    }
    return s.slice(0, corpo || undefined).replace(/\x13[^\x14\x15]*\x14?|\x15/g, '').replace(/[\r\x07\x0b\x0c]/g, '\n').replace(/[\x00-\x08\x0e-\x1f]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  } catch { return ''; }
}

/* ---------- o que cada publicação diz ---------- */
const limpo = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cortar = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/* "367.500,00" → 367500. Aceita o ponto trocado por vírgula, que aparece nos decretos ("2,869,02"). */
export function valorDe(s) { const m = String(s ?? '').match(/^\s*(?:R\$\s*)*(\d[\d.,]*[.,]\d{2,4})\s*$/); if (!m) return null; const [, casas] = m[1].match(/[.,](\d{2,4})$/); return Number(m[1].slice(0, -casas.length - 1).replace(/[.,]/g, '') + '.' + casas); }
const DINHEIRO = String.raw`(?:R\$\s*)+(\d[\d.,]*[.,]\d{2})(?!\d)`;
const cent = (v) => Math.round(v * 100) / 100, soma = (l) => cent(l.reduce((s, x) => s + x, 0));
const nomeProprio = (s) => limpo(s).replace(/[.\s]+$/, '').toLowerCase().split(' ').map((w, i) => (i && /^(d[aeo]s?|e|em|à|ao?s?|para|com|por|no|na)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
/* A ementa: o que vem entre a data e o nome do Prefeito. */
export const ementa = (texto) => limpo((String(texto).match(/\bde 20\d\d\b\.?([\s\S]{3,700}?)(?:S[íi]lvio\s+C[ée]sar|,\s*Prefeit[oa]\b|O PREFEITO|Prefeit[oa] (?:do )?Munic|$)/i) || [])[1]);

/* Decreto que abre crédito ou troca dinheiro de lugar → { v: total, origem, partes: [{ s: 1|-1, o: órgão, f: área, v }], ok }.
   ok: a soma das partes bate com o valor escrito no decreto. */
function orcamento(em, texto) {
  if (!/CR[ÉE]DITO\s+(ADICIONAL|SUPLEMENTAR|ESPECIAL|EXTRAORDIN)|ALTERA[ÇC][ÃA]O\s+OR[ÇC]AMENT|SUPLEMENTA[ÇC][ÃA]O/i.test(em) || /^\s*REVOGA/i.test(em)) return null;
  const partes = []; let s = 1, o = '', f = '';
  for (const linha of texto.split('\n').map(limpo)) {
    if (/\bValor de anula|^Art.{0,40}\banulad|\ba anular\b/i.test(linha)) s = -1; else if (/\bValor (a suplement|do cr[ée]dito)|^Art.*(suplementad|aberto)/i.test(linha)) s = 1;
    const org = linha.match(/^\d{2}\.\d{3}\s*[–—-]\s*(.+)$/), fun = linha.match(/^\d{4}\.\d{4}\.\d{4}\s*[–—-]\s*([^/]+)/), v = /^(TOTAL|Art)\b|R\$/i.test(linha) ? null : valorDe((linha.match(/(?:^|\s)([\d.,]+[.,]\d{2})$/) || [])[1]);
    if (org) o = limpo(org[1].split('/')[0]).replace(/\.+$/, ''); else if (fun) f = limpo(fun[1]).replace(/\.+$/, '');
    if (v && o) partes.push({ s, o, f, v });
  }
  const corpo = texto.slice(Math.max(0, texto.search(/Art\.?\s*1/i))), v = valorDe((corpo.match(new RegExp(DINHEIRO)) || [])[1]), entra = soma(partes.filter((p) => p.s > 0).map((p) => p.v)), sai = soma(partes.filter((p) => p.s < 0).map((p) => p.v));
  const origem = sai || /ANULA[ÇC]/i.test(em) || /provenientes? d[ae]\s+anula/i.test(corpo) ? 'anulacao' : /EXCESSO DE ARRECADA/i.test(texto) ? 'excesso' : /SUPER[ÁA]VIT/i.test(texto) ? 'superavit' : /OPERA[ÇC][ÃA]O DE CR[ÉE]DITO/i.test(texto) ? 'emprestimo' : 'outra';
  const ok = entra > 0 && Math.abs((sai || v || entra) - entra) < 0.02, total = ok ? entra : v ?? entra, g = new Map();
  for (const x of partes) { const k = [x.s, x.o, x.f].join('|'), y = g.get(k); if (y) y.v = cent(y.v + x.v); else g.set(k, { ...x }); }
  return total ? { t: 'orcamento', v: total, origem, partes: [...g.values()], ok, ...(/FUNDO MUNICIPAL DE SA[ÚU]DE/i.test(em) ? { fundo: 'Saúde' } : {}) } : null;
}

/* Nomeação, contratação, exoneração… → { ato: 'entrada'|'saida', vinculo, cargo, area }. O nome da pessoa nunca é guardado. */
const AREAS = [['Educação', /PROFESSOR|EDUCA|ESCOLA|PEDAG|CRECHE|DE SALA|ANOS INICIAIS|MERENDEIR|CEMEI|ENSINO|BIBLIOTEC|MONITOR|SECRETARI[OA] ESCOLAR/], ['Saúde', /M[EÉ]DIC|ENFERM|SA[UÚ]DE|ENDEMIAS|ODONTO|DENTISTA|FARMAC|FISIOTERAP|NUTRICION|PSICOLOG|FONOAUDIO|SANITARI|BIOQU|SAMU|UBS|TERAPEUTA|RADIOLOG/],
  ['Assistência social', /SOCIAL|CUIDADOR|CRAS|CREAS|ABRIGO|CONSELHEIR/], ['Obras e serviços', /PEDREIRO|MOTORISTA|OPERADOR|SERVENTE|SERVI[CÇ]OS (GERAIS|URBANOS)|ENGENHEIR|ARQUITET|MEC[AÂ]NICO|ELETRICISTA|OBRAS|CARPINTEIRO|PINTOR|JARDINEIR|TOPOGRAF|COVEIRO|BRA[CÇ]AL/], ['Segurança', /BOMBEIR|TR[AÂ]NSITO|DEFESA CIVIL|VIGIA|GUARDA/]];
export const areaDoCargo = (c) => AREAS.find(([, r]) => r.test(semAcento(c).toUpperCase()) || r.test(String(c).toUpperCase()))?.[0] || 'Administração e outras';
function pessoal(em, texto) {
  const e = em.toUpperCase(); let ato = '';
  if (/^(RETIFICA|ALTERA|REVOGA|TORNA SEM EFEITO|ANULA|CORRIGE)/.test(e)) return null;
  const varios = /COMISS[ÃA]O (?!\/)|MEMBRO|REPRESENTANTE|CONSELH(O|EIROS)|GRUPO DE|COMIT[ÊE]|GESTOR(ES)? D|FISCA(L|IS) D[EO] CONTRATO|SUPLENTE|EQUIPE|JUNTA |PREGOEIR|AGENTES? DE CONTRATA|LEILOEIR|TITULAR/;
  if (/^(NOMEIA|CONTRATA|ADMITE)\b/.test(e) && !varios.test(e)) ato = 'entrada';
  else if (/^(EXONERA|DISPENSA|DEMITE|RESCINDE)\b/.test(e) && !varios.test(e) && !/LICITA|PONTO|EXPEDIENTE/.test(e)) ato = 'saida'; else if (/^(DECLARA )?VAC[ÂA]NCIA/.test(e) || /^CONCEDE APOSENTADORIA/.test(e)) ato = 'saida';
  if (!ato) return null;
  const corpo = limpo(texto.slice(Math.max(0, texto.search(/RESOLVE|Art\.?\s*1/i)))), vinculo = /TEMPOR[ÁA]RI|SELETIVO|CONTRATAD/i.test(em + corpo.slice(0, 500)) || /^CONTRATA/.test(e) ? 'Temporário' : /COMISS[ÃA]O|\bCC-?\d/i.test(corpo.slice(0, 500)) ? 'Comissão' : /EFETIVO/i.test(em + corpo.slice(0, 500)) ? 'Efetivo' : 'Outro';
  const FIM = String.raw`(?=\s*(?:[,;.(/]|[–—-]\s|\s(?:do quadro|da? servidor|previsto|do munic|para exercer|em \d|a partir|pertencente|com |lotad|no per[ií]odo|junto|,)|$))`;
  const cargos = [em.match(new RegExp(String.raw`cargo (?:efetivo|tempor[áa]rio|em comiss[ãa]o)?\s*de\s+(.{3,70}?)` + FIM, 'i'))?.[1], corpo.match(new RegExp(String.raw`(?:cargo|fun[çc][ãa]o)(?:\s+(?:p[úu]blico|de provimento))?(?:\s+(?:efetivo|tempor[áa]rio|em comiss[ãa]o))?(?:\s*\(a\))?\s+de\s+(?!provimento)(.{3,70}?)` + FIM, 'i'))?.[1], em.includes('/') ? em.match(/^\S+\s+([^/]{3,70}?)\s*\//)?.[1] : null];
  // O que sobra da ementa depois da barra ou do último traço é o nome: se alguma parte dele entrou no cargo, o cargo não serve.
  const separado = em.split(/\/|\s[–—-]\s/).slice(1).pop(), resto = semAcento(em.split(' ').slice(1).join(' ')).toUpperCase(), nome = new Set(semAcento(separado || resto).toUpperCase().split(/[^A-Z]+/).filter((w) => w.length > 2)), limpoDe = (c) => c && !/^PROVIMENTO/i.test(c) && (!separado && resto.startsWith(semAcento(c).toUpperCase() + ' ') || !semAcento(c).toUpperCase().split(/[^A-Z]+/).some((w) => nome.has(w)));
  const cargo = nomeProprio((cargos.find((c) => limpoDe(c)) || '').replace(/\s+\d+\s*h\b.*$/i, ''));
  return { t: 'pessoal', ato, vinculo, cargo, area: areaDoCargo(cargo + ' ' + (/secretaria (?:municipal )?de ([^,.]{3,40})/i.exec(corpo.slice(0, 700))?.[1] || '')) };
}

/* Licitação → { p: processo, org: 'm'|'s'|'f'|'a', mod, num, fase, obj, abre, v, venc: [{ n, v }], itens: [{ d, u, q, p, v }] }. */
const FASES = [['resultado', /HOMOLOGA|ADJUDICA|^TH\b/], ['prorrogacao', /PRORROGA/], ['suspensao', /SUSPEN|REVOGA|ANULA|FRACASS|DESERT|CANCELA/], ['alteracao', /ALTERA|RETIFICA|ERRATA/]];
const NUM = String.raw`(?:R\$\s*)?(\d[\d.]*(?:,\d{1,4})?)`, ITEM = new RegExp(String.raw`^\s*(\d{1,4})\s+(.*?)\s${NUM}\s+${NUM}\s+${NUM}\s*$`), brasil = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
const UNIDADES = 'UNIDADES?|UN|UND|KIT|CAIXA|PACOTE|METROS?(?: QUADRADOS?| C[UÚ]BICOS?)?|M[23²³]?|QUILO(?:GRAMA)?S?|KG|LITROS?|L|SERVI[CÇ]OS?|M[EÊ]S(?:ES)?|HORAS?|DI[AÁ]RIAS?|DOSE|FRASCO|TONELADAS?|TON|GLOBAL|PAR|ROLO|GAL[AÃ]O|BALDE|CONJUNTO|JOGO|RESMA|FARDO|SACO|TUBO|LATA|PE[CÇ]AS?|KM|QUIL[OÔ]METROS?|TESTE|AMPOLA|COMPRIMIDO|C[AÁ]PSULA|BOLSA|BARRA|FOLHA|BLOCO|BOBINA|CARGA|LOTE|VERBA|TURMA|EXAME|CONSULTA|SESS[AÃ]O|PROCEDIMENTO|VIAGEM|ASSINATURA|PARCELA|BANDEJA|D[UÚ]ZIA|MA[CÇ]O|P[OÓ]TE';
export function lerItens(texto, dentro = false) {
  const itens = []; let atual = null;
  for (const linha of String(texto).split('\n')) {
    const l = limpo(linha);
    if (/^Item\s+Produto/i.test(l)) { dentro = !/Percentua/i.test(l); atual = null; continue; }
    if (/^(Total|Lote\b|Sem lote|Indaial,|_{3,}|IPM Sistemas|\d{3,}\s*-\s*\D|Atende\.Net)/i.test(l)) { atual = null; if (!/^(Lote|Sem lote|Total)/i.test(l)) dentro = false; continue; }
    if (!dentro || !l) continue;
    const m = l.match(ITEM), q = m && brasil(m[3]), p = m && brasil(m[4]), v = m && brasil(m[5]);
    if (m && q > 0 && v > 0 && Math.abs(q * p - v) <= Math.max(0.05, v * 0.002)) {
      const u = m[2].match(new RegExp(String.raw`^(.*)(?<![A-Za-zÀ-ú])(${UNIDADES})(?![A-Za-zÀ-ú])\s*(.{0,40})$`, 'i')); atual = { d: limpo(u && u[1] ? u[1] : m[2]), u: u ? u[2].toLowerCase() : '', q, p, v }; itens.push(atual);
    } else if (atual && atual.d.length < 160 && !/^\d+\s/.test(l)) atual.d = limpo(atual.d + ' ' + l); else if (/^\d+\s/.test(l)) atual = null;
  }
  return itens.map((i) => ({ ...i, d: i.d.slice(0, 200) }));
}
const ENTIDADES = [['s', /FUNDO MUNICIPAL DE SA[ÚU]DE|-\s*(SA[ÚU]DE|FMS)\b/i], ['f', /FUNDA[ÇC][ÃA]O INDAIALENSE|-\s*(FIC|AMUSPE)\b/i], ['a', /FUNDO MUNICIPAL DE ASSIST|-\s*ASSIST[ÊE]NCIA/i]];
const EMPRESA = /\b(LTDA|EIRELI|S\/?A|ME|MEI|EPP|SLU)\b\.?|ASSOCIA|COOPERATIVA|FUNDA[ÇC][ÃA]O|INSTITUTO|COM[ÉE]RCIO|INDUSTRIA|SERVI[ÇC]OS|DISTRIBUIDORA|CONSTRU|ENGENHARIA|\bCIA\b|BANCO|UNIVERSIDADE|FARMACIA|CL[ÍI]NICA|^\d{2}\.\d{3}\.\d{3}\b/i;
/* Fornecedor que não é empresa aparece como "Pessoa física"; o CPF no fim do nome do MEI sai. */
export const fornecedor = (s) => { const x = limpo(s), sem = limpo(x.replace(/\s*\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/, '')); return EMPRESA.test(x) || sem !== x ? sem : 'Pessoa física'; };
function licitacao(titulo, texto) {
  const t = String(texto), cab = titulo + '\n' + t.slice(0, 1500), n4 = (m) => (m ? `${Number(m[1])}/${m[2].length === 2 ? '20' + m[2] : m[2]}` : '');
  const fase = FASES.find(([, r]) => r.test(titulo.toUpperCase()))?.[0] || FASES.find(([, r]) => r.test(t.slice(0, 260).toUpperCase()))?.[0] || 'edital';
  // O título às vezes erra o ano e o texto às vezes erra o número: com o mesmo número nos dois, vale o ano do texto.
  const pt = n4(titulo.match(/(?:PROCESSO|\bPA\b)[^\d]{0,40}(\d{1,4})\/(\d{4}|\d{2})\b/i)), px = n4(t.slice(0, 1500).match(/PROCESSO\s+ADMINISTRATIVO[^\d]{0,12}(\d{1,4})\/(\d{4})/i)), p = pt && pt.split('/')[0] !== px.split('/')[0] ? pt : px || pt;
  const mm = cab.match(/(PREG[ÃA]O|CONCORR[ÊE]NCIA|DISPENSA|INEXIGIBILIDADE|CREDENCIAMENTO|CHAMAMENTO|LEIL[ÃA]O|CONCURSO)(?:\s+(?:EL[EÊ]TR[ÔO]NIC[AO]|PRESENCIAL|P[ÚU]BLICO|DE LICITA[ÇC][ÃA]O))?[\s\S]{0,60}?(\d{1,4})\/(\d{4})/i);
  const semSufixo = /MUNIC[ÍI]PIO DE INDAIAL/i.test(t.slice(0, 200)) && mm && fase !== 'resultado' && !/^\s*-\s*10430/.test(cab.slice(mm.index + mm[0].length, mm.index + mm[0].length + 12));
  const org = ENTIDADES.find(([, r]) => r.test(titulo))?.[0] || ENTIDADES.find(([, r]) => r.test(t.slice(0, 500)))?.[0] || (semSufixo && /SA[ÚU]DE/i.test(t) ? 's' : 'm');
  const obj = cortar(limpo((t.match(/Objeto\s*:([\s\S]{8,900}?)(?=As propostas|Cadastro das|In[ií]cio da|Maiores informa|C[óo]d\. de|$)/i) || [])[1]).replace(/^[:\s]+|[\s,.]+$/g, ''), 400), abre = t.match(/In[ií]cio da sess[ãa]o\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const r = { t: 'licitacao', p, org, mod: mm ? nomeProprio(mm[1]) : '', num: mm ? n4([0, mm[2], mm[3]]) : '', fase, obj, abre: abre ? `${abre[3]}-${abre[2]}-${abre[1]}` : null };
  if (fase === 'resultado') {
    const venc = [], itens = [], corpo = t.slice(Math.max(0, t.search(/participante/i))), v0 = valorDe((corpo.match(/Total da Homologa[çc][ãa]o\s*:\s*((?:R\$\s*)*[\d.,]+)/i) || [])[1]);
    // Cada fornecedor vai até o "Total do Fornecedor" dele. Os itens só ficam quando a soma deles dá esse total: item lido pela metade não vira preço.
    const partes = corpo.split(/^(?=.*Total do Fornecedor)/im).reduce((l, x, i, todas) => { const [tot, ...resto] = x.split('\n'); if (i) l[i - 1].tot = tot; l.push({ t: i ? resto.join('\n') : x, tot: '' }); return l; }, []);
    if (partes.length === 1 && v0) partes[0].tot = 'Fornecedor: ' + v0.toFixed(2).replace('.', ','); // um vencedor só, sem o total dele
    for (const parte of partes) {
      const linhas = parte.t.split('\n').map(limpo), nome = linhas.map((l) => l.match(/^\d{4,9}\s*-\s*(\S.{3,119})$/)?.[1]).find(Boolean) || linhas.find((l) => EMPRESA.test(l) && l.length < 120 && !/^(Lote|Item|\d+\s)/i.test(l)); if (!nome || !parte.tot) continue;
      const v = valorDe((parte.tot.match(/Fornecedor\s*:?\s*(.+)$/i) || [])[1]), l = lerItens(parte.t, venc.length > 0); venc.push({ n: fornecedor(nome), v });
      if (v && Math.abs(soma(l.map((x) => x.v)) - v) < 0.05) itens.push(...l.map((x) => ({ ...x, e: venc.length - 1 })));
    }
    Object.assign(r, { v: v0 ?? (venc.length && venc.every((x) => x.v != null) ? soma(venc.map((x) => x.v)) : null), venc, itens: itens.slice(0, 400) });
  }
  return r;
}

export const CONTRATOS = ['Contratos', 'Ata de registro de preços', 'Convênios'], CATEGORIAS = ['Decretos', 'Portarias', 'Licitações', ...CONTRATOS];
/* É da Saúde? Orçamento pelo fundo ou pela área; licitação pela numeração própria do Fundo ou pelo objeto; contrato por quem contrata. */
export function ehSaude({ titulo, texto }, d) {
  if (!d || d.t === 'revoga') return false;
  if (d.t === 'orcamento') return !!d.fundo || d.partes.some((p) => /^sa[úu]de/i.test(p.f) || /SA[ÚU]DE/i.test(p.o));
  if (d.t === 'pessoal') return false; // as pessoas só aparecem em totais
  return d.org === 's' || /-\s*(SA[ÚU]DE|FMS)\b/i.test(titulo) || /FUNDO MUNICIPAL DE SA[ÚU]DE|SECRETARIA (MUNICIPAL )?D[EA] SA[ÚU]DE/i.test(d.t === 'licitacao' ? d.obj : String(texto).slice(0, 1100));
}

/* { categoria, titulo, texto } → os dados da publicação, ou null quando não há nada para a Transparência. */
export function extrair({ categoria, titulo, texto }) {
  const t = String(texto || ''); if (t.length < 40) return null;
  if (categoria === 'Licitações') return licitacao(limpo(titulo), t);
  if (CONTRATOS.includes(categoria)) { const c = (r) => cortar(limpo((t.match(r) || [])[1]), 220), empresa = c(/(?:CONTRATAD[AO]S?|CONVENIAD[AO]S?|FORNECEDOR(?:A|ES)?(?: REGISTRAD[OA]S?)?)\s*:\s*([^\n]{3,160})/i).replace(/\s*CNPJ\b.*$/i, ''); return { t: 'contrato', obj: c(/OBJETO(?: D[AO][^:]{0,60})?\s*:\s*([^\n]{4,400})/i), empresa: empresa ? fornecedor(empresa) : '' }; }
  if (categoria !== 'Decretos' && categoria !== 'Portarias') return null;
  const em = ementa(t); if (!em) return null;
  if (categoria === 'Decretos') {
    const r = em.match(/^REVOGA\b.*?DECRETO\D{0,8}(\d{3,5})\/(\d{2,4})/i); if (r) return { t: 'revoga', decreto: `${Number(r[1])}/${r[2].slice(-2)}` };
    const o = orcamento(em, t); if (o) return o;
  }
  return pessoal(em, t);
}

/* Os alertas de palavras achados no texto, para quem só ganhou texto agora (a mesma conta da coleta). */
export function termosAchados(texto, termos) { const f = (s) => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim(), t = f(texto); return [...new Set(termos.filter((x) => x && x.trim().length >= 3 && t.includes(f(x))))]; }
/* Precisa abrir o arquivo original? Sem texto, decreto de orçamento sem as partes (o leitor antigo perdia os valores das tabelas) ou resultado de licitação sem os itens. */
export const precisaOriginal = (texto, dados) => String(texto || '').length < 40 || (dados?.t === 'orcamento' && !dados.ok) || (dados?.t === 'licitacao' && dados.fase === 'resultado' && !dados.itens.length);
/* De duas leituras da mesma publicação, a que trouxe mais. */
export function melhor(a, b) { const n = (d) => (!d ? -1 : d.t === 'orcamento' ? (d.ok ? 2 : d.partes.length ? 1 : 0) : d.t === 'licitacao' ? (d.venc?.length || 0) + (d.itens?.length || 0) + (d.p ? 1 : 0) + (d.obj ? 1 : 0) : d.cargo ? 1 : 0); return n(b) > n(a) ? b : a; }

/* As linhas de uma página de PDF pela posição de cada pedaço (o texto corrido perde a ordem das colunas das tabelas de itens). */
export function linhasPdf(itens) {
  const l = itens.filter((i) => i.str && i.str.trim() && i.transform).map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, a: Math.abs(i.transform[3]) || Math.abs(i.transform[0]) || 8 })).sort((a, b) => b.y - a.y || a.x - b.x), linhas = [];
  for (const i of l) { const u = linhas.at(-1); if (u && Math.abs(u.y - i.y) < Math.min(u.a, i.a) * 0.45) u.p.push(i); else linhas.push({ y: i.y, a: i.a, p: [i] }); }
  return linhas.map(({ p }) => { let s = '', fim = null; for (const i of p.sort((a, b) => a.x - b.x)) { s += (fim != null && i.x - fim > i.a * 0.15 && !/\s$/.test(s) ? ' ' : '') + i.s; fim = i.x + i.w; } return s.replace(/\s+/g, ' ').trim(); }).join('\n');
}

/* Word novo (.docx) e LibreOffice (.odt): um parágrafo ou célula por linha. */
export const textoXml = (xml) => String(xml || '').replace(/^[\s\S]*?<(?:office:body|w:body)\b[^>]*>/, '').replace(/<w:tab\/>|<text:tab\/>|<text:s\b[^>]*\/>/g, ' ').replace(/<w:br\b[^>]*\/>|<text:line-break\/>|<\/w:p>|<\/text:[ph]>/g, '\n').replace(/<[^>]+>/g, '')
  .replace(/&#(x?)([0-9a-f]+);/gi, (m, h, c) => String.fromCodePoint(parseInt(c, h ? 16 : 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
