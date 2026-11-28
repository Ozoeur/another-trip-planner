import { toMinutes } from './time';

export type OpeningKind = 'ok' | 'closed-day' | 'closed-at-time' | 'closes-early' | 'unknown';

export interface OpeningStatus {
  kind: OpeningKind;
  /** Horaires OSM lisibles. */
  hours: string;
  /** Prochaine ouverture le même jour ("HH:MM"). */
  opensAt?: string;
  /** Heure de fermeture pendant la visite ("HH:MM"). */
  closesAt?: string;
  /** Jour férié et horaires sans règle « PH » : à vérifier. */
  holidayUnsure?: boolean;
}

type OH = {
  getState(d?: Date): boolean;
  getNextChange(d?: Date, max?: Date): Date | undefined;
  getOpenIntervals(from: Date, to: Date): [Date, Date, boolean, string | undefined][];
  prettifyValue(): string;
};
type OHCtor = new (value: string, nominatim?: unknown, conf?: unknown) => OH;

let ctor: Promise<OHCtor> | null = null;
/** La bibliothèque (jours fériés inclus) est volumineuse : chargée seulement si besoin. */
const load = () => (ctor ??= import('opening_hours').then((m) => m.default as unknown as OHCtor));

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function parse(Ctor: OHCtor, value: string, lat: number, lng: number, countryCode?: string): OH | null {
  // Avec le pays, la bibliothèque connaît ses jours fériés (règles « PH »).
  const place = (cc: string) => ({ lat, lon: lng, address: { country_code: cc, state: '' } });
  const attempts: (() => OH)[] = [];
  if (countryCode) attempts.push(() => new Ctor(value, place(countryCode.toLowerCase()), { mode: 0 }));
  attempts.push(() => new Ctor(value, null, { mode: 0 }));
  if (!countryCode) attempts.push(() => new Ctor(value, place('fr'), { mode: 0 }));
  for (const make of attempts) {
    try {
      return make();
    } catch {
      /* essai suivant */
    }
  }
  return null;
}

/**
 * Vérifie qu'un lieu est ouvert pendant toute la visite prévue.
 * Sans date, on ne peut pas connaître le jour de la semaine : statut « unknown ».
 */
export async function checkOpening(
  value: string,
  isoDate: string | undefined,
  time: string | undefined,
  durationMin: number,
  lat: number,
  lng: number,
  context: { countryCode?: string; holiday?: boolean } = {},
): Promise<OpeningStatus | null> {
  const Ctor = await load();
  const oh = parse(Ctor, value, lat, lng, context.countryCode);
  if (!oh) return null;
  let hours = value;
  try {
    hours = oh.prettifyValue();
  } catch {
    /* garde la valeur brute */
  }
  const minutes = toMinutes(time);
  if (!isoDate || minutes === null) return { kind: 'unknown', hours };
  const [y, m, d] = isoDate.split('-').map(Number);
  const dayStart = new Date(y, m - 1, d, 0, 0);
  const dayEnd = new Date(y, m - 1, d + 1, 0, 0);
  const start = new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  const end = new Date(start.getTime() + Math.max(15, durationMin) * 60000);
  try {
    if (oh.getOpenIntervals(dayStart, dayEnd).length === 0) return { kind: 'closed-day', hours };
    if (!oh.getState(start)) {
      const next = oh.getNextChange(start, dayEnd);
      return { kind: 'closed-at-time', hours, opensAt: next ? hhmm(next) : undefined };
    }
    const change = oh.getNextChange(start, end);
    // Tolérance de 15 min : finir la visite un peu tôt n'est pas bloquant.
    if (change && end.getTime() - change.getTime() > 15 * 60000) return { kind: 'closes-early', hours, closesAt: hhmm(change) };
    // Jour férié, mais les horaires OSM ne disent rien des fériés : à vérifier.
    if (context.holiday && !/\bPH\b/.test(value)) return { kind: 'ok', hours, holidayUnsure: true };
    return { kind: 'ok', hours };
  } catch {
    return { kind: 'unknown', hours };
  }
}

export const isOpeningProblem = (s?: OpeningStatus | null) =>
  !!s && (s.kind === 'closed-day' || s.kind === 'closed-at-time' || s.kind === 'closes-early');
