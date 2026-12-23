/* Emendas, convênios e repasses por programa que a União destina a Indaial, dos dados abertos do TransfereGov (sem chave), para a aba Transparência.
   O TransfereGov não aceita pedido de outra página, por isso passa por aqui. Só repassa, sem guardar nada, e só o que é de Indaial, com os campos que a tela usa
   (contas bancárias, e-mails, telefones e nomes de servidores ficam de fora):
   GET /transferegov/especiais        emendas que vão direto para a conta da Prefeitura ("emendas Pix")
   GET /transferegov/pagamento/<id>   o que já foi pago de uma delas
   GET /transferegov/saude            propostas do Fundo Municipal de Saúde, com a emenda e o que já foi pago
   GET /transferegov/convenios        convênios assinados e repasses por programa */
const BASE = 'https://api-publica.transferegov.gestao.gov.br/', CNPJ = '83102798000100', IBGE = '4207502';
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'private, max-age=3600' : 'no-store' } });
const dia = (d) => (d ? String(d).slice(0, 10) : null), num = (v) => Math.round(Number(v || 0) * 100) / 100, texto = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 160);
/* Todas as páginas de uma consulta (até 3 de 200). `campo` e `ids`: só as linhas ligadas a estes números. Um parâmetro que o site não conhece seria ignorado e viria o país inteiro: por isso as linhas são conferidas de novo. */
async function ler(caminho, filtro, campo, ids) {
  if (campo && !ids.length) return [];
  const l = [];
  for (let p = 1, paginas = 1; p <= Math.min(paginas, 3); p++) {
    const r = await fetch(`${BASE}${caminho}?${campo ? `${campo}=${ids.join(',')}` : filtro}&tamanho_da_pagina=200&pagina=${p}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (!r.ok) { await r.body?.cancel(); throw new Error('respondeu ' + r.status); }
    const d = await r.json(); l.push(...(d.data || Object.values(d).find(Array.isArray) || [])); paginas = d.total_pages || 1;
  }
  return campo ? l.filter((x) => ids.includes(x[campo])) : l;
}

async function especiais() {
  const b = (await ler('especiais/beneficiarios-especiais', 'cnpj_beneficiario=' + CNPJ)).find((x) => x.cnpj_beneficiario === CNPJ); if (!b) return [];
  return (await ler('especiais/planos-acao-especiais', 'id_beneficiario=' + b.id_beneficiario)).filter((x) => x.id_beneficiario === b.id_beneficiario).map((x) => ({ tipo: 'especial', id: x.id_plano_acao, ano: x.ano_plano_acao, autor: texto(x.nome_parlamentar_emenda_plano_acao), quem: 'Município',
    para: texto(x.nome_objeto) || texto(String(x.codigo_descricao_areas_politicas_publicas_plano_acao || '').split(' - ')[0].split(',')[0].replace(/\d+-/g, '').replace(/ \/ /g, ', ')), v: num(num(x.valor_custeio_plano_acao) + num(x.valor_investimento_plano_acao)), situacao: texto(x.situacao_plano_acao) }));
}
async function pagamento(id) {
  const l = [];
  // estas três consultas só aceitam um número por vez
  for (const e of (await ler('especiais/empenhos-especiais', 'id_plano_acao=' + id)).filter((x) => x.id_plano_acao === id).slice(0, 6)) for (const d of (await ler('especiais/documentos-habeis-especiais', 'id_empenho=' + e.id_empenho)).filter((x) => x.id_empenho === e.id_empenho).slice(0, 6)) {
    const o = (await ler('especiais/ordens-pagamentos-ordens-bancarias-especiais', 'id_dh=' + d.id_dh)).find((x) => x.id_dh === d.id_dh && x.data_emissao_ob); if (o) l.push({ em: dia(o.data_emissao_ob), v: num(d.valor_dh) });
  }
  return l;
}
async function saude() {
  const p = (await ler('parcerias/proposta', 'cd_ibge_recebedor=' + IBGE)).filter((x) => String(x.cd_ibge_recebedor) === IBGE), ids = p.map((x) => x.id_proposta);
  const [emendas, parcerias] = await Promise.all([ler('parcerias/distribuicao-recurso-proposta', '', 'id_proposta', ids), ler('parcerias/parceria', '', 'id_proposta', ids)]);
  const docs = await ler('parcerias/documento-habil', '', 'id_parceria', parcerias.map((x) => x.id_parceria)), ordens = await ler('parcerias/ordem-pagamento', '', 'id_documento_habil', docs.map((x) => x.id_documento_habil));
  return p.flatMap((x) => {
    const minhas = parcerias.filter((y) => y.id_proposta === x.id_proposta).map((y) => y.id_parceria), pagos = docs.filter((d) => minhas.includes(d.id_parceria)).flatMap((d) => { const o = ordens.find((y) => y.id_documento_habil === d.id_documento_habil && y.in_situacao_op === 'Paga'); return o ? [{ em: dia(o.dt_emissao_ordem_bancaria || o.dt_emissao_op), v: num(o.vl_ordem_pagamento), obs: String(d.tx_observacao || '') }] : []; });
    const base = { tipo: 'saude', ano: Number(String(x.dt_proposta).slice(0, 4)), quem: /fundo municipal/i.test(x.nm_ente_recebedor) ? 'Fundo Municipal de Saúde' : texto(x.nm_ente_recebedor), para: texto(x.ds_objeto), situacao: texto(x.situacao_proposta) }, es = emendas.filter((e) => e.id_proposta === x.id_proposta);
    if (!es.length) return [{ ...base, id: `${x.id_proposta}`, autor: '', v: num(x.vl_total_planejamento_gastos), pagos: pagos.map(({ em, v }) => ({ em, v })) }];
    // com duas emendas na mesma proposta, o número da emenda está escrito em cada pagamento: "2026.4209.0002" → "42090002"
    return es.map((e) => { const n = String(e.nr_emenda_proposta || '').split('.').slice(1).join(''); return { ...base, id: `${x.id_proposta}-${n}`, ano: Number(String(e.nr_emenda_proposta).slice(0, 4)) || base.ano, autor: texto(e.nm_parlamentar_proposta), v: num(e.valor_emenda), pagos: pagos.filter((d) => es.length === 1 || (n && d.obs.includes(n))).map(({ em, v }) => ({ em, v })) }; });
  });
}
async function convenios() {
  const [p, fundos] = await Promise.all([ler('discricionarias/propostas', `cod_munic_ibge=${IBGE}&sit_proposta_grupo=Aprovadas`), ler('fundoafundo/planos-acao', 'cnpj_ente_recebedor_plano_acao=' + CNPJ).catch(() => [])]);
  const daqui = new Map(p.filter((x) => String(x.cod_munic_ibge) === IBGE).map((x) => [x.id_proposta, x])), ids = [...daqui.keys()], [inst, emendas] = await Promise.all([ler('discricionarias/instrumento', '', 'id_proposta', ids), ler('discricionarias/emenda', '', 'id_proposta', ids)]);
  return [...inst.filter((x) => x.dia_assin_conv).map((x) => { const y = daqui.get(x.id_proposta); return { tipo: 'convenio', id: x.id_instrumento, ano: Number(x.dia_assin_conv.slice(0, 4)), autor: [...new Set(emendas.filter((e) => e.id_proposta === x.id_proposta).map((e) => texto(e.nome_parlamentar)))].join(' e '), orgao: texto(y.desc_orgao_sup), quem: /^munic[ií]pio de indaial/i.test(y.nm_proponente) ? 'Município' : texto(y.nm_proponente),
    para: texto(y.objeto_proposta), v: num(x.vl_repasse_conv), recebido: num(x.vl_desembolsado_conv), situacao: texto(x.sit_convenio), fim: dia(x.dia_fim_vigenc_conv) }; }),
  ...fundos.filter((x) => x.cnpj_ente_recebedor_plano_acao === CNPJ).map((x) => ({ tipo: 'programa', id: x.id_plano_acao, ano: Number(String(x.data_inicio_vigencia_plano_acao).slice(0, 4)), autor: '', orgao: texto(x.nome_orgao_repassador_plano_acao), quem: 'Município', para: texto(x.nome_fundo_repassador_plano_acao), v: num(x.valor_total_repasse_plano_acao), recebido: null, situacao: texto(x.situacao_plano_acao), fim: dia(x.data_fim_vigencia_plano_acao) }))];
}

export async function onRequestGet({ request, params }) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ erro: 'Só o Fiscaliza usa este endereço.' }, 403);
  const [parte, id, ...resto] = params.caminho || [], f = { especiais, saude, convenios }[parte];
  if (resto.length || !(f && id === undefined) && !(parte === 'pagamento' && /^\d{1,9}$/.test(id || ''))) return json({ erro: 'Endereço inválido.' }, 404);
  try { return json({ itens: f ? await f() : await pagamento(Number(id)) }); } catch (e) { return json({ erro: 'O TransfereGov não respondeu' + (/^respondeu/.test(e.message) ? ' direito.' : '.') }, 502); }
}
