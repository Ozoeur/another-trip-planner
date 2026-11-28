/**
 * Partage d'un voyage sans serveur : le voyage est compacté, compressé (deflate) et mis dans le lien
 * (#share=…). Les numéros de réservation ne sont jamais partagés.
 */
import type { Category, Day, MealKind, Place, Stop, Trip } from '../types';
import { mergeOptions } from './storage';
import { uid } from './id';
import { CATEGORIES } from '../services/prompts';

const MEALS: (MealKind | undefined)[] = [undefined, 'breakfast', 'lunch', 'dinner'];
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

type P = [string, number, number, string?];
type S = [string, number, number, number, number, number, number?, number?, string?, string?, string?, 1?];

const packPlace = (p?: Place): P | 0 => (p ? [p.name, r5(p.lat), r5(p.lng), ...(p.city ? [p.city] : [])] as P : 0);
const unpackPlace = (p: P | 0): Place | undefined => (p ? { name: p[0], lat: p[1], lng: p[2], city: p[3] } : undefined);

/** `full` : avec descriptions et notes (lien). Sinon version courte pour le QR code. */
function pack(trip: Trip, full: boolean) {
  return {
    v: 1,
    n: trip.name,
    m: trip.mode === 'roadtrip' ? 1 : 0,
    c: trip.city,
    sd: trip.startDate,
    o: trip.options,
    d: trip.days.map((d) => ({
      s: packPlace(d.start),
      e: samePlaceRef(d.start, d.end) ? 1 : packPlace(d.end),
      t: d.theme,
      p: d.stops.map(
        (s): S => [
          s.name,
          r5(s.lat),
          r5(s.lng),
          Math.max(0, CATEGORIES.indexOf(s.category)),
          s.durationMin,
          MEALS.indexOf(s.meal) + (s.placeholder ? 10 : 0),
          s.priceLevel,
          s.cost,
          s.fixedTime,
          full ? s.description || undefined : undefined,
          full ? s.note || undefined : undefined,
          s.pinned ? 1 : undefined,
        ],
      ),
    })),
  };
}
const samePlaceRef = (a?: Place, b?: Place) => !!a && !!b && a.lat === b.lat && a.lng === b.lng;

function unpack(data: ReturnType<typeof pack>): Trip {
  const now = Date.now();
  const days: Day[] = data.d.map((d) => {
    const start = unpackPlace(d.s as P | 0);
    return {
      id: uid('day'),
      start,
      end: d.e === 1 ? start : unpackPlace(d.e as P | 0),
      theme: d.t,
      stops: d.p.map((p): Stop => {
        const meal = MEALS[p[5] % 10];
        return {
          id: uid('stop'),
          name: p[0],
          lat: p[1],
          lng: p[2],
          category: (CATEGORIES[p[3]] ?? 'other') as Category,
          durationMin: p[4],
          meal,
          placeholder: p[5] >= 10 || undefined,
          priceLevel: p[6] ?? undefined,
          cost: p[7] ?? undefined,
          fixedTime: p[8] ?? undefined,
          description: p[9] ?? '',
          note: p[10] ?? undefined,
          pinned: p[11] === 1 || undefined,
        };
      }),
    };
  });
  const startDate = data.sd;
  if (startDate) days.forEach((d, i) => (d.date = addIso(startDate, i)));
  return {
    id: uid('trip'),
    name: data.n,
    mode: data.m === 1 ? 'roadtrip' : 'base',
    city: data.c,
    lodging: data.m === 1 ? undefined : days[0]?.start,
    startDate,
    days,
    options: mergeOptions(data.o),
    createdAt: now,
    updatedAt: now,
  };
}

function addIso(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

const toB64Url = (bytes: Uint8Array) => {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64Url = (str: string) => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/** Lien de partage. `full: false` : version courte (QR code). */
export async function shareUrl(trip: Trip, full = true): Promise<string> {
  const payload = toB64Url(await deflate(JSON.stringify(pack(trip, full))));
  const base = `${location.origin}${import.meta.env.BASE_URL}`;
  return `${base}#share=${payload}`;
}

/** Lit un voyage partagé depuis le fragment de l'URL (ou null). */
export async function readSharedTrip(hash: string): Promise<Trip | null> {
  const m = hash.match(/share=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    return unpack(JSON.parse(await inflate(fromB64Url(m[1]))));
  } catch {
    return null;
  }
}

/* ---------- Calendrier (.ics) ---------- */

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsDate = (iso: string, hhmm: string) => `${iso.replace(/-/g, '')}T${hhmm.replace(':', '')}00`;
/** Lignes de 75 octets au plus (norme iCalendar). */
const fold = (line: string) => line.match(/.{1,72}/gu)?.join('\r\n ') ?? line;

/** Une entrée de calendrier par étape datée (heure locale du lieu). */
export function buildIcs(trip: Trip): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Another Trip Planner//FR', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(trip.name)}`];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  trip.days.forEach((d) => {
    if (!d.date) return;
    d.stops.forEach((s) => {
      if (!s.time || s.placeholder) return;
      const details = [s.description, s.booking ? `Réservation : ${s.booking}` : '', s.note ?? ''].filter(Boolean).join('\n');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${s.id}@another-trip-planner`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${icsDate(d.date!, s.time)}`,
        `DURATION:PT${Math.max(15, s.durationMin)}M`,
        fold(`SUMMARY:${icsText(s.name)}`),
        fold(`LOCATION:${icsText([s.name, s.city].filter(Boolean).join(', '))}`),
        `GEO:${s.lat};${s.lng}`,
        fold(`URL:https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`),
        ...(details ? [fold(`DESCRIPTION:${icsText(details)}`)] : []),
        'END:VEVENT',
      );
    });
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
