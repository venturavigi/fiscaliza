/* Depósitos do Fundo Nacional de Saúde (Ministério da Saúde) na conta do Fundo Municipal de Saúde de Indaial, da consulta pública consultafns.saude.gov.br, para a aba Transparência.
   O site não aceita pedido de outra página, por isso passa por aqui. Só repassa, sem guardar nada, e sem banco, agência e conta:
   GET /fns/<ano>   todos os depósitos do ano
   É a consulta que a própria página do Ministério usa ("Consulta detalhada", pagamentos), sem manual oficial: se ela mudar, conferir em app/pages/detalhada/services/detalhadaService.js daquele site. */
const BASE = 'https://consultafns.saude.gov.br/recursos/consulta-detalhada/detalhe-pagamento', FUNDO = '11355483000163', IBGE = '420750', LIMITE = 1000, PRIMEIRO = 2019;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'private, max-age=3600' : 'no-store' } });
const texto = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 240), num = (v) => Math.round(Number(v || 0) * 100) / 100, dia = (d) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

async function depositos(ano) {
  const u = `${BASE}?ano=${ano}&cpfCnpjUg=${FUNDO}&estado=SC&municipio=${IBGE}&tipoConsulta=2&count=${LIMITE}&page=1`;
  for (let vez = 1; ; vez++) try { // o site recusa a conexão de vez em quando: tenta até 3 vezes
    const r = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) { await r.body?.cancel(); throw new Error('respondeu ' + r.status); }
    const d = (await r.json())?.resultado; if (!Array.isArray(d?.dados)) throw new Error('respondeu outra coisa');
    // filtro ignorado traria o país inteiro: melhor não mostrar nada
    if (d.total > d.dados.length || d.dados.some((x) => x.uf !== 'SC' || x.id?.esferaAdministrativa !== 'MUNICIPAL' || String(x.anoPagamento) !== String(ano))) throw new Error('respondeu outra coisa');
    return d.dados.map((x) => ({ em: dia(x.dataCriacaoSiafi), v: num(x.valorTotal), desconto: num(x.valorDescontoTotal), bloco: texto(x.nomeBloco), area: texto(x.nomeComponente), programa: texto(x.id.programaFundo?.descricao), parcela: texto(x.competencia), ordem: texto(x.numeroDocumentoSiafi), portaria: texto(x.nuPortaria), processo: texto(x.id.processoFormatado), cancelado: texto(x.motivoRejeicao) }));
  } catch (e) { if (vez === 3) throw e; }
}

export async function onRequestGet({ request, params }) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ erro: 'Só o Fiscaliza usa este endereço.' }, 403);
  const [ano, ...resto] = params.caminho || [];
  if (resto.length || !/^20\d\d$/.test(ano || '') || Number(ano) < PRIMEIRO || Number(ano) > new Date().getUTCFullYear()) return json({ erro: 'Endereço inválido.' }, 404);
  try { return json({ itens: await depositos(ano) }); } catch (e) { return json({ erro: 'O site do Fundo Nacional de Saúde não respondeu' + (/^respondeu/.test(e.message) ? ' direito.' : '.') }, 502); }
}
