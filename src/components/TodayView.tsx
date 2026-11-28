import { useEffect, useState } from 'react';
import type { AppState } from '../state';
import { cityKeyFor } from '../state';
import type { Stop } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { haversineKm } from '../lib/geo';
import { formatDuration, fromMinutes, toMinutes } from '../lib/time';
import { Button, Sheet } from './ui';
import { CategoryIcon, IconCheckCircle, IconClock, IconExternal, IconLocate, IconPlus, IconSparkles } from './icons';

const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/**
 * Mode « Aujourd'hui » : la prochaine étape, le temps restant, la distance,
 * et les gestes utiles sur place (y aller, c'est fait, je suis en retard, passer).
 */
export function TodayView({ app, open, onClose }: { app: AppState; open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const trip = app.trip;
  const idx = trip ? Math.min(app.dayIndex, trip.days.length - 1) : 0;
  const day = trip?.days[idx];
  const [now, setNow] = useState(nowMinutes);
  const [geoError, setGeoError] = useState(false);

  // Horloge (chaque minute) et position (tant que la vue est ouverte).
  useEffect(() => {
    if (!open) return;
    setNow(nowMinutes());
    const timer = setInterval(() => setNow(nowMinutes()), 30000);
    let watch: number | undefined;
    if ('geolocation' in navigator) {
      watch = navigator.geolocation.watchPosition(
        (p) => {
          setGeoError(false);
          app.setUserPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        },
        () => setGeoError(true),
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 20000 },
      );
    }
    return () => {
      clearInterval(timer);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!trip || !day) return null;
  const done = (s: Stop) => !!app.visited[cityKeyFor(trip, day, s)]?.includes(s.name);
  const real = day.stops.filter((s) => !s.placeholder);
  const next = real.find((s) => !done(s));
  const after = next ? real.slice(real.indexOf(next) + 1).filter((s) => !done(s)) : [];
  // Avance / retard seulement si ce jour est bien aujourd'hui.
  const d0 = new Date();
  const isToday = day.date === `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  const planned = toMinutes(next?.time);
  const diff = planned === null || !isToday ? null : planned - now;
  const pos = app.userPos;
  const km = next && pos ? haversineKm(pos, next) : null;
  const walkMin = km !== null ? Math.round((km * 1.3 * 60) / 4.5) : null;
  const travel = trip.mode === 'roadtrip' || trip.options.transport === 'car' ? 'driving' : km !== null && km > 1.5 ? 'transit' : 'walking';
  const go = next
    ? `https://www.google.com/maps/dir/?api=1&destination=${next.lat},${next.lng}&travelmode=${travel}`
    : undefined;
  const apple = next ? `https://maps.apple.com/?daddr=${next.lat},${next.lng}&dirflg=${travel === 'driving' ? 'd' : travel === 'transit' ? 'r' : 'w'}` : undefined;
  const end = toMinutes(trip.options.dayEnd);
  const finish = day.endTime ? toMinutes(day.endTime) : null;

  // En avance : temps libre avant la prochaine étape (trajet compris).
  const free = diff !== null ? diff - (walkMin !== null ? Math.min(walkMin, 90) : 10) : null;
  const ahead = free !== null && free >= 20;
  const addNearby = () => {
    if (!next) return;
    app.setNearbyFor({
      dayIndex: idx,
      stopId: next.id,
      mode: 'before',
      here: pos ? { lat: pos.lat, lng: pos.lng } : undefined,
      freeMin: ahead ? free! : undefined,
      time: isToday ? fromMinutes(now) : undefined,
    });
  };

  const late = () => {
    if (!next) return;
    // Reprise : maintenant + trajet estimé depuis la position (sinon 10 minutes).
    const eta = now + (walkMin !== null ? Math.min(walkMin, 90) : 10);
    app.resumeAt(idx, next.id, fromMinutes(eta));
  };

  return (
    <Sheet open={open} onClose={onClose} tall title={t('today.title', { n: idx + 1 })} trailing={<Button variant="plain" className="font-bold" onClick={onClose}>{t('common.done')}</Button>}>
      {!next ? (
        <div className="py-12 text-center">
          <IconCheckCircle size={48} className="mx-auto text-success" />
          <p className="mt-3 text-[1.25rem] font-semibold">{t('today.allDone')}</p>
          <p className="mt-1 text-label-2">{t('today.allDone.body')}</p>
        </div>
      ) : (
        <>
          {ahead && (
            <button
              type="button"
              onClick={addNearby}
              className="mb-4 flex min-h-[56px] w-full items-center gap-3 rounded-[14px] bg-accent-soft px-4 text-left"
            >
              <IconSparkles size={22} className="shrink-0 text-brand" />
              <span className="flex-1 text-[0.9375rem]">
                <span className="block font-semibold">{t('today.ahead', { time: formatDuration(free!, lang) })}</span>
                <span className="text-label-2">{t('today.ahead.body')}</span>
              </span>
            </button>
          )}
          <p className="mb-2 px-1 text-[0.75rem] font-semibold tracking-[0.06em] text-label-2 uppercase">{t('today.next')}</p>
          <section className="rounded-[14px] bg-surface p-4" aria-live="polite">
            <div className="flex items-start gap-3">
              <CategoryIcon category={next.category} size={24} className={next.meal ? 'mt-1 text-meal' : 'mt-1 text-brand'} />
              <div className="min-w-0 flex-1">
                <h3 className="text-[1.5rem] leading-tight font-bold">{next.name}</h3>
                <p className="tabular mt-1 flex flex-wrap items-center gap-x-2 text-[0.9375rem] text-label-2">
                  <IconClock size={15} /> {next.time}
                  {diff !== null && (
                    <span className={diff < -5 ? 'font-semibold text-danger' : 'font-semibold text-label'}>
                      {diff < -5 ? t('today.lateBy', { time: formatDuration(-diff, lang) }) : diff <= 5 ? t('today.now') : t('today.in', { time: formatDuration(diff, lang) })}
                    </span>
                  )}
                  {km !== null && <span>· {t('today.distance', { km: km.toLocaleString(lang, { maximumFractionDigits: 1 }), min: walkMin ?? 0 })}</span>}
                </p>
                {next.booking && <p className="mt-1 text-[0.875rem] text-success">{t('it.booking')} · {next.booking}</p>}
                {next.note && <p className="mt-1 text-[0.875rem] text-label-2">{next.note}</p>}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <a href={go} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-primary px-3 text-[0.9375rem] font-semibold text-on-primary">
                <IconExternal size={18} /> {t('today.go')}
              </a>
              <a href={apple} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border border-separator px-3 text-[0.9375rem] font-semibold">
                {t('it.openApple')}
              </a>
              <Button variant="tinted" onClick={() => app.markVisited(cityKeyFor(trip, day, next), next.name)}>
                <IconCheckCircle size={18} /> {t('today.done')}
              </Button>
              <Button variant="tinted" onClick={late} disabled={!isToday}>
                <IconClock size={18} /> {t('today.late')}
              </Button>
            </div>
            <Button variant="tinted" className="mt-2 w-full" onClick={addNearby}>
              <IconPlus size={18} /> {t('today.addNearby')}
            </Button>
            <Button variant="plain" className="mt-1 w-full !text-danger" onClick={() => app.removeStop(idx, next.id)}>
              {t('today.skip')}
            </Button>
          </section>
          {finish !== null && end !== null && finish > end + 30 && (
            <p role="status" className="mt-3 rounded-[10px] bg-warning-soft px-3 py-2 text-[0.9375rem] text-warning">
              {t('it.warn.late', { time: fromMinutes(finish), end: trip.options.dayEnd })} {t('today.skipHint')}
            </p>
          )}
          {!isToday && <p className="mt-3 px-1 text-[0.8125rem] text-label-2">{t('today.notToday')}</p>}
          {geoError && (
            <p className="mt-3 flex items-center gap-2 px-1 text-[0.8125rem] text-label-2">
              <IconLocate size={14} /> {t('today.noGeo')}
            </p>
          )}
          {after.length > 0 && (
            <>
              <p className="mt-6 mb-2 px-1 text-[0.75rem] font-semibold tracking-[0.06em] text-label-2 uppercase">{t('today.then')}</p>
              <ol className="overflow-hidden rounded-[14px] bg-surface">
                {after.map((s) => (
                  <li key={s.id} className="relative flex min-h-[48px] items-center gap-3 px-4 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
                    <span className="tabular w-12 shrink-0 text-[0.9375rem] font-semibold">{s.time}</span>
                    <span className="min-w-0 flex-1 truncate text-[0.9375rem]">{s.name}</span>
                    <span className="shrink-0 text-[0.8125rem] text-label-2">{t(`stop.cat.${s.category}` as MessageKey)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
