import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Day, MealKind, Place, Settings, Stop, Trip, TripMode, TripOptions, VisitedPlaces } from './types';
import {
  buildBackup,
  loadCurrent,
  loadSettings,
  loadTrips,
  loadVisited,
  mergeOptions,
  mergeTrips,
  mergeVisited,
  parseBackup,
  saveCurrent,
  saveSettings,
  saveTrips,
  saveVisited,
} from './lib/storage';
import { uid } from './lib/id';
import { addDays } from './lib/time';
import { insertMealPlaceholders, optimizeStops } from './lib/route';
import { routeDay } from './services/routing';
import { fetchOpeningHours } from './services/openingHours';
import { AiError, generateAlternative, generateDay, generateDays, getPlaceDetails, suggestMeal } from './services/gemini';
import { planBatches, type ParsedDay } from './services/prompts';
import { enrichDays, needsContext } from './services/dayContext';
import { makeT, type MessageKey } from './i18n';

export type Tab = 'plan' | 'itinerary' | 'map' | 'trips';

export interface Draft {
  mode: TripMode;
  city: string;
  cityPlace?: Place;
  cityBounds?: [number, number, number, number];
  lodging?: Place;
  numDays: number;
  startDate: string;
  roadDays: { start?: Place; end?: Place }[];
  options: TripOptions;
}

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
  tone?: 'error' | 'info';
}

const emptyDraft = (options: TripOptions): Draft => ({
  mode: 'base',
  city: '',
  numDays: 1,
  startDate: '',
  roadDays: [{}],
  options,
});

/** Clé "ville" pour les lieux visités. */
export function cityKeyFor(trip: Trip, day?: Day, stop?: Stop): string {
  if (trip.mode === 'base') return trip.city ?? '';
  return stop?.city ?? day?.start?.city ?? day?.end?.city ?? trip.name;
}

/** Lieux à exclure pour générer un jour : visités + prévus les autres jours. */
export function exclusionsFor(trip: Trip, visited: VisitedPlaces, dayIndex: number | number[]): string[] {
  const skip = new Set(Array.isArray(dayIndex) ? dayIndex : [dayIndex]);
  const cities = new Set<string>();
  if (trip.city) cities.add(trip.city);
  trip.days.forEach((d) => {
    [d.start?.city, d.end?.city, ...d.stops.map((s) => s.city)].forEach((c) => c && cities.add(c));
  });
  const fromVisited = [...cities].flatMap((c) => visited[c] ?? []);
  const fromOtherDays = trip.days.flatMap((d, i) => (skip.has(i) ? [] : d.stops.filter((s) => !s.placeholder).map((s) => s.name)));
  return [...new Set([...fromVisited, ...fromOtherDays])];
}

export function useAppState() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [trips, setTrips] = useState<Trip[]>(loadTrips);
  const [visited, setVisited] = useState<VisitedPlaces>(loadVisited);
  const [trip, setTripState] = useState<Trip | null>(loadCurrent);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(loadSettings().defaults));
  const [tab, setTab] = useState<Tab>(() => (loadCurrent() ? 'itinerary' : 'plan'));
  const [dayIndex, setDayIndex] = useState(0);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busyStopId, setBusyStopId] = useState<string | null>(null);
  const [busyDay, setBusyDay] = useState<number | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const t = useMemo(() => makeT(settings.language), [settings.language]);
  const tripRef = useRef(trip);
  tripRef.current = trip;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const visitedRef = useRef(visited);
  visitedRef.current = visited;

  useEffect(() => void saveSettings(settings), [settings]);
  useEffect(() => void saveTrips(trips), [trips]);
  useEffect(() => void saveVisited(visited), [visited]);
  useEffect(() => void saveCurrent(trip), [trip]);

  const toast = useCallback((message: string, extra?: Partial<Toast>) => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts.slice(-2), { id, message, ...extra }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), extra?.action ? 6000 : extra?.tone === 'error' ? 12000 : 4000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  const errorMessage = useCallback(
    (err: unknown) => {
      if (!(err instanceof AiError)) return t('error.generic');
      const base = t(`error.${err.code}` as MessageKey);
      return err.code === 'NO_KEY' || err.message === err.code ? base : `${base}\n${err.message}`;
    },
    [t],
  );

  /* ---------- Mise à jour du voyage ---------- */

  const setTrip = useCallback((updater: (t: Trip) => Trip) => {
    setTripState((cur) => (cur ? { ...updater(cur), updatedAt: Date.now() } : cur));
  }, []);

  /** Recalcule trajets et horaires d'un jour (asynchrone). */
  const reroute = useCallback(async (index: number) => {
    const cur = tripRef.current;
    if (!cur?.days[index]) return;
    const day = cur.days[index];
    const signature = JSON.stringify([day.start, day.end, day.stops.map((s) => [s.id, s.lat, s.lng, s.durationMin, s.fixedTime])]);
    const routed = await routeDay(day, cur.options, cur.options.transport, cur.mode === 'roadtrip');
    setTripState((latest) => {
      if (!latest || latest.id !== cur.id || !latest.days[index]) return latest;
      const d = latest.days[index];
      const sig = JSON.stringify([d.start, d.end, d.stops.map((s) => [s.id, s.lat, s.lng, s.durationMin, s.fixedTime])]);
      if (sig !== signature) return latest; // modifié entre-temps : un autre calcul suivra
      const days = [...latest.days];
      days[index] = { ...routed, stops: routed.stops.map((s, i) => ({ ...d.stops[i], leg: s.leg, time: s.time })) };
      return { ...latest, days };
    });
  }, []);

  // Jour chargé sans trajets calculés (voyage ouvert, import) : on les calcule à l'affichage.
  const currentDay = trip?.days[Math.min(dayIndex, (trip?.days.length ?? 1) - 1)];
  const needsRoute = !!currentDay && currentDay.stops.length > 0 && !currentDay.geometry && !progress;
  useEffect(() => {
    if (needsRoute) reroute(Math.min(dayIndex, (tripRef.current?.days.length ?? 1) - 1));
  }, [needsRoute, dayIndex, trip?.id, reroute]);

  // Horaires d'ouverture OSM des étapes du jour affiché (une requête Overpass par jour).
  const ohInFlight = useRef(new Set<string>());
  const [ohRetry, setOhRetry] = useState(0);
  const ohPending = currentDay?.stops.filter((st) => !st.placeholder && !st.ohChecked) ?? [];
  const ohSignature = ohPending.map((st) => st.id).join(',');
  useEffect(() => {
    const cur = tripRef.current;
    const idx = Math.min(dayIndex, (cur?.days.length ?? 1) - 1);
    const day = cur?.days[idx];
    if (!cur || !day || progress) return;
    const todo = day.stops.filter((st) => !st.placeholder && !st.ohChecked && !ohInFlight.current.has(st.id));
    if (!todo.length) return;
    todo.forEach((st) => ohInFlight.current.add(st.id));
    fetchOpeningHours(todo.map(({ id, name, lat, lng }) => ({ id, name, lat, lng })))
      .then((found) =>
        setTripState((latest) => {
          if (!latest || latest.id !== cur.id) return latest;
          return {
            ...latest,
            days: latest.days.map((d) => ({
              ...d,
              stops: d.stops.map((st) => (st.id in found && !st.ohChecked ? { ...st, openingHours: found[st.id], ohChecked: true } : st)),
            })),
          };
        }),
      )
      .catch(() => {
        // Overpass occupé : nouvel essai dans 20 s (5 fois au plus).
        if (ohRetry < 5) setTimeout(() => setOhRetry((n) => n + 1), 20000);
      })
      .finally(() => todo.forEach((st) => ohInFlight.current.delete(st.id)));
  }, [ohSignature, dayIndex, trip?.id, progress, ohRetry]);

  // Météo et jours fériés des journées affichées (voyage ouvert, prévision périmée).
  const ctxInFlight = useRef<string | null>(null);
  const ctxSignature = trip ? trip.days.map((d) => (needsContext(d) ? `${d.id}:${d.date}` : '')).join(',') : '';
  useEffect(() => {
    const cur = tripRef.current;
    if (!cur || progress || !ctxSignature.replace(/,/g, '')) return;
    const key = `${cur.id}|${ctxSignature}`;
    if (ctxInFlight.current === key) return;
    ctxInFlight.current = key;
    enrichDays(cur.days, cur.days.map((_, i) => i))
      .then((days) =>
        setTripState((latest) => {
          if (!latest || latest.id !== cur.id) return latest;
          return {
            ...latest,
            days: latest.days.map((d) => {
              const e = days.find((x) => x.id === d.id);
              return e && e.date === d.date ? { ...d, countryCode: e.countryCode, holiday: e.holiday, weather: e.weather, contextAt: e.contextAt } : d;
            }),
          };
        }),
      )
      .catch(() => undefined);
  }, [ctxSignature, trip?.id, progress]);

  const updateDay = useCallback(
    (index: number, fn: (d: Day) => Day) => {
      setTrip((tr) => {
        const days = [...tr.days];
        days[index] = fn(days[index]);
        return { ...tr, days };
      });
      // Laisse React appliquer la modification avant de recalculer.
      setTimeout(() => reroute(index), 0);
    },
    [setTrip, reroute],
  );

  /* ---------- Génération ---------- */

  /** Applique une journée générée : repas vides, ordre optimisé, trajets. */
  const finishDay = useCallback(async (working: Trip, index: number, res: ParsedDay): Promise<Day> => {
    const tr = makeT(settingsRef.current.language);
    let stops = res.stops;
    if (!working.options.aiFillsMeals) {
      stops = insertMealPlaceholders(stops, working.options, () => uid('meal'), {
        breakfast: tr('opt.breakfast'),
        lunch: tr('opt.lunch'),
        dinner: tr('opt.dinner'),
      });
    }
    const cur = working.days[index];
    const end = cur.end ?? res.suggestedEnd;
    stops = optimizeStops(stops, cur.start, end);
    const newDay: Day = { ...cur, end, theme: res.theme, stops, generatedAt: Date.now() };
    return routeDay(newDay, working.options, working.options.transport, working.mode === 'roadtrip');
  }, []);

  /**
   * Génère plusieurs journées en un seul appel IA quand c'est possible (économise le quota).
   * Les journées absentes de la réponse sont regénérées une par une.
   */
  const runBatch = useCallback(
    async (base: Trip, indices: number[]): Promise<Trip> => {
      const s = settingsRef.current;
      let working = base;
      // Roadtrip : le départ reprend l'arrivée de la veille.
      if (working.mode === 'roadtrip') {
        const days = [...working.days];
        for (const i of indices) if (!days[i].start && i > 0 && days[i - 1].end) days[i] = { ...days[i], start: days[i - 1].end };
        working = { ...working, days };
      }
      // Météo et jours fériés d'abord : l'IA en tient compte.
      const enriched = await enrichDays(working.days, indices).catch(() => working.days);
      working = { ...working, days: enriched };
      const exclude = exclusionsFor(working, visitedRef.current, indices);
      const onFallback = (label: string) => toast(t('toast.fallback', { name: label }));
      const results = await generateDays(s, working, indices, exclude, onFallback);
      for (const i of indices) {
        if (!results.has(i)) results.set(i, await generateDay(s, working, i, exclude, onFallback));
      }
      const days = [...working.days];
      for (const i of indices) {
        days[i] = await finishDay({ ...working, days }, i, results.get(i)!);
        // L'arrivée proposée devient le départ du lendemain s'il n'est pas défini.
        if (working.mode === 'roadtrip' && days[i + 1] && !days[i + 1].start && days[i].end) days[i + 1] = { ...days[i + 1], start: days[i].end };
      }
      return { ...working, days, updatedAt: Date.now() };
    },
    [t, toast, finishDay],
  );

  const createTrip = useCallback(async () => {
    const d = draft;
    const now = Date.now();
    const date = (i: number) => (d.startDate ? addDays(d.startDate, i) : undefined);
    let days: Day[];
    if (d.mode === 'base') {
      const home = d.lodging ?? (d.cityPlace ? { ...d.cityPlace, name: d.city } : undefined);
      days = Array.from({ length: d.numDays }, (_, i) => ({ id: uid('day'), date: date(i), start: home, end: home, stops: [] }));
    } else {
      days = d.roadDays.map((rd, i) => ({ id: uid('day'), date: date(i), start: rd.start, end: rd.end, stops: [] }));
    }
    const name =
      d.mode === 'base'
        ? d.city
        : [days[0]?.start?.city ?? days[0]?.start?.name, days[days.length - 1]?.end?.city ?? days[days.length - 1]?.end?.name]
            .filter(Boolean)
            .join(' → ') || 'Roadtrip';
    let working: Trip = {
      id: uid('trip'),
      name,
      mode: d.mode,
      city: d.mode === 'base' ? d.city : undefined,
      cityBounds: d.cityBounds,
      lodging: d.mode === 'base' ? d.lodging : undefined,
      startDate: d.startDate || undefined,
      days,
      options: mergeOptions(d.options),
      createdAt: now,
      updatedAt: now,
    };
    setTripState(working);
    setDayIndex(0);
    setSelectedStopId(null);
    setProgress({ done: 0, total: days.length });
    let done = 0;
    for (const batch of planBatches(working)) {
      try {
        working = await runBatch(working, batch);
        done += batch.length;
        setTripState(working);
        setProgress({ done, total: days.length });
        if (batch[0] === 0) setTab('itinerary');
      } catch (err) {
        toast(done === 0 ? errorMessage(err) : t('error.partial', { done, total: days.length, reason: errorMessage(err) }), { tone: 'error' });
        if (done === 0) setTab('plan');
        break;
      }
    }
    setProgress(null);
  }, [draft, runBatch, toast, errorMessage, t]);

  const regenerateDay = useCallback(
    async (index: number) => {
      const cur = tripRef.current;
      if (!cur) return;
      setBusyDay(index);
      try {
        const cleared = { ...cur, days: cur.days.map((d, i) => (i === index ? { ...d, stops: [], theme: undefined } : d)) };
        const next = await runBatch(cleared, [index]);
        setTripState(next);
      } catch (err) {
        toast(errorMessage(err), { tone: 'error' });
      } finally {
        setBusyDay(null);
      }
    },
    [runBatch, toast, errorMessage],
  );

  /* ---------- Actions sur les étapes ---------- */

  const moveStop = useCallback(
    (index: number, stopId: string, delta: number) =>
      updateDay(index, (d) => {
        const i = d.stops.findIndex((s) => s.id === stopId);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= d.stops.length) return d;
        const stops = [...d.stops];
        [stops[i], stops[j]] = [stops[j], stops[i]];
        return { ...d, stops };
      }),
    [updateDay],
  );

  const reorderStop = useCallback(
    (index: number, fromId: string, toId: string) =>
      updateDay(index, (d) => {
        const from = d.stops.findIndex((s) => s.id === fromId);
        const to = d.stops.findIndex((s) => s.id === toId);
        if (from < 0 || to < 0 || from === to) return d;
        const stops = [...d.stops];
        const [m] = stops.splice(from, 1);
        stops.splice(to, 0, m);
        return { ...d, stops };
      }),
    [updateDay],
  );

  const removeStop = useCallback(
    (index: number, stopId: string) => {
      const cur = tripRef.current;
      const day = cur?.days[index];
      const pos = day?.stops.findIndex((s) => s.id === stopId) ?? -1;
      if (!day || pos < 0) return;
      const removed = day.stops[pos];
      updateDay(index, (d) => ({ ...d, stops: d.stops.filter((s) => s.id !== stopId) }));
      toast(t('it.removed', { name: removed.name }), {
        action: {
          label: t('it.undo'),
          run: () =>
            updateDay(index, (d) => {
              const stops = [...d.stops];
              stops.splice(Math.min(pos, stops.length), 0, removed);
              return { ...d, stops };
            }),
        },
      });
    },
    [updateDay, toast, t],
  );

  const editStop = useCallback(
    (index: number, stop: Stop) =>
      updateDay(index, (d) => ({
        ...d,
        stops: d.stops.map((s) => {
          if (s.id !== stop.id) return s;
          // Lieu différent : il faudra rechercher ses horaires.
          const moved = s.name !== stop.name || s.lat !== stop.lat || s.lng !== stop.lng;
          return moved ? { ...stop, ohChecked: false, openingHours: undefined } : stop;
        }),
      })),
    [updateDay],
  );

  /** Ajoute une étape. position 'best' = insertion là où le détour est minimal. */
  const addStop = useCallback(
    (index: number, stop: Stop, position: 'best' | 'end', replaceId?: string) =>
      updateDay(index, (d) => {
        if (replaceId) return { ...d, stops: d.stops.map((s) => (s.id === replaceId ? { ...stop, id: s.id, meal: s.meal ?? stop.meal } : s)) };
        const stops = [...d.stops];
        if (position === 'end' || stops.length === 0) {
          stops.push(stop);
        } else {
          const pts = [d.start ?? stops[0], ...stops, d.end ?? stops[stops.length - 1]];
          let best = stops.length;
          let bestCost = Infinity;
          for (let i = 0; i <= stops.length; i++) {
            const a = pts[i];
            const b = pts[i + 1];
            const cost = Math.hypot(a.lat - stop.lat, a.lng - stop.lng) + Math.hypot(stop.lat - b.lat, stop.lng - b.lng) - Math.hypot(a.lat - b.lat, a.lng - b.lng);
            if (cost < bestCost) {
              bestCost = cost;
              best = i;
            }
          }
          stops.splice(best, 0, stop);
        }
        return { ...d, stops };
      }),
    [updateDay],
  );

  const optimizeDay = useCallback(
    (index: number) => {
      updateDay(index, (d) => ({ ...d, stops: optimizeStops(d.stops, d.start, d.end) }));
      toast(t('toast.optimized'));
    },
    [updateDay, toast, t],
  );

  const markVisited = useCallback((city: string, name: string) => {
    if (!city) return;
    setVisited((v) => ({ ...v, [city]: [...new Set([...(v[city] ?? []), name])] }));
  }, []);

  const suggestAlternative = useCallback(
    async (index: number, stopId: string) => {
      const cur = tripRef.current;
      const day = cur?.days[index];
      const stop = day?.stops.find((s) => s.id === stopId);
      if (!cur || !day || !stop) return;
      setBusyStopId(stopId);
      try {
        const exclude = [...exclusionsFor(cur, visitedRef.current, -1), stop.name];
        const alt = await generateAlternative(settingsRef.current, cur, day, stop, exclude);
        editStop(index, { ...alt, id: stop.id, meal: stop.meal ?? alt.meal, fixedTime: stop.fixedTime });
      } catch (err) {
        toast(errorMessage(err), { tone: 'error' });
      } finally {
        setBusyStopId(null);
      }
    },
    [editStop, toast, errorMessage],
  );

  const fillMealWithAi = useCallback(
    async (index: number, stopId: string) => {
      const cur = tripRef.current;
      const day = cur?.days[index];
      const pos = day?.stops.findIndex((s) => s.id === stopId) ?? -1;
      if (!cur || !day || pos < 0) return;
      const slot = day.stops[pos];
      const neighbour = day.stops.slice(0, pos).reverse().find((s) => !s.placeholder) ?? day.stops.slice(pos + 1).find((s) => !s.placeholder) ?? day.start;
      if (!neighbour) return;
      setBusyStopId(stopId);
      try {
        const exclude = exclusionsFor(cur, visitedRef.current, -1);
        const meal = await suggestMeal(settingsRef.current, cur, neighbour, slot.meal as MealKind, exclude, (neighbour as Stop).city ?? cur.city);
        editStop(index, { ...meal, id: slot.id, meal: slot.meal, placeholder: false });
      } catch (err) {
        toast(errorMessage(err), { tone: 'error' });
      } finally {
        setBusyStopId(null);
      }
    },
    [editStop, toast, errorMessage],
  );

  const addVisitedToDay = useCallback(
    async (city: string, name: string) => {
      const cur = tripRef.current;
      if (!cur) return;
      try {
        const stop = await getPlaceDetails(settingsRef.current, name, city);
        addStop(dayIndex, { ...stop, city }, 'best');
        setTab('itinerary');
      } catch (err) {
        toast(errorMessage(err), { tone: 'error' });
      }
    },
    [addStop, dayIndex, toast, errorMessage],
  );

  /* ---------- Voyages enregistrés ---------- */

  const isSaved = !!trip && trips.some((x) => x.id === trip.id && x.updatedAt === trip.updatedAt);

  const saveTrip = useCallback(() => {
    const cur = tripRef.current;
    if (!cur) return;
    setTrips((ts) => [cur, ...ts.filter((x) => x.id !== cur.id)]);
    toast(t('toast.saved'));
  }, [toast, t]);

  const openTrip = useCallback((tr: Trip) => {
    setTripState(tr);
    setDayIndex(0);
    setSelectedStopId(null);
    setTab('itinerary');
  }, []);

  const deleteTrip = useCallback((id: string) => setTrips((ts) => ts.filter((x) => x.id !== id)), []);

  const renameTrip = useCallback(
    (id: string, name: string) => {
      const n = name.trim();
      if (!n) return;
      setTrips((ts) => ts.map((x) => (x.id === id ? { ...x, name: n } : x)));
      if (tripRef.current?.id === id) setTrip((tr) => ({ ...tr, name: n }));
    },
    [setTrip],
  );

  const exportData = useCallback(() => {
    const blob = new Blob([JSON.stringify(buildBackup(trips, visited), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `another-trip-planner-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, [trips, visited]);

  const importData = useCallback(
    async (file: File) => {
      try {
        const data = parseBackup(await file.text());
        setTrips((ts) => mergeTrips(ts, data.trips));
        setVisited((v) => mergeVisited(v, data.visited));
        toast(t('trips.imported', { n: data.trips.length }));
      } catch {
        toast(t('trips.importError'), { tone: 'error' });
      }
    },
    [toast, t],
  );

  return {
    settings,
    setSettings,
    t,
    trips,
    visited,
    setVisited,
    trip,
    setTrip,
    draft,
    setDraft,
    tab,
    setTab,
    dayIndex,
    setDayIndex,
    selectedStopId,
    setSelectedStopId,
    progress,
    busyStopId,
    busyDay,
    toasts,
    toast,
    dismissToast,
    createTrip,
    regenerateDay,
    moveStop,
    reorderStop,
    removeStop,
    editStop,
    addStop,
    optimizeDay,
    markVisited,
    suggestAlternative,
    fillMealWithAi,
    addVisitedToDay,
    updateDay,
    isSaved,
    saveTrip,
    openTrip,
    deleteTrip,
    renameTrip,
    exportData,
    importData,
  };
}

export type AppState = ReturnType<typeof useAppState>;
