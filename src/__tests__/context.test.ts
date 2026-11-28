import { describe, expect, it } from 'vitest';
import { summarizeNormals, weatherIsStale, weatherLook, weatherPromptLine } from '../services/weather';
import { holidayPromptLine } from '../services/holidays';
import { buildDayPrompt, buildDaysPrompt, parseDaysResponse, planBatches } from '../services/prompts';
import { checkOpening } from '../lib/opening';
import { DEFAULT_OPTIONS } from '../lib/storage';
import { addDays } from '../lib/time';
import type { DayWeather, Trip } from '../types';

const hotel = { name: 'Hotel', lat: 38.71, lng: -9.14, city: 'Lisboa' };
const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 't',
  name: 'Lisboa',
  mode: 'base',
  city: 'Lisboa',
  days: Array.from({ length: 5 }, (_, i) => ({ id: `d${i}`, date: addDays('2026-12-07', i), start: hotel, end: hotel, stops: [] })),
  options: DEFAULT_OPTIONS,
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

const rainy: DayWeather = { code: 63, tMax: 15, tMin: 10, rainProb: 85, kind: 'forecast', fetchedAt: 0 };

describe('météo', () => {
  it('codes WMO', () => {
    expect(weatherLook(0)).toBe('clear');
    expect(weatherLook(3)).toBe('cloudy');
    expect(weatherLook(63)).toBe('rain');
    expect(weatherLook(95)).toBe('storm');
  });
  it('pluie : privilégier l’intérieur', () => {
    expect(weatherPromptLine(rainy)).toMatch(/indoor/);
    expect(weatherPromptLine({ ...rainy, code: 0, rainProb: 0, tMax: 35 })).toMatch(/Very hot/);
    expect(weatherPromptLine(null)).toBeNull();
  });
  it('normales : moyenne et probabilité de pluie', () => {
    const n = summarizeNormals([
      { tMax: 20, tMin: 10, rainMm: 0 },
      { tMax: 22, tMin: 12, rainMm: 5 },
    ]);
    expect(n).toMatchObject({ tMax: 21, tMin: 11, rainProb: 50, code: 61 });
  });
  it('rafraîchissement', () => {
    const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    expect(weatherIsStale(future, null)).toBe(true);
    expect(weatherIsStale(future, { ...rainy, fetchedAt: Date.now() })).toBe(false);
    expect(weatherIsStale(future, { ...rainy, fetchedAt: Date.now() - 7 * 3600000 })).toBe(true);
    // Normale alors que la prévision est disponible : on rafraîchit.
    expect(weatherIsStale(future, { ...rainy, kind: 'normal', fetchedAt: Date.now() })).toBe(true);
    expect(weatherIsStale('2020-01-01', null)).toBe(false);
  });
});

describe('jours fériés', () => {
  it('consigne IA', () => {
    expect(holidayPromptLine({ name: 'Immaculate Conception', localName: 'Imaculada Conceição', regional: false })).toMatch(/PUBLIC HOLIDAY: Imaculada/);
    expect(holidayPromptLine({ name: 'X', localName: 'X', regional: true })).toMatch(/some regions/);
  });
  it('horaires avec règle PH : fermé le jour férié du pays', async () => {
    // 2026-12-08 (mardi) : Immaculée Conception, fériée au Portugal.
    const s = await checkOpening('Tu-Su 10:00-18:00; PH off', '2026-12-08', '11:00', 60, 38.7, -9.2, { countryCode: 'pt', holiday: true });
    expect(s?.kind).toBe('closed-day');
  });
  it('horaires sans règle PH un jour férié : à vérifier', async () => {
    const s = await checkOpening('Tu-Su 10:00-18:00', '2026-12-08', '11:00', 60, 38.7, -9.2, { countryCode: 'pt', holiday: true });
    expect(s).toMatchObject({ kind: 'ok', holidayUnsure: true });
  });
});

describe('moins d’appels IA', () => {
  it('lots de 3 jours en mode point fixe', () => {
    expect(planBatches(trip())).toEqual([[0, 1, 2], [3, 4]]);
  });
  it('roadtrip : un jour sans arrivée est généré seul', () => {
    const t = trip({
      mode: 'roadtrip',
      days: [
        { id: 'a', start: hotel, end: hotel, stops: [] },
        { id: 'b', start: hotel, stops: [] },
        { id: 'c', start: hotel, end: hotel, stops: [] },
      ],
    });
    expect(planBatches(t)).toEqual([[0], [1], [2]]);
  });
  it('prompt multi-jours : chaque jour, sa météo, ses fériés, les règles une seule fois', () => {
    const t = trip();
    t.days[0] = { ...t.days[0], weather: rainy };
    t.days[1] = { ...t.days[1], holiday: { name: 'Immaculate Conception', localName: 'Imaculada Conceição', regional: false } };
    const p = buildDaysPrompt(t, [0, 1, 2], 'fr', ['Torre de Belém']);
    expect(p).toContain('days 1, 2, 3');
    expect(p).toContain('Day 1 (Monday 2026-12-07)');
    expect(p).toContain('WEATHER');
    expect(p).toContain('PUBLIC HOLIDAY');
    expect(p).toContain('never repeat a place across days');
    expect(p.match(/neighbourhood by neighbourhood/g)).toHaveLength(1);
    expect(p).toContain('Torre de Belém');
  });
  it('prompt d’un seul jour inchangé dans sa forme', () => {
    expect(buildDaysPrompt(trip(), [1], 'fr', [])).toBe(buildDayPrompt({ trip: trip(), dayIndex: 1, language: 'fr', exclude: [] }));
  });
  it('réponse multi-jours : par numéro de jour, journées vides ignorées', () => {
    const stop = { name: 'Museu', description: '', lat: 38.7, lng: -9.1, city: 'Lisboa', category: 'museum', durationMin: 60, time: '10:00', meal: 'none', priceLevel: 0 };
    const text = JSON.stringify({ days: [{ day: 2, theme: 'B', stops: [stop] }, { day: 1, theme: 'A', stops: [stop] }, { day: 3, theme: 'C', stops: [] }] });
    let n = 0;
    const res = parseDaysResponse(text, [0, 1, 2], () => `s${n++}`);
    expect(res.get(0)?.theme).toBe('A');
    expect(res.get(1)?.theme).toBe('B');
    expect(res.has(2)).toBe(false);
  });
});
