/* Dados de Indaial no OpenStreetMap: ruas (nome, tipo, geometria e extensão), endereços (rua, número, CEP e complemento),
   bairros (nome e limites) e rodovias (BR, SC e estradas municipais). A busca roda no navegador do Administrador
   (botão "Atualizar o site" ou aba Ruas): primeiro o Overpass (vários servidores), e se todos falharem, a API principal do OSM em pedaços.
   As contas ficam em funções puras (testadas em tests/ruas.test.mjs). */

export const INDAIAL_OSM = 296781; // relação do município no OSM (admin_level 8)

const r6 = (n) => Math.round(n * 1e6) / 1e6;
const SEM_RUA = new Set(['steps', 'corridor', 'elevator', 'proposed', 'construction', 'platform', 'bus_stop', 'abandoned', 'razed', 'raceway', 'escape', 'emergency_bay', 'rest_area', 'services']);
export const TIPOS_VIA = {
  motorway: 'Rodovia expressa', trunk: 'Rodovia', primary: 'Via principal', secondary: 'Via secundária', tertiary: 'Via terciária',
  residential: 'Residencial', unclassified: 'Estrada local', service: 'Acesso / serviço', living_street: 'Rua de convivência', pedestrian: 'Calçadão',
  track: 'Estrada de chão', path: 'Trilha', footway: 'Caminho de pedestres', cycleway: 'Ciclovia', road: 'Via', busway: 'Corredor de ônibus',
  motorway_link: 'Acesso de rodovia', trunk_link: 'Acesso de rodovia', primary_link: 'Acesso', secondary_link: 'Acesso', tertiary_link: 'Acesso',
};
const TIPOS_BAIRRO = { 10: 'Bairro', 9: 'Distrito', suburb: 'Bairro', quarter: 'Bairro', neighbourhood: 'Vizinhança', village: 'Vila', hamlet: 'Lugarejo', locality: 'Localidade' };

/* ---------------------------------------------------------------- geometria */
export function metros(a, b) { // [lon, lat]
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const comprimento = (pts) => { let m = 0; for (let i = 1; i < pts.length; i++) m += metros(pts[i - 1], pts[i]); return m; };
const meio = (pts) => pts[Math.floor(pts.length / 2)];
const mesmo = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

/* Junta as linhas de uma relação (limite) em anéis fechados. */
export function aneis(linhas) {
  const resto = linhas.filter((l) => l && l.length > 1).map((l) => l.slice());
  const prontos = [];
  while (resto.length) {
    let anel = resto.shift();
    let mudou = true;
    while (!mesmo(anel[0], anel[anel.length - 1]) && mudou) {
      mudou = false;
      for (let i = 0; i < resto.length; i++) {
        const l = resto[i], fim = anel[anel.length - 1], ini = anel[0];
        if (mesmo(fim, l[0])) anel = anel.concat(l.slice(1));
        else if (mesmo(fim, l[l.length - 1])) anel = anel.concat(l.slice(0, -1).reverse());
        else if (mesmo(ini, l[l.length - 1])) anel = l.slice(0, -1).concat(anel);
        else if (mesmo(ini, l[0])) anel = l.slice(1).reverse().concat(anel);
        else continue;
        resto.splice(i, 1); mudou = true; break;
      }
    }
    if (anel.length >= 4) { if (!mesmo(anel[0], anel[anel.length - 1])) anel.push(anel[0]); prontos.push(anel); }
  }
  return prontos;
}
/* Ponto dentro de um conjunto de anéis (par-ímpar: buracos funcionam). */
export function dentro(p, lista) {
  let d = false;
  for (const anel of lista) {
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const [xi, yi] = anel[i], [xj, yj] = anel[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) d = !d;
    }
  }
  return d;
}
function areaKm2(lista) {
  let t = 0;
  for (const a of lista) {
    const lat0 = a[0][1] * Math.PI / 180, kx = 111.32 * Math.cos(lat0), ky = 110.574;
    let s = 0; for (let i = 1; i < a.length; i++) s += (a[i - 1][0] * kx) * (a[i][1] * ky) - (a[i][0] * kx) * (a[i - 1][1] * ky);
    t += s / 2;
  }
  return Math.abs(t);
}
const centro = (lista) => { let x = 0, y = 0, n = 0; for (const a of lista) for (const p of a) { x += p[0]; y += p[1]; n++; } return n ? [x / n, y / n] : null; };

/* ---------------------------------------------------------------- formatos do OSM → um formato só
   Resultado: { nos: Map, vias: Map, relacoes: Map }, com pontos sempre como [lon, lat]. */
export function deOverpass(j, base) {
  const d = base || { nos: new Map(), vias: new Map(), relacoes: new Map() };
  for (const el of j.elements || []) {
    if (el.type === 'node') d.nos.set(el.id, { id: el.id, tags: el.tags || {}, p: [el.lon, el.lat] });
    else if (el.type === 'way') {
      const pts = (el.geometry || []).filter(Boolean).map((g) => [g.lon, g.lat]);
      const antigo = d.vias.get(el.id);
      d.vias.set(el.id, { id: el.id, tags: { ...(antigo?.tags || {}), ...(el.tags || {}) }, pts: pts.length ? pts : antigo?.pts || [], centro: el.center ? [el.center.lon, el.center.lat] : antigo?.centro });
    } else if (el.type === 'relation') {
      const membros = (el.members || []).map((m) => ({ type: m.type, ref: m.ref, role: m.role || '', pts: (m.geometry || []).filter(Boolean).map((g) => [g.lon, g.lat]), p: m.lat != null ? [m.lon, m.lat] : null }));
      const antigo = d.relacoes.get(el.id);
      d.relacoes.set(el.id, { id: el.id, tags: { ...(antigo?.tags || {}), ...(el.tags || {}) }, membros: membros.some((m) => m.pts.length) || !antigo ? membros : antigo.membros, centro: el.center ? [el.center.lon, el.center.lat] : antigo?.centro });
    }
  }
  return d;
}
/* API principal do OSM (map.json / relation/full.json): as vias trazem só os números dos pontos. Vários pedaços podem ser somados. */
export function deApi(j, base) {
  const d = base || { nos: new Map(), vias: new Map(), relacoes: new Map(), _brutas: new Map(), _rel: new Map() };
  d._brutas ||= new Map(); d._rel ||= new Map();
  for (const el of j.elements || []) {
    if (el.type === 'node') d.nos.set(el.id, { id: el.id, tags: el.tags || {}, p: [el.lon, el.lat] });
    else if (el.type === 'way') d._brutas.set(el.id, el);
    else if (el.type === 'relation') d._rel.set(el.id, el);
  }
  return d;
}
export function fecharApi(d) {
  for (const [id, el] of d._brutas || []) {
    const pts = (el.nodes || []).map((n) => d.nos.get(n)?.p).filter(Boolean);
    d.vias.set(id, { id, tags: el.tags || {}, pts });
  }
  for (const [id, el] of d._rel || []) {
    d.relacoes.set(id, { id, tags: el.tags || {}, membros: (el.members || []).map((m) => ({ type: m.type, ref: m.ref, role: m.role || '',
      pts: m.type === 'way' ? d.vias.get(m.ref)?.pts || [] : [], p: m.type === 'node' ? d.nos.get(m.ref)?.p || null : null })) });
  }
  delete d._brutas; delete d._rel;
  return d;
}

/* ---------------------------------------------------------------- contas */
const ehBairroRel = (t) => (t.boundary === 'administrative' && (t.admin_level === '10' || t.admin_level === '9')) || /^(suburb|quarter|neighbourhood)$/.test(t.place || '');
export function esferaRodovia(nome, refs, highway) {
  const r = refs.join(' ').toUpperCase();
  if (/\bBR[- ]?\d/.test(r) || /\bBR[- ]?\d{3}\b/i.test(nome)) return 'Federal';
  if (/\bSC[A-Z]?[- ]?\d/.test(r) || /\bSC[A-Z]?[- ]\d{3}\b/i.test(nome)) return 'Estadual';
  if (/^(estrada|rodovia)\b/i.test(nome) || /^(IND|IDL)[- ]?\d/.test(r)) return 'Municipal';
  if ((highway === 'motorway' || highway === 'trunk') && refs.length) return 'Estadual';
  return '';
}

export function processarOSM(d, cidadeId = INDAIAL_OSM) {
  // limite do município
  const cid = d.relacoes.get(cidadeId);
  const limite = cid ? aneis(cid.membros.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => m.pts).concat(cid.membros.filter((m) => m.role === 'inner').map((m) => m.pts))) : [];
  const naCidade = (p) => !limite.length || (p && dentro(p, limite));

  // bairros
  const porNome = new Map();
  const juntar = (b) => {
    const k = b.nome.toLowerCase(), velho = porNome.get(k);
    if (!velho || (!velho.limites && b.limites) || (velho.limites && b.limites && b.nivel > velho.nivel)) porNome.set(k, b);
  };
  for (const r of d.relacoes.values()) {
    const t = r.tags; if (r.id === cidadeId || !t.name || !ehBairroRel(t) || /^indaial$/i.test(t.name.trim())) continue;
    const a = aneis(r.membros.filter((m) => m.type === 'way').map((m) => m.pts));
    const c = a.length ? centro(a) : r.centro || r.membros.find((m) => m.role === 'label' || m.role === 'admin_centre')?.p;
    if (!c || !naCidade(c)) continue;
    juntar({ nome: t.name.trim(), tipo: TIPOS_BAIRRO[t.admin_level] && t.boundary === 'administrative' ? TIPOS_BAIRRO[t.admin_level] : TIPOS_BAIRRO[t.place] || 'Bairro', aneis: a, limites: a.length > 0,
      nivel: t.admin_level === '10' || t.place === 'suburb' ? 2 : 1, centro: c, osm_id: 'r' + r.id });
  }
  for (const v of d.vias.values()) {
    const t = v.tags; if (!t.name || !/^(suburb|quarter|neighbourhood)$/.test(t.place || '') || v.pts.length < 4) continue;
    const a = aneis([v.pts]); const c = centro(a); if (!c || !naCidade(c)) continue;
    juntar({ nome: t.name.trim(), tipo: TIPOS_BAIRRO[t.place], aneis: a, limites: true, nivel: t.place === 'suburb' ? 2 : 1, centro: c, osm_id: 'w' + v.id });
  }
  for (const n of d.nos.values()) {
    const t = n.tags; if (!t.name || !/^(suburb|quarter|neighbourhood|village|hamlet|locality)$/.test(t.place || '') || /^indaial$/i.test(t.name.trim()) || !naCidade(n.p)) continue;
    juntar({ nome: t.name.trim(), tipo: TIPOS_BAIRRO[t.place], aneis: [], limites: false, nivel: 0, centro: n.p, osm_id: 'n' + n.id });
  }
  const listaB = [...porNome.values()];
  const comLimite = listaB.filter((b) => b.limites).sort((a, b) => b.nivel - a.nivel);
  const pontos = listaB.filter((b) => !b.limites);
  const bairroDe = (p) => {
    if (!p) return '';
    for (const b of comLimite) if (dentro(p, b.aneis)) return b.nome;
    let melhor = '', dist = 2000;
    for (const b of pontos) { const m = metros(p, b.centro); if (m < dist) { dist = m; melhor = b.nome; } }
    return melhor;
  };

  // ruas e rodovias
  const grupos = new Map();
  for (const v of d.vias.values()) {
    const t = v.tags; const hw = t.highway; if (!hw || SEM_RUA.has(hw) || v.pts.length < 2) continue;
    const nome = String(t.name || t.official_name || t.ref || '').replace(/\s+/g, ' ').trim(); if (nome.length < 2 || nome.length > 160) continue;
    if (!naCidade(meio(v.pts)) && !naCidade(v.pts[0]) && !naCidade(v.pts[v.pts.length - 1])) continue;
    const k = nome.toLowerCase();
    if (!grupos.has(k)) grupos.set(k, { nome, partes: [] });
    grupos.get(k).partes.push({ id: v.id, hw, ref: String(t.ref || '').trim(), pts: v.pts, m: comprimento(v.pts), sup: t.surface || '' });
  }
  const ruas = [];
  for (const g of grupos.values()) {
    const porTipo = new Map(), porBairro = new Map(); let total = 0;
    const refs = [...new Set(g.partes.flatMap((p) => p.ref.split(/\s*;\s*/)).filter(Boolean))];
    for (const p of g.partes) {
      total += p.m; porTipo.set(p.hw, (porTipo.get(p.hw) || 0) + p.m);
      const b = bairroDe(meio(p.pts)); if (b) porBairro.set(b, (porBairro.get(b) || 0) + p.m);
    }
    const hw = [...porTipo.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const bairros = [...porBairro.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    ruas.push({
      logradouro: g.nome, tipo: TIPOS_VIA[hw] || hw, ref: refs.join('; ').slice(0, 80), rodovia: esferaRodovia(g.nome, refs, hw),
      extensao_m: Math.round(total), bairro: (bairros[0] || '').slice(0, 80), bairros: bairros.slice(0, 30),
      geometria: { type: 'MultiLineString', coordinates: g.partes.map((p) => p.pts.map((q) => [r6(q[0]), r6(q[1])])) },
      osm_ids: g.partes.map((p) => p.id).slice(0, 500),
    });
  }
  ruas.sort((a, b) => a.logradouro.localeCompare(b.logradouro, 'pt-BR'));

  // endereços com número
  const numeros = []; const vistos = new Set();
  const addEnd = (tipo, id, t, p) => {
    const rua = String(t['addr:street'] || t['addr:place'] || '').replace(/\s+/g, ' ').trim(); const num = String(t['addr:housenumber'] || '').trim();
    if (!rua || !num || !p || !naCidade(p)) return;
    const k = tipo + id; if (vistos.has(k)) return; vistos.add(k);
    numeros.push({ osm_id: k, rua: rua.slice(0, 160), numero: num.slice(0, 20), cep: String(t['addr:postcode'] || '').trim().slice(0, 12),
      complemento: [t['addr:unit'], t['addr:flats'], t['addr:floor'] && 'andar ' + t['addr:floor'], t['addr:door']].filter(Boolean).join(', ').slice(0, 120),
      bairro: String(t['addr:suburb'] || t['addr:neighbourhood'] || bairroDe(p) || '').slice(0, 80), nome: String(t.name || '').slice(0, 160), lat: r6(p[1]), lon: r6(p[0]) });
  };
  for (const n of d.nos.values()) if (n.tags['addr:housenumber']) addEnd('n', n.id, n.tags, n.p);
  for (const v of d.vias.values()) if (v.tags['addr:housenumber']) addEnd('w', v.id, v.tags, v.centro || (v.pts.length ? centro([v.pts]) : null));
  for (const r of d.relacoes.values()) if (r.tags['addr:housenumber']) addEnd('r', r.id, r.tags, r.centro || centro(r.membros.map((m) => m.pts).filter((x) => x.length)));
  numeros.sort((a, b) => a.rua.localeCompare(b.rua, 'pt-BR') || (parseInt(a.numero) || 0) - (parseInt(b.numero) || 0));

  const bairros = listaB.map((b) => ({ osm_id: b.osm_id, nome: b.nome.slice(0, 120), tipo: b.tipo, limites: b.limites,
    area_km2: b.limites ? Math.round(areaKm2(b.aneis) * 100) / 100 : null, lat: r6(b.centro[1]), lon: r6(b.centro[0]),
    geometria: b.limites ? { type: 'MultiPolygon', coordinates: b.aneis.map((a) => [a.map((q) => [r6(q[0]), r6(q[1])])]) } : { type: 'Point', coordinates: [r6(b.centro[0]), r6(b.centro[1])] },
    ruas: ruas.filter((r) => r.bairros.includes(b.nome)).length }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return { ruas, numeros, bairros, limite: limite.length > 0 };
}

/* ---------------------------------------------------------------- busca na internet (navegador) */
export const SERVIDORES_OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export function consultaOverpass(id = INDAIAL_OSM) {
  const a = 3600000000 + id;
  return `[out:json][timeout:170];rel(${id});out geom;area(${a})->.a;` +
    '(way(area.a)["highway"]["name"];way(area.a)["highway"]["ref"];way(area.a)["highway"]["official_name"];);out geom;' +
    'nwr(area.a)["addr:housenumber"];out center tags;' +
    '(rel(area.a)["boundary"="administrative"]["admin_level"~"^(9|10)$"];rel(area.a)["place"~"^(suburb|quarter|neighbourhood)$"];way(area.a)["place"~"^(suburb|quarter|neighbourhood)$"];);out geom;' +
    'node(area.a)["place"~"^(suburb|quarter|neighbourhood|village|hamlet|locality)$"];out;';
}

async function pegar(url, opcoes, segundos) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), segundos * 1000);
  try { return await fetch(url, { ...opcoes, signal: c.signal }); } finally { clearTimeout(t); }
}

export async function buscarOverpass(aviso = () => {}) {
  const corpo = 'data=' + encodeURIComponent(consultaOverpass());
  const falhas = [];
  for (const url of SERVIDORES_OVERPASS) {
    const host = new URL(url).host;
    aviso('Perguntando ao OpenStreetMap (' + host + ')…');
    try {
      const r = await pegar(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: corpo }, 180);
      if (!r.ok) { falhas.push(host + ': ' + r.status); continue; }
      const j = await r.json();
      if (j.remark && /error|runtime/i.test(j.remark) && !(j.elements || []).length) { falhas.push(host + ': ' + j.remark.slice(0, 80)); continue; }
      if (!(j.elements || []).some((e) => e.type === 'way')) { falhas.push(host + ': resposta vazia'); continue; }
      return deOverpass(j);
    } catch (e) { falhas.push(host + ': ' + (e.name === 'AbortError' ? 'demorou demais' : 'sem resposta')); }
  }
  throw new Error('Nenhum servidor do Overpass respondeu (' + falhas.join('; ') + ').');
}

/* Plano B: API principal do OSM, que entrega a cidade em quadrados (no máximo 50 mil pontos cada; quadrado cheio é dividido em 4). */
export async function buscarApiOsm(aviso = () => {}) {
  const API = 'https://api.openstreetmap.org/api/0.6/';
  aviso('Buscando o limite de Indaial na API do OpenStreetMap…');
  const r0 = await pegar(API + 'relation/' + INDAIAL_OSM + '/full.json', {}, 60);
  if (!r0.ok) throw new Error('A API do OpenStreetMap não respondeu (' + r0.status + ').');
  const d = deApi(await r0.json());
  let [x0, y0, x1, y1] = [180, 90, -180, -90];
  for (const n of d.nos.values()) { x0 = Math.min(x0, n.p[0]); x1 = Math.max(x1, n.p[0]); y0 = Math.min(y0, n.p[1]); y1 = Math.max(y1, n.p[1]); }
  if (x0 > x1) throw new Error('Não achei o limite de Indaial no OpenStreetMap.');
  const fila = []; const N = 4;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) fila.push([x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N, x0 + (x1 - x0) * (i + 1) / N, y0 + (y1 - y0) * (j + 1) / N]);
  let feitos = 0, pedidos = 0;
  const fazer = async (b) => {
    if (++pedidos > 600) throw new Error('A cidade tem dados demais para a API do OpenStreetMap. Tente de novo mais tarde (o Overpass costuma voltar).');
    const url = API + 'map.json?bbox=' + b.map((v) => v.toFixed(6)).join(',');
    for (let tent = 0; tent < 3; tent++) {
      const r = await pegar(url, {}, 120).catch(() => null);
      if (r?.ok) { deApi(await r.json(), d); feitos++; aviso(`Baixando Indaial em pedaços: ${feitos} de ${feitos + fila.length}…`); return; }
      if (r && r.status === 400) { const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2; fila.push([b[0], b[1], mx, my], [mx, b[1], b[2], my], [b[0], my, mx, b[3]], [mx, my, b[2], b[3]]); return; }
      await new Promise((ok) => setTimeout(ok, 2000 * (tent + 1)));
    }
    throw new Error('A API do OpenStreetMap parou de responder no meio da busca. Tente de novo mais tarde.');
  };
  while (fila.length) { const lote = fila.splice(0, 2); await Promise.all(lote.map(fazer)); }
  return fecharApi(d);
}

export async function buscarIndaial(aviso = () => {}) {
  let d, fonte = 'Overpass';
  try { d = await buscarOverpass(aviso); }
  catch (e) { aviso('Overpass fora do ar, usando a API principal do OpenStreetMap…'); d = await buscarApiOsm(aviso); fonte = 'API do OpenStreetMap (' + e.message + ')'; }
  aviso('Organizando ruas, endereços e bairros…');
  return { ...processarOSM(d), fonte };
}

/* Grava no banco em lotes (função osm_gravar, só Administrador) e apaga o que não veio nesta busca (osm_finalizar). */
export async function gravarIndaial(sb, r, aviso = () => {}) {
  const carga = crypto.randomUUID();
  const lotes = [['bairros', r.bairros, 200], ['ruas', r.ruas, 150], ['numeros', r.numeros, 1000]];
  for (const [tabela, linhas, n] of lotes) {
    for (let i = 0; i < linhas.length; i += n) {
      aviso(`Guardando ${tabela === 'numeros' ? 'endereços' : tabela}: ${Math.min(i + n, linhas.length)} de ${linhas.length}…`);
      const { error } = await sb.rpc('osm_gravar', { p_tabela: tabela, p_linhas: linhas.slice(i, i + n), p_carga: carga });
      if (error) throw new Error(/osm_gravar/.test(error.message) && /function|exist|find/i.test(error.message)
        ? 'Falta rodar o arquivo supabase/ruas-postits.sql no SQL Editor do Supabase.' : 'Não consegui guardar (' + error.message + ').');
    }
  }
  const { data, error } = await sb.rpc('osm_finalizar', { p_carga: carga });
  if (error) throw new Error('Não consegui terminar (' + error.message + ').');
  return data;
}
