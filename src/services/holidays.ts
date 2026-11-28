/**
 * Jours fériés gratuits (Nager.Date, sans clé) et pays d'un lieu (Nominatim, mis en cache).
 */
import type { Holiday } from '../types';

const TIMEOUT = 10000;
const COUNTRY_KEY = 'atp.country.v1';
const HOLIDAY_KEY = 'atp.holidays.v1';

function readCache<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}');
  } catch {
    return {};
  }
}
function writeCache<T>(key: string, value: Record<string, T>) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage plein ou indisponible */
  }
}

const countryInFlight = new Map<string, Promise<string | undefined>>();

/** Code pays ISO en minuscules (ex. "pt") du lieu. */
export function countryCodeAt(lat: number, lng: number): Promise<string | undefined> {
  const key = `${lat.toFixed(1)},${lng.toFixed(1)}`;
  const cached = readCache<string>(COUNTRY_KEY)[key];
  if (cached) return Promise.resolve(cached);
  if (!countryInFlight.has(key)) {
    countryInFlight.set(
      key,
      fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${lat}&lon=${lng}`, { signal: AbortSignal.timeout(TIMEOUT) })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { address?: { country_code?: string } } | null) => {
          const cc = d?.address?.country_code?.toLowerCase();
          if (cc) writeCache(COUNTRY_KEY, { ...readCache<string>(COUNTRY_KEY), [key]: cc });
          return cc;
        })
        .catch(() => undefined)
        .finally(() => countryInFlight.delete(key)),
    );
  }
  return countryInFlight.get(key)!;
}

interface NagerHoliday {
  date: string;
  localName: string;
  name: string;
  global: boolean;
  types?: string[];
}

const yearInFlight = new Map<string, Promise<Record<string, Holiday>>>();

/** Jours fériés d'un pays pour une année, indexés par date. */
export function holidaysFor(year: number, countryCode: string): Promise<Record<string, Holiday>> {
  const key = `${countryCode.toUpperCase()}-${year}`;
  const cached = readCache<Record<string, Holiday>>(HOLIDAY_KEY)[key];
  if (cached) return Promise.resolve(cached);
  if (!yearInFlight.has(key)) {
    yearInFlight.set(
      key,
      fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${countryCode.toUpperCase()}`, { signal: AbortSignal.timeout(TIMEOUT) })
        .then((r) => {
          // 204 / 404 : pays non couvert, on mémorise « aucun ».
          if (r.status === 204 || r.status === 404) return [];
          if (!r.ok) throw new Error(`Nager.Date ${r.status}`);
          return r.json() as Promise<NagerHoliday[]>;
        })
        .then((list) => {
          const byDate: Record<string, Holiday> = {};
          for (const h of list) {
            // Les jours « optionnels » (ex. Carnaval) ne ferment pas tout : on les garde, marqués régionaux.
            const optional = !!h.types?.length && !h.types.includes('Public') && !h.types.includes('Bank');
            if (byDate[h.date] && byDate[h.date].regional === false) continue;
            byDate[h.date] = { name: h.name, localName: h.localName, regional: !h.global || optional };
          }
          writeCache(HOLIDAY_KEY, { ...readCache<Record<string, Holiday>>(HOLIDAY_KEY), [key]: byDate });
          return byDate;
        })
        .finally(() => yearInFlight.delete(key)),
    );
  }
  return yearInFlight.get(key)!;
}

export async function holidayOn(isoDate: string, countryCode: string): Promise<Holiday | null> {
  const list = await holidaysFor(Number(isoDate.slice(0, 4)), countryCode);
  return list[isoDate] ?? null;
}

/** Consigne jour férié pour l'IA (en anglais). */
export function holidayPromptLine(h: Holiday | null | undefined): string | null {
  if (!h) return null;
  const name = h.name === h.localName ? h.name : `${h.localName} (${h.name})`;
  return h.regional
    ? `PUBLIC HOLIDAY in some regions: ${name}. Some museums, shops and markets may be closed or have reduced hours: double-check opening.`
    : `PUBLIC HOLIDAY: ${name}. Many museums, shops, markets and offices are closed or have Sunday hours. Only choose places known to be open on public holidays (or outdoor sights), and expect crowds at popular spots.`;
}
