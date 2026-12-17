/* Modelos novos de Documentos RH a partir de um arquivo (Word .docx, LibreOffice .odt ou texto).
   1) textoDoModelo(parágrafos): lê o arquivo e escreve o "texto do modelo", trocando as linhas em branco (____) por campos
      {{Nome do campo}} com o nome adivinhado pelas palavras de antes ("Eu ____" → {{Nome completo}}, "CPF sob n° ____" → {{CPF}}…).
   2) modeloDeTexto(registro): transforma o texto do modelo (guardado na tabela rh_modelos) num modelo igual aos de rh-modelos.js,
      com campos e blocos para a prévia e o PDF. A pessoa pode corrigir o texto do modelo antes de salvar.
   Sintaxe do texto do modelo (um parágrafo por bloco, separados por linha em branco):
     # TÍTULO   ## TÍTULO CENTRALIZADO   >> texto à direita   [assinatura: Chefia Imediata]   [tabela: Data | Horário | Motivo]
     [nota: texto pequeno no fim]   {{Campo}}  {{Campo:data}}  {{Campo:hora}}  {{Campo:numero}}  {{Campo:extenso}}  {{hoje}}
   Sem dependência da tela: testado em tests/rh.test.mjs. */
import { CAMPOS_PERFIL, dataBR, dataLonga, extenso } from './rh-modelos.js?v=2';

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

/* Parágrafos lidos do arquivo ({ texto, alinhar } ou { tabela }) → texto do modelo. */
export function textoDoModelo(paragrafos) {
  const ps = paragrafos.filter((p) => p.tabela || String(p.texto || '').trim());
  const usados = new Map(); let soltos = 0;
  const unico = (nome) => {
    const [base, tipo] = nome.split(':');
    const n = (usados.get(base) || 0) + 1; usados.set(base, n);
    return (n > 1 && !/^(Nome completo|CPF|Cargo|RG|Matrícula)$/.test(base) ? base + ' ' + n : base) + (tipo ? ':' + tipo : '');
  };
  const campos = (t) => {
    let s = String(t);
    s = s.replace(/^(\s*\S.{0,30}?,\s*)(_{2,}\s*(de\s+_{2,}\s*)?(de\s+)?(\d{4}|_{2,})?|\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4})\.?\s*$/i, (m, cid) => (/indaial|blumenau|timb[oó]/i.test(cid) ? cid + '{{hoje}}.' : m));
    if (/^\s*Indaial,?\s*$/i.test(s)) return 'Indaial, {{hoje}}.';
    s = s.replace(/_{2,}\s*\/\s*_{2,}\s*\/\s*_{2,}/g, () => '{{' + unico('Data:data') + '}}');
    s = s.replace(/^(Nome:\s*)([A-ZÀ-Ú(][A-ZÀ-Ú() ]{6,})$/, (m, a) => a + '{{Nome completo}}');
    s = s.replace(/_{3,}/g, (m, pos, todo) => {
      const nome = adivinhar(semAc(todo.slice(0, pos).replace(/\{\{[^}]*\}\}/g, ' ')).trimEnd() + ' ') || adivinhar(semAc(todo.slice(0, pos)).trimEnd());
      return '{{' + unico(nome || 'Campo ' + ++soltos) + '}}';
    });
    s = s.replace(/\{\{([^}:]+)(?::numero)?\}\}\s*\(\s*\{\{[^}]+\}\}\s*\)/g, (m, n) => `{{${n}:numero}} ({{${n}:extenso}})`);
    s = s.replace(/\(\d{2}\)\s*(\{\{Telefone\}\})/, '$1');
    s = s.replace(/\b(Telefone|Celular|E-mail|Matr[ií]cula|CPF|RG):\s*$/i, (m, r) => m.trimEnd() + ' {{' + (adivinhar(semAc(r) + ': ') || r) + '}}');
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
      out.push('[assinatura: ' + (rot || 'Assinatura') + ']');
      continue;
    }
    if (out.length < 4 && t.length < 90 && t === t.toUpperCase() && /[A-ZÀ-Ú]{4}/.test(t) && !/_{2,}/.test(t)) { out.push((p.alinhar === 'centro' || out.length === 0 ? '## ' : '# ') + t); continue; }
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
    if ((m = t.match(/^\[assinatura:\s*([^\]]*)\]$/i))) blocos.push({ t: 'espaco', h: 46 }, { t: 'assinatura', texto: m[1].trim() });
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
    id: r.id, nome: r.nome, icone: r.icone || '📝', cabecalho: r.cabecalho || 'saude', descricao: r.descricao || '', personalizado: true, texto: r.texto,
    campos,
    montar: (d) => blocos.map((b) => {
      if (b.t === 'tabela') {
        const c = campos.find((x) => x.k === b.campo), ls = (d[b.campo] || []).map((l) => c.colunas.map((col) => (col.tipo === 'data' ? dataBR(l[col.k]) : String(l[col.k] || ''))));
        return { t: 'tabela', colunas: b.colunas, larguras: larguras(b.colunas.length), linhas: ls.length ? ls : [b.colunas.map(() => '')] };
      }
      return b.texto != null && b.t !== 'assinatura' ? { ...b, texto: preencher(b.texto, d) } : b;
    }),
  };
}
