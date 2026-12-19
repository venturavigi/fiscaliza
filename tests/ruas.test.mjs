// Ruas, endereços, bairros e rodovias de Indaial a partir do OpenStreetMap (public/app/osm.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { deOverpass, deApi, fecharApi, processarOSM, aneis, dentro, comprimento, esferaRodovia, consultaOverpass } from '../public/app/osm.js';

const g = (pts) => pts.map(([lon, lat]) => ({ lon, lat }));
// Cidade: quadrado de -49.30 a -49.10 (lon) e -27.00 a -26.80 (lat), em duas linhas.
const borda1 = [[-49.30, -27.00], [-49.10, -27.00], [-49.10, -26.80]], borda2 = [[-49.10, -26.80], [-49.30, -26.80], [-49.30, -27.00]];
const centro = [[-49.25, -26.95], [-49.20, -26.95], [-49.20, -26.90], [-49.25, -26.90], [-49.25, -26.95]];
const overpass = { elements: [
  { type: 'relation', id: 296781, tags: { name: 'Indaial', boundary: 'administrative', admin_level: '8' }, members: [
    { type: 'way', ref: 1, role: 'outer', geometry: g(borda1) }, { type: 'way', ref: 2, role: 'outer', geometry: g(borda2) }] },
  { type: 'way', id: 10, tags: { highway: 'residential', name: 'Rua Tiradentes', surface: 'asphalt' }, geometry: g([[-49.24, -26.93], [-49.23, -26.93]]) },
  { type: 'way', id: 11, tags: { highway: 'residential', name: 'Rua Tiradentes' }, geometry: g([[-49.23, -26.93], [-49.22, -26.93]]) },
  { type: 'way', id: 12, tags: { highway: 'trunk', ref: 'BR-470' }, geometry: g([[-49.29, -26.85], [-49.11, -26.85]]) },
  { type: 'way', id: 13, tags: { highway: 'unclassified', name: 'Estrada Encano Alto' }, geometry: g([[-49.16, -26.86], [-49.14, -26.84]]) },
  { type: 'way', id: 14, tags: { highway: 'residential', name: 'Rua de Fora' }, geometry: g([[-48.90, -26.50], [-48.89, -26.50]]) },
  { type: 'way', id: 15, tags: { highway: 'steps', name: 'Escadaria' }, geometry: g([[-49.24, -26.92], [-49.24, -26.921]]) },
  { type: 'node', id: 100, lat: -26.93, lon: -49.235, tags: { 'addr:street': 'Rua Tiradentes', 'addr:housenumber': '120', 'addr:postcode': '89082-000', 'addr:unit': 'Sala 2' } },
  { type: 'way', id: 101, center: { lat: -26.93, lon: -49.225 }, tags: { 'addr:street': 'Rua Tiradentes', 'addr:housenumber': '300', building: 'yes' } },
  { type: 'node', id: 102, lat: -26.5, lon: -48.9, tags: { 'addr:street': 'Rua de Fora', 'addr:housenumber': '1' } },
  { type: 'relation', id: 500, tags: { name: 'Centro', boundary: 'administrative', admin_level: '10' }, members: [{ type: 'way', ref: 20, role: 'outer', geometry: g(centro) }] },
  { type: 'node', id: 600, lat: -26.85, lon: -49.15, tags: { place: 'neighbourhood', name: 'Encano' } },
  { type: 'node', id: 601, lat: -26.88, lon: -49.24, tags: { place: 'town', name: 'Indaial' } },
] };

test('anéis e ponto dentro do limite', () => {
  const a = aneis([borda1, borda2]);
  assert.equal(a.length, 1);
  assert.ok(dentro([-49.2, -26.9], a));
  assert.ok(!dentro([-48.9, -26.5], a));
  assert.ok(Math.abs(comprimento([[-49.24, -26.93], [-49.23, -26.93]]) - 993) < 5);
});

test('Overpass: ruas, rodovias, endereços e bairros de Indaial', () => {
  const r = processarOSM(deOverpass(overpass));
  assert.ok(r.limite);
  const nomes = r.ruas.map((x) => x.logradouro);
  assert.deepEqual(nomes, ['BR-470', 'Estrada Encano Alto', 'Rua Tiradentes']); // a de fora e a escadaria não entram
  const tir = r.ruas.find((x) => x.logradouro === 'Rua Tiradentes');
  assert.equal(tir.tipo, 'Residencial'); assert.equal(tir.bairro, 'Centro'); assert.deepEqual(tir.osm_ids, [10, 11]);
  assert.equal(tir.geometria.type, 'MultiLineString'); assert.equal(tir.geometria.coordinates.length, 2);
  assert.ok(tir.extensao_m > 1900 && tir.extensao_m < 2100);
  assert.equal(r.ruas.find((x) => x.logradouro === 'BR-470').rodovia, 'Federal');
  assert.equal(r.ruas.find((x) => x.logradouro === 'Estrada Encano Alto').rodovia, 'Municipal');
  assert.equal(r.ruas.find((x) => x.logradouro === 'Estrada Encano Alto').bairro, 'Encano'); // ponto do bairro a menos de 2 km
  assert.equal(r.numeros.length, 2);
  assert.deepEqual(r.numeros.map((n) => n.numero), ['120', '300']);
  assert.equal(r.numeros[0].cep, '89082-000'); assert.equal(r.numeros[0].complemento, 'Sala 2'); assert.equal(r.numeros[0].bairro, 'Centro');
  assert.equal(r.numeros[1].osm_id, 'w101');
  const b = Object.fromEntries(r.bairros.map((x) => [x.nome, x]));
  assert.deepEqual(Object.keys(b), ['Centro', 'Encano']); // "Indaial" (a cidade) não vira bairro
  assert.ok(b.Centro.limites); assert.equal(b.Centro.geometria.type, 'MultiPolygon'); assert.ok(b.Centro.area_km2 > 25 && b.Centro.area_km2 < 30);
  assert.equal(b.Centro.ruas, 1); assert.equal(b.Encano.limites, false); assert.equal(b.Encano.tipo, 'Vizinhança');
});

test('API principal do OSM em pedaços dá o mesmo resultado', () => {
  // Converte o exemplo para o formato da API (vias com números de pontos), dividido em dois pedaços.
  const nos = new Map(); let prox = 1000;
  const no = ([lon, lat]) => { const k = lon + ',' + lat; if (!nos.has(k)) nos.set(k, { type: 'node', id: prox++, lon, lat }); return nos.get(k).id; };
  const vias = [], rels = [], soltos = [];
  for (const el of overpass.elements) {
    if (el.type === 'way') vias.push({ type: 'way', id: el.id, tags: el.tags, nodes: (el.geometry || []).map((p) => no([p.lon, p.lat])) });
    else if (el.type === 'relation') {
      for (const m of el.members) vias.push({ type: 'way', id: m.ref, tags: {}, nodes: m.geometry.map((p) => no([p.lon, p.lat])) });
      rels.push({ type: 'relation', id: el.id, tags: el.tags, members: el.members.map((m) => ({ type: m.type, ref: m.ref, role: m.role })) });
    } else soltos.push(el);
  }
  // a via 101 (prédio) vira um quadradinho em volta do centro
  const v101 = vias.find((v) => v.id === 101); v101.nodes = [[-49.2251, -26.9301], [-49.2249, -26.9301], [-49.2249, -26.9299], [-49.2251, -26.9301]].map(no);
  const todos = [...nos.values()];
  let d = deApi({ elements: [...todos.slice(0, 10), ...vias.slice(0, 4), ...rels] });
  d = deApi({ elements: [...todos.slice(10), ...vias.slice(4), ...soltos] }, d);
  const r = processarOSM(fecharApi(d));
  assert.deepEqual(r.ruas.map((x) => x.logradouro), ['BR-470', 'Estrada Encano Alto', 'Rua Tiradentes']);
  assert.equal(r.numeros.length, 2);
  assert.deepEqual(r.bairros.map((x) => x.nome), ['Centro', 'Encano']);
});

test('esfera das rodovias e consulta do Overpass', () => {
  assert.equal(esferaRodovia('Rodovia Jorge Lacerda', ['SC-108'], 'primary'), 'Estadual');
  assert.equal(esferaRodovia('Rodovia BR-470', [], 'trunk'), 'Federal');
  assert.equal(esferaRodovia('Rua XV de Novembro', [], 'secondary'), '');
  assert.equal(esferaRodovia('Estrada Geral do Warnow', [], 'unclassified'), 'Municipal');
  assert.match(consultaOverpass(), /area\(3600296781\)/);
});

// CEPs das ruas pelo ViaCEP (public/app/ceps.js).
import { casarCeps, termoDaRua, parecenca } from '../public/app/ceps.js';
const vc = (logradouro, cep, complemento = '', bairro = 'Centro') => ({ logradouro, cep, complemento, bairro });

test('termo do ViaCEP: tira o tipo da rua e pula trilhas, pontes e códigos', () => {
  assert.equal(termoDaRua('Rua Bahia'), 'Bahia');
  assert.equal(termoDaRua('Avenida Getúlio Vargas'), 'Getúlio Vargas');
  assert.equal(termoDaRua('Trilha do Morro'), '');
  assert.equal(termoDaRua('IDL-030'), '');
  assert.equal(termoDaRua('Rua A'), '');
});

test('CEPs: nome igual, um por trecho, sem repetir', () => {
  const r = casarCeps('Rua Bahia', [vc('Rua Bahia', '89086-690', 'lado par'), vc('Rua Bahia', '89080-015', 'lado ímpar'), vc('Travessa Bahia', '89080-999'), vc('Rua Bahia', '89086-690', 'lado par')]);
  assert.deepEqual(r.map((x) => x.cep), ['89086-690', '89080-015']);
  assert.equal(r[0].complemento, 'lado par');
});

test('CEPs: mesmo nome com outro tipo só se a rua for a única com esse nome', () => {
  const resp = [vc('Rua Minas Gerais', '89086-823', 'até 698/699')];
  assert.equal(casarCeps('Avenida Minas Gerais', resp, true).length, 1);
  assert.equal(casarCeps('Avenida Minas Gerais', resp, false).length, 0);
  assert.equal(casarCeps('Beco Angola', [vc('Rua Angola', '89082-200'), vc('Travessa Angola', '89082-201')]).length, 0);
});

test('CEPs: nome quase igual (Maas/Maass), se for um só', () => {
  assert.ok(parecenca('augusto maas', 'augusto maass') >= 0.88);
  assert.deepEqual(casarCeps('Rua Augusto Maas', [vc('Rua Augusto Maass', '89083-715', 'até 998/999')]).map((x) => x.cep), ['89083-715']);
  assert.equal(casarCeps('Rua Alfredo', [vc('Rua Alfeu', '89083-000')]).length, 0);
  assert.equal(casarCeps('Rua X', { erro: true }).length, 0);
});
