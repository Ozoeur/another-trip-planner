import { describe, expect, it } from 'vitest';
import { appleMapsLink, googleMapsLinks } from '../lib/links';

const pts = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 48 + i / 100, lng: 2 + i / 100 }));

describe('googleMapsLinks', () => {
  it('construit un lien avec étapes intermédiaires', () => {
    const [url] = googleMapsLinks(pts(4), 'walk');
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://www.google.com/maps/dir/');
    expect(u.searchParams.get('origin')).toBe('48.000000,2.000000');
    expect(u.searchParams.get('destination')).toBe('48.030000,2.030000');
    expect(u.searchParams.get('waypoints')?.split('|')).toHaveLength(2);
    expect(u.searchParams.get('travelmode')).toBe('walking');
  });

  it('découpe au-delà de 9 étapes intermédiaires en liens qui se suivent', () => {
    const links = googleMapsLinks(pts(15), 'car');
    expect(links.length).toBe(2);
    const a = new URL(links[0]);
    const b = new URL(links[1]);
    expect(a.searchParams.get('waypoints')!.split('|').length).toBeLessThanOrEqual(9);
    expect(a.searchParams.get('destination')).toBe(b.searchParams.get('origin'));
    expect(b.searchParams.get('destination')).toBe('48.140000,2.140000');
  });
});

describe('appleMapsLink', () => {
  it('ajoute chaque étape comme waypoint', () => {
    const u = new URL(appleMapsLink(pts(3), 'car')!);
    expect(u.searchParams.getAll('waypoint')).toHaveLength(1);
    expect(u.searchParams.get('mode')).toBe('driving');
  });
});
