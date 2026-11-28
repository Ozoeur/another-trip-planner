import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildChain, cooldownMs, generateDay } from '../services/gemini';
import { pickProviderModel, providerMeta } from '../services/providers';
import { DEFAULT_OPTIONS, DEFAULT_SETTINGS } from '../lib/storage';
import type { Settings, Trip } from '../types';

const settings = (patch: Partial<Settings['providers']> = {}, apiKey = ''): Settings => ({
  ...DEFAULT_SETTINGS,
  apiKey,
  providers: {
    ...DEFAULT_SETTINGS.providers,
    ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, { ...DEFAULT_SETTINGS.providers[k as 'groq'], ...v }])),
  },
});

const hotel = { name: 'Hôtel', lat: 45.76, lng: 4.83 };
const trip: Trip = {
  id: 't',
  name: 'Lyon',
  mode: 'base',
  city: 'Lyon',
  days: [{ id: 'd', start: hotel, end: hotel, stops: [] }],
  options: DEFAULT_OPTIONS,
  createdAt: 0,
  updatedAt: 0,
};
const dayJson = JSON.stringify({ theme: 'Presqu’île', stops: [{ name: 'Place Bellecour', lat: 45.757, lng: 4.832, meal: 'none' }] });

afterEach(() => vi.unstubAllGlobals());

describe('buildChain', () => {
  it('Gemini d’abord, puis les fournisseurs qui ont une clé, dans l’ordre', () => {
    const chain = buildChain(settings({ mistral: { apiKey: 'm', model: '' }, groq: { apiKey: 'g', model: 'x' } }, 'gem'));
    expect(chain.map((a) => a.provider)).toEqual(['gemini', 'gemini', 'groq', 'mistral']);
    expect(chain[3].model).toBe('mistral-small-latest'); // modèle vide -> défaut
  });
  it('vide sans aucune clé', () => {
    expect(buildChain(settings())).toEqual([]);
  });
});

describe('cooldownMs', () => {
  it('utilise le délai indiqué par le fournisseur', () => {
    expect(cooldownMs('Please retry in 37.5s.')).toBe(39500);
    expect(cooldownMs('Rate limit reached. Please try again in 1m30s')).toBe(92000);
  });
  it('quota journalier : 1 h ; sinon 2 min', () => {
    expect(cooldownMs('Quota exceeded for metric: generate_content_free_tier_requests, limit: 20 PerDay')).toBe(3600000);
    expect(cooldownMs('Too many requests')).toBe(120000);
  });
});

describe('pickProviderModel', () => {
  it('suit l’ordre de préférence', () => {
    expect(pickProviderModel(providerMeta('groq'), ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile'])).toBe('llama-3.3-70b-versatile');
    expect(pickProviderModel(providerMeta('openrouter'), ['x:free', 'openrouter/free'])).toBe('openrouter/free');
  });
});

describe('bascule entre fournisseurs', () => {
  it('quota chez Groq -> Mistral répond', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url.includes('provider=groq')) return new Response('{"error":{"message":"Rate limit reached, try again in 5s"}}', { status: 429 });
        return new Response(JSON.stringify({ choices: [{ message: { content: dayJson } }] }), { status: 200 });
      }),
    );
    const fallbacks: string[] = [];
    const res = await generateDay(settings({ groq: { apiKey: 'g', model: 'm1' }, mistral: { apiKey: 'k', model: 'm2' } }), trip, 0, [], { onFallback: (l) => fallbacks.push(l) });
    expect(res.stops[0].name).toBe('Place Bellecour');
    expect(calls[0]).toContain('/api/llm?provider=groq');
    expect(calls[1]).toBe('https://api.mistral.ai/v1/chat/completions');
    expect(fallbacks).toEqual(['Mistral (m2)']);
  });

  it('tous en quota -> erreur QUOTA détaillée', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"message":"quota"}}', { status: 429 })));
    await expect(generateDay(settings({ openrouter: { apiKey: 'o', model: 'openrouter/free' } }), trip, 0, [])).rejects.toMatchObject({ code: 'QUOTA' });
  });
});

describe('relais /api/llm', () => {
  it('origines autorisées', async () => {
    const { isAllowedOrigin } = await import('../../api/_relay');
    expect(isAllowedOrigin('https://another-trip-planner.vercel.app', '')).toBe(true);
    expect(isAllowedOrigin('https://another-trip-planner-git-main-ozoeur.vercel.app', '')).toBe(true);
    expect(isAllowedOrigin('http://localhost:5174', '')).toBe(true);
    expect(isAllowedOrigin('https://evil.example.com', '')).toBe(false);
    expect(isAllowedOrigin(null, '')).toBe(false);
    expect(isAllowedOrigin('https://mon-site.fr', 'https://mon-site.fr')).toBe(true);
  });
  it('limite de débit par IP', async () => {
    const { rateLimited } = await import('../../api/_relay');
    const now = 1_000_000;
    for (let i = 0; i < 40; i++) expect(rateLimited('1.2.3.4', now)).toBe(false);
    expect(rateLimited('1.2.3.4', now)).toBe(true);
    expect(rateLimited('1.2.3.4', now + 6 * 60 * 1000)).toBe(false);
  });
});
