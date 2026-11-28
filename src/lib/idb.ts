/**
 * Petit stockage clé-valeur IndexedDB (sans bibliothèque) pour les caches : photos, horaires,
 * pays, jours fériés. Bien plus grand que les 5 Mo du localStorage, qui reste réservé aux voyages.
 * Sans IndexedDB (navigation privée ancienne, tests), tout reste en mémoire.
 */
const DB = 'atp';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  if (!d) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Cache persistant : chargé une fois en mémoire, réécrit (avec un léger délai) après modification.
 * `legacyKey` : ancien emplacement localStorage, migré puis supprimé pour libérer de la place.
 */
export function createCache<V>(name: string, opts: { legacyKey?: string; max?: number } = {}) {
  let mem: Record<string, V> | null = null;
  let loading: Promise<Record<string, V>> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const load = () =>
    (loading ??= (async () => {
      const stored = (await idbGet<Record<string, V>>(name)) ?? {};
      if (opts.legacyKey) {
        try {
          const legacy = localStorage.getItem(opts.legacyKey);
          if (legacy) {
            Object.assign(stored, { ...JSON.parse(legacy), ...stored });
            localStorage.removeItem(opts.legacyKey);
            void idbSet(name, stored);
          }
        } catch {
          /* ancien cache illisible : ignoré */
        }
      }
      mem = { ...stored, ...(mem ?? {}) };
      return mem;
    })());

  const persist = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!mem) return;
      const entries = Object.entries(mem);
      if (opts.max && entries.length > opts.max) mem = Object.fromEntries(entries.slice(-opts.max));
      void idbSet(name, mem);
    }, 400);
  };

  return {
    async get(key: string): Promise<V | undefined> {
      return (await load())[key];
    },
    async all(): Promise<Record<string, V>> {
      return load();
    },
    async set(key: string, value: V) {
      const m = await load();
      m[key] = value;
      persist();
    },
    async setMany(values: Record<string, V>) {
      const m = await load();
      Object.assign(m, values);
      persist();
    },
  };
}

/** Demande au navigateur de ne pas effacer les données de l'app en cas de manque de place. */
export function requestPersistentStorage() {
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* non pris en charge */
  }
}
