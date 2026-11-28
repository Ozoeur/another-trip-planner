import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useI18n } from '../i18n';
import { Button } from './ui';

/** Nouvelle version en ligne : un bandeau propose de l'installer (plus besoin de recharger deux fois). */
export function UpdateBanner() {
  const { t } = useI18n();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Vérifie les mises à jour toutes les 30 minutes et au retour sur l'app.
      if (!registration) return;
      setInterval(() => void registration.update(), 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update();
      });
    },
  });
  useEffect(() => {
    if (needRefresh) document.documentElement.dataset.update = '1';
  }, [needRefresh]);
  if (!needRefresh) return null;
  return (
    <div role="status" className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+8px)] z-[1250] flex justify-center px-4">
      <div className="fade-enter flex max-w-[520px] items-center gap-3 rounded-[14px] border border-separator bg-surface px-4 py-2.5 text-[0.9375rem] shadow-[var(--shadow-lg)]">
        <span className="flex-1">{t('update.ready')}</span>
        <Button variant="plain" className="!min-h-[36px] !px-2" onClick={() => setNeedRefresh(false)}>
          {t('update.later')}
        </Button>
        <Button variant="filled" className="!min-h-[36px] !px-3" onClick={() => void updateServiceWorker(true)}>
          {t('update.now')}
        </Button>
      </div>
    </div>
  );
}
