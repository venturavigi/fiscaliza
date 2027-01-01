/* Busca das empresas de Indaial na base aberta do CNPJ, em segundo plano (Web Worker), no computador de quem mandou.
   A cada arquivo da Receita terminado manda um bloco para o .txt do andamento; ao continuar, os que já estão no .txt não são baixados.
   Os arquivos da Receita (perto de 8 GB) passam por aqui em pedaços: descompacta, fica só com Indaial e joga o resto fora; nada vai para o disco nem para o Supabase.
   Chegam pelo repasse do próprio site (functions/receita), porque o site da Receita não aceita ser lido direto por outra página. */
import { FASE1, FASE2, CODIGOS, TODOS_ARQUIVOS, linhasDeIndaial, linhasDasRaizes, lerLinha, inicioDoZip, comprimidoDoZip } from './empresas-regras.js?v=76086188';

const PEDACO = 8 * 1024 * 1024, JUNTOS = 6, ADIANTADOS = 10;
let baixado = 0, pulado = 0, total = 0, inicio = 0, achadas = 0;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

/* Internet que cai ou site da Receita fora do ar: insiste por cerca de uma hora antes de desistir. */
async function pedir(url, de, ate, conta) {
  let erro = '';
  for (let n = 0; n < 70; n++) {
    if (n) await espera(Math.min(60000, 2000 * 2 ** (n - 1)));
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${de}-${ate}` }, cache: 'no-store', signal: AbortSignal.timeout(300000) });
      if (r.status === 206) {
        const b = new Uint8Array(await r.arrayBuffer());
        if (b.length === ate - de + 1) { if (conta) { baixado += b.length; avisar(); } return b; }
        erro = 'veio incompleto';
      } else { erro = 'resposta ' + r.status; await r.body?.cancel(); if (r.status === 404) break; }
    } catch (e) { erro = e.message; }
  }
  throw new Error(`Não deu para baixar um arquivo da Receita (${erro}). Continue mais tarde.`);
}
const avisar = () => postMessage({ tipo: 'andamento', baixado, pulado, total, achadas, segundos: (Date.now() - inicio) / 1000 });

/* Baixa os arquivos em ordem, com vários pedaços ao mesmo tempo, e entrega a "linhas" pedaços de texto só com linhas inteiras. */
async function percorrer(arquivos, linhas, feito) {
  const fila = arquivos.flatMap((a) => Array.from({ length: Math.ceil(a.tamanho / PEDACO) }, (_, i) => ({ a, de: i * PEDACO, ate: Math.min(a.tamanho, (i + 1) * PEDACO) - 1 })));
  let ativos = 0; const vez = [];
  const pega = () => (ativos < JUNTOS ? (ativos++, null) : new Promise((ok) => vez.push(ok)));
  const solta = () => { const p = vez.shift(); if (p) p(); else ativos--; };
  const baixar = async (p) => { await pega(); try { return await pedir(p.a.url, p.de, p.ate, true); } finally { solta(); } };
  const pedidos = []; let prox = 0;
  const adiantar = () => { while (prox < fila.length && pedidos.length < ADIANTADOS) { const p = baixar(fila[prox++]); p.catch(() => {}); pedidos.push(p); } };
  for (const a of arquivos) {
    const fim = await pedir(a.url, Math.max(0, a.tamanho - 1024), a.tamanho - 1), tam = comprimidoDoZip(fim);
    const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(), dec = new TextDecoder('latin1');
    const ler = (async () => {
      let resto = '';
      const lote = []; let n = 0;
      const solta2 = () => { const t = resto + lote.join(''), k = t.lastIndexOf('\n') + 1; resto = t.slice(k); lote.length = 0; n = 0; linhas(t.slice(0, k), a.nome); };
      for (const r = ds.readable.getReader(); ;) {
        const { value, done } = await r.read(); if (done) break;
        lote.push(dec.decode(value, { stream: true })); n += value.length; if (n >= 2097152) solta2();
      }
      solta2(); if (resto) linhas(resto, a.nome);
    })();
    ler.catch(() => {});
    let falta = tam;
    for (let i = 0; i < Math.ceil(a.tamanho / PEDACO); i++) {
      adiantar(); let b = await pedidos.shift();
      if (i === 0) b = b.subarray(inicioDoZip(b));
      if (b.length > falta) b = b.subarray(0, falta);
      falta -= b.length; if (b.length) await Promise.race([w.write(b), ler.then(() => { throw new Error('Arquivo da Receita com defeito.'); })]);
    }
    await w.close(); await ler; feito(a);
  }
}

async function buscar({ origem, andamento }) {
  inicio = Date.now();
  const r = await fetch(origem + '/receita/arquivos' + (andamento ? '/' + andamento.mes : ''), { cache: 'no-store' }), lista = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(lista.erro || 'O site da Receita não respondeu. Tente de novo mais tarde.');
  const prontos = andamento?.arquivos || {}, arq = (nome) => ({ nome, tamanho: lista.arquivos[nome], url: `${origem}/receita/${lista.mes}/${nome}` });
  if (Object.entries(prontos).some(([n, a]) => a.tamanho !== lista.arquivos[n])) throw new Error('A Receita trocou os arquivos desse mês depois que a busca parou. Comece uma busca nova.');
  const cod = Object.values(CODIGOS).map(arq), f1 = FASE1.map(arq), f2 = FASE2.map(arq);
  total = [...cod, ...f1, ...f2].reduce((s, a) => s + a.tamanho, 0);
  pulado = baixado = Object.values(prontos).reduce((s, a) => s + a.tamanho, 0);
  achadas = FASE1.reduce((s, n) => s + (prontos[n]?.linhas.length || 0), 0);
  if (!andamento) postMessage({ tipo: 'mes', mes: lista.mes });
  avisar();
  const linhas = Object.fromEntries(TODOS_ARQUIVOS.map((n) => [n, prontos[n]?.linhas || []]));
  const fazer = (arquivos, ler) => percorrer(arquivos.filter((a) => !prontos[a.nome]), (t, nome) => { for (const c of ler(t)) linhas[nome].push(c); if (nome[0] === 'E' && nome[1] === 's') achadas = FASE1.reduce((s, n) => s + linhas[n].length, 0); },
    (a) => postMessage({ tipo: 'arquivo', nome: a.nome, tamanho: a.tamanho, linhas: linhas[a.nome] }));
  await fazer(cod, (t) => t.split('\n').filter((l) => l.trim()).map((l) => lerLinha(l.replace(/\r$/, ''))));
  await fazer(f1, linhasDeIndaial);
  if (!achadas) throw new Error('Nenhuma empresa de Indaial apareceu nos arquivos da Receita. O formato deles pode ter mudado.');
  const raizes = new Set(FASE1.flatMap((n) => linhas[n].map((c) => c[0])));
  await fazer(f2, (t) => linhasDasRaizes(t, raizes));
  postMessage({ tipo: 'pronto' });
}
onmessage = (e) => buscar(e.data).catch((err) => postMessage({ tipo: 'erro', erro: err.message || String(err) }));
