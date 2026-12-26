/* Previsão do tempo de Indaial (Open-Meteo, sem cadastro; só as coordenadas da cidade são enviadas).
   Contas sem tela, testadas em tests/vigilancia.test.mjs. */

export const URL_TEMPO = 'https://api.open-meteo.com/v1/forecast?latitude=-26.8978&longitude=-49.2317'
  + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day'
  + '&hourly=temperature_2m,precipitation_probability,wind_speed_10m,weather_code,is_day'
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&timezone=America%2FSao_Paulo&forecast_days=8';

/* Código do tempo (WMO) → desenho e descrição. À noite, céu limpo e poucas nuvens viram lua. */
const TEMPO = { 0: ['☀️', 'Céu limpo'], 1: ['🌤️', 'Poucas nuvens'], 2: ['⛅', 'Parcialmente nublado'], 3: ['☁️', 'Nublado'], 45: ['🌫️', 'Neblina'], 48: ['🌫️', 'Neblina'],
  51: ['🌦️', 'Garoa fraca'], 53: ['🌦️', 'Garoa'], 55: ['🌧️', 'Garoa forte'], 56: ['🌧️', 'Garoa gelada'], 57: ['🌧️', 'Garoa gelada'],
  61: ['🌦️', 'Chuva fraca'], 63: ['🌧️', 'Chuva'], 65: ['🌧️', 'Chuva forte'], 66: ['🌧️', 'Chuva gelada'], 67: ['🌧️', 'Chuva gelada'],
  71: ['🌨️', 'Neve fraca'], 73: ['🌨️', 'Neve'], 75: ['🌨️', 'Neve forte'], 77: ['🌨️', 'Neve'],
  80: ['🌦️', 'Pancadas de chuva'], 81: ['🌧️', 'Pancadas de chuva'], 82: ['⛈️', 'Pancadas fortes'], 85: ['🌨️', 'Pancadas de neve'], 86: ['🌨️', 'Pancadas de neve'],
  95: ['⛈️', 'Trovoadas'], 96: ['⛈️', 'Trovoadas com granizo'], 99: ['⛈️', 'Trovoadas com granizo'] };
export function tempoDe(codigo, dia = true) {
  const [ic, txt] = TEMPO[codigo] || ['🌡️', ''];
  if (!dia && (codigo === 0)) return ['🌙', txt];
  if (!dia && (codigo === 1 || codigo === 2)) return ['☁️', txt];
  return [ic, txt];
}

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const CURTOS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const semana = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
export const nomeDia = (iso) => DIAS[semana(iso)];
export const diaCurto = (iso) => CURTOS[semana(iso)];

const r = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n));

/* Organiza a resposta do Open-Meteo:
   - atual: temperatura, sensação térmica, umidade, vento e chance de chuva da hora de agora;
   - horas: todas as horas dos 8 dias (para o gráfico);
   - dias: os 8 dias com máxima, mínima e chance de chuva. */
export function organizarPrevisao(j) {
  const c = j.current || {}, h = j.hourly || { time: [] }, d = j.daily || { time: [] };
  const horas = h.time.map((t, i) => ({ t, dia: t.slice(0, 10), hora: Number(t.slice(11, 13)), codigo: h.weather_code?.[i], temp: r(h.temperature_2m?.[i]),
    chuva: r(h.precipitation_probability?.[i]), vento: r(h.wind_speed_10m?.[i]), deDia: h.is_day ? h.is_day[i] === 1 : true }));
  const dias = d.time.map((t, i) => ({ dia: t, codigo: d.weather_code?.[i], max: r(d.temperature_2m_max?.[i]), min: r(d.temperature_2m_min?.[i]), chuva: r(d.precipitation_probability_max?.[i]) }));
  const quando = c.time || horas[0]?.t || '';
  const daHora = horas.find((x) => x.t.slice(0, 13) === quando.slice(0, 13));
  const atual = c.time ? { quando, temp: r(c.temperature_2m), sensacao: r(c.apparent_temperature), umidade: r(c.relative_humidity_2m), vento: r(c.wind_speed_10m),
    codigo: c.weather_code, deDia: c.is_day !== 0, chuva: daHora?.chuva ?? null } : null;
  return { atual, horas, dias };
}

/* Só o aviso mais atual da Defesa Civil: o último que o INMET emitiu (o número do aviso cresce a cada emissão) e que ainda não terminou.
   agora = 'aaaa-mm-dd hh:mm' na hora de Brasília, como o INMET escreve. */
export function alertaMaisAtual(alertas, agora) {
  const valendo = (alertas || []).filter((a) => !a.fim || String(a.fim).slice(0, 16).replace('T', ' ') >= agora);
  return valendo.sort((a, b) => Number(b.id) - Number(a.id))[0] || null;
}

/* As 24 horas mostradas no gráfico: hoje, a partir da hora de agora; outro dia, de 0h a 23h. */
export function horasDoGrafico(p, dia) {
  if (!p?.horas?.length) return [];
  const hoje = p.atual?.quando?.slice(0, 10) || p.horas[0].dia;
  if (dia && dia !== hoje) return p.horas.filter((x) => x.dia === dia);
  const agora = (p.atual?.quando || p.horas[0].t).slice(0, 13);
  const i = Math.max(0, p.horas.findIndex((x) => x.t.slice(0, 13) === agora));
  return p.horas.slice(i, i + 24);
}
