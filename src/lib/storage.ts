import type { ExtraProviderId, ProviderSettings, Settings, Trip, TripOptions, VisitedPlaces } from '../types';

export const DEFAULT_OPTIONS: TripOptions = {
  meals: {
    breakfast: { enabled: false, time: '08:00' },
    lunch: { enabled: true, time: '12:30' },
    dinner: { enabled: true, time: '20:00' },
  },
  aiFillsMeals: true,
  priceLevels: [1, 2],
  dayStart: '09:00',
  dayEnd: '21:30',
  pace: 'normal',
  transport: 'transit',
  interests: [],
  maxDriveHours: 4,
  lodgingPref: 'any',
};

export const DEFAULT_SETTINGS: Settings = {
  language: typeof navigator !== 'undefined' && !navigator.language?.startsWith('fr') ? 'en' : 'fr',
  theme: 'auto',
  apiKey: '',
  model: 'gemini-flash-latest',
  fallbackModel: 'gemini-flash-lite-latest',
  providers: {
    groq: { apiKey: '', model: 'openai/gpt-oss-120b' },
    cerebras: { apiKey: '', model: 'gpt-oss-120b' },
    mistral: { apiKey: '', model: 'mistral-small-latest' },
    openrouter: { apiKey: '', model: 'openrouter/free' },
  },
  defaults: DEFAULT_OPTIONS,
};

const KEYS = {
  settings: 'atp.settings.v1',
  trips: 'atp.trips.v1',
  visited: 'atp.visited.v1',
  current: 'atp.current.v1',
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Fusionne des options partielles (anciennes versions) avec les valeurs par défaut. */
export function mergeOptions(o: Partial<TripOptions> | undefined, base: TripOptions = DEFAULT_OPTIONS): TripOptions {
  return {
    ...base,
    ...o,
    meals: {
      breakfast: { ...base.meals.breakfast, ...o?.meals?.breakfast },
      lunch: { ...base.meals.lunch, ...o?.meals?.lunch },
      dinner: { ...base.meals.dinner, ...o?.meals?.dinner },
    },
    priceLevels: o?.priceLevels ?? base.priceLevels,
    interests: o?.interests ?? base.interests,
  };
}

export const loadSettings = (): Settings => {
  const s = read<Partial<Settings>>(KEYS.settings, {});
  const providers = { ...DEFAULT_SETTINGS.providers };
  (Object.keys(providers) as ExtraProviderId[]).forEach((id) => {
    providers[id] = { ...providers[id], ...(s.providers?.[id] as Partial<ProviderSettings> | undefined) };
  });
  return { ...DEFAULT_SETTINGS, ...s, providers, defaults: mergeOptions(s.defaults) };
};
export const saveSettings = (s: Settings) => write(KEYS.settings, s);

export const loadTrips = (): Trip[] =>
  read<Trip[]>(KEYS.trips, []).map((t) => ({ ...t, options: mergeOptions(t.options) }));
export const saveTrips = (t: Trip[]) => write(KEYS.trips, t);

export const loadVisited = (): VisitedPlaces => read<VisitedPlaces>(KEYS.visited, {});
export const saveVisited = (v: VisitedPlaces) => write(KEYS.visited, v);

export const loadCurrent = (): Trip | null => {
  const t = read<Trip | null>(KEYS.current, null);
  return t ? { ...t, options: mergeOptions(t.options) } : null;
};
export const saveCurrent = (t: Trip | null) => write(KEYS.current, t);

export interface BackupFile {
  app: 'another-trip-planner';
  version: 1;
  exportedAt: string;
  trips: Trip[];
  visited: VisitedPlaces;
}

export function buildBackup(trips: Trip[], visited: VisitedPlaces): BackupFile {
  return { app: 'another-trip-planner', version: 1, exportedAt: new Date().toISOString(), trips, visited };
}

/** Lit un fichier de sauvegarde. Lève une erreur si le format est invalide. */
export function parseBackup(text: string): { trips: Trip[]; visited: VisitedPlaces } {
  const data = JSON.parse(text) as Partial<BackupFile>;
  if (data.app !== 'another-trip-planner' || !Array.isArray(data.trips)) throw new Error('INVALID_BACKUP');
  const trips = data.trips
    .filter((t) => t && typeof t.id === 'string' && Array.isArray(t.days))
    .map((t) => ({ ...t, options: mergeOptions(t.options) }));
  const visited: VisitedPlaces = {};
  Object.entries(data.visited ?? {}).forEach(([city, list]) => {
    if (Array.isArray(list)) visited[city] = list.filter((x) => typeof x === 'string');
  });
  return { trips, visited };
}

/** Fusionne des voyages importés : les plus récents gagnent à id égal. */
export function mergeTrips(current: Trip[], incoming: Trip[]): Trip[] {
  const map = new Map(current.map((t) => [t.id, t]));
  incoming.forEach((t) => {
    const existing = map.get(t.id);
    if (!existing || (t.updatedAt ?? 0) > (existing.updatedAt ?? 0)) map.set(t.id, t);
  });
  return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function mergeVisited(a: VisitedPlaces, b: VisitedPlaces): VisitedPlaces {
  const out: VisitedPlaces = { ...a };
  Object.entries(b).forEach(([city, list]) => {
    out[city] = [...new Set([...(out[city] ?? []), ...list])];
  });
  return out;
}
