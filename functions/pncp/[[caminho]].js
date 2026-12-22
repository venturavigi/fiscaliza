/* Repasse das consultas abertas do PNCP (Portal Nacional de Contratações Públicas) para a aba Transparência, para quando o navegador não puder pedir direto.
   Só repassa, sem guardar nada, e só duas consultas, sempre de Indaial:
   GET /pncp/contratos?…                contratos de um órgão
   GET /pncp/contratacoes/proposta?…    licitações com proposta aberta */
const BASE = 'https://pncp.gov.br/api/consulta/v1/';
const ACEITOS = { contratos: ['dataInicial', 'dataFinal', 'cnpjOrgao', 'pagina', 'tamanhoPagina'], 'contratacoes/proposta': ['dataFinal', 'codigoModalidadeContratacao', 'uf', 'codigoMunicipioIbge', 'pagina', 'tamanhoPagina'] };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequestGet({ request, params }) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ erro: 'Só o Fiscaliza usa este endereço.' }, 403);
  const caminho = (params.caminho || []).join('/'), campos = ACEITOS[caminho], pedido = new URL(request.url).searchParams;
  if (!campos) return json({ erro: 'Endereço inválido.' }, 404);
  const p = new URLSearchParams(); for (const c of campos) { const v = pedido.get(c); if (v) { if (!/^[0-9A-Z]{1,14}$/.test(v)) return json({ erro: 'Pedido inválido.' }, 400); p.set(c, v); } }
  if (caminho === 'contratos' ? p.get('cnpjOrgao') !== '83102798000100' : p.get('codigoMunicipioIbge') !== '4207502') return json({ erro: 'Só há consultas de Indaial.' }, 400);
  try {
    const r = await fetch(BASE + caminho + '?' + p, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (r.status === 204) return json({ data: [], totalPaginas: 0 });
    if (!r.ok) { await r.body?.cancel(); return json({ erro: 'O PNCP respondeu ' + r.status + '.' }, 502); }
    return new Response(r.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, max-age=3600' } });
  } catch { return json({ erro: 'O PNCP não respondeu.' }, 502); }
}
