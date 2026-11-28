import type { Day, Leg, TravelMode, TripOptions } from '../types';
import { dayPoints, estimateLeg, legTransport, schedule } from '../lib/route';
import type { LatLng } from '../lib/geo';
import { addDays, toMinutes } from '../lib/time';

/** Serveurs OSRM gratuits de la FOSSGIS (données OpenStreetMap). */
const OSRM = {
  car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
  foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
} as const;

interface OsrmResponse {
  code: string;
  routes?: { geometry: { coordinates: [number, number][] }; legs: { duration: number; distance: number }[] }[];
}

const cache = new Map<string, { legs: { minutes: number; km: number }[]; geometry: [number, number][] }>();

async function osrmRoute(points: LatLng[], profile: keyof typeof OSRM) {
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const url = `${OSRM[profile]}${coords}?overview=full&geometries=geojson&steps=false`;
  if (cache.has(url)) return cache.get(url)!;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = (await res.json()) as OsrmResponse;
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route) throw new Error(`OSRM ${data.code}`);
    const result = {
      legs: route.legs.map((l) => ({ minutes: l.duration / 60, km: l.distance / 1000 })),
      geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
    };
    cache.set(url, result);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function toLeg(mode: TravelMode, minutes: number, km: number): Leg {
  const transport = legTransport(mode, km);
  // Pas de calcul transports en commun gratuit : estimation à partir de la distance piétonne.
  const m = transport === 'transit' ? 10 + (km / 20) * 60 : minutes;
  return { transport, minutes: Math.max(1, Math.round(m)), km: Math.round(km * 10) / 10, estimated: transport === 'transit' };
}

/* ---------- Transports en commun : Transitous (MOTIS, gratuit, données ouvertes) ---------- */

const TRANSITOUS = 'https://api.transitous.org/api/v1/plan';
const transitCache = new Map<string, Promise<{ minutes: number; lines: string; transit: boolean } | null>>();

interface MotisLeg {
  mode: string;
  routeShortName?: string;
  duration: number;
}
interface MotisPlan {
  itineraries?: { duration: number; legs: MotisLeg[] }[];
}

const MODE_LABEL: Record<string, string> = {
  BUS: 'Bus',
  TRAM: 'Tram',
  SUBWAY: 'Métro',
  METRO: 'Métro',
  RAIL: 'Train',
  REGIONAL_RAIL: 'Train',
  REGIONAL_FAST_RAIL: 'Train',
  HIGHSPEED_RAIL: 'Train',
  LONG_DISTANCE: 'Train',
  SUBURBAN: 'Train',
  FERRY: 'Ferry',
  CABLE_CAR: 'Funiculaire',
  FUNICULAR: 'Funiculaire',
  COACH: 'Car',
};

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Date de recherche : la vraie date si les horaires sont publiés (dans les 45 jours),
 * sinon le même jour de la semaine dans la semaine qui vient (horaires comparables).
 */
export function transitQueryDate(date: string | undefined, today = todayIso()): string {
  const diff = date ? Math.round((new Date(`${date}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86400000) : -1;
  if (date && diff >= 0 && diff <= 45) return date;
  const target = date ? new Date(`${date}T12:00:00`).getDay() : (new Date(`${today}T12:00:00`).getDay() + 1) % 7;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    if (new Date(`${d}T12:00:00`).getDay() === target) return d;
  }
  return addDays(today, 1);
}

/** Trajet en transports en commun au départ de `a` à l'heure locale `time` (minutes). */
async function transitLeg(a: LatLng, b: LatLng, date: string, time: number) {
  const key = `${a.lat.toFixed(4)},${a.lng.toFixed(4)}>${b.lat.toFixed(4)},${b.lng.toFixed(4)}@${date}T${Math.floor(time / 30)}`;
  if (!transitCache.has(key)) {
    transitCache.set(
      key,
      (async () => {
        // Fuseau approché d'après la longitude (suffisant pour choisir les bons horaires).
        const offset = Math.round(a.lng / 15);
        const [y, m, d] = date.split('-').map(Number);
        const iso = new Date(Date.UTC(y, m - 1, d, 0, time - offset * 60)).toISOString();
        const url = `${TRANSITOUS}?fromPlace=${a.lat.toFixed(6)},${a.lng.toFixed(6)}&toPlace=${b.lat.toFixed(6)},${b.lng.toFixed(6)}&time=${iso}&numItineraries=3`;
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
          if (!res.ok) return null;
          const plan = (await res.json()) as MotisPlan;
          const best = (plan.itineraries ?? []).sort((x, y2) => x.duration - y2.duration)[0];
          if (!best) return null;
          const ride = best.legs.filter((l) => l.mode !== 'WALK');
          const lines = ride.map((l) => `${MODE_LABEL[l.mode] ?? l.mode}${l.routeShortName ? ` ${l.routeShortName}` : ''}`).join(' · ');
          return { minutes: Math.max(1, Math.round(best.duration / 60)), lines, transit: ride.length > 0 };
        } catch {
          return null;
        }
      })(),
    );
  }
  return transitCache.get(key)!;
}

/** Remplace les estimations « transports » par les trajets Transitous (4 requêtes à la fois). */
async function refineTransit(day: Day, points: LatLng[], legs: Leg[], options: TripOptions): Promise<Leg[]> {
  const idx = legs.map((l, i) => (l?.transport === 'transit' ? i : -1)).filter((i) => i > 0);
  if (!idx.length) return legs;
  const first = schedule(day, legs, options);
  const hasStart = !!day.start;
  const date = transitQueryDate(day.date);
  // Heure de départ du point i-1 : départ de l'hébergement, ou fin de l'étape précédente.
  const departure = (i: number) => {
    const prevStop = first.stops[hasStart ? i - 2 : i - 1];
    if (!prevStop) return toMinutes(options.dayStart) ?? 540;
    return (toMinutes(prevStop.time) ?? 540) + prevStop.durationMin;
  };
  const out = [...legs];
  for (let k = 0; k < idx.length; k += 4) {
    await Promise.all(
      idx.slice(k, k + 4).map(async (i) => {
        const r = await transitLeg(points[i - 1], points[i], date, departure(i));
        if (!r) return;
        const walk = legs[i];
        out[i] = r.transit
          ? { ...walk, minutes: r.minutes, estimated: false, lines: r.lines }
          : { ...walk, transport: 'walk', minutes: r.minutes, estimated: false };
      }),
    );
  }
  return out;
}

/**
 * Calcule les trajets réels (OSRM) et les horaires d'une journée.
 * En cas d'échec, retombe sur une estimation à vol d'oiseau et des lignes droites.
 */
export async function routeDay(day: Day, options: TripOptions, mode: TravelMode, roadtrip: boolean): Promise<Day> {
  const points = dayPoints(day);
  if (points.length === 0) return { ...day, geometry: [] };
  const travel: TravelMode = roadtrip ? 'car' : mode;
  let legs: Leg[];
  let geometry: [number, number][];
  try {
    if (points.length < 2) throw new Error('single point');
    const r = await osrmRoute(points, travel === 'car' ? 'car' : 'foot');
    legs = [undefined as unknown as Leg, ...r.legs.map((l) => toLeg(travel, l.minutes, l.km))];
    geometry = r.geometry;
  } catch {
    legs = [undefined as unknown as Leg, ...points.slice(1).map((p, i) => estimateLeg(points[i], p, travel, roadtrip))];
    geometry = points.map((p) => [p.lat, p.lng] as [number, number]);
  }
  if (travel === 'transit') legs = await refineTransit(day, points, legs, options);
  // legs[i] = trajet vers points[i]. schedule() attend la même convention.
  return { ...schedule(day, legs, options), geometry };
}
