import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../state';
import { cityKeyFor } from '../state';
import type { Day, Leg, Place, Stop, Trip } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { samePlace } from '../lib/geo';
import { appleMapsLink, googleMapsLinks } from '../lib/links';
import { dayFinishMinutes, dayPoints, totalDriveMinutes, totalKm } from '../lib/route';
import { formatDate, formatDuration, fromMinutes, toMinutes } from '../lib/time';
import { findPlaceImage } from '../services/wiki';
import {
  CategoryIcon,
  IconArrowDown,
  IconArrowUp,
  IconBed,
  IconCheckCircle,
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
import { Button, ConfirmDialog, IconButton, Menu, Spinner, cx } from './ui';
import { EditStopSheet } from './EditStopSheet';
import { AddStopSheet } from './AddStopSheet';

export function DayPills({ trip, index, onChange }: { trip: Trip; index: number; onChange: (i: number) => void }) {
  const { t, lang } = useI18n();
  if (trip.days.length < 2) return null;
  return (
    <div role="tablist" aria-label="Jours" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {trip.days.map((d, i) => {
        const active = i === index;
        return (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(i)}
            className={cx(
              'flex min-h-[44px] shrink-0 flex-col items-center justify-center rounded-full px-4 text-[15px] font-semibold transition-colors',
              active ? 'bg-label text-[color:var(--bg)]' : 'bg-surface text-label',
            )}
          >
            <span className="leading-tight">{t('plan.day', { n: i + 1 })}</span>
            {d.date && <span className={cx('text-[11px] leading-tight font-normal', active ? 'opacity-80' : 'text-label-2')}>{formatDate(d.date, lang)}</span>}
          </button>
        );
      })}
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

const railColor: Record<Leg['transport'], string> = {
  walk: 'var(--route-walk)',
  transit: 'var(--route-transit)',
  car: 'var(--route-car)',
};

function LegRow({ leg }: { leg?: Leg }) {
  const { t, lang } = useI18n();
  if (!leg) return <div className="ml-[60px] h-3 border-l-2 border-separator" aria-hidden />;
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
}

function StopCard({ app, stop, index, number, count, dayIdx, onEdit, onPickMeal }: StopCardProps) {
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

  const isMeal = !!stop.meal;
  const dotClass = isMeal ? 'bg-meal text-white dark:text-black' : 'bg-accent text-on-accent';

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
          <div className="text-[17px] font-semibold text-meal">{t('it.mealSlot', { meal: t(`opt.${stop.meal}` as MessageKey) })}</div>
          <p className="mt-0.5 text-[15px] text-label-2">{t('it.mealSlot.body')}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="tinted" className="flex-1 !bg-meal/15 !text-meal" onClick={() => app.fillMealWithAi(dayIdx, stop.id)} disabled={busy}>
              {busy ? <Spinner size={16} /> : <IconSparkles size={18} />} {t('it.mealSlot.ai')}
            </Button>
            <Button variant="tinted" className="flex-1 !bg-meal/15 !text-meal" onClick={onPickMeal}>
              {t('it.mealSlot.pick')}
            </Button>
          </div>
        </div>
      ) : (
        <article
          aria-current={selected || undefined}
          onClick={() => app.setSelectedStopId(selected ? null : stop.id)}
          className={cx(
            'relative mb-1 ml-1 min-w-0 flex-1 cursor-pointer overflow-hidden rounded-[14px] bg-surface transition-shadow',
            selected && 'ring-2 ring-accent',
            busy && 'opacity-60',
            isVisited && 'opacity-75',
          )}
        >
          {busy && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/60">
              <Spinner size={24} className="text-accent" />
            </div>
          )}
          <div className="flex gap-3 p-3.5 pb-2">
            <div className="min-w-0 flex-1">
              <h3 className={cx('text-[17px] leading-snug font-semibold', isVisited && 'line-through decoration-label-3')}>{stop.name}</h3>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-label-2">
                <CategoryIcon category={stop.category} size={14} className={isMeal ? 'text-meal' : 'text-accent'} />
                <span>{isMeal ? t(`opt.${stop.meal}` as MessageKey) : t(`stop.cat.${stop.category}` as MessageKey)}</span>
                <span aria-hidden>·</span>
                <span className="tabular">{t('it.stay', { time: formatDuration(stop.durationMin, lang) })}</span>
                {stop.priceLevel ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="font-semibold text-meal" aria-label={`Prix ${stop.priceLevel} sur 4`}>
                      {'€'.repeat(stop.priceLevel)}
                    </span>
                  </>
                ) : null}
                {stop.fixedTime && (
                  <span className={cx('rounded bg-surface-2 px-1.5 font-medium', late && 'text-danger')}>⏱ {stop.fixedTime}</span>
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
                { label: t('common.edit'), icon: <IconPencil size={18} />, onSelect: onEdit },
                { label: t('it.moveUp'), icon: <IconArrowUp size={18} />, onSelect: () => app.moveStop(dayIdx, stop.id, -1), disabled: index === 0 },
                { label: t('it.moveDown'), icon: <IconArrowDown size={18} />, onSelect: () => app.moveStop(dayIdx, stop.id, 1), disabled: index === count - 1 },
                { label: t('common.remove'), icon: <IconTrash size={18} />, onSelect: () => app.removeStop(dayIdx, stop.id), destructive: true },
              ]}
            />
          </div>
        </article>
      )}
    </div>
  );
}

function DaySummary({ trip, day }: { trip: Trip; day: Day }) {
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

  return (
    <div className="mb-5">
      {day.theme && <p className="text-[20px] leading-snug font-semibold">{day.theme}</p>}
      <p className="tabular mt-1 text-[15px] text-label-2">
        {[
          day.date && formatDate(day.date, lang),
          t('it.summary', { stops: real.length, km: totalKm(day).toLocaleString(lang) }),
          finish !== null && t('it.finish', { time: fromMinutes(finish) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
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

export function ItineraryView({ app, onOpenVisited }: { app: AppState; onOpenVisited: () => void }) {
  const { t } = useI18n();
  const { trip, dayIndex, progress } = app;
  const [editing, setEditing] = useState<Stop | null>(null);
  const [adding, setAdding] = useState<{ replaceId?: string; meal?: boolean } | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [renaming, setRenaming] = useState(false);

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

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-10">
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
              <h1 className="font-display truncate text-[28px] leading-tight font-bold tracking-tight">{trip.name}</h1>
            </button>
          )}
          <p className={cx('text-[13px]', app.isSaved ? 'text-success' : 'text-label-2')}>{app.isSaved ? `✓ ${t('it.saved')}` : t('it.unsaved')}</p>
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
              { label: t('it.visited'), icon: <IconHistory size={18} />, onSelect: onOpenVisited },
            ]}
          />
        </div>
      </div>

      <div className="mt-4 mb-4">
        <DayPills trip={trip} index={idx} onChange={app.setDayIndex} />
      </div>

      {generatingThis ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center text-label-2" role="status">
          <Spinner size={28} className="text-accent" />
          <p>{progress ? t('plan.generating', { n: idx + 1, total: trip.days.length }) : t('it.regenerate')}</p>
        </div>
      ) : (
        <>
          <DaySummary trip={trip} day={day} />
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
              <div className="absolute top-4 bottom-4 left-[60px] w-0 border-l-2 border-separator/70" aria-hidden />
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
      <ConfirmDialog
        open={confirmRegen}
        title={t('it.regenerate')}
        message={t('it.regenerate.confirm')}
        confirmLabel={t('it.regenerate')}
        onCancel={() => setConfirmRegen(false)}
        onConfirm={() => {
          setConfirmRegen(false);
          app.regenerateDay(idx);
        }}
      />
    </div>
  );
}
