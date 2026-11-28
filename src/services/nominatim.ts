import type { Language, SearchResult } from '../types';

interface NominatimItem {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string];
  address?: Record<string, string>;
}

const cache = new Map<string, SearchResult[]>();

/** Recherche OpenStreetMap (Nominatim). viewbox = [lngMin, latMax, lngMax, latMin]. */
export async function searchPlaces(
  query: string,
  opts: { language: Language; viewbox?: [number, number, number, number]; bounded?: boolean; limit?: number; signal?: AbortSignal },
): Promise<SearchResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const params = new URLSearchParams({
    format: 'jsonv2',
    q,
    limit: String(opts.limit ?? 6),
    addressdetails: '1',
    'accept-language': opts.language,
  });
  if (opts.viewbox) {
    params.set('viewbox', opts.viewbox.join(','));
    if (opts.bounded) params.set('bounded', '1');
  }
  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  if (cache.has(url)) return cache.get(url)!;
  const res = await fetch(url, { signal: opts.signal });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const data = (await res.json()) as NominatimItem[];
  const results = data.map<SearchResult>((d) => {
    const a = d.address ?? {};
    const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.county;
    const bb = d.boundingbox?.map(Number);
    return {
      id: String(d.place_id),
      name: d.name || d.display_name.split(',')[0],
      displayName: d.display_name,
      lat: Number(d.lat),
      lng: Number(d.lon),
      city,
      countryCode: a.country_code,
      // boundingbox Nominatim : [latMin, latMax, lngMin, lngMax] -> viewbox [lngMin, latMax, lngMax, latMin]
      bounds: bb && bb.length === 4 ? [bb[2], bb[1], bb[3], bb[0]] : undefined,
    };
  });
  const seen = new Set<string>();
  const unique = results.filter((r) => (seen.has(r.displayName) ? false : (seen.add(r.displayName), true)));
  cache.set(url, unique);
  return unique;
}
