import type { Day, Leg, LegTransport, Stop, TravelMode, TripOptions } from '../types';
import { haversineKm, type LatLng } from './geo';
import { fromMinutes, toMinutes } from './time';

/** Mode de transport d'un tronçon selon la préférence et la distance. */
export function legTransport(mode: TravelMode, km: number): LegTransport {
  if (mode === 'car') return 'car';
  if (mode === 'walk') return 'walk';
  return km < 1.2 ? 'walk' : 'transit';
}

/** Estimation hors-ligne d'un tronçon (si le calcul d'itinéraire n'est pas disponible). */
export function estimateLeg(a: LatLng, b: LatLng, mode: TravelMode, roadtrip = false): Leg {
  const km = haversineKm(a, b) * 1.3;
  const transport = legTransport(mode, km);
  let minutes: number;
  if (transport === 'walk') minutes = (km / 4.5) * 60;
  else if (transport === 'transit') minutes = 10 + (km / 20) * 60;
  else minutes = 5 + (km / (roadtrip || km > 25 ? 70 : 30)) * 60;
  return { transport, minutes: Math.max(1, Math.round(minutes)), km: Math.round(km * 10) / 10, estimated: true };
}

/** Une étape « ancre » ne bouge pas lors de l'optimisation : repas ou heure imposée. */
export const isAnchor = (s: Stop) => !!s.meal || !!s.fixedTime;

function pathLength(points: LatLng[]): number {
  let d = 0;
  for (let i = 0; i < points.length - 1; i++) d += haversineKm(points[i], points[i + 1]);
  return d;
}

/**
 * Ordonne des étapes libres entre deux points fixes (from / to) pour minimiser la distance :
 * plus proche voisin puis 2-opt.
 */
export function orderBetween<T extends LatLng>(items: T[], from?: LatLng, to?: LatLng): T[] {
  if (items.length < 2) return [...items];
  const remaining = [...items];
  const ordered: T[] = [];
  let cur: LatLng = from ?? remaining[0];
  if (!from) ordered.push(remaining.shift()!);
  while (remaining.length) {
    let best = 0;
    let bestD = Infinity;
    remaining.forEach((p, i) => {
      const d = haversineKm(cur, p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    cur = remaining[best];
    ordered.push(remaining.splice(best, 1)[0]);
  }
  const full = (arr: T[]) => [...(from ? [from] : []), ...arr, ...(to ? [to] : [])];
  let improved = true;
  let route = ordered;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < route.length - 1; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const candidate = [...route.slice(0, i), ...route.slice(i, k + 1).reverse(), ...route.slice(k + 1)];
        if (pathLength(full(candidate)) + 1e-9 < pathLength(full(route))) {
          route = candidate;
          improved = true;
        }
      }
    }
  }
  return route;
}

/**
 * Optimise l'ordre des étapes d'une journée sans déplacer les ancres (repas, heures imposées).
 * Les étapes libres restent dans le segment où elles se trouvent.
 */
export function optimizeStops(stops: Stop[], start?: LatLng, end?: LatLng): Stop[] {
  const result: Stop[] = [];
  let segment: Stop[] = [];
  let from: LatLng | undefined = start;
  const flush = (to?: LatLng) => {
    result.push(...orderBetween(segment, from, to));
    segment = [];
  };
  for (const s of stops) {
    if (isAnchor(s)) {
      flush(s);
      result.push(s);
      from = s;
    } else {
      segment.push(s);
    }
  }
  flush(end);
  return result;
}

/** Points ordonnés d'une journée : départ, étapes, arrivée. */
export function dayPoints(day: Day): LatLng[] {
  return [...(day.start ? [day.start] : []), ...day.stops, ...(day.end ? [day.end] : [])];
}

/**
 * Calcule les heures d'arrivée à partir des trajets et des durées de visite.
 * Un repas n'est jamais servi avant son heure ; une heure imposée est respectée.
 * `legs[i]` = trajet vers le point i de dayPoints (legs[0] ignoré si départ).
 */
export function schedule(day: Day, legs: Leg[], options: TripOptions): Day {
  const hasStart = !!day.start;
  let clock = toMinutes(options.dayStart) ?? 9 * 60;
  const stops: Stop[] = day.stops.map((stop, i) => {
    const leg = legs[hasStart ? i + 1 : i];
    const isFirstNoStart = !hasStart && i === 0;
    if (leg && !isFirstNoStart) clock += leg.minutes;
    const fixed = toMinutes(stop.fixedTime);
    const mealTime = stop.meal ? toMinutes(options.meals[stop.meal]?.time) : null;
    if (fixed !== null) clock = Math.max(clock, fixed);
    else if (mealTime !== null) clock = Math.max(clock, mealTime);
    const time = fromMinutes(clock);
    clock += stop.durationMin;
    return { ...stop, leg: isFirstNoStart ? undefined : leg, time };
  });
  let endLeg: Leg | undefined;
  let endTime: string | undefined;
  if (day.end) {
    endLeg = legs[legs.length - 1];
    if (endLeg) clock += endLeg.minutes;
    endTime = fromMinutes(clock);
  }
  return { ...day, stops, endLeg, endTime };
}

export function totalDriveMinutes(day: Day): number {
  const legs = [...day.stops.map((s) => s.leg), day.endLeg].filter(Boolean) as Leg[];
  return legs.filter((l) => l.transport === 'car').reduce((a, l) => a + l.minutes, 0);
}

export function totalKm(day: Day): number {
  const legs = [...day.stops.map((s) => s.leg), day.endLeg].filter(Boolean) as Leg[];
  return Math.round(legs.reduce((a, l) => a + l.km, 0) * 10) / 10;
}

/** Heure de fin de journée (arrivée à l'hébergement ou fin de la dernière étape). */
export function dayFinishMinutes(day: Day): number | null {
  if (day.endTime) return toMinutes(day.endTime);
  const last = day.stops[day.stops.length - 1];
  const t = toMinutes(last?.time);
  return t === null ? null : t + (last?.durationMin ?? 0);
}

/** Insère les créneaux repas vides (quand l'IA ne remplit pas les repas) au bon endroit. */
export function insertMealPlaceholders(
  stops: Stop[],
  options: TripOptions,
  makeId: () => string,
  labels: Record<'breakfast' | 'lunch' | 'dinner', string>,
): Stop[] {
  const result = [...stops];
  (['breakfast', 'lunch', 'dinner'] as const).forEach((meal) => {
    const opt = options.meals[meal];
    if (!opt.enabled || result.some((s) => s.meal === meal)) return;
    const target = toMinutes(opt.time) ?? 0;
    // Position : après la dernière étape prévue avant l'heure du repas.
    let idx = result.findIndex((s) => (toMinutes(s.time) ?? 0) >= target);
    if (idx === -1) idx = result.length;
    const prev = result[idx - 1] ?? result[idx];
    result.splice(idx, 0, {
      id: makeId(),
      name: labels[meal],
      description: '',
      lat: prev?.lat ?? 0,
      lng: prev?.lng ?? 0,
      category: 'restaurant',
      durationMin: meal === 'breakfast' ? 45 : meal === 'lunch' ? 75 : 90,
      meal,
      placeholder: true,
    });
  });
  return result;
}
