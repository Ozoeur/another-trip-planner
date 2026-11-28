import { useState } from 'react';
import { Logo } from './Logo';
import type { AppState } from '../state';
import type { Place, SearchResult } from '../types';
import { useI18n } from '../i18n';
import { samePlace } from '../lib/geo';
import { buildChain } from '../services/gemini';
import { PlaceField } from './PlaceField';
import { OptionsForm } from './OptionsForm';
import { Button, IconButton, Row, Section, Segmented, Spinner, Stepper, cx, Chip } from './ui';
import { IconBed, IconChevronDown, IconFlag, IconGear, IconPlus, IconRoute, IconSparkles, IconTrash } from './icons';

const toPlace = (r: SearchResult): Place => ({ name: r.name, lat: r.lat, lng: r.lng, city: r.city, countryCode: r.countryCode });

export function PlanView({ app, onOpenSettings }: { app: AppState; onOpenSettings: () => void }) {
  const { t } = useI18n();
  const { draft, setDraft, progress, createTrip, trip, isSaved, settings } = app;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasKey = buildChain(settings).length > 0;
  const busy = !!progress;

  const patch = (p: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...p }));
  const setRoadDay = (i: number, p: { start?: Place; end?: Place }) =>
    setDraft((d) => {
      const roadDays = d.roadDays.map((rd, j) => (j === i ? { ...rd, ...p } : rd));
      // L'arrivée du jour i devient le départ du jour i+1 si celui-ci suit l'ancienne arrivée.
      if ('end' in p && roadDays[i + 1] && (!roadDays[i + 1].start || samePlace(roadDays[i + 1].start, d.roadDays[i].end))) {
        roadDays[i + 1] = { ...roadDays[i + 1], start: p.end };
      }
      return { ...d, roadDays };
    });

  const enabledMeals = (['breakfast', 'lunch', 'dinner'] as const).filter((m) => draft.options.meals[m].enabled);
  const summary = t('plan.options.summary', {
    meals: enabledMeals.length ? enabledMeals.map((m) => t(`opt.${m}`).toLowerCase()).join(', ') : t('opt.noMeals'),
    price: draft.options.priceLevels.map((l) => '€'.repeat(l)).join('/'),
    pace: t(`opt.pace.${draft.options.pace}`).toLowerCase(),
  });

  const submit = () => {
    setError(null);
    if (draft.mode === 'base' && !draft.city.trim()) return setError(t('plan.needCity'));
    if (draft.mode === 'roadtrip' && !draft.roadDays[0]?.start) return setError(t('plan.needStart'));
    createTrip();
  };

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pt-2 pb-8">
      <div className="flex items-center justify-between pt-1 md:pt-3">
        {/* Mobile : monogramme ; grand écran : logo horizontal dans la barre latérale. */}
        <Logo variant="monogram" className="mt-2 h-[28px] md:hidden" />
        <span className="hidden md:block" />
        <IconButton label={t('common.settings')} onClick={onOpenSettings}>
          <IconGear />
        </IconButton>
      </div>
      <h1 className="font-display pb-4 text-[2.125rem] leading-tight font-bold">{t('plan.title')}</h1>

      {!hasKey && (
        <div className="mb-5 flex items-start gap-3 rounded-[12px] bg-accent-soft p-4">
          <IconSparkles className="mt-0.5 shrink-0 text-brand" />
          <div className="flex-1">
            <p className="text-[0.9375rem]">{t('plan.noKey')}</p>
            <Button variant="tinted" className="mt-3 bg-bg" onClick={onOpenSettings}>
              {t('plan.addKey')}
            </Button>
          </div>
        </div>
      )}

      <div className="mb-2">
        <Segmented
          label={t('plan.mode')}
          value={draft.mode}
          onChange={(mode) => patch({ mode, options: { ...draft.options, transport: mode === 'roadtrip' ? 'car' : settings.defaults.transport } })}
          options={[
            { value: 'base', label: t('plan.mode.base') },
            { value: 'roadtrip', label: t('plan.mode.roadtrip') },
          ]}
        />
      </div>
      <p className="mb-5 px-1 text-[0.8125rem] text-label-2">{t(draft.mode === 'base' ? 'plan.mode.base.hint' : 'plan.mode.roadtrip.hint')}</p>

      {draft.mode === 'base' ? (
        <>
          <Section>
            <PlaceField
              label={t('plan.city')}
              placeholder={t('plan.city.placeholder')}
              value={draft.cityPlace ? { ...draft.cityPlace, name: draft.city } : undefined}
              onTextChange={(city) => patch({ city, cityPlace: undefined, cityBounds: undefined })}
              onSelect={(r) => patch({ city: r.name, cityPlace: toPlace(r), cityBounds: r.bounds })}
              onClear={() => patch({ city: '', cityPlace: undefined, cityBounds: undefined })}
            />
            <PlaceField
              label={t('plan.lodging')}
              placeholder={t('plan.lodging.placeholder')}
              icon={<IconBed size={18} />}
              value={draft.lodging}
              viewbox={draft.cityBounds}
              hint={!draft.lodging ? t('plan.lodging.hint') : undefined}
              onSelect={(r) => patch({ lodging: { ...toPlace(r), city: r.city ?? draft.city } })}
              onClear={() => patch({ lodging: undefined })}
            />
          </Section>
          {draft.numDays > 1 && (
            <Section title={(draft.stays ?? []).length ? t('stays.title') : undefined} footer={(draft.stays ?? []).length ? t('stays.hint') : undefined}>
              {(draft.stays ?? []).map((st, k) => (
                <div key={k}>
                  <Row label={t('stays.from')}>
                    <div className="flex items-center gap-1">
                      <Stepper
                        label={t('stays.from')}
                        value={Math.min(st.fromDay, draft.numDays)}
                        min={2}
                        max={draft.numDays}
                        onChange={(fromDay) => patch({ stays: (draft.stays ?? []).map((x, j) => (j === k ? { ...x, fromDay } : x)) })}
                      />
                      <IconButton label={t('common.remove')} className="!text-danger" onClick={() => patch({ stays: (draft.stays ?? []).filter((_, j) => j !== k) })}>
                        <IconTrash size={20} />
                      </IconButton>
                    </div>
                  </Row>
                  <PlaceField
                    label={t('plan.lodging')}
                    placeholder={t('plan.lodging.placeholder')}
                    icon={<IconBed size={18} />}
                    value={st.place}
                    onSelect={(r) => patch({ stays: (draft.stays ?? []).map((x, j) => (j === k ? { ...x, place: { ...toPlace(r), city: r.city ?? r.name } } : x)) })}
                    onClear={() => patch({ stays: (draft.stays ?? []).map((x, j) => (j === k ? { ...x, place: undefined } : x)) })}
                  />
                </div>
              ))}
              <button
                type="button"
                className="flex min-h-[44px] w-full items-center gap-2 px-4 text-left text-[0.9375rem] font-medium text-accent"
                onClick={() => {
                  const last = Math.max(1, ...(draft.stays ?? []).map((x) => x.fromDay));
                  patch({ stays: [...(draft.stays ?? []), { fromDay: Math.min(draft.numDays, last + 1) }] });
                }}
              >
                <IconPlus size={18} /> {t('stays.add')}
              </button>
            </Section>
          )}
          <Section footer={t('plan.startDate.hint')}>
            <Row label={t('plan.days')}>
              <Stepper label={t('plan.days')} value={draft.numDays} min={1} max={14} onChange={(numDays) => patch({ numDays })} />
            </Row>
            <DateRow value={draft.startDate} onChange={(startDate) => patch({ startDate })} />
          </Section>
        </>
      ) : (
        <>
          <Section footer={t('plan.startDate.hint')}>
            <DateRow value={draft.startDate} onChange={(startDate) => patch({ startDate })} />
          </Section>
          {draft.roadDays.map((rd, i) => {
            const loop = samePlace(rd.start, rd.end);
            return (
              <Section
                key={i}
                title={t('plan.day', { n: i + 1 })}
                footer={
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      {loop && (
                        <span className="rounded-full bg-success/15 px-2 py-0.5 text-[0.75rem] font-semibold text-success">↻ {t('plan.loop')}</span>
                      )}
                    </span>
                    <span className="flex">
                      {rd.start && !loop && (
                        <button type="button" className="min-h-[44px] px-2 text-[0.8125rem] font-medium text-accent" onClick={() => setRoadDay(i, { end: rd.start })}>
                          {t('plan.sameAsStart')}
                        </button>
                      )}
                      {draft.roadDays.length > 1 && (
                        <IconButton
                          label={t('plan.removeDay', { n: i + 1 })}
                          className="text-danger"
                          onClick={() => patch({ roadDays: draft.roadDays.filter((_, j) => j !== i) })}
                        >
                          <IconTrash size={18} />
                        </IconButton>
                      )}
                    </span>
                  </div>
                }
              >
                <PlaceField
                  label={t('plan.dayStart')}
                  placeholder={t('plan.lodging.placeholder')}
                  icon={<IconRoute size={18} />}
                  value={rd.start}
                  onSelect={(r) => setRoadDay(i, { start: toPlace(r) })}
                  onClear={() => setRoadDay(i, { start: undefined })}
                />
                <PlaceField
                  label={t('plan.dayEnd')}
                  placeholder={t('plan.dayEnd.placeholder')}
                  icon={<IconFlag size={18} />}
                  value={rd.end}
                  onSelect={(r) => setRoadDay(i, { end: toPlace(r) })}
                  onClear={() => setRoadDay(i, { end: undefined })}
                />
              </Section>
            );
          })}
          <Button
            variant="tinted"
            className="mb-7 w-full"
            disabled={draft.roadDays.length >= 21}
            onClick={() => patch({ roadDays: [...draft.roadDays, { start: draft.roadDays[draft.roadDays.length - 1]?.end }] })}
          >
            <IconPlus size={20} /> {t('plan.addDay')}
          </Button>
        </>
      )}

      <section className="mb-7">
        <button
          type="button"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen((o) => !o)}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-[12px] bg-surface px-4 py-2 text-left"
        >
          <span>
            <span className="block text-[1.0625rem] font-medium">{t('plan.options')}</span>
            <span className="block text-[0.8125rem] text-label-2">{summary}</span>
          </span>
          <IconChevronDown className={cx('shrink-0 text-label-3 transition-transform', optionsOpen && 'rotate-180')} />
        </button>
        {optionsOpen && (
          <div className="mt-4">
            <OptionsForm mode={draft.mode} value={draft.options} onChange={(options) => patch({ options })} />
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="mb-3 text-center text-[0.9375rem] text-danger">
          {error}
        </p>
      )}
      {trip && !isSaved && !busy && <p className="mb-3 text-center text-[0.8125rem] text-label-2">{t('plan.replaceWarning')}</p>}
      <Button variant="filled" size="lg" className="w-full" disabled={busy || !hasKey} onClick={submit}>
        {busy ? (
          <>
            <Spinner size={18} /> {t('plan.generating', { n: Math.min(progress!.done + 1, progress!.total), total: progress!.total })}
          </>
        ) : (
          <>
            <IconSparkles size={20} /> {t('plan.generate')}
          </>
        )}
      </Button>
    </div>
  );
}

export function DateRow({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  // Raccourcis : demain, samedi prochain, dans un mois.
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const saturday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (((6 - now.getDay() + 7) % 7) || 7));
  const month = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const quick = [
    { label: t('plan.date.tomorrow'), value: iso(tomorrow) },
    { label: t('plan.date.saturday'), value: iso(saturday) },
    { label: t('plan.date.month'), value: iso(month) },
  ];
  return (
    <>
      <Row label={t('plan.startDate')}>
        <input
          type="date"
          aria-label={t('plan.startDate')}
          value={value}
          min={iso(now)}
          onChange={(e) => onChange(e.target.value)}
          className="tabular min-h-[36px] rounded-[8px] bg-surface-3/70 px-2.5 text-[1.0625rem] outline-none"
        />
      </Row>
      <div className="flex flex-wrap gap-2 px-4 py-2.5">
        {quick.map((q) => (
          <Chip key={q.label} selected={value === q.value} onClick={() => onChange(value === q.value ? '' : q.value)}>
            {q.label}
          </Chip>
        ))}
      </div>
    </>
  );
}
