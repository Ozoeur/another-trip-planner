import type { MealKind, TripMode, TripOptions } from '../types';
import { INTERESTS, useI18n, type MessageKey } from '../i18n';
import { Chip, Row, Section, Segmented, Stepper, Switch } from './ui';

const timeInput =
  'tabular rounded-[8px] bg-surface-3/70 px-2.5 py-1.5 text-[17px] outline-none focus-visible:ring-2 focus-visible:ring-accent';

export function OptionsForm({ value, onChange, mode }: { value: TripOptions; onChange: (o: TripOptions) => void; mode?: TripMode }) {
  const { t } = useI18n();
  const set = <K extends keyof TripOptions>(k: K, v: TripOptions[K]) => onChange({ ...value, [k]: v });
  const setMeal = (m: MealKind, patch: Partial<TripOptions['meals'][MealKind]>) =>
    onChange({ ...value, meals: { ...value.meals, [m]: { ...value.meals[m], ...patch } } });
  const anyMeal = Object.values(value.meals).some((m) => m.enabled);

  return (
    <>
      <Section title={t('opt.meals')} footer={!value.aiFillsMeals && anyMeal ? t('opt.aiFillsMeals.off') : undefined}>
        {(['breakfast', 'lunch', 'dinner'] as const).map((m) => (
          <Row key={m} label={t(`opt.${m}` as MessageKey)}>
            <div className="flex items-center gap-3">
              {value.meals[m].enabled && (
                <input
                  type="time"
                  aria-label={`${t(`opt.${m}` as MessageKey)} – heure`}
                  value={value.meals[m].time}
                  onChange={(e) => setMeal(m, { time: e.target.value })}
                  className={timeInput}
                />
              )}
              <Switch label={t(`opt.${m}` as MessageKey)} checked={value.meals[m].enabled} onChange={(v) => setMeal(m, { enabled: v })} />
            </div>
          </Row>
        ))}
        {anyMeal && (
          <Row label={t('opt.aiFillsMeals')}>
            <Switch label={t('opt.aiFillsMeals')} checked={value.aiFillsMeals} onChange={(v) => set('aiFillsMeals', v)} />
          </Row>
        )}
      </Section>

      <Section title={t('opt.price')} footer={t('opt.price.hint')}>
        <div className="flex gap-2 p-3">
          {[1, 2, 3, 4].map((lvl) => {
            const selected = value.priceLevels.includes(lvl);
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={selected}
                aria-label={'€'.repeat(lvl)}
                onClick={() => {
                  const next = selected ? value.priceLevels.filter((x) => x !== lvl) : [...value.priceLevels, lvl].sort();
                  set('priceLevels', next.length ? next : [lvl]);
                }}
                className={`tabular min-h-[44px] flex-1 rounded-[10px] text-[17px] font-semibold transition-colors ${
                  selected ? 'bg-meal text-white dark:text-black' : 'bg-surface-3/70 text-label-2'
                }`}
              >
                {'€'.repeat(lvl)}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title={t('opt.hours')}>
        <Row label={t('opt.dayStart')}>
          <input type="time" aria-label={t('opt.dayStart')} value={value.dayStart} onChange={(e) => set('dayStart', e.target.value)} className={timeInput} />
        </Row>
        <Row label={t('opt.dayEnd')}>
          <input type="time" aria-label={t('opt.dayEnd')} value={value.dayEnd} onChange={(e) => set('dayEnd', e.target.value)} className={timeInput} />
        </Row>
      </Section>

      <Section title={t('opt.pace')}>
        <div className="p-3">
          <Segmented
            label={t('opt.pace')}
            value={value.pace}
            onChange={(v) => set('pace', v)}
            options={(['relaxed', 'normal', 'intense'] as const).map((p) => ({ value: p, label: t(`opt.pace.${p}`) }))}
          />
        </div>
      </Section>

      {mode !== 'roadtrip' && (
        <Section title={t('opt.transport')}>
          <div className="p-3">
            <Segmented
              label={t('opt.transport')}
              value={value.transport}
              onChange={(v) => set('transport', v)}
              options={(['walk', 'transit', 'car'] as const).map((p) => ({ value: p, label: t(`opt.transport.${p}`) }))}
            />
          </div>
        </Section>
      )}

      {mode !== 'base' && (
        <Section title={mode ? undefined : 'Roadtrip'}>
          <Row label={t('opt.maxDrive')}>
            <Stepper label={t('opt.maxDrive')} value={value.maxDriveHours} min={1} max={10} onChange={(v) => set('maxDriveHours', v)} format={(v) => t('opt.hours.unit', { n: v })} />
          </Row>
          <Row label={t('opt.lodgingPref')} stacked>
            <Segmented
              label={t('opt.lodgingPref')}
              value={value.lodgingPref}
              onChange={(v) => set('lodgingPref', v)}
              options={(['any', 'hotel', 'camping'] as const).map((p) => ({ value: p, label: t(`opt.lodging.${p}`) }))}
            />
          </Row>
        </Section>
      )}

      <Section title={t('opt.interests')}>
        <div className="flex flex-wrap gap-2 p-3">
          {INTERESTS.map((i) => (
            <Chip
              key={i}
              selected={value.interests.includes(i)}
              onClick={() => set('interests', value.interests.includes(i) ? value.interests.filter((x) => x !== i) : [...value.interests, i])}
            >
              {t(`interest.${i}` as MessageKey)}
            </Chip>
          ))}
        </div>
      </Section>
    </>
  );
}
