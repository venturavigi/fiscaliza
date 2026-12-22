/* Contratos e licitações, sem tela. Duas fontes públicas, nenhuma precisa de arquivo:
   - Diário Oficial dos Municípios, que a coleta do app já guarda (extratos de contratos, atas de registro de preços e avisos de licitação);
   - PNCP, o portal nacional de contratações (contratos com valor e vigência, licitações com prazo). */
import { nomeIgual } from './transparencia-regras.js?v=1';
const limpo = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const iso = (s) => { const m = String(s ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
/* O texto do extrato é sempre "RÓTULO: valor"; o valor vai até o próximo rótulo. */
const EMPRESA = 'CONTRATAD[AO]S?|CONVENIAD[AO]S?|FORNECEDOR(?:A|ES)?(?: REGISTRAD[OA]S?)?', QUEM = 'CONTRATANTE|CONVENENTE';
const ROTULOS = `${QUEM}|${EMPRESA}|CNPJ|CPF|OBJETO(?: D[AO][^:]{0,60})?|VALOR[^:\\n]{0,40}|VIG[ÊE]NCIA[^:\\n]{0,30}|PRAZO[^:\\n]{0,30}|DATA D[AE] ASSINATURA`;
const campo = (texto, nome) => { const m = texto.match(new RegExp(`(?:^|\\s)(?:${nome})\\s*:\\s*([\\s\\S]*?)(?=\\s(?:${ROTULOS})\\s*:|\\s[0-9A-F]{32,}|$)`, 'i')); return m ? limpo(m[1]).replace(/^[.:\s]+/, '') : ''; };

/* Uma publicação → { tipo, numero, secretaria, empresa, cnpj, objeto, assinado, … }. */
export function lerPublicacao(p) {
  const titulo = limpo(p.titulo), t = String(p.inicio || ''), tudo = (titulo + ' ' + t).toUpperCase(), licitacao = p.categoria === 'Licitações';
  const tipo = licitacao ? (/HOMOLOGA|^TH\b/i.test(titulo) ? 'Homologação' : /PRORROGA/i.test(titulo) ? 'Prorrogação' : /ALTERA|RETIFICA|ERRATA/i.test(titulo) ? 'Alteração' : /SUSPEN|REVOGA|ANULA|FRACASS|DESERT/i.test(titulo) ? 'Suspensa ou encerrada' : 'Licitação')
    : /RESCIS/i.test(titulo) ? 'Rescisão' : /ADITIVO|APOSTILA/i.test(titulo) ? 'Aditivo' : /ATA DE REGISTRO/i.test(titulo) || /^ata/i.test(p.categoria) ? 'Registro de preços' : p.categoria === 'Convênios' ? 'Convênio' : 'Contrato';
  const numero = (titulo.match(/N[º°.]?\s*(\d+\/\d{4})(?!.*N[º°.]?\s*\d+\/\d{4})/i) || titulo.match(/(\d+\/\d{4})/) || [])[1] || '';
  const doc = t.match(/CNPJ[^\d]{0,12}(\d{2})\.?(\d{3})\.?(\d{3})[/.](\d{4})-?(\d{2})(?!\d)/i), valor = t.match(/VALOR[^\d]{0,60}?R\$\s*(?:R\$\s*)*([\d.]+,\d{2})/i), quem = campo(t, QUEM).replace(/^MUNIC[ÍI]PIO DE INDAIAL\s*[–—-]*\s*/i, '').replace(/\.$/, ''), secretarias = quem.split(/\s+[–—-]\s+/).filter((x) => /[a-zà-ú]/i.test(x)).map((x) => x.replace(/ DE INDAIAL$/i, ''));
  return { id: p.id, data: p.data, titulo, categoria: p.categoria, original: p.original_url || p.pdf_url || '', tipo, numero, licitacao,
    secretaria: secretarias.length > 1 ? 'Várias secretarias' : nomeSecretaria(secretarias[0] || (/FUNDO MUNICIPAL DE SA[ÚU]DE/.test(tudo) || /- SA[ÚU]DE$/i.test(titulo) ? 'SAÚDE' : '')), saude: /FUNDO MUNICIPAL DE SA[ÚU]DE|SECRETARIA (MUNICIPAL )?DE SA[ÚU]DE|M[ÉE]DICO-?\s?HOSPITALAR|MEDICAMENTO|SA[ÚU]DE P[ÚU]BLICA/.test(tudo) || /- SA[ÚU]DE$/i.test(titulo),
    valor: valor ? Number(valor[1].replace(/\./g, '').replace(',', '.')) : null,
    empresa: licitacao ? '' : campo(t, EMPRESA), cnpj: !licitacao && doc ? doc.slice(1).join('') : null,
    objeto: campo(t, 'OBJETO(?: D[AO][^:]{0,60})?').slice(0, 500), assinado: iso((t.match(/ASSINATURA\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i) || [])[1]) };
}
function nomeSecretaria(s) {
  const x = s.replace(/^SECRETARIA (MUNICIPAL )?D[EAO]S? /i, '').replace(/^FUNDO MUNICIPAL D[EAO] /i, '').replace(/\.$/, '').trim(); if (!x) return '';
  return x.toLowerCase().split(' ').map((w, i) => (i && w.length < 4 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
/* A homologação e a prorrogação quase nunca repetem o objeto: vem do edital do mesmo processo. A Saúde numera os processos dela à parte. */
export function lerPublicacoes(l) {
  const r = l.map(lerPublicacao), de = (x) => (x.licitacao && x.numero && /PROCESSO/i.test(x.titulo) ? (/- SA[ÚU]DE$/i.test(x.titulo) ? 's' : 'm') + x.numero : ''), objetos = new Map();
  for (const x of r) if (de(x) && x.objeto) objetos.set(de(x), x.objeto);
  return r.map((x) => (x.objeto || !objetos.has(de(x)) ? x : { ...x, objeto: objetos.get(de(x)) }));
}
/* Quem mais aparece em contratos e atas. A mesma publicação corrigida (errata) conta uma vez. */
export function porEmpresa(l) {
  const vistos = new Set(), g = new Map();
  for (const x of l) {
    if (!x.empresa || x.tipo === 'Rescisão') continue;
    const k = x.cnpj || nomeIgual(x.empresa), u = [k, x.tipo, x.numero].join('|'); if (x.numero && vistos.has(u)) continue; vistos.add(u);
    const e = g.get(k) || { chave: k, cnpj: x.cnpj, nome: x.empresa, n: 0 }; e.n++; g.set(k, e);
  }
  return [...g.values()].sort((a, b) => b.n - a.n || (a.nome < b.nome ? -1 : 1));
}
export const contar = (l, de) => { const o = {}; for (const x of l) { const k = de(x); if (k) o[k] = (o[k] || 0) + 1; } return Object.entries(o).map(([nome, v]) => ({ nome, v })).sort((a, b) => b.v - a.v); };

/* ---------- PNCP ---------- */
export const CNPJ_PREFEITURA = '83102798000100';
export const MODALIDADES = { 1: 'Leilão eletrônico', 4: 'Concorrência eletrônica', 5: 'Concorrência presencial', 6: 'Pregão eletrônico', 7: 'Pregão presencial', 8: 'Dispensa', 9: 'Inexigibilidade', 12: 'Credenciamento' };
const semTraco = (d) => d.replace(/-/g, '');
/* Os pedidos: contratos publicados em cada um dos últimos 4 anos (o PNCP aceita até 365 dias por vez) e as licitações com proposta aberta. */
export function pedidosContratos(hoje, cnpj = CNPJ_PREFEITURA) {
  const ano = Number(hoje.slice(0, 4)); return [0, 1, 2, 3].map((k) => `contratos?dataInicial=${ano - k}0101&dataFinal=${k ? `${ano - k}1231` : semTraco(hoje)}&cnpjOrgao=${cnpj}&tamanhoPagina=500`);
}
export const pedidosLicitacoes = (hoje) => { const f = new Date(Date.parse(hoje) + 180 * 864e5).toISOString().slice(0, 10); return [6, 4, 8, 12].map((m) => `contratacoes/proposta?dataFinal=${semTraco(f)}&codigoModalidadeContratacao=${m}&uf=SC&codigoMunicipioIbge=4207502&tamanhoPagina=50`); };
const partes = (controle) => (String(controle || '').match(/^(\d{14})-\d-0*(\d+)\/(\d{4})$/) || []).slice(1);
export function lerContrato(c) {
  const [cnpj, seq, ano] = partes(c.numeroControlePNCP), pessoa = c.tipoPessoa === 'PF' || String(c.niFornecedor || '').replace(/\D/g, '').length === 11;
  return { id: c.numeroControlePNCP, numero: c.numeroContratoEmpenho || '', empresa: limpo(c.nomeRazaoSocialFornecedor), cnpj: pessoa ? null : String(c.niFornecedor || '') || null, objeto: limpo(c.objetoContrato), valor: Number(c.valorGlobal ?? c.valorInicial ?? 0), inicio: c.dataVigenciaInicio?.slice(0, 10) || null, fim: c.dataVigenciaFim?.slice(0, 10) || null,
    unidade: limpo(c.unidadeOrgao?.nomeUnidade), publicado: c.dataPublicacaoPncp?.slice(0, 10) || null, link: cnpj ? `https://pncp.gov.br/app/contratos/${cnpj}/${ano}/${seq}` : 'https://pncp.gov.br/app/contratos' };
}
export function lerLicitacao(c) {
  const [cnpj, seq, ano] = partes(c.numeroControlePNCP);
  return { id: c.numeroControlePNCP, numero: c.numeroCompra || '', modalidade: c.modalidadeNome || '', objeto: limpo(c.objetoCompra), valor: Number(c.valorTotalEstimado || 0), encerra: c.dataEncerramentoProposta?.slice(0, 16) || null, orgao: limpo(c.unidadeOrgao?.nomeUnidade || c.orgaoEntidade?.razaoSocial), link: cnpj ? `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}` : 'https://pncp.gov.br/app/editais' };
}
/* Contratos em vigor pela data de fim, em faixas de quantos dias faltam. */
export function vencendo(l, hoje) {
  const falta = (d) => Math.round((Date.parse(d) - Date.parse(hoje)) / 864e5), vigentes = l.filter((x) => x.fim && x.fim >= hoje).map((x) => ({ ...x, falta: falta(x.fim) })).sort((a, b) => a.falta - b.falta);
  return { vigentes, faixas: [[30, 'Em até 30 dias'], [60, 'De 31 a 60 dias'], [90, 'De 61 a 90 dias'], [Infinity, 'Mais de 90 dias']].map(([ate, nome], i, t) => { const m = vigentes.filter((x) => x.falta <= ate && x.falta > (i ? t[i - 1][0] : -1)); return { nome, n: m.length, v: m.reduce((s, x) => s + x.valor, 0) }; }) };
}
