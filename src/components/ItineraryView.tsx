import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../state';
import { cityKeyFor } from '../state';
import type { Day, Leg, Place, Stop, Trip } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { samePlace } from '../lib/geo';
import { appleMapsLink, googleMapsLinks } from '../lib/links';
import { dayBudget, dayFinishMinutes, dayPoints, totalDriveMinutes, totalKm } from '../lib/route';
import { addDays, formatDate, formatDuration, fromMinutes, toMinutes } from '../lib/time';
import { DateRow } from './PlanView';
import { PlaceField } from './PlaceField';
import { TodayView } from './TodayView';
import { ShareSheet } from './ShareSheet';
import { findPlaceImage } from '../services/wiki';
import { checkOpening, isOpeningProblem, type OpeningStatus } from '../lib/opening';
import { weatherLook } from '../services/weather';
import {
  CategoryIcon,
  IconGrip,
  IconPin,
  IconMap,
  IconCalendar,
  IconCheck,
  WeatherIcon,
  IconArrowDown,
  IconArrowUp,
  IconBed,
  IconCheckCircle,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconExternal,
  IconFlag,
  IconHistory,
  IconList,
  IconMore,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconRoute,
  IconSave,
  IconShuffle,
  IconSparkles,
  IconTrash,
  IconWarning,
  TransportIcon,
  IconLocate,
} from './icons';
import { Button, Chip, IconButton, Menu, Section, Sheet, Spinner, TextField, cx } from './ui';
import { EditStopSheet } from './EditStopSheet';
import { AddStopSheet } from './AddStopSheet';

export function DayPills({ trip, index, onChange }: { trip: Trip; index: number; onChange: (i: number) => void }) {
  const { t, lang } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = () => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };

  // Le jour actif reste visible (changement de jour, génération en cours…).
  useEffect(() => {
    const el = scroller.current;
    const active = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && active) {
      const target = active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2;
      el.scrollTo({ left: target, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    update();
  }, [index, trip.days.length]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Molette verticale de la souris -> défilement horizontal.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener('wheel', onWheel);
      ro.disconnect();
    };
  }, []);

  if (trip.days.length < 2) return null;
  const page = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.7, behavior: 'smooth' });
  const arrow = 'absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface text-brand shadow-[0_2px_8px_rgba(0,0,0,0.18)] [@media(pointer:fine)]:flex';

  return (
    <div className="relative -mx-4">
      {edges.left && (
        <button type="button" aria-label={t('it.prevDays')} onClick={() => page(-1)} className={cx(arrow, 'left-2')}>
          <IconChevronLeft size={18} />
        </button>
      )}
      <div
        ref={scroller}
        role="tablist"
        aria-label={t('it.days')}
        onScroll={update}
        className="flex snap-x gap-2 overflow-x-auto scroll-px-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          maskImage: `linear-gradient(to right, ${edges.left ? 'transparent 0, #000 40px' : '#000 0'}, ${edges.right ? '#000 calc(100% - 40px), transparent 100%' : '#000 100%'})`,
          WebkitMaskImage: `linear-gradient(to right, ${edges.left ? 'transparent 0, #000 40px' : '#000 0'}, ${edges.right ? '#000 calc(100% - 40px), transparent 100%' : '#000 100%'})`,
        }}
      >
        {trip.days.map((d, i) => {
          const active = i === index;
          return (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(i)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' && i < trip.days.length - 1) onChange(i + 1);
                if (e.key === 'ArrowLeft' && i > 0) onChange(i - 1);
              }}
              className={cx(
                'flex min-h-[44px] shrink-0 snap-start flex-col items-center justify-center rounded-full px-4 text-[0.9375rem] font-semibold transition-colors',
                active ? 'bg-label text-[color:var(--bg)]' : 'bg-surface text-label',
              )}
            >
              <span className="leading-tight">{t('plan.day', { n: i + 1 })}</span>
              {d.date && (
                <span className={cx('text-[0.6875rem] leading-tight font-normal', active ? 'opacity-80' : 'text-label-2')}>
                  {formatDate(d.date, lang)}
                  {d.weather && <WeatherIcon look={weatherLook(d.weather.code)} size={12} className="ml-1 inline align-[-2px]" />}
                  {d.holiday && !d.holiday.regional && <span aria-label={t('it.holidayShort')}> •</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {edges.right && (
        <button type="button" aria-label={t('it.nextDays')} onClick={() => page(1)} className={cx(arrow, 'right-2')}>
          <IconChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

function usePlaceImage(stop: Stop) {
  const { lang } = useI18n();
  const [url, setUrl] = useState<string | null>(stop.imageUrl ?? null);
  useEffect(() => {
    if (stop.placeholder || stop.imageUrl) return;
    let alive = true;
    findPlaceImage(stop.name, stop.lat, stop.lng, lang).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [stop.name, stop.lat, stop.lng, stop.placeholder, stop.imageUrl, lang]);
  return url;
}

/** Statut d'ouverture de chaque étape du jour, recalculé quand les horaires changent. */
function useDayOpening(day: Day): Record<string, OpeningStatus | null> {
  const [statuses, setStatuses] = useState<Record<string, OpeningStatus | null>>({});
  const key = JSON.stringify([day.date, day.countryCode, !!day.holiday, day.stops.map((s) => [s.id, s.openingHours, s.time, s.durationMin])]);
  useEffect(() => {
    let alive = true;
    const withHours = day.stops.filter((s) => s.openingHours);
    if (!withHours.length) {
      setStatuses({});
      return;
    }
    Promise.all(withHours.map(async (s) => [s.id, await checkOpening(s.openingHours!, day.date, s.time, s.durationMin, s.lat, s.lng, { countryCode: day.countryCode, holiday: !!day.holiday && !day.holiday.regional })] as const))
      .then((entries) => alive && setStatuses(Object.fromEntries(entries)))
      .catch(() => alive && setStatuses({}));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return statuses;
}

function OpeningBadge({ status, expanded }: { status?: OpeningStatus | null; expanded: boolean }) {
  const { t } = useI18n();
  if (!status) return null;
  let text: string | null = null;
  let tone = 'text-label-2';
  if (status.kind === 'closed-day') {
    text = t('oh.closedDay');
    tone = 'text-danger';
  } else if (status.kind === 'closed-at-time') {
    text = status.opensAt ? t('oh.closedOpensAt', { time: status.opensAt }) : t('oh.closedAt');
    tone = 'text-danger';
  } else if (status.kind === 'closes-early') {
    text = t('oh.closesEarly', { time: status.closesAt ?? '' });
    tone = 'text-warning';
  } else if (status.holidayUnsure) {
    text = t('oh.holidayUnsure');
    tone = 'text-warning';
  }
  if (!text && !expanded) return null;
  return (
    <div className="px-3.5 pt-1.5 text-[0.8125rem]">
      {text && (
        <p className={cx('flex items-center gap-1.5 font-semibold', tone)} role="status">
          <IconClock size={14} /> {text}
        </p>
      )}
      {expanded && (
        <p className="mt-0.5 text-label-2">
          {t('oh.hours')} : <span className="font-mono text-[0.75rem]">{status.hours}</span>
        </p>
      )}
    </div>
  );
}

const railColor: Record<Leg['transport'], string> = {
  walk: 'var(--route-walk)',
  transit: 'var(--route-transit)',
  car: 'var(--route-car)',
};

function LegRow({ leg }: { leg?: Leg }) {
  const { t, lang } = useI18n();
  if (!leg) return <div className="ml-[60px] h-3 border-l-2 border-[color:var(--route)]" aria-hidden />;
  return (
    <div className="flex items-stretch">
      <div className="w-[60px]" />
      <div
        className="ml-[-1px] w-0 border-l-[3px]"
        style={{ borderColor: railColor[leg.transport], borderStyle: leg.transport === 'walk' ? 'dotted' : 'solid' }}
        aria-hidden
      />
      <div className="flex items-center gap-1.5 py-2.5 pl-4 text-[0.8125rem] text-label-2">
        <TransportIcon transport={leg.transport} size={16} style={{ color: railColor[leg.transport] }} />
        <span className="tabular">
          {t(`it.transport.${leg.transport}` as MessageKey)}
          {leg.lines ? <span className="font-medium text-label"> ({leg.lines})</span> : null} · {formatDuration(leg.minutes, lang)}
          {leg.km >= 0.1 && ` · ${leg.km.toLocaleString(lang)} km`}
          {leg.estimated && ` · ${t('it.estimated')}`}
        </span>
      </div>
    </div>
  );
}

function Anchor({ kind, place, time, label }: { kind: 'start' | 'end'; place?: Place; time?: string; label: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center">
      <div className="tabular w-[52px] shrink-0 pr-2 text-right text-[0.8125rem] font-semibold text-label-2">{time}</div>
      <div className="relative z-10 flex h-[30px] w-[30px] shrink-0 -translate-x-[6px] items-center justify-center rounded-full bg-label text-[color:var(--bg)]">
        {kind === 'start' ? <IconBed size={16} /> : <IconFlag size={16} />}
      </div>
      <div className="min-w-0 py-1 pl-2">
        <div className="text-[0.8125rem] text-label-2">{label}</div>
        <div className="truncate text-[1rem] font-semibold">{place?.name ?? t('it.cityCenter')}</div>
      </div>
    </div>
  );
}

/**
 * Réordonner les étapes au doigt (ou à la souris) avec la poignée : la carte suit le doigt,
 * l'étape survolée indique l'emplacement, la liste défile près des bords.
 */
interface DragState {
  id: string;
  dy: number;
  over: string | null;
}
function useStopDrag(onDrop: (from: string, to: string) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const ref = useRef<DragState | null>(null);
  const begin = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startY = e.clientY;
    const scroller = (e.currentTarget as HTMLElement).closest('main') as HTMLElement | null;
    const startScroll = scroller?.scrollTop ?? 0;
    let lastY = e.clientY;
    let raf = 0;
    const update = (clientX: number, clientY: number) => {
      const scrolled = (scroller?.scrollTop ?? 0) - startScroll;
      const target = document
        .elementsFromPoint(clientX, clientY)
        .map((el) => (el as HTMLElement).closest?.('[data-stop-id]') as HTMLElement | null)
        .find((el) => el && el.dataset.stopId !== id);
      ref.current = { id, dy: clientY - startY + scrolled, over: target?.dataset.stopId ?? ref.current?.over ?? null };
      setDrag(ref.current);
    };
    // Défilement automatique près du haut et du bas de l'écran.
    const tick = () => {
      if (!scroller || !ref.current) return;
      const edge = 70;
      const v = lastY < edge ? -(edge - lastY) / 4 : lastY > window.innerHeight - edge ? (lastY - (window.innerHeight - edge)) / 4 : 0;
      if (v) {
        scroller.scrollTop += v;
        update(e.clientX, lastY);
      }
      raf = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => {
      lastY = ev.clientY;
      update(ev.clientX, ev.clientY);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      cancelAnimationFrame(raf);
      const s = ref.current;
      ref.current = null;
      setDrag(null);
      if (s?.over && s.over !== s.id) onDrop(s.id, s.over);
    };
    ref.current = { id, dy: 0, over: null };
    setDrag(ref.current);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    raf = requestAnimationFrame(tick);
  };
  return { drag, begin };
}

interface StopCardProps {
  app: AppState;
  stop: Stop;
  index: number;
  number: number;
  count: number;
  dayIdx: number;
  onEdit: () => void;
  onPickMeal: () => void;
  opening?: OpeningStatus | null;
  drag?: DragState | null;
  onDragStart?: (e: React.PointerEvent, id: string) => void;
}

function StopCard({ app, stop, index, number, count, dayIdx, onEdit, onPickMeal, opening, drag, onDragStart }: StopCardProps) {
  const { t, lang } = useI18n();
  const trip = app.trip!;
  const day = trip.days[dayIdx];
  const img = usePlaceImage(stop);
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = app.selectedStopId === stop.id;
  const busy = app.busyStopId === stop.id;
  const city = cityKeyFor(trip, day, stop);
  const isVisited = !!app.visited[city]?.includes(stop.name);
  const late = stop.fixedTime && stop.time && (toMinutes(stop.time) ?? 0) > (toMinutes(stop.fixedTime) ?? 0) + 5;

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [selected]);

  // Glisser la carte vers la gauche : Remplacer / Supprimer (comme dans Mail).
  const ACTIONS = 168;
  const swipe = useRef<{ x: number; y: number; base: number; locked: boolean | null } | null>(null);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const touch = {
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0];
      swipe.current = { x: p.clientX, y: p.clientY, base: dx, locked: null };
    },
    onTouchMove: (e: React.TouchEvent) => {
      const sw = swipe.current;
      if (!sw) return;
      const p = e.touches[0];
      const mx = p.clientX - sw.x;
      const my = p.clientY - sw.y;
      if (sw.locked === null) {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
        sw.locked = Math.abs(mx) > Math.abs(my) * 1.2;
      }
      if (!sw.locked) return;
      setDragging(true);
      setDx(Math.max(-ACTIONS, Math.min(0, sw.base + mx)));
    },
    onTouchEnd: () => {
      const sw = swipe.current;
      swipe.current = null;
      if (!sw?.locked) return;
      setDragging(false);
      setDx((d) => (d < -ACTIONS / 3 ? -ACTIONS : 0));
    },
  };

  const isMeal = !!stop.meal;
  const dotClass = isMeal ? 'bg-meal text-on-meal' : 'bg-brand text-on-brand';

  return (
    <div
      ref={ref}
      data-stop-id={stop.id}
      className={cx('relative flex items-start', drag?.id === stop.id && 'z-30', drag?.over === stop.id && drag.id !== stop.id && 'before:absolute before:-top-1 before:right-0 before:left-[60px] before:h-[3px] before:rounded-full before:bg-brand')}
      style={drag?.id === stop.id ? { transform: `translateY(${drag.dy}px)`, opacity: 0.92, filter: 'drop-shadow(0 8px 18px rgba(0,0,0,.18))' } : undefined}
    >
      <div className="tabular w-[52px] shrink-0 pt-3 pr-2 text-right text-[0.9375rem] font-semibold">{stop.time}</div>
      <div className={cx('relative z-10 mt-2.5 flex h-[30px] w-[30px] shrink-0 -translate-x-[6px] items-center justify-center rounded-full text-[0.8125rem] font-bold', dotClass)}>
        {stop.placeholder ? <CategoryIcon category="restaurant" size={16} /> : number}
      </div>

      {stop.placeholder ? (
        <div className="mb-1 ml-1 flex-1 rounded-[14px] border-2 border-dashed border-meal/50 bg-meal-soft/60 p-3.5">
          <div className="text-[1.0625rem] font-semibold text-meal-text">{t('it.mealSlot', { meal: t(`opt.${stop.meal}` as MessageKey) })}</div>
          <p className="mt-0.5 text-[0.9375rem] text-label-2">{t('it.mealSlot.body')}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="tinted" className="flex-1 !bg-meal/15 !text-meal-text" onClick={() => app.fillMealWithAi(dayIdx, stop.id)} disabled={busy}>
              {busy ? <Spinner size={16} /> : <IconSparkles size={18} />} {t('it.mealSlot.ai')}
            </Button>
            <Button variant="tinted" className="flex-1 !bg-meal/15 !text-meal-text" onClick={onPickMeal}>
              {t('it.mealSlot.pick')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="relative mb-1 ml-1 min-w-0 flex-1" data-noswipe {...touch}>
          {dx !== 0 && (
            <div className="absolute inset-y-0 right-0 flex overflow-hidden rounded-[14px]" style={{ width: ACTIONS }} aria-hidden={dx === 0}>
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 bg-label text-[0.8125rem] font-semibold text-[color:var(--bg)]"
                onClick={() => {
                  setDx(0);
                  app.suggestAlternative(dayIdx, stop.id);
                }}
              >
                <IconShuffle size={20} /> {t('it.swipe.replace')}
              </button>
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 bg-danger text-[0.8125rem] font-semibold text-[color:var(--bg)]"
                onClick={() => {
                  setDx(0);
                  app.removeStop(dayIdx, stop.id);
                }}
              >
                <IconTrash size={20} /> {t('common.remove')}
              </button>
            </div>
          )}
        <article
          aria-current={selected || undefined}
          onClick={() => {
            if (dx !== 0) return setDx(0);
            app.setSelectedStopId(selected ? null : stop.id);
          }}
          style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dragging ? 'none' : 'transform 200ms var(--ease-out)' }}
          className={cx(
            'relative w-full cursor-pointer overflow-hidden rounded-[14px] bg-surface',
            selected && 'ring-2 ring-accent',
            !selected && isOpeningProblem(opening) && 'ring-1 ring-danger/50',
            busy && 'opacity-60',
            isVisited && 'opacity-75',
          )}
        >
          {busy && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/60">
              <Spinner size={24} className="text-brand" />
            </div>
          )}
          <div className="flex gap-3 p-3.5 pb-2">
            <div className="min-w-0 flex-1">
              <h3 className={cx('text-[1.0625rem] leading-snug font-semibold', isVisited && 'line-through decoration-label-3')}>
                {stop.pinned && <IconPin size={15} className="mr-1 inline align-[-2px] text-brand" aria-label={t('it.pinned')} />}
                {stop.name}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-label-2">
                <CategoryIcon category={stop.category} size={14} className={isMeal ? 'text-meal' : 'text-brand'} />
                <span>{isMeal ? t(`opt.${stop.meal}` as MessageKey) : t(`stop.cat.${stop.category}` as MessageKey)}</span>
                <span aria-hidden>·</span>
                <span className="tabular">{t('it.stay', { time: formatDuration(stop.durationMin, lang) })}</span>
                {stop.priceLevel ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="font-semibold text-meal-text" aria-label={`Prix ${stop.priceLevel} sur 4`}>
                      {'€'.repeat(stop.priceLevel)}
                    </span>
                  </>
                ) : null}
                {typeof stop.cost === 'number' && stop.cost > 0 && !stop.meal && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="tabular">≈ {stop.cost} €</span>
                  </>
                )}
                {stop.fixedTime && (
                  <span className={cx('inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 font-medium', late && 'text-danger')}><IconClock size={12} /> {stop.fixedTime}</span>
                )}
              </div>
            </div>
            {img && <img src={img} alt="" loading="lazy" className="h-[64px] w-[64px] shrink-0 rounded-[10px] object-cover" />}
          </div>
          {stop.description && (
            <p
              className={cx('px-3.5 text-[0.9375rem] leading-snug text-label-2', !expanded && 'line-clamp-2')}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((x) => !x);
              }}
            >
              {stop.description}
            </p>
          )}
          {(stop.booking || stop.note) && (
            <div className="space-y-1 px-3.5 pt-1.5 text-[0.875rem]">
              {stop.booking && (
                <p className="flex items-start gap-1.5 text-success">
                  <IconCheckCircle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    <span className="font-semibold">{t('it.booking')}</span> · <span className="break-all">{stop.booking}</span>
                  </span>
                </p>
              )}
              {stop.note && (
                <p className={cx('flex items-start gap-1.5 text-label-2', !expanded && 'line-clamp-2')}>
                  <IconPencil size={14} className="mt-0.5 shrink-0" /> <span>{stop.note}</span>
                </p>
              )}
            </div>
          )}
          <OpeningBadge status={opening} expanded={expanded} />
          <div className="flex items-center justify-end gap-0.5 px-1.5 pt-1 pb-1" onClick={(e) => e.stopPropagation()}>
            {count > 1 && onDragStart && (
              <button
                type="button"
                aria-label={t('drag.handle', { name: stop.name })}
                title={t('drag.hint')}
                className="mr-auto inline-flex h-11 w-11 cursor-grab touch-none items-center justify-center rounded-full text-label-3 active:cursor-grabbing"
                onPointerDown={(e) => onDragStart(e, stop.id)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' && index > 0) (e.preventDefault(), app.moveStop(dayIdx, stop.id, -1));
                  if (e.key === 'ArrowDown' && index < count - 1) (e.preventDefault(), app.moveStop(dayIdx, stop.id, 1));
                }}
              >
                <IconGrip size={22} />
              </button>
            )}
            <IconButton
              label={isVisited ? t('it.visitedDone') : t('it.markVisited')}
              aria-pressed={isVisited}
              disabled={isVisited}
              className={isVisited ? '!text-success !opacity-100' : 'text-label-3'}
              onClick={() => app.markVisited(city, stop.name)}
            >
              <IconCheckCircle size={22} />
            </IconButton>
            <IconButton label={t('it.alternative')} onClick={() => app.suggestAlternative(dayIdx, stop.id)} disabled={busy}>
              <IconShuffle size={20} />
            </IconButton>
            <Menu
              label={t('it.more')}
              trigger={<IconMore size={22} />}
              items={[
                { label: t('nearby.action'), icon: <IconPlus size={18} />, onSelect: () => app.setNearbyFor({ dayIndex: dayIdx, stopId: stop.id }) },
                { label: stop.pinned ? t('it.unpin') : t('it.pin'), icon: <IconPin size={18} />, onSelect: () => app.togglePin(dayIdx, stop.id) },
                { label: t('it.showOnMap'), icon: <IconMap size={18} />, onSelect: () => (app.setSelectedStopId(stop.id), app.setTab('map')) },
                { label: t('common.edit'), icon: <IconPencil size={18} />, onSelect: onEdit },
                { label: t('it.moveUp'), icon: <IconArrowUp size={18} />, onSelect: () => app.moveStop(dayIdx, stop.id, -1), disabled: index === 0 },
                { label: t('it.moveDown'), icon: <IconArrowDown size={18} />, onSelect: () => app.moveStop(dayIdx, stop.id, 1), disabled: index === count - 1 },
                { label: t('common.remove'), icon: <IconTrash size={18} />, onSelect: () => app.removeStop(dayIdx, stop.id), destructive: true },
              ]}
            />
          </div>
        </article>
        </div>
      )}
    </div>
  );
}

function DaySummary({ trip, day, opening, onEditDates }: { trip: Trip; day: Day; opening: Record<string, OpeningStatus | null>; onEditDates: () => void }) {
  const { t, lang } = useI18n();
  const real = day.stops.filter((s) => !s.placeholder);
  const drive = totalDriveMinutes(day);
  const finish = dayFinishMinutes(day);
  const end = toMinutes(trip.options.dayEnd);
  const points = dayPoints(day);
  const mode = trip.mode === 'roadtrip' ? 'car' : trip.options.transport;
  const google = googleMapsLinks(points, mode);
  const apple = appleMapsLink(points, mode);
  const budget = dayBudget(day, trip.options.priceLevels);
  const warnings: string[] = [];
  if (trip.mode === 'roadtrip' && drive > trip.options.maxDriveHours * 60)
    warnings.push(t('it.warn.drive', { time: formatDuration(drive, lang), max: trip.options.maxDriveHours }));
  if (finish !== null && end !== null && finish > end + 30) warnings.push(t('it.warn.late', { time: fromMinutes(finish), end: trip.options.dayEnd }));
  const closed = Object.values(opening).filter(isOpeningProblem).length;
  if (closed) warnings.push(t('it.warn.closed', { n: closed }));
  if (!day.date && day.stops.some((s) => s.openingHours)) warnings.push(t('it.warn.noDate'));

  return (
    <div className="mb-5">
      {day.theme && <p className="text-[1.25rem] leading-snug font-semibold">{day.theme}</p>}
      <p className="tabular mt-1 text-[0.9375rem] text-label-2">
        <button type="button" onClick={onEditDates} className="inline-flex min-h-[32px] items-center gap-1 font-medium text-accent" aria-label={t('dates.edit')}>
          <IconCalendar size={15} /> {day.date ? formatDate(day.date, lang) : t('dates.edit')}
        </button>
        {' · '}
        {[
          t('it.summary', { stops: real.length, km: totalKm(day).toLocaleString(lang) }),
          budget.total > 0 && `${t('budget.day', { total: budget.total })}${budget.partial ? '*' : ''}`,
          finish !== null && t('it.finish', { time: fromMinutes(finish) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <DayContextChips day={day} />
      {warnings.map((w) => (
        <p key={w} role="status" className="mt-3 flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-[0.9375rem] text-warning">
          <IconWarning size={18} className="mt-0.5 shrink-0" /> {w}
        </p>
      ))}
      {points.length > 1 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[0.8125rem] text-label-2">{t('it.openIn')}</p>
          <div className="flex flex-wrap gap-2">
            {google.map((href, i) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-[0.9375rem] font-semibold text-accent">
                <IconExternal size={16} /> {t('it.openGoogle')}
                {google.length > 1 && <span className="font-normal text-label-2">({t('it.part', { n: i + 1 })})</span>}
              </a>
            ))}
            {apple && (
              <a href={apple} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-[0.9375rem] font-semibold text-accent">
                <IconExternal size={16} /> {t('it.openApple')}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Météo et jour férié de la journée. */
function DayContextChips({ day }: { day: Day }) {
  const { t } = useI18n();
  const w = day.weather;
  if (!w && !day.holiday) return null;
  const chip = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-surface px-3 text-[0.8125rem]';
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {w && (
        <span className={chip} title={w.kind === 'forecast' ? t('weather.forecast') : t('weather.normal.hint')}>
          <WeatherIcon look={weatherLook(w.code)} size={16} className="text-label-2" />
          <span className="font-semibold">{t(`weather.${weatherLook(w.code)}` as MessageKey)}</span>
          <span className="tabular text-label-2">
            {w.tMin}–{w.tMax} °C · {t('weather.rainProb', { n: w.rainProb })}
          </span>
          {w.kind === 'normal' && <span className="text-label-2">· {t('weather.normal')}</span>}
        </span>
      )}
      {day.holiday && (
        <span className={cx(chip, 'bg-warning-soft text-warning')}>
          <IconCalendar size={16} />
          <span className="font-semibold">{t(day.holiday.regional ? 'it.holiday.regional' : 'it.holiday', { name: day.holiday.localName })}</span>
        </span>
      )}
    </div>
  );
}

/** Photos des jours voisins chargées en avance : elles sont prêtes quand on change de jour. */
function usePrefetchNeighbours(trip: Trip | null, dayIndex: number) {
  const { lang } = useI18n();
  useEffect(() => {
    if (!trip) return;
    const id = setTimeout(() => {
      [dayIndex + 1, dayIndex - 1].forEach((i) =>
        trip.days[i]?.stops.forEach((st) => {
          if (!st.placeholder && !st.imageUrl) findPlaceImage(st.name, st.lat, st.lng, lang).catch(() => undefined);
        }),
      );
    }, 1500);
    return () => clearTimeout(id);
  }, [trip?.id, dayIndex, trip?.days.length, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Génération en cours : étape, étapes déjà reçues, bouton Arrêter. */
function GenerationPanel({ app, dayIdx }: { app: AppState; dayIdx: number }) {
  const { t } = useI18n();
  const g = app.generation;
  const waiting = !g || !g.days.includes(dayIdx);
  const preview = g?.preview[dayIdx];
  const phaseKey = g?.phase === 'ai' && g.days.length > 1 ? 'aiMany' : g?.phase;
  const phase = waiting ? t('gen.waiting') : t(`gen.phase.${phaseKey}` as MessageKey, { days: g!.days.map((i) => i + 1).join(', ') });
  const done = app.progress?.done ?? 0;
  const total = app.progress?.total ?? 0;
  return (
    <div className="py-4" role="status" aria-live="polite">
      <div className="flex items-center gap-3 rounded-[14px] bg-surface p-4">
        <Spinner size={22} className="shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem] font-semibold">{phase}</p>
          <p className="tabular text-[0.8125rem] text-label-2">
            {total ? t('gen.progress', { done, total }) : t('it.regenerate')}
            {preview?.stops.length ? ` · ${t('gen.received', { n: preview.stops.length })}` : ''}
          </p>
        </div>
        <Button variant="tinted" className="!min-h-[36px] shrink-0" onClick={app.cancelGeneration}>
          {t('gen.cancel')}
        </Button>
      </div>
      {total > 0 && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
          <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${Math.max(4, (done / total) * 100)}%` }} />
        </div>
      )}
      {preview?.theme && <p className="mt-5 text-[1.25rem] leading-snug font-semibold">{preview.theme}</p>}
      {preview && preview.stops.length > 0 && (
        <ol className="mt-3 space-y-2">
          {preview.stops.map((st, i) => (
            <li key={st.id} className="fade-enter flex items-start gap-3 rounded-[14px] bg-surface p-3.5">
              <span className={cx('flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-bold', st.meal ? 'bg-meal text-on-meal' : 'bg-brand text-on-brand')}>
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[1.0625rem] leading-snug font-semibold">{st.name}</p>
                {st.description && <p className="mt-0.5 line-clamp-2 text-[0.9375rem] text-label-2">{st.description}</p>}
              </div>
            </li>
          ))}
          <li className="flex items-center gap-3 rounded-[14px] border border-dashed border-separator p-3.5 text-[0.9375rem] text-label-2">
            <Spinner size={16} /> {t('gen.more')}
          </li>
        </ol>
      )}
    </div>
  );
}

/** Budget estimé du voyage par personne (entrées et repas). */
function TripBudget({ trip }: { trip: Trip }) {
  const { t } = useI18n();
  let total = 0;
  let partial = false;
  trip.days.forEach((d) => {
    const b = dayBudget(d, trip.options.priceLevels);
    total += b.total;
    partial ||= b.partial;
  });
  if (!total) return null;
  return (
    <p className="tabular text-[0.8125rem] text-label-2" title={partial ? t('budget.partial') : undefined}>
      {t('budget.trip', { total: Math.round(total) })}
      {partial ? '*' : ''}
    </p>
  );
}

/** Gérer les jours : ajouter, supprimer, réordonner, changer l'hébergement (point fixe). */
function DaysSheet({ app, open, onClose }: { app: AppState; open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const trip = app.trip;
  const [editLodging, setEditLodging] = useState<number | null>(null);
  const [following, setFollowing] = useState(true);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);
  useEffect(() => {
    if (!open) {
      setEditLodging(null);
      setConfirmDel(null);
    }
  }, [open]);
  if (!trip) return null;
  return (
    <Sheet open={open} onClose={onClose} title={t('days.manage')} trailing={<Button variant="plain" className="font-bold" onClick={onClose}>{t('common.done')}</Button>}>
      <Section footer={t('days.hint')}>
        {trip.days.map((d, i) => (
          <div key={d.id} className="relative px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <p className="text-[1.0625rem] font-semibold">
                  {t('plan.day', { n: i + 1 })}
                  {d.date && <span className="ml-2 text-[0.8125rem] font-normal text-label-2">{formatDate(d.date, lang)}</span>}
                </p>
                <p className="truncate text-[0.8125rem] text-label-2">{d.theme ?? (d.stops.length ? t('it.summary', { stops: d.stops.length, km: totalKm(d) }) : t('days.empty'))}</p>
              </div>
              <IconButton label={t('it.moveUp')} disabled={i === 0} onClick={() => app.moveDay(i, -1)}>
                <IconArrowUp size={20} />
              </IconButton>
              <IconButton label={t('it.moveDown')} disabled={i === trip.days.length - 1} onClick={() => app.moveDay(i, 1)}>
                <IconArrowDown size={20} />
              </IconButton>
              {confirmDel === i ? (
                <Button variant="destructive" className="!min-h-[36px] !px-3" onClick={() => (app.removeDay(i), setConfirmDel(null))}>
                  {t('common.delete')}
                </Button>
              ) : (
                <IconButton label={t('days.remove')} disabled={trip.days.length <= 1} className="!text-danger" onClick={() => setConfirmDel(i)}>
                  <IconTrash size={20} />
                </IconButton>
              )}
            </div>
            {trip.mode === 'base' && (
              <div className="mt-1">
                {editLodging === i ? (
                  <div className="-mx-4">
                    <PlaceField
                      label={t('days.lodging')}
                      placeholder={t('plan.lodging.placeholder')}
                      icon={<IconBed size={18} />}
                      value={undefined}
                      onSelect={(r) => {
                        app.setDayLodging(i, { name: r.name, lat: r.lat, lng: r.lng, city: r.city, countryCode: r.countryCode }, following);
                        setEditLodging(null);
                      }}
                      onClear={() => setEditLodging(null)}
                    />
                    {i < trip.days.length - 1 && (
                      <label className="flex items-center gap-2 px-4 pb-1 text-[0.9375rem]">
                        <input type="checkbox" checked={following} onChange={(e) => setFollowing(e.target.checked)} className="h-5 w-5 accent-[color:var(--primary)]" />
                        {t('days.lodging.following')}
                      </label>
                    )}
                  </div>
                ) : (
                  <button type="button" onClick={() => setEditLodging(i)} className="flex min-h-[36px] items-center gap-1.5 text-left text-[0.9375rem] text-accent">
                    <IconBed size={16} /> <span className="truncate">{d.start?.name ?? t('days.lodging.change')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </Section>
      <Button variant="tinted" className="w-full" onClick={app.addDay}>
        <IconPlus size={20} /> {t('days.add')}
      </Button>
    </Sheet>
  );
}

/** Modifier les dates : jours consécutifs à partir de la date de début. */
function DatesSheet({ open, trip, onClose, onApply }: { open: boolean; trip: Trip; onClose: () => void; onApply: (start: string) => void }) {
  const { t, lang } = useI18n();
  const [start, setStart] = useState(trip.startDate ?? trip.days[0]?.date ?? '');
  // Réinitialisé à l'ouverture seulement (le voyage change en arrière-plan : météo, horaires).
  useEffect(() => {
    if (open) setStart(trip.startDate ?? trip.days[0]?.date ?? '');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const unchanged = start === (trip.startDate ?? trip.days[0]?.date ?? '');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('dates.title')}
      leading={<Button variant="plain" onClick={onClose}>{t('common.cancel')}</Button>}
    >
      <Section footer={t('dates.hint')}>
        <DateRow value={start} onChange={setStart} />
      </Section>
      {start && (
        <Section>
          {trip.days.map((d, i) => (
            <div key={d.id} className="relative flex min-h-[44px] items-center justify-between gap-3 px-4 text-[0.9375rem] after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
              <span className="font-semibold">{t('plan.day', { n: i + 1 })}</span>
              <span className="tabular text-label-2">{formatDate(addDays(start, i), lang)}</span>
            </div>
          ))}
        </Section>
      )}
      <Button variant="filled" size="lg" className="w-full" disabled={unchanged || !start} onClick={() => onApply(start)}>
        {t('dates.apply')}
      </Button>
      {(trip.startDate || trip.days[0]?.date) && (
        <Button variant="plain" className="mt-2 w-full" onClick={() => onApply('')}>
          {t('dates.remove')}
        </Button>
      )}
    </Sheet>
  );
}

/** Régénérer une journée : consigne libre, étapes épinglées conservées. */
function RegenerateSheet({ open, pinned, onClose, onConfirm }: { open: boolean; pinned: number; onClose: () => void; onConfirm: (instructions: string) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText('');
  }, [open]);
  const ideas = [t('regen.idea.nature'), t('regen.idea.lessWalk'), t('regen.idea.museums'), t('regen.idea.local')];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('it.regenerate')}
      leading={<Button variant="plain" onClick={onClose}>{t('common.cancel')}</Button>}
    >
      <Section footer={pinned ? t('regen.pinned', { n: pinned }) : t('regen.pinHint')}>
        <TextField label={t('regen.label')} value={text} onChange={setText} placeholder={t('regen.placeholder')} multiline />
      </Section>
      <div className="mb-6 flex flex-wrap gap-2 px-1">
        {ideas.map((idea) => (
          <Chip key={idea} selected={text === idea} onClick={() => setText(idea)}>
            {idea}
          </Chip>
        ))}
      </div>
      <Button variant="filled" size="lg" className="w-full" onClick={() => onConfirm(text)}>
        <IconRefresh size={20} /> {t('it.regenerate')}
      </Button>
    </Sheet>
  );
}

const EMPTY_DAY: Day = { id: '', stops: [] };

export function ItineraryView({ app, onOpenVisited }: { app: AppState; onOpenVisited: () => void }) {
  const { t } = useI18n();
  const { trip, dayIndex, progress } = app;
  const [editing, setEditing] = useState<Stop | null>(null);
  const [adding, setAdding] = useState<{ replaceId?: string; meal?: boolean } | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [editingDates, setEditingDates] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const opening = useDayOpening(trip?.days[Math.min(dayIndex, trip.days.length - 1)] ?? EMPTY_DAY);
  const daySwipe = useRef<{ x: number; y: number } | null>(null);
  const [managingDays, setManagingDays] = useState(false);
  const [todayOpen, setTodayOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { drag, begin: beginDrag } = useStopDrag((from, to) =>
    app.reorderStop(Math.min(dayIndex, (trip?.days.length ?? 1) - 1), from, to),
  );
  usePrefetchNeighbours(trip, dayIndex);

  if (!trip) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <IconList size={56} className="text-label-3" />
        <h2 className="mt-4 text-[1.375rem] font-bold">{t('it.empty.title')}</h2>
        <p className="mt-1 max-w-[320px] text-[0.9375rem] text-label-2">{t('it.empty.body')}</p>
        <Button variant="filled" className="mt-5" onClick={() => app.setTab('plan')}>
          {t('it.empty.cta')}
        </Button>
      </div>
    );
  }

  const idx = Math.min(dayIndex, trip.days.length - 1);
  const day = trip.days[idx];
  const generatingThis = (progress && progress.done <= idx) || app.busyDay === idx;
  const todayIso = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const todayIdx = trip.days.findIndex((d) => d.date === todayIso);
  const loop = samePlace(day.start, day.end);

  // Glisser horizontalement (hors cartes d'étape) : jour précédent / suivant.
  const onTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-noswipe], input, textarea, [role="tablist"]')) return (daySwipe.current = null);
    daySwipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = daySwipe.current;
    daySwipe.current = null;
    if (!start) return;
    const p = e.changedTouches[0];
    const mx = p.clientX - start.x;
    const my = p.clientY - start.y;
    if (Math.abs(mx) < 70 || Math.abs(mx) < Math.abs(my) * 2) return;
    const next = idx + (mx < 0 ? 1 : -1);
    if (next >= 0 && next < trip.days.length) app.setDayIndex(next);
  };

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-10" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="flex items-start justify-between gap-2 pt-5">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <input
              autoFocus
              aria-label={t('it.renameTrip')}
              defaultValue={trip.name}
              onBlur={(e) => {
                app.setTrip((tr) => ({ ...tr, name: e.target.value.trim() || tr.name }));
                setRenaming(false);
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="font-display w-full rounded-[8px] bg-surface px-2 text-[1.75rem] font-bold outline-none"
            />
          ) : (
            <button type="button" onClick={() => setRenaming(true)} className="max-w-full text-left" aria-label={`${t('it.renameTrip')} : ${trip.name}`}>
              <h1 className="font-display truncate text-[1.75rem] leading-tight font-bold">{trip.name}</h1>
            </button>
          )}
          <TripBudget trip={trip} />
          <p className={cx('text-[0.8125rem]', app.isSaved ? 'text-success' : 'text-label-2')}>{app.isSaved ? <span className="inline-flex items-center gap-1"><IconCheck size={13} strokeWidth={2.4} /> {t('it.saved')}</span> : t('it.unsaved')}</p>
        </div>
        <div className="flex items-center">
          {!app.isSaved && (
            <Button variant="filled" className="!min-h-[36px] rounded-full !px-3.5" onClick={app.saveTrip}>
              <IconSave size={18} /> {t('it.save')}
            </Button>
          )}
          <Menu
            label={t('it.more')}
            trigger={<IconMore size={24} />}
            items={[
              { label: t('it.addStop'), icon: <IconPlus size={18} />, onSelect: () => setAdding({}) },
              { label: t('it.optimize'), icon: <IconRoute size={18} />, onSelect: () => app.optimizeDay(idx), disabled: day.stops.length < 3 },
              { label: t('it.regenerate'), icon: <IconRefresh size={18} />, onSelect: () => setConfirmRegen(true), disabled: !!generatingThis },
              { label: t('dates.edit'), icon: <IconCalendar size={18} />, onSelect: () => setEditingDates(true), disabled: !!progress },
              { label: t('days.manage'), icon: <IconList size={18} />, onSelect: () => setManagingDays(true), disabled: !!progress },
              { label: t('today.open'), icon: <IconLocate size={18} />, onSelect: () => setTodayOpen(true), disabled: !!progress },
              { label: t('share.action'), icon: <IconExternal size={18} />, onSelect: () => setSharing(true), disabled: !!progress },
              { label: t('it.visited'), icon: <IconHistory size={18} />, onSelect: onOpenVisited },
            ]}
          />
        </div>
      </div>

      <div className="mt-4 mb-4">
        <DayPills trip={trip} index={idx} onChange={app.setDayIndex} />
      </div>
      {todayIdx >= 0 && !progress && (
        <button
          type="button"
          onClick={() => {
            app.setDayIndex(todayIdx);
            setTodayOpen(true);
          }}
          className="mb-4 flex min-h-[52px] w-full items-center gap-3 rounded-[14px] bg-accent-soft px-4 text-left"
        >
          <IconLocate size={22} className="shrink-0 text-brand" />
          <span className="flex-1 text-[0.9375rem]">
            <span className="block font-semibold">{t('today.banner')}</span>
            <span className="text-label-2">{t('today.banner.body', { n: todayIdx + 1 })}</span>
          </span>
          <IconChevronRight size={18} className="text-label-3" />
        </button>
      )}
      {/* Accès permanent au mode « Sur place » (pas seulement le jour J). */}
      {todayIdx < 0 && !progress && day.stops.length > 0 && (
        <button
          type="button"
          onClick={() => setTodayOpen(true)}
          className="mb-4 inline-flex min-h-[40px] items-center gap-2 rounded-full border border-separator px-3.5 text-[0.9375rem] font-semibold"
        >
          <IconLocate size={18} className="text-brand" /> {t('today.open')}
        </button>
      )}

      {generatingThis ? (
        <GenerationPanel app={app} dayIdx={idx} />
      ) : (
        <>
          <DaySummary trip={trip} day={day} opening={opening} onEditDates={() => setEditingDates(true)} />
          {day.stops.length === 0 ? (
            <div className="rounded-[14px] bg-surface p-6 text-center">
              <p className="text-label-2">{t('it.dayEmpty')}</p>
              <Button variant="filled" className="mt-4" onClick={() => app.regenerateDay(idx)}>
                <IconSparkles size={18} /> {t('it.generateDay')}
              </Button>
            </div>
          ) : (
            <div className="relative">
              {/* Rail vertical */}
              <div className="absolute top-4 bottom-4 left-[60px] w-0 border-l-2 border-[color:var(--route)]" aria-hidden />
              {day.start && <Anchor kind="start" place={day.start} time={trip.options.dayStart} label={t('it.start')} />}
              {day.stops.map((s, i) => (
                <div key={s.id}>
                  <LegRow leg={i === 0 && !day.start ? undefined : s.leg} />
                  <StopCard
                    app={app}
                    stop={s}
                    index={i}
                    number={day.stops.slice(0, i + 1).filter((x) => !x.placeholder).length}
                    count={day.stops.length}
                    dayIdx={idx}
                    onEdit={() => setEditing(s)}
                    onPickMeal={() => setAdding({ replaceId: s.id, meal: true })}
                    opening={opening[s.id]}
                    drag={drag}
                    onDragStart={beginDrag}
                  />
                </div>
              ))}
              {day.end && (
                <>
                  <LegRow leg={day.endLeg} />
                  <Anchor kind="end" place={day.end} time={day.endTime} label={loop ? t('it.loopBack') : t('it.end')} />
                </>
              )}
            </div>
          )}
          {day.stops.length > 0 && (
            <div className="mt-6 flex justify-center">
              <Button variant="tinted" onClick={() => setAdding({})}>
                <IconPlus size={20} /> {t('it.addStop')}
              </Button>
            </div>
          )}
        </>
      )}

      <EditStopSheet stop={editing} onClose={() => setEditing(null)} onSave={(s) => (app.editStop(idx, s), setEditing(null))} />
      <AddStopSheet
        open={!!adding}
        meal={!!adding?.meal}
        trip={trip}
        day={day}
        onClose={() => setAdding(null)}
        onAdd={(stop, position) => {
          app.addStop(idx, stop, position, adding?.replaceId);
          setAdding(null);
        }}
      />
      <DaysSheet app={app} open={managingDays} onClose={() => setManagingDays(false)} />
      <TodayView app={app} open={todayOpen} onClose={() => setTodayOpen(false)} />
      <ShareSheet app={app} open={sharing} onClose={() => setSharing(false)} />
      <DatesSheet
        open={editingDates}
        trip={trip}
        onClose={() => setEditingDates(false)}
        onApply={(start) => {
          setEditingDates(false);
          app.setTripDates(start);
        }}
      />
      <RegenerateSheet
        open={confirmRegen}
        pinned={day.stops.filter((st) => st.pinned).length}
        onClose={() => setConfirmRegen(false)}
        onConfirm={(instructions) => {
          setConfirmRegen(false);
          app.regenerateDay(idx, instructions);
        }}
      />
    </div>
  );
}
