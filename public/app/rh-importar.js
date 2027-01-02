/* Modelos novos de Documentos RH a partir de um arquivo (Word .docx, LibreOffice .odt ou texto).
   1) textoDoModelo(parágrafos, dados): lê o arquivo e escreve o "texto do modelo", achando sozinho o que muda de pessoa para pessoa:
      - linhas em branco (____, ……, XXX, [NOME], dd/mm/aaaa), com o nome adivinhado pelas palavras de antes ("Eu ____" → {{Nome completo}});
      - rótulos de formulário, vazios ou não ("CPF:", "Cargo: Fiscal Sanitário");
      - dados já escritos de alguém (arquivo preenchido): nome depois de "Eu", CPF, RG, PIS, matrícula, datas, telefone, e-mail, CEP,
        cargo, lotação, endereço, bairro, cidade, estado civil, nacionalidade e "30 (trinta) dias";
      - os dados de quem envia (dados = Meus dados), onde aparecerem escritos iguais.
   2) modeloDeTexto(registro): transforma o texto do modelo (guardado na tabela rh_modelos) num modelo igual aos de rh-modelos.js,
      com campos e blocos para a prévia e o PDF. A pessoa pode corrigir o texto do modelo antes de salvar.
   Sintaxe do texto do modelo (um parágrafo por bloco, separados por linha em branco):
     # TÍTULO   ## TÍTULO CENTRALIZADO   >> texto à direita   [assinatura: Chefia Imediata]   [tabela: Data | Horário | Motivo]
     [nota: texto pequeno no fim]   {{Campo}}  {{Campo:data}}  {{Campo:hora}}  {{Campo:numero}}  {{Campo:extenso}}  {{hoje}}
   Sem dependência da tela: testado em tests/rh.test.mjs. */
import { CAMPOS_PERFIL, dataBR, dataLonga, extenso } from './rh-modelos.js?v=730e0829';

const BRANCO = '__________________';
const semAc = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const slug = (t) => semAc(t).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'campo';

/* Nome do campo pelas palavras logo antes da linha em branco. */
const PISTAS = [
  [/\b(eu|servidor\(?a?\)?|requerente|nome( completo)?:?|o\(a\) servidor\(a\)|sr\(a\)\.?)\s*$/, 'Nome completo'],
  [/\bcpf\b[^,;]*$/, 'CPF'], [/\b(rg|identidade)\b[^,;]*$/, 'RG'], [/\bpis\b[^,;]*$/, 'PIS/PASEP'],
  [/\bmatr[ií]cula\b[^,;]*$/, 'Matrícula'], [/\bcargo( de)?\s*$/, 'Cargo'], [/\b(lotad\w*|lota[cç][aã]o|setor)( n[ao])?\s*$/, 'Lotação / setor'],
  [/\b(rua|residente[^,]*\bna|endere[cç]o:?)\s*$/, 'Endereço (rua e número)'], [/\bbairro:?\s*$/, 'Bairro'],
  [/\b(cidade de|munic[ií]pio de)\s*$/, 'Cidade onde mora'], [/\bcep:?\s*$/, 'CEP'],
  [/\btelefone:?\s*(\(\d{2}\)\s*)?$/, 'Telefone'], [/\be-?mail:?\s*$/, 'E-mail pessoal'],
  [/\bestado civil:?\s*$/, 'Estado civil'], [/\bnascid\w*( em)?:?\s*$/, 'Data de nascimento'],
  [/\b(in[ií]cio|a partir de|a contar de)( em| do dia| de)?:?\s*$/, 'Início:data'], [/\b(t[eé]rmino|fim|at[eé])( em| o dia)?:?\s*$/, 'Término:data'],
  [/\b(requerer|solicitar|total de|direito a)\s*$/, 'Quantidade:numero'], [/\bdia(s)?:?\s*$/, 'Dia:data'], [/\bdata:?\s*$/, 'Data:data'],
  [/\b(hor[aá]rio|[àa]s)\s*$/, 'Horário:hora'], [/\b(motivo:?|por|devido a|em raz[aã]o de)\s*$/, 'Motivo'],
];
function adivinhar(antes) {
  const a = antes.slice(-60);
  for (const [re, nome] of PISTAS) if (re.test(a)) return nome;
  return '';
}

/* Rótulos de formulário ("CPF:", "Cargo: …") → nome do campo. */
const ROTULOS = [
  ['nome completo|nome do\\(?a?\\)? (?:servidor|requerente|estagi[aá]ri)\\w*(?:\\(a\\))?|nome|servidor\\(?a?\\)?|requerente', 'Nome completo'],
  ['cpf(?:/mf)?', 'CPF'], ['rg|identidade|carteira de identidade', 'RG'], ['[oó]rg[aã]o (?:emissor|expedidor)', 'Órgão emissor do RG'],
  ['data de nascimento|nascimento|nascid[oa](?:\\(a\\))? em', 'Data de nascimento'], ['estado civil', 'Estado civil'], ['nacionalidade', 'Nacionalidade'],
  ['naturalidade|natural de', 'Naturalidade (cidade/UF)'], ['endere[cç]o(?: residencial)?|rua|logradouro', 'Endereço (rua e número)'], ['bairro', 'Bairro'],
  ['cidade|munic[ií]pio', 'Cidade onde mora'], ['cep', 'CEP'], ['telefone(?: para contato)?|celular|fone|whatsapp', 'Telefone'],
  ['e-?mail', 'E-mail pessoal'], ['matr[ií]cula', 'Matrícula'], ['cargo(?: efetivo)?|fun[cç][aã]o', 'Cargo'],
  ['lota[cç][aã]o|setor|secretaria|departamento|local de trabalho', 'Lotação / setor'], ['data de admiss[aã]o|admiss[aã]o', 'Data de admissão'],
  ['pis(?:/pasep)?|pasep|nit', 'PIS/PASEP'],
];
const ROTULO_RE = new RegExp('(?<=^|[\\s;|(])(' + ROTULOS.map(([r]) => r).join('|') + ')(\\s*(?:n[º°o.]*\\s*)?:[ \\t]?)', 'gi');
const nomeDoRotulo = (r) => { const a = semAc(r).trim(); for (const [re, nome] of ROTULOS) if (new RegExp('^(' + semAc(re) + ')$').test(a)) return nome; return ''; };

const PALAVRAS_NUM = /^(?:zero|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|e|\s|-)+$/;
const DATA = '\\d{1,2}\\s*/\\s*\\d{1,2}\\s*/\\s*\\d{2,4}|\\d{1,2}(?:º|°)?\\s+de\\s+(?:janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\\s+de\\s+\\d{4}';
const NOME_PESSOA = "[A-ZÀ-Ý][a-zà-ÿ'A-ZÀ-Ý]+(?:\\s+(?:d[aeo]s?|e|[A-ZÀ-Ý][a-zà-ÿ'A-ZÀ-Ý]+))*\\s+[A-ZÀ-Ý][a-zà-ÿ'A-ZÀ-Ý]+";
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const so = (t) => String(t || '').replace(/\D/g, '');
/* Troca só fora dos campos já marcados ({{…}}); fn recebe o texto de antes no mesmo pedaço. */
function fora(s, re, fn) {
  return s.split(/(\{\{[^}]*\}\})/).map((p, i) => (i % 2 ? p : p.replace(re, (...a) => { const off = a[a.length - 2]; return fn(a, p.slice(0, off)); }))).join('');
}
/* Nome de um campo de data pelas palavras de antes. */
function nomeData(antes) {
  const a = semAc(antes).slice(-50);
  if (/nascid\w*(\(a\))?( em)?\s*:?\s*$|nascimento\s*:?\s*$/.test(a)) return 'Data de nascimento';
  if (/admi(ss|t)\w*(\(a\))?( em)?\s*:?\s*$/.test(a)) return 'Data de admissão';
  const g = adivinhar(a.trimEnd() + ' ');
  return g.endsWith(':data') ? g : 'Data:data';
}

/* Dados de quem envia o modelo (Meus dados) escritos no arquivo → campo. Só os que não se confundem com o resto do texto. */
const LITERAIS = [['nome_completo', 'Nome completo'], ['cpf', 'CPF', 'num'], ['rg', 'RG', 'num'], ['pis', 'PIS/PASEP', 'num'], ['matricula', 'Matrícula', 'num'],
  ['telefone', 'Telefone', 'num'], ['email_pessoal', 'E-mail pessoal'], ['cep', 'CEP', 'num'], ['endereco', 'Endereço (rua e número)'], ['cargo', 'Cargo'],
  ['nascimento', 'Data de nascimento', 'data'], ['admissao', 'Data de admissão', 'data']];
function padroesDosDados(dados) {
  const out = [];
  for (const [k, nome, jeito] of LITERAIS) {
    const x = String(dados?.[k] || '').trim(); if (!x) continue;
    if (jeito === 'num') { const d = so(x); if (d.length >= 5) out.push([new RegExp('(?<![\\d])' + d.split('').join('[\\s.\\-/]?') + '(?![\\d])', 'g'), nome]); }
    else if (jeito === 'data') { const m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) out.push([new RegExp('\\b0?' + +m[3] + '\\s*/\\s*0?' + +m[2] + '\\s*/\\s*' + m[1] + '\\b', 'g'), nome]); }
    else if (x.length >= (k === 'cargo' ? 6 : 5)) out.push([new RegExp('(?<![\\wÀ-ÿ])' + escRe(x).replace(/\s+/g, '\\s+') + '(?![\\wÀ-ÿ])', 'gi'), nome]);
  }
  return out;
}

/* Parágrafos lidos do arquivo ({ texto, alinhar } ou { tabela }) → texto do modelo. dados: Meus dados de quem envia (opcional). */
export function textoDoModelo(paragrafos, dados) {
  const ps = paragrafos.filter((p) => p.tabela || String(p.texto || '').trim());
  const usados = new Map(); let soltos = 0;
  const unico = (nome) => {
    const [base, tipo] = nome.split(':');
    const n = (usados.get(base) || 0) + 1; usados.set(base, n);
    return (n > 1 && !chavePerfil(base) ? base + ' ' + n : base) + (tipo ? ':' + tipo : '');
  };
  const doPerfil = padroesDosDados(dados);
  const campo = (nome) => '{{' + unico(nome) + '}}';
  const campos = (t) => {
    let s = String(t);
    // Data do documento: "Indaial, 18 de dezembro de 2026." / "Indaial/SC, 18/12/2026" / "Indaial, ___ de ____ de 2026".
    s = s.replace(/^(\s*\S.{0,30}?,\s*)(_{2,}\s*(de\s+_{2,}\s*)?(de\s+)?(\d{4}|_{2,})?|\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}|\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{2,4})\.?\s*$/i, (m, cid) => (/indaial|blumenau|timb[oó]/i.test(cid) ? cid + '{{hoje}}.' : m));
    if (/^\s*Indaial(\s*[\/-]\s*SC)?,?\s*$/i.test(s)) return 'Indaial, {{hoje}}.';
    // Outras formas de linha em branco.
    s = s.replace(/(?:\.{5,}|…{2,}|[.…]{4,})/g, '_____').replace(/\b[xX]{3}\.[xX]{3}\.[xX]{3}-[xX]{2}\b/g, () => campo('CPF'));
    s = s.replace(/(?:_{2,}|dd|xx)\s*\/\s*(?:_{2,}|mm|xx)\s*\/\s*(?:_{2,}|aaaa|aa|xxxx|yyyy)/gi, (m, off, todo) => campo(nomeData(todo.slice(0, off))));
    s = s.replace(/[\[<«{]\s*([^\]>»}{]{2,40}?)\s*[\]>»}]/g, (m, dentro) => { const n = nomeDoRotulo(dentro) || (chavePerfil(dentro) && CAMPOS_PERFIL.find(([k]) => k === chavePerfil(dentro))[1]); return n ? campo(n) : m; });
    s = s.replace(/\b[xX]{4,}\b/g, '_____');
    // Dados de quem envia, escritos no arquivo.
    for (const [re, nome] of doPerfil) s = fora(s, re, () => campo(nome));
    // Rótulos de formulário: "CPF: 123…", "Cargo: Fiscal Sanitário", "Telefone:".
    if (s.length < 220 || (s.match(ROTULO_RE) || []).length > 1) {
      const partes = s.split(ROTULO_RE);
      if (partes.length > 1) {
        let out = partes[0];
        for (let i = 1; i < partes.length; i += 3) {
          const [rot, dois, valor] = [partes[i], partes[i + 1], partes[i + 2] || ''];
          const nome = nomeDoRotulo(rot.replace(/\s*n[º°o.]*\s*$/i, ''));
          const v = valor.match(/^(\s*)(.*?)(\s*)$/s);
          if (!nome || /^\s*\{\{/.test(valor) || (v[2] && v[2].length > 70)) { out += rot + dois + valor; continue; }
          const branco = v[2].match(/^_{3,}(.*)$/s);
          const resto = branco ? branco[1] : v[2] && /[.;]$/.test(v[2]) ? v[2].slice(-1) : '';
          out += rot + dois.replace(/\s*$/, ' ') + campo(nome) + resto + (v[3] ? ' ' : '');
        }
        s = out;
      }
    }
    // Dados já escritos de alguém.
    s = fora(s, new RegExp('(' + DATA + ')\\s+(a|até|ao dia)\\s+(' + DATA + ')', 'gi'), (a) => campo('Início:data') + ' ' + a[2] + ' ' + campo('Término:data'));
    s = fora(s, /\b\d{3}\.?\d{3}\.?\d{3}\s?-\s?\d{2}\b/g, () => campo('CPF'));
    s = fora(s, /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, () => campo('E-mail pessoal'));
    s = fora(s, /\b\d{2}\.?\d{3}\s?-\s?\d{3}\b/g, (a, antes) => (/cep\s*:?\s*(n[º°o.]*\s*)?$/i.test(antes) || /^\d{5}-\d{3}$/.test(a[0]) ? campo('CEP') : a[0]));
    s = fora(s, /(?:\(\s*\d{2}\s*\)\s*|\b\d{2}\s)?\b9?\d{4}\s?-\s?\d{4}\b/g, (a, antes) => (/^\(|^9\d{4}|^\d{2}\s9/.test(a[0]) || /(fone|telefone|celular|contato|whats\w*)\s*:?\s*(n[º°o.]*\s*)?$/i.test(antes) ? campo('Telefone') : a[0]));
    s = fora(s, /\b(pis(?:\s*\/\s*pasep)?|pasep|nit)(\s*(?:sob\s+)?(?:n[º°o.]*\s*)?:?\s*)(\d[\d.\-]{8,}\d)/gi, (a) => a[1] + a[2] + campo('PIS/PASEP'));
    s = fora(s, /\b(rg|identidade)(\s*(?:sob\s+)?(?:n[º°o.]*\s*)?:?\s*)(\d[\d.\-]{3,}[\dxX](?:\s*[-–/]\s*[A-Z]{2,5}(?:\s*\/\s*[A-Z]{2})?)?)/gi, (a) => a[1] + a[2] + campo('RG'));
    s = fora(s, /\b(matr[ií]cula)(\s*(?:funcional\s+)?(?:sob\s+)?(?:n[º°o.]*\s*)?:?\s*)(\d[\d.\-\/]{1,}\d|\d+)/gi, (a) => a[1] + a[2] + campo('Matrícula'));
    s = fora(s, new RegExp(DATA, 'gi'), (a, antes) => campo(nomeData(antes)));
    s = fora(s, /(\bdas\s+)(\d{1,2}(?::\d{2}|h\d{0,2}))(\s+(?:às|as|até)\s+)(\d{1,2}(?::\d{2}|h\d{0,2}))(?![\w:])/gi, (a) => a[1] + campo('Entrada:hora') + a[3] + campo('Saída:hora'));
    s = fora(s, /\b\d{1,2}:\d{2}\b/g, (a, antes) => campo(/(sa[ií]da|t[eé]rmino|at[eé])\s*:?\s*(as|às)?\s*$/i.test(antes) ? 'Saída:hora' : /entrada|in[ií]cio/i.test(antes.slice(-20)) ? 'Entrada:hora' : 'Horário:hora'));
    s = fora(s, /\b(\d{1,3})\s*\(\s*([a-zà-ú\s-]{2,40}?)\s*\)(\s+)([a-zà-ú]+)?/gi, (a) => {
      if (!PALAVRAS_NUM.test(semAc(a[2]))) return a[0];
      const un = semAc(a[4] || ''), nome = /^dias?$/.test(un) ? 'Dias' : /^horas?$/.test(un) ? 'Horas' : /^mes(es)?$/.test(un) ? 'Meses' : 'Quantidade';
      const c = unico(nome + ':numero').split(':')[0];
      return `{{${c}:numero}} ({{${c}:extenso}})${a[3]}${a[4] || ''}`;
    });
    // Nome depois de "Eu", "servidor(a)", "requerente", "Sr(a)."
    s = fora(s, new RegExp('(\\b(?:Eu|eu|EU|servidor\\(?a?\\)?|servidora|requerente|Sr\\(a\\)\\.?|Sra?\\.)\\s*,?\\s+)(' + NOME_PESSOA + '|[A-ZÀ-Ý]{2,}(?:\\s+[A-ZÀ-Ý]{1,})+)(?=\\s*[,.;]|\\s+(?:brasileir|portador|inscrit|residente|servidor|ocupante|matr|CPF|RG|lotad|vem|venho)|\\s*$)', 'g'), (a) => (/^(Prefeito|Secret|Senhor|Municipal|Coordena)/i.test(a[2]) ? a[0] : a[1] + campo('Nome completo')));
    // Cargo, lotação, endereço, bairro, cidade.
    const ATE = '(?=\\s*[,;.]\\s|\\s*[,;.]?$|\\s+(?:lotad|matr|venho|vem|com|desde|no|na|junto|do|da)\\b)';
    s = fora(s, new RegExp('(\\b(?:cargo|fun[cç][aã]o)(?: efetivo)?\\s+(?:de|p[uú]blico de)\\s+)([A-ZÀ-Ýa-zà-ÿ][^,;.{}_]{2,60}?)' + ATE, 'g'), (a) => (/^(fiscal|agente|auxiliar|t[eé]cnic|assistente|analista|enfermeir|m[eé]dic|coordenador|diretor|motorista|servente|psic|nutric|farmac|odont|engenheir|veterin|biom|administra|secret|recepc|estagi|[A-ZÀ-Ý])/i.test(a[2]) ? a[1] + campo('Cargo') : a[0]));
    s = fora(s, new RegExp('(\\blotad[oa](?:\\(a\\))?\\s+(?:n[oa]s?|em)\\s+)([A-ZÀ-Ý][^,;.{}_]{2,60}?)' + ATE.replace('|no|na', ''), 'g'), (a) => a[1] + campo('Lotação / setor'));
    s = fora(s, /\b((?:Rua|R\.|Avenida|Av\.|Travessa|Tv\.|Rodovia|Estrada|Alameda|Servidão|Via)\s+[A-ZÀ-Ý0-9][^,;{}_]{1,60},\s*(?:n[º°o.]*\s*)?\d+[A-Za-z]?(?:\s*[-,]\s*(?:apto|apartamento|casa|bloco|sala)\.?\s*\w+)?)/g, () => campo('Endereço (rua e número)'));
    s = fora(s, /(\bbairro\s+)([A-ZÀ-Ý][^,;.{}_]{2,40}?)(?=\s*[,;.]|\s*$|\s+(?:na|no|em|cidade|munic)\b)/g, (a) => a[1] + campo('Bairro'));
    if (/residen|domicil|morador/i.test(s)) s = fora(s, /(\b(?:cidade|munic[ií]pio) de\s+)([A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+){0,3}(?:\s*[\/-]\s*[A-Z]{2})?)/g, (a) => a[1] + campo('Cidade onde mora'));
    s = fora(s, /(\bnatural de\s+)([A-ZÀ-Ý][a-zà-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ý][a-zà-ÿ]+){0,3}(?:\s*[\/-]\s*[A-Z]{2})?)/g, (a) => a[1] + campo('Naturalidade (cidade/UF)'));
    // Estado civil e nacionalidade: depois do rótulo ou logo depois do nome.
    s = fora(s, /(\bestado civil\s*:?\s*)(solteir\w*(?:\(a\))?|casad\w*(?:\(a\))?|divorciad\w*(?:\(a\))?|vi[uú]v\w*(?:\(a\))?|separad\w*(?:\(a\))?|em uni[aã]o est[aá]vel|uni[aã]o est[aá]vel)/gi, (a) => a[1] + campo('Estado civil'));
    s = fora(s, /(\bnacionalidade\s*:?\s*)(brasileir\w*(?:\(a\))?)/gi, (a) => a[1] + campo('Nacionalidade'));
    if (/\{\{Nome completo\}\}/.test(s)) {
      s = fora(s, /(^|,\s*)(brasileir[oa](?:\(a\))?)(?=\s*,)/g, (a) => a[1] + campo('Nacionalidade'));
      s = fora(s, /(^|,\s*)((?:solteir|casad|divorciad|vi[uú]v|separad)[oa](?:\(a\))?)(?=\s*,)/g, (a) => a[1] + campo('Estado civil'));
    }
    // Linhas em branco (____): nome pelas palavras de antes.
    s = s.replace(/_{2,}\s*\/\s*_{2,}\s*\/\s*_{2,}/g, () => '{{' + unico('Data:data') + '}}');
    s = s.replace(/^(Nome:\s*)([A-ZÀ-Ú(][A-ZÀ-Ú() ]{6,})$/, (m, a) => a + '{{Nome completo}}');
    s = s.replace(/_{3,}/g, (m, pos, todo) => {
      const nome = adivinhar(semAc(todo.slice(0, pos).replace(/\{\{[^}]*\}\}/g, ' ')).trimEnd() + ' ') || adivinhar(semAc(todo.slice(0, pos)).trimEnd());
      return '{{' + unico(nome || 'Campo ' + ++soltos) + '}}';
    });
    s = s.replace(/\{\{([^}:]+)(?::numero)?\}\}\s*\(\s*\{\{[^}]+\}\}\s*\)/g, (m, n) => `{{${n}:numero}} ({{${n}:extenso}})`);
    s = s.replace(/\(\d{2}\)\s*(\{\{Telefone\}\})/, '$1');
    return s.replace(/([^\s{(])\{\{/g, '$1 {{').replace(/\}\}(?=[A-Za-zÀ-ú])/g, '}} ');
  };
  const out = [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.tabela) {
      const cab = (p.tabela[0] || []).map((c) => c.trim()).filter(Boolean);
      if (cab.length) out.push('[tabela: ' + cab.join(' | ') + ']');
      continue;
    }
    const t = p.texto.trim();
    const ass = t.match(/^_{5,}\s*(.{1,60})?$/);
    if (ass) {
      let rot = (ass[1] || '').trim();
      if (!rot && ps[i + 1] && !ps[i + 1].tabela && ps[i + 1].texto.trim().length < 60 && !/_{3,}/.test(ps[i + 1].texto)) rot = ps[++i].texto.trim();
      // Nome de alguém debaixo da linha de assinatura vira o nome de quem usa o modelo.
      if (rot && dados?.nome_completo && semAc(rot) === semAc(dados.nome_completo)) rot = '{{Nome completo}}';
      out.push('[assinatura: ' + (rot || 'Assinatura') + ']');
      continue;
    }
    if (out.length < 4 && t.length < 90 && t === t.toUpperCase() && /[A-ZÀ-Ú]{4}/.test(t) && !/_{2,}|\d{3}/.test(t)) { out.push((p.alinhar === 'centro' || out.length === 0 ? '## ' : '# ') + t); continue; }
    const c = campos(t);
    out.push(p.alinhar === 'direita' ? '>> ' + c : c);
  }
  return out.join('\n\n');
}

/* Campo "Nome do campo:tipo" → definição. Os que batem com "Meus dados" vêm sozinhos. */
const SINONIMOS = { 'nome': 'nome_completo', 'nome completo': 'nome_completo', 'servidor': 'nome_completo', 'endereco': 'endereco', 'rua': 'endereco',
  'telefone': 'telefone', 'celular': 'telefone', 'e-mail': 'email_pessoal', 'email': 'email_pessoal', 'lotacao': 'lotacao', 'setor': 'lotacao', 'pis': 'pis',
  'cidade': 'cidade', 'nascimento': 'nascimento', 'data de nascimento': 'nascimento', 'admissao': 'admissao', 'rg': 'rg', 'cpf': 'cpf', 'cargo': 'cargo', 'matricula': 'matricula',
  'estado civil': 'estado_civil', 'nacionalidade': 'nacionalidade', 'bairro': 'bairro', 'cep': 'cep' };
function chavePerfil(rotulo) {
  const r = semAc(rotulo).trim();
  for (const [k, l] of CAMPOS_PERFIL) if (semAc(l) === r) return k;
  return SINONIMOS[r] || SINONIMOS[r.replace(/\s*\(.*\)$/, '')] || SINONIMOS[r.split(/[ /]/)[0]] || '';
}
export function lerCampo(marca) {
  const [rotulo, tipo] = marca.split(':').map((x) => x.trim());
  if (semAc(rotulo) === 'hoje') return { k: 'data_doc', rotulo: 'Data do documento', tipo: 'data', hoje: true, uso: 'hoje' };
  const perfil = chavePerfil(rotulo);
  const def = CAMPOS_PERFIL.find(([k]) => k === perfil);
  const campo = { k: perfil || 'c_' + slug(rotulo), rotulo, uso: tipo === 'extenso' ? 'extenso' : '' };
  if (perfil) campo.perfil = true;
  if (Array.isArray(def?.[2])) campo.opcoes = ['', ...def[2]];
  if (tipo === 'data' || def?.[2] === 'date' || (!tipo && /^(data|in[ií]cio|t[eé]rmino|dia)\b/i.test(rotulo))) campo.tipo = 'data';
  else if (tipo === 'hora') campo.tipo = 'hora';
  else if (tipo === 'numero' || tipo === 'extenso') campo.tipo = 'numero';
  return campo;
}

/* Texto do modelo → blocos de texto (sem valores) e campos. */
export function analisarTexto(texto) {
  const blocos = [], campos = [], vistos = new Set();
  const marcar = (s) => { for (const m of s.matchAll(/\{\{([^}]+)\}\}/g)) { const c = lerCampo(m[1]); if (!vistos.has(c.k)) { vistos.add(c.k); const { uso, ...def } = c; campos.push(def); } } };
  let tabelas = 0;
  for (const bruto of String(texto || '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const t = bruto.trim(); if (!t) continue;
    let m;
    if ((m = t.match(/^\[assinatura:\s*([^\]]*)\]$/i))) marcar(m[1]), blocos.push({ t: 'espaco', h: 46 }, { t: 'assinatura', texto: m[1].trim() });
    else if ((m = t.match(/^\[tabela:\s*([^\]]*)\]$/i))) {
      const colunas = m[1].split('|').map((c) => c.trim()).filter(Boolean);
      const k = 'tabela' + (tabelas ? tabelas + 1 : ''); tabelas++;
      campos.push({ k, rotulo: 'Linhas da tabela', tipo: 'linhas', colunas: colunas.map((c, i) => ({ k: 'c' + i, rotulo: c, ...(/^data$|^dia$/i.test(c) ? { tipo: 'data' } : /hor[aá]rio|entrada|sa[ií]da/i.test(c) ? { tipo: 'hora' } : {}) })) });
      blocos.push({ t: 'tabela', colunas, campo: k });
    } else if ((m = t.match(/^\[nota:\s*([^\]]*)\]$/i))) { marcar(m[1]); blocos.push({ t: 'nota', texto: m[1].trim() }); }
    else if ((m = t.match(/^(#{1,2})\s+(.*)$/s))) { marcar(m[2]); blocos.push({ t: 'titulo', texto: m[2].replace(/\s*\n\s*/g, ' '), centro: m[1] === '##' }); }
    else if ((m = t.match(/^>>\s*(.*)$/s))) { marcar(m[1]); blocos.push({ t: 'direita', texto: m[1].replace(/\s*\n\s*/g, ' ') }); }
    else { marcar(t); blocos.push({ t: 'p', texto: t.replace(/\s*\n\s*/g, ' '), recuo: t.length > 140 }); }
  }
  return { blocos, campos };
}

const larguras = (n) => Array.from({ length: n }, () => 1 / n);
/* Registro da tabela rh_modelos → modelo com campos e montar(valores), como os de rh-modelos.js. */
export function modeloDeTexto(r) {
  const { blocos, campos } = analisarTexto(r.texto);
  const preencher = (s, d) => s.replace(/\{\{([^}]+)\}\}/g, (m, marca) => {
    const c = lerCampo(marca), x = String(d[c.k] ?? '').trim();
    if (c.uso === 'hoje') return x ? dataLonga(x) : BRANCO;
    if (!x) return c.uso === 'extenso' ? '_______' : BRANCO;
    if (c.uso === 'extenso') return extenso(x) || x;
    return '**' + (c.tipo === 'data' ? dataBR(x) : x).replace(/\*/g, '\\*') + '**';
  });
  return {
    id: r.id, nome: r.nome, icone: r.icone || 'texto', cabecalho: r.cabecalho || 'saude', descricao: r.descricao || '', personalizado: true, texto: r.texto,
    campos,
    montar: (d) => blocos.map((b) => {
      if (b.t === 'tabela') {
        const c = campos.find((x) => x.k === b.campo), ls = (d[b.campo] || []).map((l) => c.colunas.map((col) => (col.tipo === 'data' ? dataBR(l[col.k]) : String(l[col.k] || ''))));
        return { t: 'tabela', colunas: b.colunas, larguras: larguras(b.colunas.length), linhas: ls.length ? ls : [b.colunas.map(() => '')] };
      }
      if (b.t === 'assinatura') return /\{\{/.test(b.texto) ? { ...b, texto: preencher(b.texto, d).replace(/\*\*/g, '').replace(/\\\*/g, '*') } : b;
      return b.texto != null ? { ...b, texto: preencher(b.texto, d) } : b;
    }),
  };
}
