import { useEffect, useState } from 'react';
import type { AppState } from '../state';
import { useI18n } from '../i18n';
import { OptionsForm } from './OptionsForm';
import { Button, Row, Section, Segmented, Sheet, Spinner } from './ui';
import { buildChain, listModels, resolveApiKey, testModels, type ModelInfo } from '../services/gemini';
import { PROVIDERS, listProviderModels, type ProviderMeta } from '../services/providers';
import type { ExtraProviderId, ProviderSettings } from '../types';
import { useId } from 'react';
import { IconDownload, IconExternal, IconUpload } from './icons';

/** Suggestions par défaut ; la liste réelle des modèles de la clé les remplace dès qu'elle est chargée. */
const MODELS = [
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

export function SettingsSheet({ app, open, onClose }: { app: AppState; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { settings, setSettings } = app;
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ model: string; ok: boolean; message: string }[] | null>(null);
  const [available, setAvailable] = useState<ModelInfo[] | null>(null);
  const geminiKey = resolveApiKey(settings);
  useEffect(() => {
    if (!open || !geminiKey) return;
    let alive = true;
    listModels(geminiKey)
      .then((m) => alive && setAvailable(m))
      .catch(() => alive && setAvailable(null));
    return () => {
      alive = false;
    };
  }, [open, geminiKey]);
  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (resolveApiKey(settings)) listModels(resolveApiKey(settings)).then(setAvailable).catch(() => setAvailable(null));
      setTestResult(await testModels(settings));
    } catch {
      setTestResult([{ model: '—', ok: false, message: t('error.NO_KEY') }]);
    } finally {
      setTesting(false);
    }
  };
  const set = (p: Partial<typeof settings>) => setSettings((s) => ({ ...s, ...p }));
  const selectCls = 'min-h-[36px] max-w-[60%] rounded-[8px] bg-surface-3/70 px-2 text-[0.9375rem] outline-none';

  return (
    <Sheet open={open} onClose={onClose} tall title={t('settings.title')} trailing={<Button variant="plain" className="font-bold" onClick={onClose}>{t('common.done')}</Button>}>
      <Section>
        <Row label={t('settings.language')} stacked>
          <Segmented
            label={t('settings.language')}
            value={settings.language}
            onChange={(language) => set({ language })}
            options={[
              { value: 'fr', label: 'Français' },
              { value: 'en', label: 'English' },
            ]}
          />
        </Row>
        <Row label={t('settings.appearance')} stacked>
          <Segmented
            label={t('settings.appearance')}
            value={settings.theme}
            onChange={(theme) => set({ theme })}
            options={(['auto', 'light', 'dark'] as const).map((v) => ({ value: v, label: t(`settings.appearance.${v}`) }))}
          />
        </Row>
      </Section>

      <Section
        title={t('settings.ai')}
        footer={
          <>
            {t('settings.apiKey.hint')}{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-accent">
              {t('settings.apiKey.get')} <IconExternal size={13} />
            </a>
            <span className="mt-1 block">{t('settings.model.hint')}</span>
          </>
        }
      >
        <div className="relative px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70">
          <label htmlFor="api-key" className="block text-[0.8125rem] text-label-2">
            {t('settings.apiKey')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="api-key"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={settings.apiKey}
              placeholder={t('settings.apiKey.placeholder')}
              onChange={(e) => set({ apiKey: e.target.value.trim() })}
              className="min-h-[32px] w-full bg-transparent font-mono text-[0.9375rem] outline-none placeholder:font-sans placeholder:text-label-3"
            />
            <button type="button" className="min-h-[36px] shrink-0 px-1 text-[0.9375rem] text-accent" onClick={() => setShowKey((s) => !s)}>
              {showKey ? t('settings.apiKey.hide') : t('settings.apiKey.show')}
            </button>
          </div>
        </div>
        <Row label={t('settings.model')} stacked>
          <ModelSelect value={settings.model} available={available} onChange={(model) => set({ model })} className={selectCls} label={t('settings.model')} />
        </Row>
        <Row label={t('settings.fallbackModel')} stacked>
          <ModelSelect value={settings.fallbackModel} available={available} onChange={(fallbackModel) => set({ fallbackModel })} className={selectCls} label={t('settings.fallbackModel')} />
        </Row>
      </Section>

      <Section title={t('settings.backup')} footer={t('settings.backup.hint')}>
        {PROVIDERS.map((meta) => (
          <ProviderBlock
            key={meta.id}
            meta={meta}
            value={settings.providers[meta.id]}
            onChange={(v) => set({ providers: { ...settings.providers, [meta.id]: v } as Record<ExtraProviderId, ProviderSettings> })}
          />
        ))}
      </Section>

      <Section footer={t('settings.test.hint')}>
        <div className="px-4 py-3">
          <Button variant="tinted" className="w-full" disabled={testing || buildChain(settings).length === 0} onClick={runTest}>
            {testing && <Spinner size={16} />} {t('settings.test')}
          </Button>
          {testResult && (
            <ul className="mt-2 space-y-1 text-[0.8125rem]" aria-live="polite">
              {testResult.map((r) => (
                <li key={r.model} className={r.ok ? 'text-success' : 'text-danger'}>
                  <span className="font-mono">{r.model}</span> : {r.ok ? 'OK' : r.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <h3 className="mb-3 px-4 text-[0.8125rem] uppercase tracking-wide text-label-2">{t('settings.defaults')}</h3>
      <OptionsForm value={settings.defaults} onChange={(defaults) => set({ defaults })} />

      <Section title={t('settings.data')} footer={t('trips.backup.hint')}>
        <DataButtons app={app} />
      </Section>

      <Section title={t('settings.about')}>
        <p className="px-4 py-3 text-[0.8125rem] text-label-2">{t('settings.about.body')}</p>
      </Section>
    </Sheet>
  );
}

const OTHER = '__other__';

/**
 * Choix du modèle : une vraie liste déroulante (le sélecteur natif sur iPhone et Android),
 * plus « Autre modèle… » pour taper n'importe quel nom. (<datalist> n'affiche rien sur mobile.)
 */
function ModelPicker({
  value,
  options,
  onChange,
  label,
  placeholder,
  onOpen,
}: {
  value: string;
  options: { id: string; label?: string }[];
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
  onOpen?: () => void;
}) {
  const { t } = useI18n();
  const known = options.some((o) => o.id === value);
  const [custom, setCustom] = useState(!!value && !known);
  useEffect(() => {
    if (value && !options.some((o) => o.id === value)) setCustom(true);
  }, [value, options]);
  const fieldCls = 'min-h-[44px] w-full rounded-[10px] border border-separator bg-bg px-3 text-[0.9375rem] outline-none';
  return (
    <div className="w-full space-y-2">
      <select
        aria-label={label}
        value={custom ? OTHER : value || (options[0]?.id ?? OTHER)}
        onFocus={onOpen}
        onPointerDown={onOpen}
        onChange={(e) => {
          if (e.target.value === OTHER) setCustom(true);
          else {
            setCustom(false);
            onChange(e.target.value);
          }
        }}
        className={`${fieldCls} appearance-auto font-mono`}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label && o.label !== o.id ? `${o.id} — ${o.label}` : o.id}
          </option>
        ))}
        <option value={OTHER}>{t('settings.model.other')}</option>
      </select>
      {custom && (
        <input
          aria-label={`${label} (${t('settings.model.other')})`}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={placeholder ?? 'gemini-…'}
          onChange={(e) => onChange(e.target.value.trim())}
          className={`${fieldCls} font-mono`}
        />
      )}
    </div>
  );
}

function ModelSelect({ value, available, onChange, label }: { value: string; available: ModelInfo[] | null; onChange: (v: string) => void; className?: string; label: string }) {
  const { t } = useI18n();
  // Modèles de la clé (avec leur nom), puis les modèles récents connus.
  const ids = [...new Set([...(available?.map((m) => m.id) ?? []), ...MODELS])];
  const options = ids.map((id) => ({ id, label: available?.find((a) => a.id === id)?.label ?? (available ? t('settings.model.notListed') : undefined) }));
  return <ModelPicker value={value} options={options} onChange={onChange} label={label} />;
}

export function DataButtons({ app }: { app: AppState }) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2 p-3">
      <Button variant="tinted" className="flex-1" onClick={app.exportData}>
        <IconDownload size={18} /> {t('trips.export')}
      </Button>
      <label className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent-soft px-4 text-[0.9375rem] font-semibold text-accent">
        <IconUpload size={18} /> {t('trips.import')}
        <input
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) app.importData(f);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}

const FREE_TIER: Record<ExtraProviderId, { fr: string; en: string }> = {
  groq: { fr: 'Gratuit, sans carte bancaire, quotas journaliers généreux.', en: 'Free, no credit card, generous daily limits.' },
  cerebras: { fr: 'Gratuit, sans carte bancaire, environ 1 million de tokens par jour.', en: 'Free, no credit card, about 1 million tokens a day.' },
  mistral: { fr: 'Offre « Experiment » gratuite (vérification par téléphone).', en: 'Free “Experiment” plan (phone verification).' },
  openrouter: { fr: 'Modèles « :free » gratuits, environ 50 requêtes par jour.', en: '“:free” models, about 50 requests a day.' },
};

function ProviderBlock({ meta, value, onChange }: { meta: ProviderMeta; value: ProviderSettings; onChange: (v: ProviderSettings) => void }) {
  const { t, lang } = useI18n();
  const [show, setShow] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const id = useId();
  const loadModels = () => {
    if (value.apiKey && !models.length) listProviderModels(meta, value.apiKey).then(setModels).catch(() => setModels([]));
  };
  // Liste chargée dès qu'une clé est saisie : elle est prête quand on ouvre le menu.
  useEffect(() => {
    if (!value.apiKey) return;
    const timer = setTimeout(loadModels, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.apiKey]);
  return (
    <div className="relative px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[1.0625rem] font-semibold">{meta.label}</span>
        <a href={meta.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1 text-[0.8125rem] font-medium text-accent">
          {t('settings.apiKey.getShort')} <IconExternal size={12} />
        </a>
      </div>
      <p className="text-[0.8125rem] text-label-2">{FREE_TIER[meta.id][lang]}</p>
      <label htmlFor={`${id}-key`} className="sr-only">
        {meta.label} – {t('settings.apiKey')}
      </label>
      <div className="mt-2 flex items-center gap-2 rounded-[8px] bg-surface-2 px-2.5">
        <input
          id={`${id}-key`}
          type={show ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          value={value.apiKey}
          placeholder={t('settings.apiKey.placeholder')}
          onChange={(e) => onChange({ ...value, apiKey: e.target.value.trim() })}
          className="min-h-[38px] w-full bg-transparent font-mono text-[0.9375rem] outline-none placeholder:font-sans placeholder:text-label-3"
        />
        <button type="button" className="min-h-[36px] shrink-0 text-[0.9375rem] text-accent" onClick={() => setShow((x) => !x)}>
          {show ? t('settings.apiKey.hide') : t('settings.apiKey.show')}
        </button>
      </div>
      {value.apiKey && (
        <div className="mt-2">
          <p className="mb-1 text-[0.8125rem] text-label-2">{t('settings.model')}</p>
          <ModelPicker
            value={value.model || meta.defaultModel}
            options={[...new Set([meta.defaultModel, ...models, ...(value.model ? [value.model] : [])])].map((m) => ({ id: m }))}
            onOpen={loadModels}
            onChange={(model) => onChange({ ...value, model })}
            label={`${meta.label} – ${t('settings.model')}`}
            placeholder={meta.defaultModel}
          />
        </div>
      )}
    </div>
  );
}
