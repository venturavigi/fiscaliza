/* Aba Transparência: seguir qualquer linha até a origem. Cada linha da janela "De onde vem" abre a ficha dela, com tudo o que a fonte traz e o que o app consegue ligar:
   o contrato (publicação no Diário, aditivos, licitação e empenhos), o empenho (pagamentos, contas em aberto, licitação e contrato), a receita (cada dia em que entrou)
   e a publicação do Diário Oficial, lida dentro do app. O que não dá para ligar aparece escrito, nunca adivinhado. */
import { html, useState, useEffect, S, q, dataBR } from './base.js?v=b4540978';
import { reais, nomeIgual, chaveTitulo, empenhoBase } from './transparencia-regras.js?v=1bb4eb46';
import { colunaDe } from './anos-regras.js?v=75ad046a';
import { consertar, mesmoNome, numero, modoDe, orgaoDe } from './conferencia-regras.js?v=d1e4545e';
import { orgaoBonito } from './visao-regras.js?v=c72371fd';
import { fonteLista, mostrar, cnpjBR } from './transparencia-pecas.js?v=e0c6429f';
import { contratosDoDiario, publicacoesDoDiario } from './transparencia-contratos.js?v=2cb476f9';
import { contratosDoPortal, todosCaminhos, dom, doPortal, passosDa } from './transparencia-conferencia.js?v=4a1d536f';
import { useTexto } from './diario.js?v=be43b6a2';

/* ---------- a publicação do Diário, dentro do app ---------- */
export const ehDom = (u) => /^https?:\/\/(www\.)?diariomunicipal\.sc\.gov\.br\/(.*[?&]id=\d+|arquivosbd\/|atos\/\d+)/.test(String(u || ''));
export const COLUNAS_DIARIO = [{ t: 'Data', tipo: 'data' }, { t: 'Publicação', tipo: 'texto' }, { t: 'Tipo', tipo: 'texto' }];
export const listaDoDiario = async (frase) => (await q(S.sb.rpc('listar_dom', { q: frase, limite: 200, tudo: true }))) || [];
const CAMPOS_DOM = 'id,titulo,categoria,data,entidade,original_url,pdf_url';
async function achar(u) {
  const por = async (campo, v) => (await q(S.sb.from('dom_publicacoes').select(CAMPOS_DOM).eq(campo, v).limit(1)))?.[0], id = u.match(/[?&]id=(\d+)|\/atos\/(\d+)$/);
  return (id && !/pesquisa/.test(u) && await por('id', Number(id[1] || id[2]))) || await por('original_url', u) || await por('pdf_url', u) || null;
}
export function Publicacao({ url }) {
  const [p, setP] = useState(null), [erro, setErro] = useState(false);
  useEffect(() => { let vivo = true; achar(url).then((x) => vivo && (x ? setP(x) : setErro(true)), () => vivo && setErro(true)); return () => { vivo = false; }; }, [url]);
  return html`<section class="vs-tr-fonte"><h4>O que foi publicado</h4>
    ${p ? html`<p class="note">${p.titulo}. Diário Oficial dos Municípios, ${dataBR(p.data)}.</p>` : ''}<p class="vs-linha"><a class="vs-btn" data-original href=${url} target="_blank" rel="noopener noreferrer">Abrir o arquivo original</a></p>
    ${p ? html`<${Texto} id=${p.id} />` : html`<p class="vs-vazio">${erro ? 'O app não tem o texto desta publicação. Abra o arquivo original.' : 'Buscando a publicação…'}</p>`}</section>`;
}
function Texto({ id }) {
  const { texto, resumo, erro, carregando } = useTexto('dom_publicacoes', 'dom_texto', id);
  if (carregando && !resumo) return html`<p class="vs-vazio">Lendo o texto…</p>`;
  return html`${erro ? html`<p class="note">Não consegui ler o texto inteiro agora${resumo ? ': abaixo está só o começo' : ''}.</p>` : ''}${texto || resumo ? html`<div class="vs-doe-texto vs-tr-texto">${texto || resumo}</div>` : ''}`;
}

/* ---------- o contrato ---------- */
/* Procura o contrato em todas as fontes. O mesmo número com outra empresa não é o mesmo contrato. */
function fichaContrato(x) {
  const k = numero(x.numero), nome = consertar(x.empresa), ata = /registro de pre/i.test(`${x.tipo} ${x.titulo}`), ano = k ? Number('20' + k.split('/')[1]) : null;
  const ele = (y) => !y.licitacao && k && numero(y.numero) === k && (y.empresa ? mesmoNome(y.empresa, x.empresa) : y.id === x.id) && /registro de pre/i.test(`${y.tipo} ${y.titulo}`) === ata;
  const campos = (l) => { const de = (c) => l.map((y) => y[c]).find((v) => v != null && v !== ''), objeto = l.map((y) => y.objeto || '').sort((a, b) => b.length - a.length)[0], p = l.find((y) => y.portal), d = l.find((y) => !y.portal && y.tipo !== 'Aditivo');
    return [['Número', x.numero], ['Empresa', nome], ['CNPJ', cnpjBR(de('cnpj'))], ['Secretaria', de('secretaria')], ['O que é', consertar(objeto) || x.titulo], ['Valor', de('valor') ? reais(de('valor')) : 'O extrato do Diário não traz o valor'], ['Assinado em', dataBR(de('assinado'))], ['Publicado em', d && !d.semData ? dataBR(d.data) : ''], ['Começa em', p && !p.semData ? dataBR(p.data) : ''], ['Termina em', dataBR(de('fim'))]]; };
  return { titulo: `${x.tipo === 'Aditivo' ? 'Aditivo do contrato' : x.tipo} ${x.numero}`, campos: campos([x]), empresa: nome ? { nome, cnpj: x.cnpj || null, chave: x.cnpj || nomeIgual(nome) } : null,
    montar: async () => {
      const [diario, portal, cam] = await Promise.all([publicacoesDoDiario(), contratosDoPortal().then((y) => y.l), todosCaminhos().catch(() => null)]), d = diario.filter((y) => ele(y) || (!x.portal && y.id === x.id)), p = portal.filter(ele), juntos = [x, ...p.filter((y) => !y.adit), ...d, ...p];
      // A licitação: pelo próprio contrato, ligado em "Caminho do dinheiro".
      let c = null, e = null, lig = null; for (const y of cam?.l || []) { for (const z of y.empresas) { const t = z.contratos.find((w) => p.some((v) => v.id === w.id)); if (t && (!c?.licitacao || (y.licitacao && t.ligacao === 'certa'))) { c = y; e = z; lig = t.ligacao; } } }
      const [num, a] = k.split('/'), cita = `contrato\\D{0,30}0*${num}\\s*/\\s*(20)?${a}(\\D|$)`, credor = { r: /^credor/, nome: [...new Set([nomeIgual(nome), ...(e ? e.credores.map(nomeIgual) : [])])] };
      return { campos: [...campos(juntos), c?.titulo && !c.semLicitacao ? ['Licitação', `${c.titulo}${lig === 'certa' ? '' : ' (possível: ligada pela empresa, pela data e pelo assunto)'}`] : null], publicacao: (d.find((y) => y.id === x.id) || d.find((y) => y.tipo === x.tipo) || d[0])?.original || null,
        fontes: [d.length > 1 && dom(d), p.length ? doPortal(p) : { nome: 'Contratos e aditivos do portal', colunas: [], linhas: [], semNada: 'Este contrato ainda não está na planilha do portal que o app tem.' }, !d.length && { nome: 'Diário Oficial dos Municípios', colunas: [], linhas: [], semNada: 'O app não achou a publicação deste contrato.' }, c && passosDa(c),
          ...(k ? [ano, ano + 1].filter((y) => y <= new Date().getFullYear()).map((y, i) => ({ nome: 'Empenhos que citam este contrato', consulta: 'empenho-emitido', ano: y, somar: /empenhado/, some: i > 0, filtros: [credor, { r: /^historico|objeto/, contem: cita }], semNada: 'Nenhum empenho cita o número deste contrato. Sem essa citação, não dá para dizer com certeza quais pagamentos são dele.' })) : []),
          ...(c?.num ? cam.anos.map((y) => ({ nome: 'Empenhos da mesma licitação para esta empresa (podem ser de outros contratos dela)', consulta: 'empenho-emitido', ano: y, somar: /empenhado/, some: true, filtros: [credor, { r: /^licitacao n/, v: [String(c.num.split('/')[0])] }, { r: /^licitacao ano/, v: ['20' + c.num.split('/')[1]] }] })) : [])] };
    } };
}

/* ---------- o empenho e os pagamentos dele ---------- */
const FILA = [['Credor', 'credor'], ['O que é', 'descricao'], ['Empenho', 'empenho'], ['Liquidação', 'liquidacao'], ['Liquidado em', 'liquidado_em', 'data'], ['Vencimento', 'vence_em', 'data'], ['Pago em', 'pago_em', 'data'], ['Pago', 'pago', 'dinheiro'], ['A receber', 'a_pagar', 'dinheiro'], ['De onde vem o dinheiro', 'vinculo'], ['Categoria', 'categoria'], ['Entidade', 'entidade']];
const daFila = (y, [t, k, tipo]) => { const v = k === 'credor' ? consertar(y[k]) : k === 'entidade' ? orgaoBonito(y[k]) : tipo === 'dinheiro' && y[k] != null ? Number(y[k]) : y[k]; return [t, (tipo === 'dinheiro' && !v) || v == null || v === '' ? '' : mostrar(v, tipo)]; };
const pagamentosDo = async (num, entidade, menos) => { const l = ((await q(S.sb.rpc('transp_fila_empenho', { p_empenho: num, p_entidade: entidade || null }))) || []).filter((y) => !menos || y.liquidacao !== menos.liquidacao || y.empenho !== menos.empenho); return fonteLista('Pagamentos deste empenho na fila de fornecedores', FILA.map(([t, , tipo]) => ({ t, tipo: tipo || 'texto' })), l.map((y) => FILA.map(([, k, tipo]) => (tipo === 'dinheiro' ? Number(y[k]) || null : y[k]))), { cada: (i) => ({ fila: l[i] }), soma: null, some: !!menos, nota: 'Contas pagas e a pagar. Portal da Transparência de Indaial.', semNada: 'Nenhum pagamento na fila de fornecedores. Salários, impostos, bancos e repasses não passam por ela.' }); };
const empenhoNa = (consulta, ano, num, entidade, mais) => ({ consulta, ano, filtros: [{ r: /^empenho$/, empenho: num }, ...(entidade ? [{ r: /^entidade/, v: [entidade] }] : [])], ...mais });
/* A licitação e o contrato de onde o empenho saiu. O histórico cita o contrato em cerca de metade dos casos. */
async function vemDe({ entidade, credor, historico, lic, licAno, modalidade }) {
  const n = lic && Number(lic) ? `${Number(lic)}/${String(licAno || '').slice(-2)}` : '', modo = modoDe(modalidade), org = orgaoDe(entidade), cita = numero((String(historico || '').match(/contrato\D{0,30}(\d{1,5}\s*\/\s*\d{2,4})/i) || [])[1]);
  const [cam, contratos] = await Promise.all([n && modo ? todosCaminhos().catch(() => null) : null, cita ? contratosDoDiario().catch(() => []) : []]), iguais = (cam?.l || []).filter((c) => c.licitacao && c.num === n && c.modo === modo), c = iguais.find((x) => x.org === org) || iguais.find((x) => !x.org && x.licitacao.venc.some((v) => mesmoNome(v.n, credor)));
  const l = contratos.filter((x) => !x.licitacao && numero(x.numero) === cita && mesmoNome(x.empresa, credor));
  return [l.length && { ...dom(l), nome: 'O contrato citado no empenho', nota: 'Do Diário Oficial e do portal. Clique para abrir a ficha do contrato.' }, c && passosDa(c)];
}
export function fichaFila(y) {
  const num = empenhoBase(y.empenho), ano = Number(num.split('/')[1]) || null, nome = consertar(y.credor);
  return { titulo: y.pago_em ? 'Pagamento' : Number(y.a_pagar) > 0 ? 'Conta em aberto' : 'Conta', valor: reais(Number(y.pago_em ? y.pago : y.a_pagar) || Number(y.pago) || 0), campos: FILA.map((c) => daFila(y, c)), empresa: nome ? { nome, cnpj: y.cnpj || null, chave: y.chave || y.cnpj || nomeIgual(nome) } : null,
    montar: async () => ({ fontes: num ? [empenhoNa('empenho-emitido', ano, num, y.entidade, { nome: 'O empenho desta conta', semNada: `O empenho ${num} não está nas planilhas que o app tem.` }), empenhoNa('restos-a-pagar', null, num, y.entidade, { some: true }), await pagamentosDo(num, y.entidade, y)] : [] }) };
}

/* ---------- a receita ---------- */
/* x: { ano, entidade, desc, vinculo, previsto, v }. Só impostos e taxas têm o dia no portal. */
function fichaReceita(x) {
  return { titulo: x.desc, valor: reais(x.v), campos: [['Ano', String(x.ano)], ['Órgão', orgaoBonito(x.entidade)], ['Destino (vínculo)', x.vinculo], ['Previsto no ano', reais(x.previsto)], ['Entrou', reais(x.v)]],
    fontes: [{ nome: 'Cada dia em que entrou', consulta: 'tributos-arrecadados', ano: x.ano, somar: /valor arrecadado/, filtros: [{ r: /^descricao da conta/, v: [x.desc] }, { r: /^entidade/, v: [x.entidade] }, ...(x.vinculo ? [{ r: /^descricao do vinculo/, v: [x.vinculo] }] : [])], semNada: 'O portal só publica o dia de cada entrada para impostos e taxas. Desta receita ele dá apenas o total do ano.' }] };
}

/* ---------- qualquer linha ---------- */
const TITULOS = { 'empenho-emitido': 'Empenho', 'restos-a-pagar': 'Empenho', compras: 'Compra', obras: 'Obra', 'emenda-parlamentar': 'Emenda', 'convenios-de-receita-estadouniao-e-emendas': 'Convênio' };
function fichaDaLinha({ f, l, link }) {
  const i = (r) => colunaDe(f.colunas, r), v = (r) => { const k = i(r); return k < 0 ? null : l[k]; }, campos = f.colunas.map((c, k) => (/^https:\/\//.test(l[k] || '') ? [c.t, 'Abrir o documento', l[k]] : [c.t, mostrar(l[k], c.tipo)]));
  if (f.fila || (i(/^liquidado em/) >= 0 && i(/^vencimento/) >= 0)) return fichaFila(Object.fromEntries([...FILA.map(([t, k]) => [k, v(new RegExp('^' + chaveTitulo(t) + '$'))])]));
  const entidade = v(/^entidade|^unidade gestora/), credor = v(/^credor|^fornecedor|^nome empresa|^empresa$|^quem recebeu|^contratad|beneficiad/), num = empenhoBase(v(/^empenho$/)), nomes = String(credor || '').split(/\s*;\s*/)[0], nome = nomes && !/pessoa f[ií]sica/i.test(nomes) ? consertar(nomes) : '', empresa = nome ? { nome, cnpj: null, chave: nomeIgual(nome) } : null, dinheiro = f.colunas.findIndex((c, k) => c.tipo === 'dinheiro' && Number(l[k]));
  const base = { titulo: '', campos, empresa, publicacao: ehDom(link) ? link : null };
  if (link && !base.publicacao) campos.push(['Endereço', 'Abrir a publicação', link]);
  if (num) { const ano = Number(num.split('/')[1]), emp = f.slug === 'empenho-emitido';
    return { ...base, titulo: `Empenho ${num}`, valor: dinheiro >= 0 ? `${f.colunas[dinheiro].t.replace(/^Valor - /, '')}: ${reais(l[dinheiro])}` : '',
      montar: async () => ({ fontes: [await pagamentosDo(num, entidade), !emp && empenhoNa('empenho-emitido', ano, num, entidade, { nome: 'O empenho original', semNada: `O app não tem a planilha de empenhos de ${ano}.` }), f.slug !== 'restos-a-pagar' && empenhoNa('restos-a-pagar', null, num, entidade, { some: true }), ...(emp ? await vemDe({ entidade, credor, historico: v(/^historico|objeto/), lic: v(/^licitacao n/), licAno: v(/^licitacao ano/), modalidade: v(/^licitacao modalidade/) }) : [])] }) }; }
  if (f.slug === 'receitas-orcamentarias') return { ...fichaReceita({ ano: f.ano, entidade, desc: v(/^descricao da conta/), vinculo: v(/^descricao do vinculo/), previsto: Number(v(/^orcado/)) || 0, v: Number(v(/^valor no periodo/)) || 0 }), campos };
  if (f.slug === 'relacao-de-funcionarios') return { ...base, empresa: null, titulo: v(/^nome/) || 'Servidor', fontes: [v(/^nome/) && { diario: v(/^nome/) }] };
  const n = l[i(/^numero ano|^emenda numero|^numero$/)], titulo = TITULOS[f.slug] && n ? `${TITULOS[f.slug]} ${n}` : v(/^publicacao|^documento|^receita|^descricao da conta/) || nome || f.nome;
  return { ...base, titulo, fontes: nome && f.slug !== 'pagamentos' ? [{ consulta: 'empenho-emitido', ano: f.ano, nome: 'Empenhos desta empresa', somar: /empenhado/, some: true, filtros: [{ r: /^credor/, nome: [nomeIgual(nome)] }] }] : null };
}
export function resolver(o) { const f = o.contrato ? fichaContrato(o.contrato) : o.fila ? fichaFila(o.fila) : o.receita ? fichaReceita(o.receita) : o.linha ? fichaDaLinha(o.linha) : null; return f ? { ...f, quadro: o.quadro } : o; }
