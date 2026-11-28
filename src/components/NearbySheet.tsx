import { useEffect, useState } from 'react';
import type { AppState } from '../state';
import type { Stop } from '../types';
import type { MessageKey } from '../i18n';
import { useI18n } from '../i18n';
import { formatDuration } from '../lib/time';
import { Button, Sheet, Spinner } from './ui';
import { CategoryIcon, IconPlus, IconRefresh } from './icons';

type Suggestion = Stop & { detourKm: number };

/** « Ajouter une étape après » : trois idées proches, sans trop s'écarter de l'itinéraire. */
export function NearbySheet({ app }: { app: AppState }) {
  const { t, lang } = useI18n();
  const target = app.nearbyFor;
  const day = target ? app.trip?.days[target.dayIndex] : undefined;
  const stop = day?.stops.find((s) => s.id === target?.stopId);
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!target) return;
    let alive = true;
    setLoading(true);
    setItems(null);
    app.loadNearby(target).then((res) => {
      if (!alive) return;
      setLoading(false);
      if (res === null) app.setNearbyFor(null);
      else setItems(res);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, round]);

  const close = () => app.setNearbyFor(null);

  return (
    <Sheet open={!!target && !!stop} onClose={close} title={target?.mode === 'before' ? t('nearby.title.before') : t('nearby.title')} leading={<Button variant="plain" onClick={close}>{t('common.cancel')}</Button>}>
      {stop && (
        <p className="mb-4 px-1 text-[0.9375rem] text-label-2">
          {target?.mode === 'before'
            ? t(target.here ? 'nearby.hint.here' : 'nearby.hint.before', { name: stop.name })
            : t('nearby.hint', { name: stop.name })}
          {target?.freeMin ? ` ${t('nearby.hint.free', { min: target.freeMin })}` : ''}
        </p>
      )}
      {loading && (
        <div className="flex items-center justify-center gap-3 py-12 text-label-2" role="status">
          <Spinner size={22} className="text-brand" /> {t('nearby.loading')}
        </div>
      )}
      {!loading && items && items.length === 0 && <p className="py-8 text-center text-label-2">{t('nearby.empty')}</p>}
      {!loading && items && items.length > 0 && (
        <ul className="space-y-2">
          {items.map((s) => (
            <li key={s.id} className="flex items-start gap-3 rounded-[14px] bg-surface p-3.5">
              <CategoryIcon category={s.category} size={20} className={s.meal ? 'mt-0.5 shrink-0 text-meal' : 'mt-0.5 shrink-0 text-brand'} />
              <div className="min-w-0 flex-1">
                <p className="text-[1.0625rem] leading-snug font-semibold">{s.name}</p>
                <p className="mt-0.5 text-[0.8125rem] text-label-2">
                  {t(`stop.cat.${s.category}` as MessageKey)} · {formatDuration(s.durationMin, lang)} ·{' '}
                  {s.detourKm < 0.3 ? t('nearby.onWay') : t('nearby.detour', { km: s.detourKm.toLocaleString(lang, { maximumFractionDigits: 1 }) })}
                </p>
                {s.description && <p className="mt-1 text-[0.9375rem] leading-snug text-label-2">{s.description}</p>}
              </div>
              <Button
                variant="tinted"
                className="!min-h-[36px] shrink-0 !px-3"
                onClick={() => {
                  if (!target) return;
                  const { detourKm: _detour, ...plain } = s;
                  void _detour;
                  app.insertNearby(target, plain);
                  close();
                }}
              >
                <IconPlus size={18} /> {t('nearby.add')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!loading && items && (
        <Button variant="plain" className="mt-3 w-full" onClick={() => setRound((r) => r + 1)}>
          <IconRefresh size={18} /> {t('nearby.more')}
        </Button>
      )}
    </Sheet>
  );
}
