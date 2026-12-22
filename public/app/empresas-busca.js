/* Busca das empresas de Indaial na base aberta do CNPJ, em segundo plano (Web Worker), no computador de quem mandou.
   Os arquivos da Receita (perto de 8 GB) passam por aqui em pedaços: descompacta, fica só com Indaial e joga o resto fora; nada vai para o disco nem para o Supabase.
   Chegam pelo repasse do próprio site (functions/receita), porque o site da Receita não aceita ser lido direto por outra página. */
import { FASE1, FASE2, CODIGOS, linhasDeIndaial, linhasDasRaizes, lerLinha, inicioDoZip, comprimidoDoZip, montarBase } from './empresas-regras.js?v=1';

const PEDACO = 8 * 1024 * 1024, JUNTOS = 6, ADIANTADOS = 10;
let baixado = 0, total = 0, inicio = 0, achadas = 0;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function pedir(url, de, ate, conta) {
  let erro = '';
  for (let n = 0; n < 12; n++) {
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
  throw new Error(`Não deu para baixar um arquivo da Receita (${erro}). Tente de novo mais tarde.`);
}
const avisar = () => postMessage({ tipo: 'andamento', baixado, total, achadas, segundos: (Date.now() - inicio) / 1000 });

/* Baixa os arquivos em ordem, com vários pedaços ao mesmo tempo, e entrega a "linhas" pedaços de texto só com linhas inteiras. */
async function percorrer(arquivos, linhas) {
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
    await w.close(); await ler;
  }
}

async function buscar({ origem }) {
  inicio = Date.now();
  const r = await fetch(origem + '/receita/arquivos', { cache: 'no-store' }), lista = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(lista.erro || 'O site da Receita não respondeu. Tente de novo mais tarde.');
  const arq = (nome) => ({ nome, tamanho: lista.arquivos[nome], url: `${origem}/receita/${lista.mes}/${nome}` });
  const f1 = FASE1.map(arq), f2 = FASE2.map(arq), cod = Object.entries(CODIGOS);
  total = [...f1, ...f2, ...cod.map(([, n]) => arq(n))].reduce((s, a) => s + a.tamanho, 0);
  const estabelecimentos = [], empresas = [], simples = [], socios = [], codigos = {};
  for (const [k] of cod) codigos[k] = {};
  const tabela = Object.fromEntries(cod.map(([k, n]) => [n, k]));
  await percorrer(cod.map(([, n]) => arq(n)), (t, nome) => { for (const l of t.split('\n')) if (l) { const c = lerLinha(l.replace(/\r$/, '')); codigos[tabela[nome]][c[0]] = c[1]; } });
  await percorrer(f1, (t) => { for (const c of linhasDeIndaial(t)) estabelecimentos.push(c); achadas = estabelecimentos.length; });
  if (!estabelecimentos.length) throw new Error('Nenhuma empresa de Indaial apareceu nos arquivos da Receita. O formato deles pode ter mudado.');
  const raizes = new Set(estabelecimentos.map((c) => c[0]));
  await percorrer(f2, (t, nome) => { (nome[0] === 'E' ? empresas : nome.startsWith('Si') ? simples : socios).push(...linhasDasRaizes(t, raizes)); });
  postMessage({ tipo: 'pronto', base: montarBase({ mes: lista.mes, estabelecimentos, empresas, simples, socios, codigos }) });
}
onmessage = (e) => buscar(e.data).catch((err) => postMessage({ tipo: 'erro', erro: err.message || String(err) }));
