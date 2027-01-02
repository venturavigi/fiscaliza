/* Versões automáticas: troca o ?v= de cada arquivo pelo resumo do conteúdo dele (e dos arquivos que ele usa).
   npm run versoes            escreve os ?v= certos
   npm run versoes -- --conferir   só confere (o npm test também confere) */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PUBLICO = fileURLToPath(new URL('../public', import.meta.url));
// Um endereço deste site com ?v=: './base.js?v=…' (ao lado do arquivo) ou '/app/main.js?v=…' (a partir de public/).
const REF = /(["'`(])((?:\.{1,2})?\/[\w./-]+\.(?:mjs|js|css|svg|png|jpg|json))\?v=[\w.]+/g;

export function listar(pasta = PUBLICO) {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listar(join(pasta, e.name)) : /\.(mjs|js|css|html)$/.test(e.name) ? [join(pasta, e.name)] : []));
}
const alvo = (arquivo, ref, raiz) => (ref.startsWith('/') ? join(raiz, ref) : join(dirname(arquivo), ref));

const comTexto = (f) => /\.(mjs|js|css|html)$/.test(f);

/* O texto de cada arquivo com os ?v= em dia. Dá erro se um endereço não existir. Arquivos que usam um ao outro mudam de versão juntos. */
export function calcular(raiz = PUBLICO) {
  const lidos = new Map(), usa = new Map();
  const ler = (f) => {
    if (lidos.has(f)) return;
    const t = comTexto(f) ? readFileSync(f, 'utf8') : readFileSync(f); lidos.set(f, t); usa.set(f, []);
    if (comTexto(f)) for (const [, , ref] of t.matchAll(REF)) {
      const g = alvo(f, ref, raiz); if (!existsSync(g)) throw new Error(`${relative(raiz, f)} usa ${ref}, que não existe.`);
      usa.get(f).push(g); ler(g);
    }
  };
  listar(raiz).forEach(ler);
  // Grupos de arquivos que usam um ao outro (Tarjan): saem já na ordem certa, cada um depois dos que ele usa.
  const num = new Map(), baixo = new Map(), pilha = [], versoes = new Map(), textos = new Map();
  const trocar = (f, qual) => lidos.get(f).replace(REF, (_, aspas, ref) => `${aspas}${ref}?v=${qual(alvo(f, ref, raiz))}`);
  const fechar = (grupo) => {
    const h = createHash('sha256');
    for (const f of grupo.sort()) h.update(comTexto(f) ? trocar(f, (g) => versoes.get(g) || 'grupo') : lidos.get(f));
    const v = h.digest('hex').slice(0, 8); for (const f of grupo) versoes.set(f, v);
    for (const f of grupo) if (comTexto(f)) textos.set(f, trocar(f, (g) => versoes.get(g)));
  };
  const visitar = (f) => {
    num.set(f, num.size); baixo.set(f, num.get(f)); pilha.push(f);
    for (const g of usa.get(f)) {
      if (!num.has(g)) { visitar(g); baixo.set(f, Math.min(baixo.get(f), baixo.get(g))); } else if (pilha.includes(g)) baixo.set(f, Math.min(baixo.get(f), num.get(g)));
    }
    if (baixo.get(f) === num.get(f)) fechar(pilha.splice(pilha.indexOf(f)));
  };
  for (const f of lidos.keys()) if (!num.has(f)) visitar(f);
  return textos;
}
export const desatualizados = (raiz = PUBLICO) => [...calcular(raiz)].filter(([f, t]) => readFileSync(f, 'utf8') !== t);

/* O leitor de normas é o mesmo no site e na função do servidor: a cópia da função sai daqui. */
const LEITOR = [join(PUBLICO, 'app/legis-texto.js'), fileURLToPath(new URL('../supabase/functions/legislacao/legis-texto.js', import.meta.url))];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--conferir')) writeFileSync(LEITOR[1], readFileSync(LEITOR[0]));
  const lista = desatualizados(), nomes = lista.map(([f]) => relative(PUBLICO, f)).join('\n  ');
  if (!lista.length) console.log('Versões em dia.');
  else if (process.argv.includes('--conferir')) { console.error('Rode "npm run versoes":\n  ' + nomes); process.exit(1); }
  else { for (const [f, t] of lista) writeFileSync(f, t); console.log(`${lista.length} arquivo(s) com a versão trocada:\n  ` + nomes); }
}
