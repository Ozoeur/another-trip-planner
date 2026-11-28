import { describe, expect, it } from 'vitest';
import { buildDayPrompt, parseDayResponse, sanitizeStop } from '../services/prompts';
import { DEFAULT_OPTIONS, mergeOptions, parseBackup, buildBackup } from '../lib/storage';
import { toMinutes } from '../lib/time';
import type { Trip } from '../types';

const hotel = { name: 'Hôtel Lumière', lat: 45.76, lng: 4.83, city: 'Lyon' };
const baseTrip = (over: Partial<Trip> = {}): Trip => ({
  id: 't',
  name: 'Lyon',
  mode: 'base',
  city: 'Lyon',
  days: [
    { id: 'd1', start: hotel, end: hotel, stops: [], theme: 'Vieux Lyon et Fourvière' },
    { id: 'd2', start: hotel, end: hotel, stops: [] },
  ],
  options: DEFAULT_OPTIONS,
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

describe('buildDayPrompt', () => {
  it('mode point fixe : boucle, quartiers, autres jours et exclusions', () => {
    const p = buildDayPrompt({ trip: baseTrip(), dayIndex: 1, language: 'fr', exclude: ['Musée des Confluences'] });
    expect(p).toContain('LOOP');
    expect(p).toContain('neighbourhood by neighbourhood');
    expect(p).toContain('Vieux Lyon et Fourvière');
    expect(p).toContain('Musée des Confluences');
    expect(p).toContain('lunch around 12:30');
    expect(p).toContain('dinner around 20:00');
    expect(p).not.toContain('breakfast around');
    expect(p).toContain('in French');
  });

  it('repas non remplis par l’IA', () => {
    const p = buildDayPrompt({ trip: baseTrip({ options: { ...DEFAULT_OPTIONS, aiFillsMeals: false } }), dayIndex: 0, language: 'en', exclude: [] });
    expect(p).toContain('Do NOT include any restaurant');
  });

  it('roadtrip sans arrivée : demande une étape et respecte la conduite max', () => {
    const trip = baseTrip({
      mode: 'roadtrip',
      days: [{ id: 'r1', start: { name: 'Annecy', lat: 45.9, lng: 6.12 }, stops: [] }],
      options: { ...DEFAULT_OPTIONS, maxDriveHours: 3, lodgingPref: 'camping' },
    });
    const p = buildDayPrompt({ trip, dayIndex: 0, language: 'fr', exclude: [] });
    expect(p).toContain('ROAD TRIP');
    expect(p).toContain('suggestedEnd');
    expect(p).toContain('a campsite');
    expect(p).toContain('under 3 hours');
  });

  it('roadtrip avec départ = arrivée : redevient une boucle', () => {
    const trip = baseTrip({ mode: 'roadtrip', days: [{ id: 'r1', start: hotel, end: hotel, stops: [] }] });
    expect(buildDayPrompt({ trip, dayIndex: 0, language: 'fr', exclude: [] })).toContain('LOOP');
  });
});

describe('parse / sanitize', () => {
  let n = 0;
  const id = () => `s${n++}`;
  it('rejette les étapes sans coordonnées valides', () => {
    expect(sanitizeStop({ name: 'X', lat: 0, lng: 0 }, id)).toBeNull();
    expect(sanitizeStop({ name: '', lat: 45, lng: 4 }, id)).toBeNull();
  });
  it('normalise repas et prix', () => {
    const s = sanitizeStop({ name: 'Bouchon', lat: 45.7, lng: 4.8, category: 'other', meal: 'lunch', priceLevel: 2, durationMin: 0 }, id)!;
    expect(s.category).toBe('restaurant');
    expect(s.meal).toBe('lunch');
    expect(s.priceLevel).toBe(2);
    expect(s.durationMin).toBe(75);
  });
  it('parse une journée et l’étape proposée', () => {
    const d = parseDayResponse(
      JSON.stringify({ theme: 'T', stops: [{ name: 'A', lat: 45, lng: 4, meal: 'none' }], suggestedEnd: { name: 'Camping', lat: 44, lng: 5, city: 'Die' } }),
      id,
    );
    expect(d.stops).toHaveLength(1);
    expect(d.stops[0].meal).toBeUndefined();
    expect(d.suggestedEnd?.name).toBe('Camping');
  });
});

describe('storage', () => {
  it('complète des options partielles', () => {
    const o = mergeOptions({ pace: 'relaxed', meals: { lunch: { enabled: false, time: '13:00' } } } as never);
    expect(o.pace).toBe('relaxed');
    expect(o.meals.lunch.enabled).toBe(false);
    expect(o.meals.dinner.enabled).toBe(true);
  });
  it('export puis import', () => {
    const backup = buildBackup([baseTrip()], { Lyon: ['Fourvière'] });
    const back = parseBackup(JSON.stringify(backup));
    expect(back.trips[0].id).toBe('t');
    expect(back.visited.Lyon).toEqual(['Fourvière']);
    expect(() => parseBackup('{"foo":1}')).toThrow();
  });
});

describe('toMinutes', () => {
  it.each([
    ['09:30', 570],
    ['9h30', 570],
    ['9:30 PM', 1290],
    ['12 am', 0],
    ['25:00', null],
    ['', null],
  ])('%s', (input, expected) => expect(toMinutes(input)).toBe(expected));
});

describe('extractJson / errorDetail', async () => {
  const { extractJson, errorDetail } = await import('../services/gemini');
  it('retire les blocs markdown', () => {
    expect(JSON.parse(extractJson('```json\n{"a":1}\n```'))).toEqual({ a: 1 });
    expect(JSON.parse(extractJson('Voici : {"a":2} merci'))).toEqual({ a: 2 });
  });
  it('lit le message d’une erreur Google', () => {
    const err = new Error('{"error":{"code":429,"message":"You exceeded your current quota.\\nMore","status":"RESOURCE_EXHAUSTED"}}');
    expect(errorDetail(err)).toBe('You exceeded your current quota.');
  });
});

describe('pickFlashModel', async () => {
  const { pickFlashModel } = await import('../services/gemini');
  const m = (ids: string[]) => ids.map((id) => ({ id, label: id }));
  it('préfère l’alias -latest, puis le plus récent stable', () => {
    expect(pickFlashModel(m(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-3-flash-preview']))).toBe('gemini-flash-latest');
    expect(pickFlashModel(m(['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3-flash']))).toBe('gemini-3-flash');
    expect(pickFlashModel(m(['gemini-2.5-flash', 'gemini-2.5-flash-lite']), true)).toBe('gemini-2.5-flash-lite');
    expect(pickFlashModel(m(['gemini-2.5-pro']))).toBeUndefined();
  });
});
