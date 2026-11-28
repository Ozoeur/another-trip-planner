import { useEffect, useState } from 'react';
import type { Category, Stop } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { CATEGORIES } from '../services/prompts';
import { formatDuration } from '../lib/time';
import { Button, Row, Section, Sheet, Stepper, TextField } from './ui';

export function EditStopSheet({ stop, onClose, onSave }: { stop: Stop | null; onClose: () => void; onSave: (s: Stop) => void }) {
  const { t, lang } = useI18n();
  const [draft, setDraft] = useState<Stop | null>(stop);
  useEffect(() => setDraft(stop), [stop]);
  if (!draft) return null;
  const set = (p: Partial<Stop>) => setDraft((d) => (d ? { ...d, ...p } : d));
  return (
    <Sheet
      open={!!stop}
      onClose={onClose}
      title={t('edit.title')}
      leading={<Button variant="plain" onClick={onClose}>{t('common.cancel')}</Button>}
      trailing={
        <Button variant="plain" className="font-bold" disabled={!draft.name.trim()} onClick={() => onSave({ ...draft, name: draft.name.trim() })}>
          {t('common.done')}
        </Button>
      }
    >
      <Section>
        <TextField label={t('edit.name')} value={draft.name} onChange={(name) => set({ name })} />
        <TextField label={t('edit.description')} value={draft.description} onChange={(description) => set({ description })} multiline />
      </Section>
      <Section title={t('edit.booking.section')} footer={t('edit.booking.hint')}>
        <TextField label={t('edit.booking')} value={draft.booking ?? ''} onChange={(booking) => set({ booking: booking || undefined })} placeholder={t('edit.booking.placeholder')} />
        <TextField label={t('edit.note')} value={draft.note ?? ''} onChange={(note) => set({ note: note || undefined })} placeholder={t('edit.note.placeholder')} multiline />
        <Row label={t('edit.cost')}>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            aria-label={t('edit.cost')}
            value={draft.cost ?? ''}
            placeholder="—"
            onChange={(e) => set({ cost: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })}
            className="tabular w-24 rounded-[8px] bg-surface-3/70 px-2.5 py-1.5 text-right text-[1.0625rem] outline-none"
          />
        </Row>
      </Section>
      <Section footer={t('edit.fixedTime.hint')}>
        <Row label={t('edit.duration')}>
          <Stepper
            label={t('edit.duration')}
            value={Math.round(draft.durationMin / 15)}
            min={1}
            max={32}
            onChange={(v) => set({ durationMin: v * 15 })}
            format={(v) => formatDuration(v * 15, lang)}
          />
        </Row>
        <Row label={t('edit.fixedTime')}>
          <input
            type="time"
            aria-label={t('edit.fixedTime')}
            value={draft.fixedTime ?? ''}
            onChange={(e) => set({ fixedTime: e.target.value || undefined })}
            className="tabular rounded-[8px] bg-surface-3/70 px-2.5 py-1.5 text-[1.0625rem] outline-none"
          />
        </Row>
      </Section>
      <Section>
        <Row label={t('edit.category')}>
          <select
            value={draft.category}
            aria-label={t('edit.category')}
            onChange={(e) => set({ category: e.target.value as Category })}
            className="min-h-[36px] rounded-[8px] bg-surface-3/70 px-2 text-[1.0625rem] outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`stop.cat.${c}` as MessageKey)}
              </option>
            ))}
          </select>
        </Row>
        {(draft.category === 'restaurant' || draft.category === 'cafe' || draft.meal) && (
          <Row label={t('edit.price')}>
            <select
              value={draft.priceLevel ?? 0}
              aria-label={t('edit.price')}
              onChange={(e) => set({ priceLevel: Number(e.target.value) || undefined })}
              className="min-h-[36px] rounded-[8px] bg-surface-3/70 px-2 text-[1.0625rem] outline-none"
            >
              <option value={0}>–</option>
              {[1, 2, 3, 4].map((l) => (
                <option key={l} value={l}>
                  {'€'.repeat(l)}
                </option>
              ))}
            </select>
          </Row>
        )}
      </Section>
    </Sheet>
  );
}
