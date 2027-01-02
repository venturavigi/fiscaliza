/* Previsão do tempo de Indaial (Open-Meteo, sem cadastro; só as coordenadas da cidade são enviadas).
   Contas sem tela, testadas em tests/vigilancia.test.mjs. */

export const URL_TEMPO = 'https://api.open-meteo.com/v1/forecast?latitude=-26.8978&longitude=-49.2317'
  + '&current=temperature_2m,apparent_temperature,weather_code,is_day&timezone=America%2FSao_Paulo&forecast_days=1';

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

const r = (n) => (n == null || Number.isNaN(n) ? null : Math.round(n));
/* O que o topo mostra: temperatura, sensação térmica e o tempo de agora (null se a resposta veio sem eles). */
export function tempoAgora(j) {
  const c = j?.current;
  return c?.temperature_2m == null ? null : { temp: r(c.temperature_2m), sensacao: r(c.apparent_temperature), codigo: c.weather_code, deDia: c.is_day !== 0 };
}

/* Só o aviso mais atual da Defesa Civil: o último que o INMET emitiu (o número do aviso cresce a cada emissão) e que ainda não terminou.
   agora = 'aaaa-mm-dd hh:mm' na hora de Brasília, como o INMET escreve. */
export function alertaMaisAtual(alertas, agora) {
  const valendo = (alertas || []).filter((a) => !a.fim || String(a.fim).slice(0, 16).replace('T', ' ') >= agora);
  return valendo.sort((a, b) => Number(b.id) - Number(a.id))[0] || null;
}
