import type { LatLng } from './geo';
import type { TravelMode } from '../types';

const coord = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** Google Maps accepte au plus 9 étapes intermédiaires par lien. */
export const GOOGLE_MAX_WAYPOINTS = 9;

function chunks(points: LatLng[], maxWaypoints: number): LatLng[][] {
  if (points.length <= maxWaypoints + 2) return [points];
  const parts: LatLng[][] = [];
  const size = maxWaypoints + 1;
  for (let i = 0; i < points.length - 1; i += size) {
    parts.push(points.slice(i, Math.min(i + size + 1, points.length)));
  }
  return parts;
}

const googleMode: Record<TravelMode, string> = { walk: 'walking', transit: 'transit', car: 'driving' };

/** Liens d'itinéraire Google Maps (gratuits, sans clé). Découpés si trop d'étapes. */
export function googleMapsLinks(points: LatLng[], mode: TravelMode): string[] {
  if (points.length < 2) return points.length ? [`https://www.google.com/maps/search/?api=1&query=${coord(points[0])}`] : [];
  // Le mode transit de Google n'accepte pas d'étapes intermédiaires : on bascule sur la marche.
  const travel = mode === 'transit' && points.length > 2 ? 'walking' : googleMode[mode];
  return chunks(points, GOOGLE_MAX_WAYPOINTS).map((part) => {
    const params = new URLSearchParams({
      api: '1',
      origin: coord(part[0]),
      destination: coord(part[part.length - 1]),
      travelmode: travel,
    });
    const waypoints = part.slice(1, -1).map(coord).join('|');
    if (waypoints) params.set('waypoints', waypoints);
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  });
}

const appleMode: Record<TravelMode, string> = { walk: 'walking', transit: 'transit', car: 'driving' };

/** Lien d'itinéraire Plans (Apple Maps). */
export function appleMapsLink(points: LatLng[], mode: TravelMode): string | null {
  if (points.length === 0) return null;
  if (points.length === 1) return `https://maps.apple.com/?ll=${coord(points[0])}&q=${coord(points[0])}`;
  const params = new URLSearchParams();
  params.set('source', coord(points[0]));
  params.set('destination', coord(points[points.length - 1]));
  points.slice(1, -1).forEach((p) => params.append('waypoint', coord(p)));
  params.set('mode', appleMode[mode]);
  return `https://maps.apple.com/directions?${params.toString()}`;
}

export function googlePlaceLink(name: string, p: LatLng): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=&center=${coord(p)}`.replace('&query_place_id=', '');
}
