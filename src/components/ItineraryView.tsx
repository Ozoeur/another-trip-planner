import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../state';
import { cityKeyFor } from '../state';
import type { Day, Leg, Place, Stop, Trip } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { samePlace } from '../lib/geo';
import { appleMapsLink, googleMapsLinks } from '../lib/links';
import { dayFinishMinutes, dayPoints, totalDriveMinutes, totalKm } from '../lib/route';
import { addDays, formatDate, formatDuration, fromMinutes, toMinutes } from '../lib/time';
import { DateRow } from './PlanView';
import { findPlaceImage } from '../services/wiki';
import { checkOpening, isOpeningProblem, type OpeningStatus } from '../lib/opening';
import { weatherLook } from '../services/weather';
import {
  CategoryIcon,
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
                'flex min-h-[44px] shrink-0 snap-start flex-col items-center justify-center rounded-full px-4 text-[15px] font-semibold transition-colors',
                active ? 'bg-label text-[color:var(--bg)]' : 'bg-surface text-label',
              )}
            >
              <span className="leading-tight">{t('plan.day', { n: i + 1 })}</span>
              {d.date && (
                <span className={cx('text-[11px] leading-tight font-normal', active ? 'opacity-80' : 'text-label-2')}>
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
    <div className="px-3.5 pt-1.5 text-[13px]">
      {text && (
        <p className={cx('flex items-center gap-1.5 font-semibold', tone)} role="status">
          <IconClock size={14} /> {text}
        </p>
      )}
      {expanded && (
        <p className="mt-0.5 text-label-2">
          {t('oh.hours')} : <span className="font-mono text-[12px]">{status.hours}</span>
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
      <div className="flex items-center gap-1.5 py-2.5 pl-4 text-[13px] text-label-2">
        <TransportIcon transport={leg.transport} size={16} style={{ color: railColor[leg.transport] }} />
        <span className="tabular">
          {t(`it.transport.${leg.transport}` as MessageKey)} · {formatDuration(leg.minutes, lang)}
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
      <div className="tabular w-[52px] shrink-0 pr-2 text-right text-[13px] font-semibold text-label-2">{time}</div>
      <div className="relative z-10 flex h-[30px] w-[30px] shrink-0 -translate-x-[6px] items-center justify-center rounded-full bg-label text-[color:var(--bg)]">
        {kind === 'start' ? <IconBed size={16} /> : <IconFlag size={16} />}
      </div>
      <div className="min-w-0 py-1 pl-2">
        <div className="text-[13px] text-label-2">{label}</div>
        <div className="truncate text-[16px] font-semibold">{place?.name ?? t('it.cityCenter')}</div>
      </div>
    </div>
  );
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
}

function StopCard({ app, stop, index, number, count, dayIdx, onEdit, onPickMeal, opening }: StopCardProps) {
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
      className="flex items-start"
      draggable={!busy}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', stop.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const from = e.dataTransfer.getData('text/plain');
        if (from) app.reorderStop(dayIdx, from, stop.id);
      }}
    >
      <div className="tabular w-[52px] shrink-0 pt-3 pr-2 text-right text-[15px] font-semibold">{stop.time}</div>
      <div className={cx('relative z-10 mt-2.5 flex h-[30px] w-[30px] shrink-0 -translate-x-[6px] items-center justify-center rounded-full text-[13px] font-bold', dotClass)}>
        {stop.placeholder ? <CategoryIcon category="restaurant" size={16} /> : number}
      </div>

      {stop.placeholder ? (
        <div className="mb-1 ml-1 flex-1 rounded-[14px] border-2 border-dashed border-meal/50 bg-meal-soft/60 p-3.5">
          <div className="text-[17px] font-semibold text-meal-text">{t('it.mealSlot', { meal: t(`opt.${stop.meal}` as MessageKey) })}</div>
          <p className="mt-0.5 text-[15px] text-label-2">{t('it.mealSlot.body')}</p>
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
                className="flex flex-1 flex-col items-center justify-center gap-1 bg-label text-[13px] font-semibold text-[color:var(--bg)]"
                onClick={() => {
                  setDx(0);
                  app.suggestAlternative(dayIdx, stop.id);
                }}
              >
                <IconShuffle size={20} /> {t('it.swipe.replace')}
              </button>
              <button
                type="button"
                className="flex flex-1 flex-col items-center justify-center gap-1 bg-danger text-[13px] font-semibold text-[color:var(--bg)]"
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
              <h3 className={cx('text-[17px] leading-snug font-semibold', isVisited && 'line-through decoration-label-3')}>
                {stop.pinned && <IconPin size={15} className="mr-1 inline align-[-2px] text-brand" aria-label={t('it.pinned')} />}
                {stop.name}
              </h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-label-2">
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
                {stop.fixedTime && (
                  <span className={cx('inline-flex items-center gap-1 rounded bg-surface-2 px-1.5 font-medium', late && 'text-danger')}><IconClock size={12} /> {stop.fixedTime}</span>
                )}
              </div>
            </div>
            {img && <img src={img} alt="" loading="lazy" className="h-[64px] w-[64px] shrink-0 rounded-[10px] object-cover" />}
          </div>
          {stop.description && (
            <p
              className={cx('px-3.5 text-[15px] leading-snug text-label-2', !expanded && 'line-clamp-2')}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((x) => !x);
              }}
            >
              {stop.description}
            </p>
          )}
          <OpeningBadge status={opening} expanded={expanded} />
          <div className="flex items-center justify-end gap-0.5 px-1.5 pt-1 pb-1" onClick={(e) => e.stopPropagation()}>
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
  const warnings: string[] = [];
  if (trip.mode === 'roadtrip' && drive > trip.options.maxDriveHours * 60)
    warnings.push(t('it.warn.drive', { time: formatDuration(drive, lang), max: trip.options.maxDriveHours }));
  if (finish !== null && end !== null && finish > end + 30) warnings.push(t('it.warn.late', { time: fromMinutes(finish), end: trip.options.dayEnd }));
  const closed = Object.values(opening).filter(isOpeningProblem).length;
  if (closed) warnings.push(t('it.warn.closed', { n: closed }));
  if (!day.date && day.stops.some((s) => s.openingHours)) warnings.push(t('it.warn.noDate'));

  return (
    <div className="mb-5">
      {day.theme && <p className="text-[20px] leading-snug font-semibold">{day.theme}</p>}
      <p className="tabular mt-1 text-[15px] text-label-2">
        <button type="button" onClick={onEditDates} className="inline-flex min-h-[32px] items-center gap-1 font-medium text-accent" aria-label={t('dates.edit')}>
          <IconCalendar size={15} /> {day.date ? formatDate(day.date, lang) : t('dates.edit')}
        </button>
        {' · '}
        {[
          t('it.summary', { stops: real.length, km: totalKm(day).toLocaleString(lang) }),
          finish !== null && t('it.finish', { time: fromMinutes(finish) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <DayContextChips day={day} />
      {warnings.map((w) => (
        <p key={w} role="status" className="mt-3 flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2 text-[15px] text-warning">
          <IconWarning size={18} className="mt-0.5 shrink-0" /> {w}
        </p>
      ))}
      {points.length > 1 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[13px] text-label-2">{t('it.openIn')}</p>
          <div className="flex flex-wrap gap-2">
            {google.map((href, i) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-[15px] font-semibold text-accent">
                <IconExternal size={16} /> {t('it.openGoogle')}
                {google.length > 1 && <span className="font-normal text-label-2">({t('it.part', { n: i + 1 })})</span>}
              </a>
            ))}
            {apple && (
              <a href={apple} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-surface px-3.5 text-[15px] font-semibold text-accent">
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
  const chip = 'inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-surface px-3 text-[13px]';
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
          <p className="text-[15px] font-semibold">{phase}</p>
          <p className="tabular text-[13px] text-label-2">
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
      {preview?.theme && <p className="mt-5 text-[20px] leading-snug font-semibold">{preview.theme}</p>}
      {preview && preview.stops.length > 0 && (
        <ol className="mt-3 space-y-2">
          {preview.stops.map((st, i) => (
            <li key={st.id} className="fade-enter flex items-start gap-3 rounded-[14px] bg-surface p-3.5">
              <span className={cx('flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold', st.meal ? 'bg-meal text-on-meal' : 'bg-brand text-on-brand')}>
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[17px] leading-snug font-semibold">{st.name}</p>
                {st.description && <p className="mt-0.5 line-clamp-2 text-[15px] text-label-2">{st.description}</p>}
              </div>
            </li>
          ))}
          <li className="flex items-center gap-3 rounded-[14px] border border-dashed border-separator p-3.5 text-[15px] text-label-2">
            <Spinner size={16} /> {t('gen.more')}
          </li>
        </ol>
      )}
    </div>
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
            <div key={d.id} className="relative flex min-h-[44px] items-center justify-between gap-3 px-4 text-[15px] after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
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
  usePrefetchNeighbours(trip, dayIndex);

  if (!trip) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <IconList size={56} className="text-label-3" />
        <h2 className="mt-4 text-[22px] font-bold">{t('it.empty.title')}</h2>
        <p className="mt-1 max-w-[320px] text-[15px] text-label-2">{t('it.empty.body')}</p>
        <Button variant="filled" className="mt-5" onClick={() => app.setTab('plan')}>
          {t('it.empty.cta')}
        </Button>
      </div>
    );
  }

  const idx = Math.min(dayIndex, trip.days.length - 1);
  const day = trip.days[idx];
  const generatingThis = (progress && progress.done <= idx) || app.busyDay === idx;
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
              className="font-display w-full rounded-[8px] bg-surface px-2 text-[28px] font-bold outline-none"
            />
          ) : (
            <button type="button" onClick={() => setRenaming(true)} className="max-w-full text-left" aria-label={`${t('it.renameTrip')} : ${trip.name}`}>
              <h1 className="font-display truncate text-[28px] leading-tight font-bold">{trip.name}</h1>
            </button>
          )}
          <p className={cx('text-[13px]', app.isSaved ? 'text-success' : 'text-label-2')}>{app.isSaved ? <span className="inline-flex items-center gap-1"><IconCheck size={13} strokeWidth={2.4} /> {t('it.saved')}</span> : t('it.unsaved')}</p>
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
              { label: t('it.visited'), icon: <IconHistory size={18} />, onSelect: onOpenVisited },
            ]}
          />
        </div>
      </div>

      <div className="mt-4 mb-4">
        <DayPills trip={trip} index={idx} onChange={app.setDayIndex} />
      </div>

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
