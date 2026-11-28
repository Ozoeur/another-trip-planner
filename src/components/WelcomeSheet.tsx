import { useState } from 'react';
import type { AppState } from '../state';
import { useI18n } from '../i18n';
import { sampleTrip } from '../lib/sample';
import { Button, Sheet } from './ui';
import { Logo } from './Logo';
import { IconCompass, IconExternal, IconLocate, IconMap, IconSparkles } from './icons';

const SEEN_KEY = 'atp.welcome.v1';

export function shouldWelcome(app: AppState): boolean {
  try {
    if (localStorage.getItem(SEEN_KEY)) return false;
  } catch {
    return false;
  }
  return !app.trip && app.trips.length === 0 && !app.settings.apiKey;
}

/** Premier lancement : à quoi sert l'app, clé gratuite en 3 étapes, puis un voyage d'exemple. */
export function WelcomeSheet({ app }: { app: AppState }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(() => shouldWelcome(app));
  const [step, setStep] = useState(0);
  const finish = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* stockage indisponible */
    }
    setOpen(false);
  };
  const features = [
    { icon: <IconSparkles size={22} />, title: t('welcome.f1'), body: t('welcome.f1.body') },
    { icon: <IconMap size={22} />, title: t('welcome.f2'), body: t('welcome.f2.body') },
    { icon: <IconLocate size={22} />, title: t('welcome.f3'), body: t('welcome.f3.body') },
  ];
  return (
    <Sheet open={open} onClose={finish} tall title={t('welcome.title')} trailing={<Button variant="plain" onClick={finish}>{t('welcome.skip')}</Button>}>
      <div className="flex justify-center pt-2 pb-6">
        <Logo variant="horizontal" className="h-[44px]" />
      </div>
      {step === 0 && (
        <ul className="space-y-4">
          {features.map((f) => (
            <li key={f.title} className="flex items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-brand">{f.icon}</span>
              <span>
                <span className="block text-[1.0625rem] font-semibold">{f.title}</span>
                <span className="text-[0.9375rem] text-label-2">{f.body}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {step === 1 && (
        <div>
          <h3 className="text-[1.25rem] font-semibold">{t('welcome.key.title')}</h3>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[0.9375rem]">
            <li>
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent">
                {t('welcome.key.s1')} <IconExternal size={13} />
              </a>
            </li>
            <li>{t('welcome.key.s2')}</li>
            <li>{t('welcome.key.s3')}</li>
          </ol>
          <label htmlFor="welcome-key" className="mt-4 block text-[0.8125rem] text-label-2">
            {t('settings.apiKey')}
          </label>
          <input
            id="welcome-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={app.settings.apiKey}
            placeholder={t('settings.apiKey.placeholder')}
            onChange={(e) => app.setSettings((s) => ({ ...s, apiKey: e.target.value.trim() }))}
            className="mt-1 min-h-[44px] w-full rounded-[10px] border border-separator bg-bg px-3 font-mono text-[0.9375rem] outline-none"
          />
          <p className="mt-2 text-[0.8125rem] text-label-2">{t('welcome.key.hint')}</p>
        </div>
      )}
      {step === 2 && (
        <div className="text-center">
          <IconCompass size={44} className="mx-auto text-brand" />
          <h3 className="mt-3 text-[1.25rem] font-semibold">{t('welcome.ready')}</h3>
          <p className="mt-1 text-[0.9375rem] text-label-2">{t('welcome.ready.body')}</p>
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="filled" size="lg" onClick={() => (finish(), app.setTab('plan'))}>
              {t('welcome.plan')}
            </Button>
            <Button
              variant="tinted"
              onClick={() => {
                finish();
                app.openTrip(sampleTrip(lang));
              }}
            >
              {t('welcome.sample')}
            </Button>
          </div>
        </div>
      )}
      <div className="mt-8 flex items-center justify-between">
        <div className="flex gap-1.5" aria-label={t('welcome.step', { n: step + 1, total: 3 })}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i === step ? 'h-2 w-5 rounded-full bg-brand' : 'h-2 w-2 rounded-full bg-surface-3'} />
          ))}
        </div>
        {step < 2 && (
          <Button variant={step === 0 ? 'filled' : 'tinted'} onClick={() => setStep((s) => s + 1)}>
            {step === 1 && !app.settings.apiKey ? t('welcome.later') : t('welcome.next')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
