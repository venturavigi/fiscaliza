/* CEPs das ruas de Indaial pelo ViaCEP (base pública dos Correios), na aba Ruas, pelo Administrador.
   Só o nome da rua vai para o ViaCEP. Pergunta uma rua por vez (com pausa) e só pelas que ainda não têm CEP em ruas_ceps.
   As contas que não dependem da rede (casarCeps, termoDaRua) são testadas em tests/ruas.test.mjs. */

const TIPOS = new Set(['rua', 'avenida', 'alameda', 'travessa', 'beco', 'estrada', 'rodovia', 'servidao', 'trilha', 'ponte', 'marginal', 'via', 'acesso', 'praca', 'ladeira']);
const PREFIXOS = new Set(['Rua', 'Avenida', 'Alameda', 'Travessa', 'Beco', 'Estrada', 'Rodovia', 'Servidão', 'Trilha', 'Ponte', 'Marginal']);

export const normal = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
export const nucleo = (t) => { const w = normal(t).split(' '); if (w.length > 1 && TIPOS.has(w[0])) w.shift(); return w.join(' '); };

/* O que perguntar ao ViaCEP: o nome sem o tipo ("Rua Bahia" vira "Bahia"). Trilhas, pontes e códigos de rodovia não têm CEP. */
export function termoDaRua(rua) {
  const w = String(rua || '').trim().split(/\s+/);
  if (!w[0] || ['Trilha', 'Ponte'].includes(w[0]) || w[0].includes('-')) return '';
  const t = PREFIXOS.has(w[0]) && w.length > 1 ? w.slice(1).join(' ') : w.join(' ');
  return t.length >= 3 ? t : '';
}

/* Parecença entre dois textos (0 a 1), como a do difflib: 2 × letras em comum (pela maior sequência igual, repetida) / soma dos tamanhos. */
export function parecenca(a, b) {
  const comum = (x, y) => {
    if (!x || !y) return 0;
    let mel = 0, ia = 0, ib = 0;
    for (let i = 0; i < x.length; i++) for (let j = 0; j < y.length; j++) {
      let k = 0; while (i + k < x.length && j + k < y.length && x[i + k] === y[j + k]) k++;
      if (k > mel) { mel = k; ia = i; ib = j; }
    }
    return mel ? mel + comum(x.slice(0, ia), y.slice(0, ib)) + comum(x.slice(ia + mel), y.slice(ib + mel)) : 0;
  };
  return a.length + b.length ? (2 * comum(a, b)) / (a.length + b.length) : 1;
}

/* Escolhe nas respostas do ViaCEP as que são desta rua: nome igual; senão o mesmo nome sem o tipo ("Beco X" e "Rua X"),
   só se nenhuma outra rua da cidade tem esse nome; senão um nome quase igual (Maas/Maass), se for um só.
   unico: true quando só esta rua da cidade tem esse nome sem o tipo. */
export function casarCeps(rua, respostas, unico = true) {
  const lista = (Array.isArray(respostas) ? respostas : []).filter((y) => y && /^\d{5}-\d{3}$/.test(y.cep || ''));
  let achou = lista.filter((y) => normal(y.logradouro) === normal(rua));
  if (!achou.length && unico) {
    achou = lista.filter((y) => nucleo(y.logradouro) === nucleo(rua));
    if (new Set(achou.map((y) => y.logradouro)).size > 1) achou = [];
    if (!achou.length) {
      const nomes = [...new Set(lista.filter((y) => parecenca(nucleo(y.logradouro), nucleo(rua)) >= 0.88).map((y) => y.logradouro))];
      if (nomes.length === 1) achou = lista.filter((y) => y.logradouro === nomes[0]);
    }
  }
  const vistos = new Set();
  return achou.filter((y) => !vistos.has(y.cep) && vistos.add(y.cep)).map((y) => ({
    rua: rua.slice(0, 160), cep: y.cep, complemento: String(y.complemento || '').slice(0, 120),
    bairro: String(y.bairro || '').slice(0, 80), logradouro_fonte: String(y.logradouro || '').slice(0, 160),
  }));
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function perguntar(termo, sinal) {
  const url = 'https://viacep.com.br/ws/SC/Indaial/' + encodeURIComponent(termo) + '/json/';
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(url, { signal: sinal });
      if (r.ok) return await r.json();
    } catch (e) { if (sinal?.aborted) throw e; }
    await espera(1500 * (t + 1));
  }
  throw new Error('o ViaCEP não respondeu');
}

/* Procura no ViaCEP as ruas que ainda não têm CEP guardado e grava em ruas_ceps. Devolve quantas ruas ganharam CEP. */
export async function buscarCeps(sb, aviso = () => {}, sinal) {
  const ler = async (tabela, colunas) => {
    const out = [];
    for (let i = 0; i < 60; i++) {
      const { data, error } = await sb.from(tabela).select(colunas).range(i * 1000, i * 1000 + 999);
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  };
  const [ruas, ja] = await Promise.all([ler('enderecos', 'logradouro'), ler('ruas_ceps', 'rua')]);
  const tem = new Set(ja.map((c) => c.rua));
  const nucleos = new Map();
  for (const r of ruas) { const k = nucleo(r.logradouro); nucleos.set(k, (nucleos.get(k) || 0) + 1); }
  const faltam = ruas.filter((r) => !tem.has(r.logradouro) && termoDaRua(r.logradouro));
  let ganharam = 0, falhas = 0;
  for (let i = 0; i < faltam.length; i++) {
    if (sinal?.aborted) break;
    const rua = faltam[i].logradouro;
    aviso(`Buscando CEPs no ViaCEP: ${i + 1} de ${faltam.length} ruas sem CEP…`);
    let linhas = [];
    try { linhas = casarCeps(rua, await perguntar(termoDaRua(rua), sinal), nucleos.get(nucleo(rua)) === 1); }
    catch (e) { if (sinal?.aborted) break; falhas++; }
    if (linhas.length) {
      const { error } = await sb.from('ruas_ceps').upsert(linhas, { onConflict: 'rua,cep' });
      if (error) throw error;
      ganharam++;
    }
    await espera(200);
  }
  return { procuradas: faltam.length, ganharam, falhas, semCep: faltam.length - ganharam };
}
