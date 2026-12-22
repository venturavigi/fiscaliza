/* Repasse dos arquivos abertos do CNPJ (Receita Federal) para a aba Empresas. Roda no Cloudflare Pages (Functions, plano grátis), não no Supabase.
   O site da Receita não deixa outra página ler os arquivos direto no navegador (sem CORS); aqui eles só passam, sem guardar nada.
   Aceita só estes dois endereços, e o arquivo só em pedaços (Range):
   GET /receita/arquivos              mês mais novo completo e o tamanho de cada arquivo
   GET /receita/arquivos/AAAA-MM      o mesmo, de um mês escolhido (para continuar uma busca parada)
   GET /receita/AAAA-MM/Arquivo.zip   um pedaço do arquivo */
import { TODOS_ARQUIVOS } from '../../public/app/empresas-regras.js';

// Pasta pública "Dados Abertos CNPJ" da Receita. Se eles trocarem o endereço, é só este código que muda.
const PASTA = 'https://arquivos.receitafederal.gov.br/public.php/dav/files/YggdBLfdninEJX9/';
const MAXIMO = 16 * 1024 * 1024;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function listar(caminho) {
  const r = await fetch(PASTA + caminho, { method: 'PROPFIND', headers: { Depth: '1' } });
  if (r.status !== 207) throw new Error('resposta ' + r.status);
  return (await r.text()).split('<d:response>').slice(1).map((x) => ({
    nome: decodeURIComponent((/<d:href>([^<]*)/.exec(x) || [])[1] || '').replace(/\/$/, '').split('/').pop(), tamanho: Number((/<d:getcontentlength>(\d+)/.exec(x) || [])[1] || 0) }));
}

export async function onRequestGet({ request, params }) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ erro: 'Só o Fiscaliza usa este endereço.' }, 403);
  const [a, b, c] = params.caminho || [];
  if (a === 'arquivos' && !c && (!b || /^\d{4}-\d{2}$/.test(b))) {
    try {
      const meses = (await listar('')).map((x) => x.nome).filter((n) => /^\d{4}-\d{2}$/.test(n)).filter((n) => !b || n === b).sort().reverse().slice(0, 3);
      for (const mes of meses) { // o mês mais novo pode ainda estar sendo publicado: vale o primeiro completo
        const tem = Object.fromEntries((await listar(mes + '/')).map((x) => [x.nome, x.tamanho]));
        if (TODOS_ARQUIVOS.every((n) => tem[n] > 0)) return json({ mes, arquivos: Object.fromEntries(TODOS_ARQUIVOS.map((n) => [n, tem[n]])) });
      }
      if (b) return json({ erro: 'A Receita não oferece mais os dados desse mês. Comece uma busca nova.' }, 502);
      return json({ erro: 'A Receita ainda não publicou um mês completo, ou mudou os nomes dos arquivos.' }, 502);
    } catch (e) { return json({ erro: 'O site da Receita não respondeu (' + e.message + '). Tente de novo mais tarde.' }, 502); }
  }
  if (c || !/^\d{4}-\d{2}$/.test(a || '') || !TODOS_ARQUIVOS.includes(b)) return json({ erro: 'Endereço inválido.' }, 404);
  const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.get('range') || '');
  if (!range || range[2] - range[1] < 0 || range[2] - range[1] >= MAXIMO) return json({ erro: 'Peça o arquivo em pedaços.' }, 416);
  const r = await fetch(PASTA + a + '/' + b, { headers: { Range: range[0], 'Accept-Encoding': 'identity' }, cache: 'no-store' });
  if (r.status !== 206) { await r.body?.cancel(); return json({ erro: 'A Receita respondeu ' + r.status + '.' }, r.status === 404 ? 404 : 502); }
  const h = new Headers({ 'content-type': 'application/octet-stream', 'cache-control': 'no-store, no-transform' });
  for (const k of ['content-range', 'content-length']) if (r.headers.get(k)) h.set(k, r.headers.get(k));
  return new Response(r.body, { status: 206, headers: h });
}
