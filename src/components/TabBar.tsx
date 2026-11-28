import type { Tab } from '../state';
import { useI18n } from '../i18n';
import { IconCompass, IconList, IconMap, IconSuitcase } from './icons';
import { cx } from './ui';

const TABS: { id: Tab; icon: typeof IconCompass }[] = [
  { id: 'plan', icon: IconCompass },
  { id: 'itinerary', icon: IconList },
  { id: 'map', icon: IconMap },
  { id: 'trips', icon: IconSuitcase },
];

export function TabBar({ tab, onChange, hideMap }: { tab: Tab; onChange: (t: Tab) => void; hideMap?: boolean }) {
  const { t } = useI18n();
  return (
    <nav aria-label="Navigation" className="chrome pb-safe fixed inset-x-0 bottom-0 z-[800] border-t border-separator/60 md:hidden">
      <div role="tablist" className="mx-auto flex max-w-[640px]">
        {TABS.filter((x) => !(hideMap && x.id === 'map')).map(({ id, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={cx('flex min-h-[50px] flex-1 flex-col items-center justify-center gap-0.5 pt-1.5', active ? 'text-accent' : 'text-label-3')}
            >
              <Icon size={24} strokeWidth={active ? 2.3 : 1.9} />
              <span className="text-[10px] font-medium">{t(`tab.${id}`)}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Barre latérale (iPad / ordinateur). */
export function SideNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const { t } = useI18n();
  return (
    <nav aria-label="Navigation" className="hidden md:block">
      <div role="tablist" className="flex gap-1 rounded-[10px] bg-surface-3/70 p-[3px]">
        {TABS.filter((x) => x.id !== 'map').map(({ id, icon: Icon }) => {
          const active = tab === id || (tab === 'map' && id === 'itinerary');
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={cx(
                'flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-[8px] text-[14px] font-semibold transition-all',
                active ? 'bg-surface text-label shadow-[0_1px_3px_rgba(0,0,0,0.12)]' : 'text-label-2',
              )}
            >
              <Icon size={18} /> {t(`tab.${id}`)}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
