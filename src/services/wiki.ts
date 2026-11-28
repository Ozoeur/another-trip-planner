import type { Language } from '../types';
import { createCache } from '../lib/idb';

/** Cache des photos (IndexedDB) : clé lieu -> URL, ou null si aucune photo. */
const cache = createCache<string | null>('images', { legacyKey: 'atp.imageCache.v1', max: 600 });

interface WikiQuery {
  query?: { pages?: Record<string, { title: string; index?: number; thumbnail?: { source: string } }> };
}

async function query(lang: string, search: string): Promise<string | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: search,
    gsrlimit: '3',
    prop: 'pageimages',
    piprop: 'thumbnail',
    pithumbsize: '640',
  });
  const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`);
  if (!res.ok) return null;
  const data = (await res.json()) as WikiQuery;
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  return pages.find((p) => p.thumbnail)?.thumbnail?.source ?? null;
}

/** Photo Wikipedia d'un lieu (gratuit, sans clé). Cherche d'abord près des coordonnées. */
export async function findPlaceImage(name: string, lat: number, lng: number, language: Language): Promise<string | null> {
  const key = `${name}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
  const hit = await cache.get(key);
  if (hit !== undefined) return hit;
  let url: string | null = null;
  try {
    const langs = language === 'fr' ? ['fr', 'en'] : ['en', 'fr'];
    for (const l of langs) {
      url = await query(l, `${name} nearcoord:3km,${lat.toFixed(4)},${lng.toFixed(4)}`);
      if (url) break;
    }
  } catch {
    return null; // réseau : ne pas mettre en cache
  }
  void cache.set(key, url);
  return url;
}
