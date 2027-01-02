/* Aba Ruas (só Administrador): ruas, endereços, bairros e rodovias de Indaial guardados no banco (fonte: OpenStreetMap).
   São usados nas sugestões dos campos de endereço. A busca no OpenStreetMap e nos CEPs (ViaCEP) roda neste navegador, só no botão daqui. */
import { html, useState, S, ehAdministrador, q, useLeitura, adiantarLeitura, carregarRuas, semAcento, toast, quandoBR, qtd } from './base.js?v=4dce7c72';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { Ficha, linhaQueAbre } from './ficha.js?v=14d50c83';
import { buscarIndaial, gravarIndaial } from './osm.js?v=acfbf75e';
import { buscarCeps } from './ceps.js?v=769cade2';

/* Busca tudo de Indaial no OpenStreetMap, guarda no banco e depois procura no ViaCEP os CEPs das ruas que ainda não têm. */
export async function atualizarRuas(aviso = () => {}, sinal) {
  const r = await buscarIndaial(aviso);
  if (!r.ruas.length) throw new Error('O OpenStreetMap não devolveu nenhuma rua de Indaial.');
  const total = await gravarIndaial(S.sb, r, aviso);
  let ceps = null;
  try { ceps = await buscarCeps(S.sb, aviso, sinal); } catch (e) { ceps = { erro: e.message || String(e) }; }
  await carregarRuas(true).catch(() => {});
  dispatchEvent(new Event('vs-mudou'));
  return { ...total, fonte: r.fonte, ceps };
}
const textoCeps = (c) => (!c ? '' : c.erro ? ` CEPs: não deu certo (${c.erro}).`
  : !c.procuradas ? ' Todas as ruas já tinham CEP.'
  : ` CEPs: ${c.ganharam} de ${c.procuradas} ruas sem CEP ganharam${c.falhas ? ` (${c.falhas} sem resposta do ViaCEP, tente de novo depois)` : ''}.`);

async function tudo(tabela, colunas, ordem) {
  const out = [];
  for (let i = 0; i < 60; i++) {
    const d = await q(S.sb.from(tabela).select(colunas).order(ordem).range(i * 1000, i * 1000 + 999));
    out.push(...(d || [])); if (!d || d.length < 1000) break;
  }
  return out;
}
const km = (m) => (m == null ? '—' : m >= 1000 ? (m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' km' : m + ' m');
const osm = (id) => (id ? 'https://www.openstreetmap.org/' + ({ n: 'node', w: 'way', r: 'relation' }[id[0]] || 'way') + '/' + id.slice(1) : null);
const ponto = (lat, lon) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=19/${lat}/${lon}`;
const Mapa = ({ href }) => (href ? html`<a href=${href} target="_blank" rel="noopener noreferrer">ver</a>` : '—');

const ABAS = [['ruas', 'Ruas'], ['numeros', 'Endereços'], ['bairros', 'Bairros'], ['rodovias', 'Rodovias']];

/* A rua inteira: os CEPs por trecho, os bairros e todos os números que o mapa tem. */
function FichaRua({ r, ceps, numeros, onFechar }) {
  const caminho = r.osm_ids?.length ? 'https://www.openstreetmap.org/way/' + r.osm_ids[0] : null;
  return html`<${Ficha} titulo=${r.logradouro} onFechar=${onFechar} campos=${[['Tipo', r.tipo], ['Rodovia', r.rodovia ? [r.ref, r.rodovia].filter(Boolean).join(', ') : r.ref], ['Bairros', (r.bairros?.length ? r.bairros : r.bairro ? [r.bairro] : []).join(', ')], ['Extensão', r.extensao_m == null ? '' : km(r.extensao_m)],
    ...ceps.map((c) => ['CEP', c.cep + (c.complemento ? ` (${c.complemento})` : '')]), ['Fonte', caminho ? 'Ver no OpenStreetMap' : '', caminho], ['Atualizada em', r.atualizado_em ? quandoBR(r.atualizado_em) : '']]}>
    ${numeros.length ? html`<h4>${numeros.length} ${numeros.length === 1 ? 'número no mapa' : 'números no mapa'}</h4><div class="scroll" style="max-height:320px"><${Ordem} itens=${numeros} por=${[(n) => Number.parseInt(n.numero, 10) || n.numero, (n) => n.complemento || n.nome, (n) => n.cep, (n) => n.bairro]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Número</th><th>Complemento</th><th>CEP</th><th>Bairro</th></tr></thead><tbody>${ord.map((n) => html`<tr><td>${n.numero}</td><td>${[n.complemento, n.nome].filter(Boolean).join(', ') || '—'}</td><td>${n.cep || '—'}</td><td>${n.bairro || '—'}</td></tr>`)}</tbody></table>`}<//></div>` : html`<p class="note">O mapa não tem números desta rua.</p>`}<//>`;
}

const RUAS = ['ruas', async () => {
  const [ruas, numeros, bairros] = await Promise.all([
    tudo('enderecos', 'id,logradouro,bairro,bairros,tipo,ref,rodovia,extensao_m,osm_ids,atualizado_em', 'logradouro'),
    tudo('endereco_numeros', 'id,osm_id,rua,numero,cep,complemento,bairro,nome,lat,lon', 'rua'),
    tudo('bairros', 'id,osm_id,nome,tipo,limites,area_km2,lat,lon,ruas', 'nome'),
  ]);
  // CEPs de cada rua: primeiro os do ViaCEP (base dos Correios, um por trecho nas ruas longas, tabela ruas_ceps);
  // a rua que não está lá usa os CEPs dos endereços com número do mapa.
  const viacep = await tudo('ruas_ceps', 'id,rua,cep,complemento', 'cep').catch(() => []);
  const ceps = new Map(), junta = (rua, cep, complemento = '') => {
    const k = semAcento(rua); if (!ceps.has(k)) ceps.set(k, []);
    if (!ceps.get(k).some((c) => c.cep === cep)) ceps.get(k).push({ cep, complemento });
  };
  for (const c of viacep) junta(c.rua, c.cep, c.complemento);
  const doViacep = new Set(ceps.keys());
  for (const n of numeros) if (n.cep && !doViacep.has(semAcento(n.rua))) junta(n.rua, n.cep);
  // Trechos em ordem de número ("até 299" primeiro, depois "de 301 a …").
  const inicio = (c) => (/^até/i.test(c.complemento) ? 0 : parseInt((c.complemento.match(/\d+/) || [])[0], 10) || 0);
  for (const l of ceps.values()) l.sort((a, b) => inicio(a) - inicio(b) || a.cep.localeCompare(b.cep));
  return { ruas, numeros, bairros, ceps, comCep: ceps.size };
}];
Ruas.adiantar = () => adiantarLeitura(RUAS);
export function Ruas() {
  const [aba, setAba] = useState('ruas'), [aberta, setAberta] = useState(null), [busca, setBusca] = useState(''), [limite, setLimite] = useState(200), [passo, setPasso] = useState(''), [parar, setParar] = useState(null);
  const { dados, erro } = useLeitura(RUAS, ['enderecos', 'ruas_ceps']);
  const cepsDa = (rua) => dados?.ceps.get(semAcento(rua)) || [];
  const faltaSql = /column|exist|schema cache|relation/i.test(erro || '');
  const rodar = async (f) => {
    if (window.VS_OFFLINE?.noApp && !window.VS_OFFLINE.rede()) { toast('Sem internet. A busca das ruas e dos CEPs precisa de internet.'); return; }
    const c = new AbortController(); setParar(c);
    try { await f(c.signal); } catch (e) { toast('Não deu certo: ' + e.message); }
    finally { setPasso(''); setParar(null); }
  };
  const buscar = () => rodar(async (sinal) => {
    const r = await atualizarRuas(setPasso, sinal);
    toast(`Indaial atualizada: ${r.ruas} ruas, ${r.rodovias} rodovias, ${r.numeros} endereços e ${r.bairros} bairros (fonte: ${r.fonte}).` + textoCeps(r.ceps));
  });
  const soCeps = () => rodar(async (sinal) => {
    const c = await buscarCeps(S.sb, setPasso, sinal);
    dispatchEvent(new Event('vs-mudou')); toast(textoCeps(c).trim());
  });
  const t = semAcento(busca.trim()), num = (v) => (v == null ? null : Number(v));
  const casa = (...c) => !t || semAcento(c.filter(Boolean).join(' ')).includes(t);
  let linhas = [], cab = [], linha = null, por = [];
  if (dados) {
    if (aba === 'ruas') {
      linhas = dados.ruas.filter((r) => casa(r.logradouro, r.bairro, (r.bairros || []).join(' '), r.tipo, r.ref, cepsDa(r.logradouro).map((c) => c.cep + ' ' + c.cep.replace('-', '')).join(' ')));
      cab = ['Rua', 'Tipo', 'CEP', 'Bairros', 'Extensão', 'Mapa'];
      por = [(r) => r.logradouro, (r) => r.tipo, (r) => cepsDa(r.logradouro)[0]?.cep, (r) => (r.bairros?.length ? r.bairros.join(', ') : r.bairro), (r) => num(r.extensao_m), null];
      linha = (r) => html`<tr ...${linhaQueAbre(() => setAberta(r))}><td>${r.logradouro}${r.ref && r.ref !== r.logradouro ? html` <small class="muted">${r.ref}</small>` : ''}</td><td>${r.tipo || '—'}</td>
        <td>${cepsDa(r.logradouro).length ? cepsDa(r.logradouro).map((c) => html`<div>${c.cep}${c.complemento ? html` <small class="muted">${c.complemento}</small>` : ''}</div>`) : '—'}</td>
        <td>${(r.bairros?.length ? r.bairros : r.bairro ? [r.bairro] : []).join(', ') || '—'}</td><td class="num">${km(r.extensao_m)}</td><td><${Mapa} href=${r.osm_ids?.length ? 'https://www.openstreetmap.org/way/' + r.osm_ids[0] : null} /></td></tr>`;
    } else if (aba === 'numeros') {
      linhas = dados.numeros.filter((n) => casa(n.rua, n.numero, n.cep, n.bairro, n.complemento, n.nome));
      cab = ['Rua', 'Número', 'Complemento', 'CEP', 'Bairro', 'Mapa'];
      por = [(n) => n.rua, (n) => n.numero, (n) => n.complemento, (n) => n.cep, (n) => n.bairro, null];
      linha = (n) => html`<tr ...${linhaQueAbre(() => setAberta(dados.ruas.find((r) => r.logradouro === n.rua) || { logradouro: n.rua }), 'Ver a rua inteira')}><td>${n.rua}${n.nome ? html` <small class="muted">${n.nome}</small>` : ''}</td><td>${n.numero}</td><td>${n.complemento || '—'}</td><td>${n.cep || '—'}</td><td>${n.bairro || '—'}</td>
        <td><${Mapa} href=${n.lat != null ? ponto(n.lat, n.lon) : osm(n.osm_id)} /></td></tr>`;
    } else if (aba === 'bairros') {
      linhas = dados.bairros.filter((b) => casa(b.nome, b.tipo));
      cab = ['Bairro', 'Tipo', 'Limites no mapa', 'Área', 'Ruas', 'Mapa'];
      por = [(b) => b.nome, (b) => b.tipo, (b) => !!b.limites, (b) => num(b.area_km2), (b) => num(b.ruas), null];
      linha = (b) => html`<tr ...${linhaQueAbre(() => { setAba('ruas'); setBusca(b.nome); setLimite(200); }, 'Ver as ruas deste bairro')}><td>${b.nome}</td><td>${b.tipo}</td><td>${b.limites ? 'Sim' : 'Não (só o ponto)'}</td>
        <td class="num">${b.area_km2 != null ? Number(b.area_km2).toLocaleString('pt-BR') + ' km²' : '—'}</td><td class="num">${b.ruas}</td><td><${Mapa} href=${osm(b.osm_id)} /></td></tr>`;
    } else {
      linhas = dados.ruas.filter((r) => r.rodovia && casa(r.logradouro, r.ref, r.rodovia, r.bairros?.join(' ')));
      cab = ['Rodovia', 'Nome', 'Esfera', 'Tipo', 'Extensão em Indaial', 'Mapa'];
      por = [(r) => r.ref, (r) => r.logradouro, (r) => r.rodovia, (r) => r.tipo, (r) => num(r.extensao_m), null];
      linha = (r) => html`<tr ...${linhaQueAbre(() => setAberta(r))}><td><b>${r.ref || '—'}</b></td><td>${r.logradouro}</td><td>${r.rodovia}</td><td>${r.tipo || '—'}</td><td class="num">${km(r.extensao_m)}</td>
        <td><${Mapa} href=${r.osm_ids?.length ? 'https://www.openstreetmap.org/way/' + r.osm_ids[0] : null} /></td></tr>`;
    }
  }
  const conta = dados ? { ruas: dados.ruas.length, numeros: dados.numeros.length, bairros: dados.bairros.length, rodovias: dados.ruas.filter((r) => r.rodovia).length } : {};
  const ultima = dados?.ruas.reduce((m, r) => (r.atualizado_em > m ? r.atualizado_em : m), '');
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Indaial no OpenStreetMap</h2>
      <p class="note">${dados ? `${conta.ruas} ruas (${dados.comCep} com CEP), ${conta.rodovias} rodovias, ${conta.numeros} endereços com número e ${conta.bairros} bairros guardados no banco.${ultima ? ' Última busca: ' + quandoBR(ultima) + '.' : ''} ` : 'Carregando… '}
        Eles aparecem como sugestão nos campos de endereço (primeiro a rua; depois da vírgula, o número com CEP e bairro, quando o mapa tem).</p></div>
      ${ehAdministrador() ? html`<div class="vs-acoes">${passo ? html`<span class="muted">${passo}</span>${parar ? html`<button type="button" onClick=${() => parar.abort()}>Parar</button>` : ''}`
        : html`<button type="button" disabled=${faltaSql} onClick=${soCeps} title="Pergunta ao ViaCEP só pelas ruas que ainda não têm CEP">Buscar os CEPs que faltam</button>
          <button type="button" class="primary" disabled=${faltaSql} onClick=${buscar} title="Busca de novo as ruas, endereços, bairros e rodovias de Indaial e, depois, os CEPs que faltam">Buscar no OpenStreetMap e os CEPs</button>`}</div>` : ''}</div>
    ${faltaSql ? html`<p class="red">Falta rodar o arquivo supabase/ruas-postits.sql no SQL Editor do Supabase.</p>` : erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-botoes-eq" role="tablist">${ABAS.map(([id, nome]) => html`<button type="button" role="tab" aria-selected=${aba === id} class=${aba === id ? 'ativo' : ''}
      onClick=${() => { setAba(id); setLimite(200); }}>${nome}${dados ? ` (${conta[id]})` : ''}</button>`)}</div>
    <div class="vs-ruas-busca"><input type="search" placeholder="Procurar…" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(200); }} />
      ${dados ? html`<small class="muted">${qtd(linhas.length, 'encontrado', 'encontrados')}</small>` : ''}</div>
    ${dados && !linhas.length ? html`<p class="vs-vazio">${busca ? 'Nada com essa busca.' : (ehAdministrador() ? 'A lista está vazia. Clique em "Buscar no OpenStreetMap agora".' : 'A lista ainda está vazia.')}</p>` : ''}
    ${linhas.length ? html`<div class="scroll" style="max-height:none"><${Ordem} key=${aba} itens=${linhas} por=${por}>${(ord, clicar) => html`<table class="vs-tab vs-ruas"><thead onClick=${clicar}><tr>${cab.map((c) => html`<th>${c}</th>`)}</tr></thead>
      <tbody>${ord.slice(0, limite).map(linha)}</tbody></table>`}<//></div>
      ${linhas.length > limite ? html`<p><button type="button" onClick=${() => setLimite(limite + 500)}>Mostrar mais (${linhas.length - limite} restantes)</button></p>` : ''}` : ''}
    ${aberta ? html`<${FichaRua} r=${aberta} ceps=${cepsDa(aberta.logradouro)} numeros=${dados.numeros.filter((n) => n.rua === aberta.logradouro)} onFechar=${() => setAberta(null)} />` : ''}
    <p class="note">Dados © colaboradores do OpenStreetMap (licença ODbL). CEPs das ruas: ViaCEP (base pública dos Correios).</p>
  </div>`;
}
