import type { AppState } from '../state';
import { useI18n } from '../i18n';
import { Button, ConfirmDialog, IconButton, Section, Sheet } from './ui';
import { IconPlus, IconTrash } from './icons';
import { useState } from 'react';

export function VisitedSheet({ app, open, onClose }: { app: AppState; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { visited, setVisited, trip } = app;
  const [clearing, setClearing] = useState<string | null>(null);
  const cities = Object.keys(visited).filter((c) => visited[c]?.length).sort();

  const removeOne = (city: string, name: string) =>
    setVisited((v) => {
      const list = (v[city] ?? []).filter((x) => x !== name);
      const next = { ...v, [city]: list };
      if (!list.length) delete next[city];
      return next;
    });

  return (
    <Sheet open={open} onClose={onClose} tall title={t('visited.title')} trailing={<Button variant="plain" className="font-bold" onClick={onClose}>{t('common.done')}</Button>}>
      <p className="mb-5 px-1 text-[0.9375rem] text-label-2">{t('visited.hint')}</p>
      {cities.length === 0 && <p className="py-10 text-center text-label-2">{t('visited.empty')}</p>}
      {cities.map((city) => (
        <Section
          key={city}
          title={city}
          footer={
            <button type="button" className="min-h-[36px] text-danger" onClick={() => setClearing(city)}>
              {t('visited.clearCity', { city })}
            </button>
          }
        >
          {visited[city].map((name) => (
            <div key={name} className="relative flex min-h-[48px] items-center justify-between gap-2 py-1 pr-1 pl-4 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
              <span className="min-w-0 truncate">{name}</span>
              <span className="flex shrink-0">
                {trip && (
                  <IconButton label={`${t('visited.addToDay')} : ${name}`} onClick={() => (app.addVisitedToDay(city, name), onClose())}>
                    <IconPlus size={20} />
                  </IconButton>
                )}
                <IconButton label={`${t('common.remove')} : ${name}`} className="text-danger" onClick={() => removeOne(city, name)}>
                  <IconTrash size={20} />
                </IconButton>
              </span>
            </div>
          ))}
        </Section>
      ))}
      <ConfirmDialog
        open={!!clearing}
        destructive
        title={t('visited.clearCity', { city: clearing ?? '' })}
        confirmLabel={t('common.delete')}
        onCancel={() => setClearing(null)}
        onConfirm={() => {
          setVisited((v) => {
            const next = { ...v };
            delete next[clearing!];
            return next;
          });
          setClearing(null);
        }}
      />
    </Sheet>
  );
}
