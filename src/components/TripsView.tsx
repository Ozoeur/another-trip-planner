import { useState } from 'react';
import type { AppState } from '../state';
import type { Trip } from '../types';
import { useI18n } from '../i18n';
import { formatDate } from '../lib/time';
import { DataButtons } from './SettingsSheet';
import { ConfirmDialog, IconButton, Menu, Section } from './ui';
import { IconChevronRight, IconHistory, IconMore, IconPencil, IconSuitcase, IconTrash, IconRefresh } from './icons';

export function TripsView({ app, onOpenVisited }: { app: AppState; onOpenVisited: () => void }) {
  const { t, lang } = useI18n();
  const [deleting, setDeleting] = useState<Trip | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="mx-auto w-full max-w-[640px] px-4 pb-10">
      <div className="flex items-center justify-between pt-5 pb-4">
        <h1 className="font-display text-[2.125rem] leading-tight font-bold">{t('trips.title')}</h1>
        <IconButton label={t('it.visited')} onClick={onOpenVisited}>
          <IconHistory />
        </IconButton>
      </div>

      {app.trips.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <IconSuitcase size={52} className="text-label-3" />
          <h2 className="mt-4 text-[1.25rem] font-bold">{t('trips.empty.title')}</h2>
          <p className="mt-1 text-[0.9375rem] text-label-2">{t('trips.empty.body')}</p>
        </div>
      ) : (
        <Section>
          {app.trips.map((trip) => {
            const current = app.trip?.id === trip.id;
            return (
              <div key={trip.id} className="relative flex items-center after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
                {renaming === trip.id ? (
                  <input
                    autoFocus
                    aria-label={t('trips.rename')}
                    defaultValue={trip.name}
                    onBlur={(e) => {
                      app.renameTrip(trip.id, e.target.value);
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    className="m-2 min-h-[44px] flex-1 rounded-[8px] bg-surface-2 px-3 text-[1.0625rem] outline-none"
                  />
                ) : (
                  <button type="button" onClick={() => app.openTrip(trip)} className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[1.0625rem] font-medium">{trip.name}</span>
                        {current && <span className="shrink-0 rounded-full bg-accent-soft px-2 text-[0.75rem] font-semibold text-accent">{t('trips.current')}</span>}
                      </span>
                      <span className="block truncate text-[0.8125rem] text-label-2">
                        {[
                          trip.mode === 'roadtrip' ? t('plan.mode.roadtrip') : t('plan.mode.base'),
                          t('trips.days', { n: trip.days.length }),
                          trip.startDate ? formatDate(trip.startDate, lang) : new Date(trip.updatedAt).toLocaleDateString(lang),
                        ].join(' · ')}
                      </span>
                    </span>
                    <IconChevronRight size={18} className="shrink-0 text-label-3" />
                  </button>
                )}
                <Menu
                  label={t('it.more')}
                  trigger={<IconMore size={20} />}
                  items={[
                    { label: t('trips.rename'), icon: <IconPencil size={18} />, onSelect: () => setRenaming(trip.id) },
                    { label: t('trips.redo'), icon: <IconRefresh size={18} />, onSelect: () => app.redoTrip(trip) },
                    { label: t('common.delete'), icon: <IconTrash size={18} />, onSelect: () => setDeleting(trip), destructive: true },
                  ]}
                />
              </div>
            );
          })}
        </Section>
      )}

      <Section title={t('trips.backup')} footer={t('trips.backup.hint')}>
        <DataButtons app={app} />
      </Section>

      <ConfirmDialog
        open={!!deleting}
        destructive
        title={t('trips.delete.title', { name: deleting?.name ?? '' })}
        message={t('trips.delete.body')}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          app.deleteTrip(deleting!.id);
          setDeleting(null);
        }}
      />
    </div>
  );
}
