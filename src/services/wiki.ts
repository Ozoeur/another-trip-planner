import type { Language } from '../types';

const KEY = 'atp.imageCache.v1';
let memory: Record<string, string | null> | null = null;

function load(): Record<string, string | null> {
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    memory = {};
  }
  return memory!;
}

function save() {
  try {
    const entries = Object.entries(load());
    // Garde le cache raisonnable.
    const trimmed = Object.fromEntries(entries.slice(-400));
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* stockage indisponible : on ignore */
  }
}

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
  const store = load();
  if (key in store) return store[key];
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
  store[key] = url;
  save();
  return url;
}
