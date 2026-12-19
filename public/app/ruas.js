/* Aba Ruas (só Administrador): ruas, endereços, bairros e rodovias de Indaial guardados no banco (fonte: OpenStreetMap).
   São usados nas sugestões dos campos de endereço. A busca no OpenStreetMap roda neste navegador, no botão daqui ou em "Atualizar o site". */
import { html, useState, S, q, useDados, carregarRuas, semAcento, toast, quandoBR } from './base.js?v=8';
import { buscarIndaial, gravarIndaial } from './osm.js?v=1';

export const ehAdministrador = () => S.perfil?.nivel === 'administrador';

/* Busca tudo de Indaial no OpenStreetMap e guarda no banco. Usada aqui e no botão "Atualizar o site". */
export async function atualizarRuas(aviso = () => {}) {
  const r = await buscarIndaial(aviso);
  if (!r.ruas.length) throw new Error('O OpenStreetMap não devolveu nenhuma rua de Indaial.');
  const total = await gravarIndaial(S.sb, r, aviso);
  await carregarRuas(true).catch(() => {});
  dispatchEvent(new Event('vs-mudou'));
  return { ...total, fonte: r.fonte };
}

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

export function Ruas() {
  const [aba, setAba] = useState('ruas'), [busca, setBusca] = useState(''), [limite, setLimite] = useState(200), [passo, setPasso] = useState('');
  const { dados, erro } = useDados(async () => {
    const [ruas, numeros, bairros] = await Promise.all([
      tudo('enderecos', 'id,logradouro,bairro,bairros,tipo,ref,rodovia,extensao_m,osm_ids,atualizado_em', 'logradouro'),
      tudo('endereco_numeros', 'id,osm_id,rua,numero,cep,complemento,bairro,nome,lat,lon', 'rua'),
      tudo('bairros', 'id,osm_id,nome,tipo,limites,area_km2,lat,lon,ruas', 'nome'),
    ]);
    // CEPs de cada rua, tirados dos endereços com número que têm CEP no mapa.
    const ceps = new Map();
    for (const n of numeros) if (n.cep) { const k = semAcento(n.rua); if (!ceps.has(k)) ceps.set(k, []); if (!ceps.get(k).includes(n.cep)) ceps.get(k).push(n.cep); }
    return { ruas, numeros, bairros, ceps };
  }, ['enderecos']);
  const faltaSql = /column|exist|schema cache|relation/i.test(erro || '');
  const buscar = async () => {
    try { const r = await atualizarRuas(setPasso); toast(`Indaial atualizada: ${r.ruas} ruas, ${r.rodovias} rodovias, ${r.numeros} endereços e ${r.bairros} bairros (fonte: ${r.fonte}).`); }
    catch (e) { toast('Não deu certo: ' + e.message); }
    finally { setPasso(''); }
  };
  const t = semAcento(busca.trim());
  const casa = (...c) => !t || semAcento(c.filter(Boolean).join(' ')).includes(t);
  let linhas = [], cab = [], linha = null;
  if (dados) {
    if (aba === 'ruas') {
      linhas = dados.ruas.filter((r) => casa(r.logradouro, r.bairro, (r.bairros || []).join(' '), r.tipo, r.ref, (dados.ceps.get(semAcento(r.logradouro)) || []).join(' ')));
      cab = ['Rua', 'Tipo', 'CEP', 'Bairro(s)', 'Extensão', 'Mapa'];
      linha = (r) => html`<tr><td>${r.logradouro}${r.ref && r.ref !== r.logradouro ? html` <small class="muted">${r.ref}</small>` : ''}</td><td>${r.tipo || '—'}</td>
        <td>${(dados.ceps.get(semAcento(r.logradouro)) || []).join(', ') || '—'}</td>
        <td>${(r.bairros?.length ? r.bairros : r.bairro ? [r.bairro] : []).join(', ') || '—'}</td><td class="num">${km(r.extensao_m)}</td><td><${Mapa} href=${r.osm_ids?.length ? 'https://www.openstreetmap.org/way/' + r.osm_ids[0] : null} /></td></tr>`;
    } else if (aba === 'numeros') {
      linhas = dados.numeros.filter((n) => casa(n.rua, n.numero, n.cep, n.bairro, n.complemento, n.nome));
      cab = ['Rua', 'Número', 'Complemento', 'CEP', 'Bairro', 'Mapa'];
      linha = (n) => html`<tr><td>${n.rua}${n.nome ? html` <small class="muted">${n.nome}</small>` : ''}</td><td>${n.numero}</td><td>${n.complemento || '—'}</td><td>${n.cep || '—'}</td><td>${n.bairro || '—'}</td>
        <td><${Mapa} href=${n.lat != null ? ponto(n.lat, n.lon) : osm(n.osm_id)} /></td></tr>`;
    } else if (aba === 'bairros') {
      linhas = dados.bairros.filter((b) => casa(b.nome, b.tipo));
      cab = ['Bairro', 'Tipo', 'Limites no mapa', 'Área', 'Ruas', 'Mapa'];
      linha = (b) => html`<tr><td>${b.nome}</td><td>${b.tipo}</td><td>${b.limites ? 'Sim' : 'Não (só o ponto)'}</td>
        <td class="num">${b.area_km2 != null ? Number(b.area_km2).toLocaleString('pt-BR') + ' km²' : '—'}</td><td class="num">${b.ruas}</td><td><${Mapa} href=${osm(b.osm_id)} /></td></tr>`;
    } else {
      linhas = dados.ruas.filter((r) => r.rodovia && casa(r.logradouro, r.ref, r.rodovia, r.bairros?.join(' ')));
      cab = ['Rodovia', 'Nome', 'Esfera', 'Tipo', 'Extensão em Indaial', 'Mapa'];
      linha = (r) => html`<tr><td><b>${r.ref || '—'}</b></td><td>${r.logradouro}</td><td>${r.rodovia}</td><td>${r.tipo || '—'}</td><td class="num">${km(r.extensao_m)}</td>
        <td><${Mapa} href=${r.osm_ids?.length ? 'https://www.openstreetmap.org/way/' + r.osm_ids[0] : null} /></td></tr>`;
    }
  }
  const conta = dados ? { ruas: dados.ruas.length, numeros: dados.numeros.length, bairros: dados.bairros.length, rodovias: dados.ruas.filter((r) => r.rodovia).length } : {};
  const ultima = dados?.ruas.reduce((m, r) => (r.atualizado_em > m ? r.atualizado_em : m), '');
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Indaial no OpenStreetMap</h2>
      <p class="note">${dados ? `${conta.ruas} ruas, ${conta.rodovias} rodovias, ${conta.numeros} endereços com número e ${conta.bairros} bairros guardados no banco.${ultima ? ' Última busca: ' + quandoBR(ultima) + '.' : ''} ` : 'Carregando… '}
        Eles aparecem como sugestão nos campos de endereço (primeiro a rua; depois da vírgula, o número com CEP e bairro, quando o mapa tem).</p></div>
      ${ehAdministrador() ? html`<button type="button" class="primary" disabled=${!!passo || faltaSql} onClick=${buscar}>${passo ? '⏳ ' + passo : 'Buscar no OpenStreetMap agora'}</button>` : ''}</div>
    ${faltaSql ? html`<p class="red">Falta rodar o arquivo supabase/ruas-postits.sql no SQL Editor do Supabase.</p>` : erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-botoes-eq" role="tablist">${ABAS.map(([id, nome]) => html`<button type="button" role="tab" aria-selected=${aba === id} class=${aba === id ? 'ativo' : ''}
      onClick=${() => { setAba(id); setLimite(200); }}>${nome}${dados ? ` (${conta[id]})` : ''}</button>`)}</div>
    <div class="vs-ruas-busca"><input type="search" placeholder="Procurar…" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(200); }} />
      ${dados ? html`<small class="muted">${linhas.length} encontrado(s)</small>` : ''}</div>
    ${dados && !linhas.length ? html`<p class="vs-vazio">${busca ? 'Nada com essa busca.' : (ehAdministrador() ? 'A lista está vazia. Clique em "Buscar no OpenStreetMap agora".' : 'A lista ainda está vazia.')}</p>` : ''}
    ${linhas.length ? html`<div class="scroll" style="max-height:none"><table class="vs-tab vs-ruas"><thead><tr>${cab.map((c) => html`<th>${c}</th>`)}</tr></thead>
      <tbody>${linhas.slice(0, limite).map(linha)}</tbody></table></div>
      ${linhas.length > limite ? html`<p><button type="button" onClick=${() => setLimite(limite + 500)}>Mostrar mais (${linhas.length - limite} restantes)</button></p>` : ''}` : ''}
    <p class="note">Dados © colaboradores do OpenStreetMap (licença ODbL).</p>
  </div>`;
}
