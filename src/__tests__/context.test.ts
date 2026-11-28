import { describe, expect, it } from 'vitest';
import { summarizeNormals, weatherIsStale, weatherLook, weatherPromptLine } from '../services/weather';
import { holidayPromptLine } from '../services/holidays';
import { buildDayPrompt, buildDaysPrompt, buildNearbyPrompt, parseDaysResponse, parsePartial, planBatches } from '../services/prompts';
import { thinkingFor } from '../services/gemini';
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
    expect(planBatches(trip())).toEqual([[0], [1, 2, 3], [4]]);
    expect(planBatches(trip(), 3, false)).toEqual([[0, 1, 2], [3, 4]]);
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

describe('vitesse et ergonomie', () => {
  it('réponse partielle : étapes complètes seulement, thème lu', () => {
    const full = JSON.stringify({ theme: 'Alfama', stops: [{ name: 'A', lat: 1, lng: 2 }, { name: 'B', lat: 3, lng: 4 }] });
    const cut = full.slice(0, full.indexOf('"B"') + 5);
    const p = parsePartial(cut);
    expect(p).toHaveLength(1);
    expect(p[0].theme).toBe('Alfama');
    expect(p[0].stops.map((s) => s.name)).toEqual(['A']);
    expect(parsePartial(full)[0].stops).toHaveLength(2);
  });
  it('réponse partielle multi-jours', () => {
    const txt = JSON.stringify({ days: [{ day: 2, theme: 'X', stops: [{ name: 'A' }] }, { day: 3, theme: 'Y', stops: [{ name: 'B' }, { name: 'C "q"' }] }] });
    const p = parsePartial(txt);
    expect(p.map((d) => d.theme)).toEqual(['X', 'Y']);
    expect(p[1].stops.map((s) => s.name)).toEqual(['B', 'C "q"']);
  });
  it('réflexion minimale selon le modèle', () => {
    expect(thinkingFor('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 });
    expect(thinkingFor('gemini-3.8-flash')).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(thinkingFor('gemini-flash-latest')).toEqual({ thinkingLevel: 'MINIMAL' });
    expect(thinkingFor('gemini-2.0-flash')).toBeUndefined();
  });
  it('étapes épinglées et consigne dans le prompt', () => {
    const t = trip();
    t.days[0] = {
      ...t.days[0],
      stops: [{ id: 'p', name: 'Castelo de São Jorge', description: '', lat: 38.71, lng: -9.13, category: 'landmark', durationMin: 90, time: '10:00', pinned: true }],
    };
    const p = buildDayPrompt({ trip: t, dayIndex: 0, language: 'fr', exclude: [], instructions: 'plus de nature' });
    expect(p).toContain('ALREADY CHOSEN');
    expect(p).toContain('Castelo de São Jorge');
    expect(p).toContain('TRAVELLER\'S REQUEST');
    expect(p).toContain('plus de nature');
  });
});

describe('étape à proximité', () => {
  it('prompt : étape suivante, détour maximal, jour et exclusions', () => {
    const t = trip();
    const a = { id: 'a', name: 'Sé de Lisboa', description: '', lat: 38.7097, lng: -9.1334, category: 'landmark' as const, durationMin: 45, time: '10:00' };
    const b = { id: 'b', name: 'Miradouro de Santa Luzia', description: '', lat: 38.7118, lng: -9.1303, category: 'viewpoint' as const, durationMin: 30, time: '11:00' };
    t.days[0] = { ...t.days[0], stops: [a, b] };
    const p = buildNearbyPrompt(t, t.days[0], a, 'fr', ['Castelo de São Jorge']);
    expect(p).toContain('Suggest 3');
    expect(p).toContain('Miradouro de Santa Luzia');
    expect(p).toContain('2.5 km of detour');
    expect(p).toContain('Monday 2026-12-07');
    expect(p).toContain('Castelo de São Jorge');
  });
  it('sur place : le temps libre est imposé', () => {
    const t = trip();
    const a = { id: 'a', name: 'the traveller’s current position', description: '', lat: 38.71, lng: -9.13, category: 'other' as const, durationMin: 0, time: '15:10' };
    const b = { id: 'b', name: 'Miradouro de Santa Luzia', description: '', lat: 38.7118, lng: -9.1303, category: 'viewpoint' as const, durationMin: 30, time: '16:30' };
    t.days[0] = { ...t.days[0], stops: [a, b] };
    const p = buildNearbyPrompt(t, t.days[0], a, 'fr', [], 55);
    expect(p).toContain('about 55 minutes of free time');
    expect(p).toContain('15 to 45 minutes');
  });
});

describe('transports en commun', () => {
  it('date de recherche : vraie date si proche, sinon même jour de la semaine', async () => {
    const { transitQueryDate } = await import('../services/routing');
    expect(transitQueryDate('2026-12-07', '2026-11-28')).toBe('2026-12-07');
    // Très loin : le lundi suivant le 28/11/2026 (samedi) est le 30/11.
    expect(transitQueryDate('2027-06-07', '2026-11-28')).toBe('2026-11-30');
    expect(transitQueryDate(undefined, '2026-11-28')).toBe('2026-11-29');
  });
});
