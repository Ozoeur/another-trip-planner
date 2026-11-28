import { describe, expect, it } from 'vitest';
import { estimateLeg, insertMealPlaceholders, optimizeStops, orderBetween, schedule } from '../lib/route';
import { DEFAULT_OPTIONS } from '../lib/storage';
import type { Day, Leg, Stop } from '../types';

const stop = (id: string, lat: number, lng: number, extra: Partial<Stop> = {}): Stop => ({
  id,
  name: id,
  description: '',
  lat,
  lng,
  category: 'activity',
  durationMin: 60,
  ...extra,
});

describe('orderBetween', () => {
  it('ordonne les points le long d’une ligne entre départ et arrivée', () => {
    const pts = [stop('c', 0, 3), stop('a', 0, 1), stop('d', 0, 4), stop('b', 0, 2)];
    const ordered = orderBetween(pts, { lat: 0, lng: 0 }, { lat: 0, lng: 5 });
    expect(ordered.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('ferme une boucle sans croisement', () => {
    const home = { lat: 0, lng: 0 };
    const pts = [stop('ne', 1, 1), stop('sw', -1, -1), stop('nw', 1, -1), stop('se', -1, 1)];
    const ids = orderBetween(pts, home, home).map((s) => s.id);
    // Le tour doit suivre le périmètre : nw et sw ne sont jamais séparés par ne/se.
    const pos = (id: string) => ids.indexOf(id);
    expect(Math.abs(pos('nw') - pos('ne')) === 1 || Math.abs(pos('nw') - pos('sw')) === 1).toBe(true);
    expect(Math.abs(pos('ne') - pos('sw'))).not.toBe(1);
  });
});

describe('optimizeStops', () => {
  it('ne déplace jamais les repas', () => {
    const stops = [
      stop('b', 0, 2),
      stop('a', 0, 1),
      stop('lunch', 0, 3, { meal: 'lunch', category: 'restaurant' }),
      stop('d', 0, 5),
      stop('c', 0, 4),
    ];
    const out = optimizeStops(stops, { lat: 0, lng: 0 }, { lat: 0, lng: 0 });
    expect(out[2].id).toBe('lunch');
    expect(out.slice(0, 2).map((s) => s.id)).toEqual(['a', 'b']);
    expect(new Set(out.map((s) => s.id))).toEqual(new Set(stops.map((s) => s.id)));
  });
});

describe('schedule', () => {
  const leg = (minutes: number): Leg => ({ transport: 'walk', minutes, km: 1, estimated: false });

  it('enchaîne trajets et durées, et attend l’heure du repas', () => {
    const day: Day = {
      id: 'd',
      start: { name: 'Hôtel', lat: 0, lng: 0 },
      end: { name: 'Hôtel', lat: 0, lng: 0 },
      stops: [stop('a', 0, 1, { durationMin: 90 }), stop('lunch', 0, 2, { meal: 'lunch', durationMin: 60 })],
    };
    const out = schedule(day, [undefined as unknown as Leg, leg(15), leg(10), leg(20)], DEFAULT_OPTIONS);
    expect(out.stops[0].time).toBe('09:15');
    // 09:15 + 90 + 10 = 10:55, mais le déjeuner est à 12:30
    expect(out.stops[1].time).toBe('12:30');
    expect(out.endTime).toBe('13:50');
  });

  it('respecte une heure imposée', () => {
    const day: Day = { id: 'd', stops: [stop('a', 0, 1, { fixedTime: '14:00' })] };
    const out = schedule(day, [undefined as unknown as Leg], DEFAULT_OPTIONS);
    expect(out.stops[0].time).toBe('14:00');
    expect(out.stops[0].leg).toBeUndefined();
  });
});

describe('estimateLeg', () => {
  it('choisit la marche pour les courtes distances en mode transports', () => {
    expect(estimateLeg({ lat: 48.85, lng: 2.35 }, { lat: 48.851, lng: 2.351 }, 'transit').transport).toBe('walk');
    expect(estimateLeg({ lat: 48.85, lng: 2.35 }, { lat: 48.88, lng: 2.3 }, 'transit').transport).toBe('transit');
  });
});

describe('insertMealPlaceholders', () => {
  it('insère les créneaux repas au bon moment', () => {
    const opts = { ...DEFAULT_OPTIONS, aiFillsMeals: false };
    const stops = [stop('a', 0, 1, { time: '10:00' }), stop('b', 0, 2, { time: '15:00' }), stop('c', 0, 3, { time: '21:00' })];
    let n = 0;
    const out = insertMealPlaceholders(stops, opts, () => `m${n++}`, { breakfast: 'B', lunch: 'L', dinner: 'D' });
    expect(out.map((s) => s.meal ?? s.id)).toEqual(['a', 'lunch', 'b', 'dinner', 'c']);
    expect(out[1].placeholder).toBe(true);
  });
});
