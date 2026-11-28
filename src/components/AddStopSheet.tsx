import { useEffect, useState } from 'react';
import type { Day, SearchResult, Stop, Trip } from '../types';
import { useI18n } from '../i18n';
import { searchPlaces } from '../services/nominatim';
import { uid } from '../lib/id';
import { dayPoints } from '../lib/route';
import { IconSearch } from './icons';
import { Button, Section, Segmented, Sheet, Spinner } from './ui';

/** Zone de recherche autour des points de la journée (avec une marge). */
function dayViewbox(day: Day, trip: Trip): [number, number, number, number] | undefined {
  const pts = dayPoints(day);
  if (!pts.length) return trip.cityBounds;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const m = 0.08;
  return [Math.min(...lngs) - m, Math.max(...lats) + m, Math.max(...lngs) + m, Math.min(...lats) - m];
}

export function AddStopSheet({
  open,
  meal,
  trip,
  day,
  onClose,
  onAdd,
}: {
  open: boolean;
  meal: boolean;
  trip: Trip;
  day: Day;
  onClose: () => void;
  onAdd: (s: Stop, position: 'best' | 'end') => void;
}) {
  const { t, lang } = useI18n();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState<'best' | 'end'>('best');

  useEffect(() => {
    if (!open) {
      setQ('');
      setResults(null);
    }
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 3) {
      setResults(null);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        setResults(await searchPlaces(q, { language: lang, viewbox: dayViewbox(day, trip), limit: 8, signal: ctrl.signal }));
      } catch {
        /* annulé */
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, lang, day, trip]);

  const add = (r: SearchResult) =>
    onAdd(
      {
        id: uid('stop'),
        name: r.name,
        description: r.displayName.split(',').slice(1, 3).join(',').trim(),
        lat: r.lat,
        lng: r.lng,
        city: r.city,
        category: meal ? 'restaurant' : 'other',
        durationMin: meal ? 75 : 60,
      },
      position,
    );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tall
      title={meal ? t('add.titleMeal') : t('add.title')}
      leading={<Button variant="plain" onClick={onClose}>{t('common.cancel')}</Button>}
    >
      <label className="mb-4 flex min-h-[44px] items-center gap-2 rounded-[10px] bg-surface-3/70 px-3">
        <IconSearch size={18} className="text-label-2" />
        <span className="sr-only">{t('add.search')}</span>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('add.searchPlaceholder')}
          className="w-full bg-transparent text-[1.0625rem] outline-none placeholder:text-label-2"
          enterKeyHint="search"
        />
        {loading && <Spinner size={16} className="text-label-2" />}
      </label>
      {!meal && (
        <div className="mb-4">
          <p className="mb-1.5 px-1 text-[0.8125rem] text-label-2">{t('add.position')}</p>
          <Segmented
            label={t('add.position')}
            value={position}
            onChange={setPosition}
            options={[
              { value: 'best', label: t('add.position.best') },
              { value: 'end', label: t('add.position.end') },
            ]}
          />
        </div>
      )}
      {results && results.length === 0 && !loading && <p className="py-6 text-center text-label-2">{t('add.noResults')}</p>}
      {results && results.length > 0 && (
        <Section>
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => add(r)}
              className="relative flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2 text-left after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden hover:bg-surface-2"
            >
              <span className="min-w-0">
                <span className="block truncate text-[1.0625rem]">{r.name}</span>
                <span className="block truncate text-[0.8125rem] text-label-2">{r.displayName}</span>
              </span>
              <span className="shrink-0 text-[0.9375rem] font-semibold text-accent">{t('add.add')}</span>
            </button>
          ))}
        </Section>
      )}
    </Sheet>
  );
}
