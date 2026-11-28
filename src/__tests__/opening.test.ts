import { describe, expect, it } from 'vitest';
import { checkOpening } from '../lib/opening';
import { matchElement, nameSimilarity } from '../services/openingHours';
import { buildDayPrompt } from '../services/prompts';
import { DEFAULT_OPTIONS } from '../lib/storage';

// 2026-12-07 est un lundi.
describe('checkOpening', () => {
  const museum = 'Tu-Su 10:00-18:00';
  it('fermé le lundi', async () => {
    expect((await checkOpening(museum, '2026-12-07', '11:00', 90, 48.86, 2.33))?.kind).toBe('closed-day');
  });
  it('ouvert le mardi à 11 h', async () => {
    expect((await checkOpening(museum, '2026-12-08', '11:00', 90, 48.86, 2.33))?.kind).toBe('ok');
  });
  it('fermé avant l’ouverture, avec heure d’ouverture', async () => {
    const s = await checkOpening(museum, '2026-12-08', '09:00', 60, 48.86, 2.33);
    expect(s).toMatchObject({ kind: 'closed-at-time', opensAt: '10:00' });
  });
  it('ferme pendant la visite', async () => {
    const s = await checkOpening(museum, '2026-12-08', '17:00', 120, 48.86, 2.33);
    expect(s).toMatchObject({ kind: 'closes-early', closesAt: '18:00' });
  });
  it('sans date : inconnu, horaires lisibles', async () => {
    const s = await checkOpening(museum, undefined, '17:00', 60, 48.86, 2.33);
    expect(s?.kind).toBe('unknown');
    expect(s?.hours).toBeTruthy();
  });
  it('valeur invalide : null', async () => {
    expect(await checkOpening('n’importe quoi', '2026-12-08', '10:00', 60, 48.86, 2.33)).toBeNull();
  });
});

describe('correspondance des noms OSM', () => {
  it('compare sans accents ni articles', () => {
    expect(nameSimilarity('Mosteiro dos Jerónimos', 'Mosteiro dos Jeronimos')).toBe(1);
    expect(nameSimilarity('Musée du Louvre', 'Louvre')).toBeGreaterThanOrEqual(0.6);
    expect(nameSimilarity('Café de Flore', 'Les Deux Magots')).toBe(0);
  });
  it('choisit l’objet proche au bon nom', () => {
    const target = { id: 's', name: 'Musée d’Orsay', lat: 48.86, lng: 2.3266 };
    const v = matchElement(target, [
      { lat: 48.8601, lon: 2.3266, tags: { name: 'Café Campana', opening_hours: 'Mo-Su 08:00-20:00' } },
      { center: { lat: 48.86, lon: 2.3265 }, tags: { name: "Musée d'Orsay", opening_hours: 'Tu-Su 09:30-18:00' } },
      { lat: 48.9, lon: 2.4, tags: { name: "Musée d'Orsay", opening_hours: 'faux' } },
    ]);
    expect(v).toBe('Tu-Su 09:30-18:00');
  });
});

describe('prompt et horaires', () => {
  it('mentionne le jour et les horaires', () => {
    const hotel = { name: 'H', lat: 48.86, lng: 2.33 };
    const p = buildDayPrompt({
      trip: { id: 't', name: 'Paris', mode: 'base', city: 'Paris', days: [{ id: 'd', date: '2026-12-07', start: hotel, end: hotel, stops: [] }], options: DEFAULT_OPTIONS, createdAt: 0, updatedAt: 0 },
      dayIndex: 0,
      language: 'fr',
      exclude: [],
    });
    expect(p).toContain('open on Monday');
  });
});
