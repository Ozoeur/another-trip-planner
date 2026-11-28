import { haversineKm } from '../lib/geo';

/** Horaires d'ouverture OpenStreetMap via Overpass (gratuit, sans clé). Une requête par journée. */
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const CACHE_KEY = 'atp.openingHours.v1';
const TTL = 7 * 24 * 3600 * 1000;
const RADIUS_M = 150;

interface Target {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

type Cache = Record<string, { v: string | null; t: number }>;
const cacheKey = (s: Target) => `${s.name}|${s.lat.toFixed(4)}|${s.lng.toFixed(4)}`;
function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeCache(c: Cache) {
  try {
    const now = Date.now();
    const fresh = Object.fromEntries(Object.entries(c).filter(([, e]) => now - e.t < TTL).slice(-600));
    localStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
  } catch {
    /* stockage indisponible */
  }
}

/** Normalise un nom pour comparer (minuscules, sans accents ni ponctuation). */
export function normalizeName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(['le', 'la', 'les', 'de', 'du', 'des', 'd', 'l', 'the', 'of', 'and', 'et', 'a', 'do', 'da', 'dos', 'das', 'di', 'del', 'el', 'y', 'e']);

/** Similarité de deux noms entre 0 et 1. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.9;
  const ta = new Set(na.split(' ').filter((w) => !STOP_WORDS.has(w)));
  const tb = new Set(nb.split(' ').filter((w) => !STOP_WORDS.has(w)));
  if (!ta.size || !tb.size) return 0;
  const inter = [...ta].filter((w) => tb.has(w)).length;
  return inter / Math.min(ta.size, tb.size);
}

/** Choisit, parmi les objets OSM proches, celui qui correspond au lieu. */
export function matchElement(target: Target, elements: OverpassElement[]): string | null {
  let best: { score: number; value: string } | null = null;
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    const oh = el.tags?.opening_hours;
    const name = el.tags?.name;
    if (lat === undefined || lon === undefined || !oh || !name) continue;
    if (haversineKm(target, { lat, lng: lon }) * 1000 > RADIUS_M + 50) continue;
    const names = [name, el.tags?.['name:fr'], el.tags?.['name:en'], el.tags?.official_name].filter(Boolean) as string[];
    const score = Math.max(...names.map((n) => nameSimilarity(target.name, n)));
    if (score >= 0.6 && (!best || score > best.score)) best = { score, value: oh };
  }
  return best?.value ?? null;
}

/** Renvoie, pour chaque étape, ses horaires OSM (null si inconnus). */
export async function fetchOpeningHours(targets: Target[]): Promise<Record<string, string | null>> {
  const cache = readCache();
  const result: Record<string, string | null> = {};
  const missing = targets.filter((t) => {
    const hit = cache[cacheKey(t)];
    if (hit && Date.now() - hit.t < TTL) {
      result[t.id] = hit.v;
      return false;
    }
    return true;
  });
  if (!missing.length) return result;

  const query = `[out:json][timeout:25];(${missing
    .map((t) => `nwr(around:${RADIUS_M},${t.lat.toFixed(6)},${t.lng.toFixed(6)})["opening_hours"]["name"];`)
    .join('')});out tags center;`;
  let elements: OverpassElement[] | null = null;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }) });
      if (!res.ok) {
        console.warn('[Overpass]', url, res.status);
        continue;
      }
      elements = ((await res.json()) as { elements?: OverpassElement[] }).elements ?? [];
      break;
    } catch {
      /* serveur suivant */
    }
  }
  if (!elements) throw new Error('Overpass indisponible');
  const now = Date.now();
  missing.forEach((t) => {
    const v = matchElement(t, elements!);
    result[t.id] = v;
    cache[cacheKey(t)] = { v, t: now };
  });
  writeCache(cache);
  return result;
}
