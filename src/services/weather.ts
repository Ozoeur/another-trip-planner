/**
 * Météo gratuite Open-Meteo (sans clé) :
 * - prévision jusqu'à 15 jours ;
 * - au-delà, « normales » : moyenne des 3 dernières années autour de la même date (±3 jours).
 */
import type { DayWeather } from '../types';
import { addDays } from '../lib/time';

export const FORECAST_DAYS = 15;
const TIMEOUT = 10000;

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const daysFromToday = (iso: string) => Math.round((new Date(`${iso}T12:00:00`).getTime() - new Date(`${todayIso()}T12:00:00`).getTime()) / 86400000);

/** La prévision est-elle possible pour cette date ? */
export const isForecastable = (iso: string) => {
  const n = daysFromToday(iso);
  return n >= 0 && n <= FORECAST_DAYS;
};

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return res.json();
}

interface Daily {
  time: string[];
  weather_code?: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_probability_max?: (number | null)[];
  precipitation_sum?: (number | null)[];
}

const coords = (lat: number, lng: number) => `latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}`;

async function forecast(lat: number, lng: number, dates: string[]): Promise<Record<string, DayWeather>> {
  const sorted = [...dates].sort();
  const data = await getJson(
    `https://api.open-meteo.com/v1/forecast?${coords(lat, lng)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&start_date=${sorted[0]}&end_date=${sorted[sorted.length - 1]}`,
  );
  const d = data.daily as Daily;
  const out: Record<string, DayWeather> = {};
  d.time.forEach((t, i) => {
    if (!dates.includes(t)) return;
    out[t] = {
      code: d.weather_code?.[i] ?? 0,
      tMax: Math.round(d.temperature_2m_max[i]),
      tMin: Math.round(d.temperature_2m_min[i]),
      rainProb: Math.round(d.precipitation_probability_max?.[i] ?? 0),
      kind: 'forecast',
      fetchedAt: Date.now(),
    };
  });
  return out;
}

/** Résumé des normales pour une liste de jours observés (même date, années passées). */
export function summarizeNormals(samples: { tMax: number; tMin: number; rainMm: number }[]): Omit<DayWeather, 'fetchedAt' | 'kind'> | null {
  if (!samples.length) return null;
  const avg = (f: (s: (typeof samples)[number]) => number) => samples.reduce((a, s) => a + f(s), 0) / samples.length;
  const rainProb = Math.round((samples.filter((s) => s.rainMm >= 1).length / samples.length) * 100);
  // Code indicatif : pluie fréquente, nuageux ou plutôt beau.
  const code = rainProb >= 50 ? 61 : rainProb >= 25 ? 3 : 1;
  return { code, tMax: Math.round(avg((s) => s.tMax)), tMin: Math.round(avg((s) => s.tMin)), rainProb };
}

async function normals(lat: number, lng: number, dates: string[]): Promise<Record<string, DayWeather>> {
  const sorted = [...dates].sort();
  const thisYear = new Date().getFullYear();
  const series = await Promise.all(
    [1, 2, 3].map(async (back) => {
      // Même écart d'années pour toutes les dates : l'ordre est conservé (voyage à cheval sur deux années).
      const years = Number(sorted[0].slice(0, 4)) - thisYear + back;
      const shift = (iso: string, extra: number) =>
        addDays(`${Number(iso.slice(0, 4)) - years}${iso.slice(4)}`.replace(/-02-29$/, '-02-28'), extra);
      const data = await getJson(
        `https://archive-api.open-meteo.com/v1/archive?${coords(lat, lng)}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&start_date=${shift(sorted[0], -3)}&end_date=${shift(sorted[sorted.length - 1], 3)}`,
      );
      return { shift, d: data.daily as Daily };
    }),
  );
  const out: Record<string, DayWeather> = {};
  for (const date of dates) {
    const samples: { tMax: number; tMin: number; rainMm: number }[] = [];
    for (const { shift, d } of series) {
      const from = shift(date, -3);
      const to = shift(date, 3);
      d.time.forEach((t, i) => {
        if (t < from || t > to || d.temperature_2m_max[i] == null) return;
        samples.push({ tMax: d.temperature_2m_max[i], tMin: d.temperature_2m_min[i], rainMm: d.precipitation_sum?.[i] ?? 0 });
      });
    }
    const s = summarizeNormals(samples);
    if (s) out[date] = { ...s, kind: 'normal', fetchedAt: Date.now() };
  }
  return out;
}

/** Météo pour des dates à un même endroit. Les dates passées sont ignorées. */
export async function fetchWeather(lat: number, lng: number, dates: string[]): Promise<Record<string, DayWeather>> {
  const future = dates.filter((d) => daysFromToday(d) >= 0);
  const near = future.filter(isForecastable);
  const far = future.filter((d) => !isForecastable(d));
  const [a, b] = await Promise.all([near.length ? forecast(lat, lng, near) : {}, far.length ? normals(lat, lng, far) : {}]);
  return { ...a, ...b };
}

/** Faut-il rafraîchir la météo enregistrée ? */
export function weatherIsStale(date: string | undefined, w: DayWeather | null | undefined, now = Date.now()): boolean {
  if (!date || daysFromToday(date) < 0) return false;
  if (!w) return true;
  if (w.kind === 'normal') return isForecastable(date) || now - w.fetchedAt > 30 * 86400000;
  return now - w.fetchedAt > 6 * 3600000;
}

export type WeatherLook = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** Codes WMO -> grande famille. */
export function weatherLook(code: number): WeatherLook {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

export const WEATHER_EMOJI: Record<WeatherLook, string> = {
  clear: '☀️',
  partly: '⛅️',
  cloudy: '☁️',
  fog: '🌫️',
  drizzle: '🌦️',
  rain: '🌧️',
  snow: '🌨️',
  storm: '⛈️',
};

/** Consigne météo pour l'IA (en anglais). */
export function weatherPromptLine(w: DayWeather | null | undefined): string | null {
  if (!w) return null;
  const look = weatherLook(w.code);
  const label = w.kind === 'forecast' ? 'Weather forecast' : 'Typical weather for this date (no forecast yet)';
  const facts = `${look}, ${w.tMin}–${w.tMax}°C, ${w.rainProb}% chance of rain`;
  const wet = w.rainProb >= 60 || look === 'rain' || look === 'storm' || look === 'snow';
  let advice = 'Normal mix of indoor and outdoor visits.';
  if (wet) advice = 'Favour indoor places (museums, covered markets, churches, cafés, galleries); keep outdoor stops short and close to shelter.';
  else if (w.rainProb >= 35) advice = 'Possible showers: keep at least one indoor option in each part of the day.';
  else if (w.tMax >= 32) advice = 'Very hot: outdoor visits early morning or late afternoon, indoor or shaded places around midday.';
  else if (w.tMax <= 3) advice = 'Cold: limit long outdoor walks, plan warm indoor breaks.';
  else if (look === 'clear' || look === 'partly') advice = 'Good weather: favour parks, viewpoints, walks and outdoor terraces.';
  return `WEATHER: ${label}: ${facts}. ${advice}`;
}
