import type { Day, Leg, TravelMode, TripOptions } from '../types';
import { dayPoints, estimateLeg, legTransport, schedule } from '../lib/route';
import type { LatLng } from '../lib/geo';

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
  // legs[i] = trajet vers points[i]. schedule() attend la même convention.
  return { ...schedule(day, legs, options), geometry };
}
