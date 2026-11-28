import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useAppState } from './state';
import { I18nContext } from './i18n';
import { PlanView } from './components/PlanView';
import { ItineraryView } from './components/ItineraryView';
import { TripsView } from './components/TripsView';
import { SettingsSheet } from './components/SettingsSheet';
import { VisitedSheet } from './components/VisitedSheet';
import { SideNav, TabBar } from './components/TabBar';
import { Toasts } from './components/Toasts';
import { cx } from './components/ui';
import { Logo } from './components/Logo';
import { NearbySheet } from './components/NearbySheet';
import { UpdateBanner } from './components/UpdateBanner';
import { SharedTripPrompt } from './components/ShareSheet';
import { PrintView } from './components/PrintView';
import { WelcomeSheet } from './components/WelcomeSheet';

// La carte (Leaflet) est chargée à part : le premier écran s'affiche plus vite.
const MapView = lazy(() => import('./components/MapView'));

function useTheme(pref: 'auto' | 'light' | 'dark') {
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = pref === 'dark' || (pref === 'auto' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#111214' : '#FFFFFF'));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);
}

function useIsWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export default function App() {
  const app = useAppState();
  const { settings, tab, setTab, t } = app;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [visitedOpen, setVisitedOpen] = useState(false);
  const wide = useIsWide();
  // Mobile : la carte n'est chargée qu'à la première ouverture de l'onglet Carte.
  const [mapWanted, setMapWanted] = useState(tab === 'map');
  useEffect(() => {
    if (tab === 'map') setMapWanted(true);
  }, [tab]);
  useTheme(settings.theme);
  const i18n = useMemo(() => ({ t, lang: settings.language }), [t, settings.language]);

  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  // Sur grand écran, la carte est toujours visible : l'onglet Carte n'existe pas.
  const effectiveTab = wide && tab === 'map' ? 'itinerary' : tab;

  const panel = (
    <>
      {effectiveTab === 'plan' && <PlanView app={app} onOpenSettings={() => setSettingsOpen(true)} />}
      {effectiveTab === 'itinerary' && <ItineraryView app={app} onOpenVisited={() => setVisitedOpen(true)} />}
      {effectiveTab === 'trips' && <TripsView app={app} onOpenVisited={() => setVisitedOpen(true)} />}
    </>
  );

  return (
    <I18nContext.Provider value={i18n}>
      <div className="contents print:hidden">
        {wide ? (
          <div className="flex h-full">
            <aside className="flex h-full w-[min(440px,45vw)] shrink-0 flex-col border-r border-separator/60 bg-bg">
              <div className="pt-safe px-4 pt-3 pb-1">
                <Logo variant="horizontal" className="mt-4 mb-4 h-[40px]" />
                <SideNav tab={effectiveTab} onChange={setTab} />
              </div>
              <main className="flex-1 overflow-y-auto">{panel}</main>
            </aside>
            <div className="relative flex-1">
              <Suspense fallback={<div className="h-full w-full bg-surface-2" />}>
                <MapView app={app} showPills={false} />
              </Suspense>
            </div>
          </div>
        ) : (
          <div className="h-full">
            <main className={cx('pt-safe h-full overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+64px)]', tab === 'map' && 'hidden')}>{panel}</main>
            <div className={cx('fixed inset-0 bottom-[calc(env(safe-area-inset-bottom)+50px)]', tab !== 'map' && 'invisible')} aria-hidden={tab !== 'map'}>
              {mapWanted && (
                <Suspense fallback={null}>
                  <MapView app={app} />
                </Suspense>
              )}
            </div>
            <TabBar tab={tab} onChange={setTab} />
          </div>
        )}
        <SettingsSheet app={app} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <VisitedSheet app={app} open={visitedOpen} onClose={() => setVisitedOpen(false)} />
        <NearbySheet app={app} />
        <UpdateBanner />
        <SharedTripPrompt app={app} />
        <WelcomeSheet app={app} />
      </div>
      <PrintView trip={app.trip} />
      <Toasts toasts={app.toasts} onDismiss={app.dismissToast} />
    </I18nContext.Provider>
  );
}
