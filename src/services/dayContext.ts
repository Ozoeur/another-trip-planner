/**
 * Contexte d'une journée : pays, jour férié et météo. Ne bloque jamais la génération :
 * en cas d'échec, la journée reste sans contexte.
 */
import type { Day, DayWeather, Place } from '../types';
import { countryCodeAt, holidayOn } from './holidays';
import { fetchWeather, weatherIsStale } from './weather';

/** Lieu de référence de la journée (hébergement d'arrivée, sinon départ, sinon première étape). */
export function dayAnchor(day: Day): Place | undefined {
  return day.end ?? day.start ?? (day.stops[0] ? { name: day.stops[0].name, lat: day.stops[0].lat, lng: day.stops[0].lng } : undefined);
}

export function needsContext(day: Day, now = Date.now()): boolean {
  if (!day.date || !dayAnchor(day)) return false;
  if (day.contextAt === undefined) return true;
  return weatherIsStale(day.date, day.weather, now);
}

/** Complète les journées données (indices) et renvoie le tableau de jours mis à jour. */
export async function enrichDays(days: Day[], indices: number[]): Promise<Day[]> {
  const todo = indices.filter((i) => days[i] && needsContext(days[i]));
  if (!todo.length) return days;
  const out = [...days];

  // Pays + jour férié, jour par jour (mis en cache).
  await Promise.all(
    todo.map(async (i) => {
      const d = out[i];
      const a = dayAnchor(d)!;
      try {
        const cc = d.countryCode ?? a.countryCode ?? d.start?.countryCode ?? (await countryCodeAt(a.lat, a.lng));
        const holiday = cc ? await holidayOn(d.date!, cc).catch(() => d.holiday ?? null) : null;
        out[i] = { ...out[i], countryCode: cc, holiday };
      } catch {
        /* sans pays : pas de jour férié */
      }
    }),
  );

  // Météo : une requête par lieu (arrondi à ~1 km) pour toutes ses dates.
  const groups = new Map<string, { lat: number; lng: number; idx: number[] }>();
  for (const i of todo) {
    if (!weatherIsStale(out[i].date, out[i].weather) && out[i].contextAt !== undefined) continue;
    const a = dayAnchor(out[i])!;
    const key = `${a.lat.toFixed(2)},${a.lng.toFixed(2)}`;
    const g = groups.get(key) ?? { lat: a.lat, lng: a.lng, idx: [] };
    g.idx.push(i);
    groups.set(key, g);
  }
  await Promise.all(
    [...groups.values()].map(async (g) => {
      let found: Record<string, DayWeather> = {};
      try {
        found = await fetchWeather(g.lat, g.lng, g.idx.map((i) => out[i].date!));
      } catch {
        /* Open-Meteo indisponible : on garde l'ancienne météo */
      }
      for (const i of g.idx) {
        const w = found[out[i].date!];
        if (w) out[i] = { ...out[i], weather: w };
      }
    }),
  );

  const now = Date.now();
  for (const i of todo) out[i] = { ...out[i], contextAt: now, weather: out[i].weather ?? null };
  return out;
}
