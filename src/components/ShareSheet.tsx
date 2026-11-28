import { useEffect, useState } from 'react';
import type { AppState } from '../state';
import type { Trip } from '../types';
import { useI18n } from '../i18n';
import { buildIcs, downloadFile, readSharedTrip, shareUrl } from '../lib/share';
import { Button, Section, Sheet, Spinner } from './ui';
import { IconDownload, IconExternal } from './icons';

/** Partager : lien, partage natif, QR code (pour passer du téléphone à l'ordinateur), calendrier, impression. */
export function ShareSheet({ app, open, onClose }: { app: AppState; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const trip = app.trip;
  const [url, setUrl] = useState('');
  const [qr, setQr] = useState<string | null | 'too-long'>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !trip) return;
    let alive = true;
    setUrl('');
    setQr(null);
    setCopied(false);
    (async () => {
      const full = await shareUrl(trip, true);
      if (!alive) return;
      setUrl(full);
      // QR : version courte (sans descriptions), si elle tient dans un QR code lisible.
      const short = await shareUrl(trip, false);
      const { default: qrcode } = await import('qrcode-generator');
      try {
        const code = qrcode(0, 'L');
        code.addData(short.length <= 2300 ? short : full);
        code.make();
        if (alive) setQr(code.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
      } catch {
        if (alive) setQr('too-long');
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, trip]);

  if (!trip) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      /* presse-papiers refusé : le lien reste sélectionnable */
    }
  };
  const nativeShare = () => navigator.share?.({ title: trip.name, url }).catch(() => undefined);
  const slug = trip.name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'voyage';

  return (
    <Sheet open={open} onClose={onClose} title={t('share.title')} trailing={<Button variant="plain" className="font-bold" onClick={onClose}>{t('common.done')}</Button>}>
      <Section footer={t('share.hint')}>
        <div className="p-4">
          {!url ? (
            <Spinner size={20} />
          ) : (
            <>
              <input readOnly value={url} aria-label={t('share.link')} onFocus={(e) => e.target.select()} className="w-full truncate rounded-[10px] border border-separator bg-bg px-3 py-2.5 font-mono text-[0.8125rem] outline-none" />
              <div className="mt-3 flex gap-2">
                <Button variant="filled" className="flex-1" onClick={copy}>
                  {copied ? t('share.copied') : t('share.copy')}
                </Button>
                {'share' in navigator && (
                  <Button variant="tinted" className="flex-1" onClick={nativeShare}>
                    <IconExternal size={18} /> {t('share.native')}
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </Section>
      <Section title={t('share.qr')} footer={qr === 'too-long' ? t('share.qr.tooLong') : t('share.qr.hint')}>
        <div className="flex justify-center p-4">
          {qr === null ? <Spinner size={20} /> : qr === 'too-long' ? null : <div className="w-56 rounded-[10px] bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} role="img" aria-label={t('share.qr')} />}
        </div>
      </Section>
      <Section title={t('export.title')}>
        <div className="flex flex-col gap-2 p-3">
          <Button variant="tinted" disabled={!trip.days.some((d) => d.date)} onClick={() => downloadFile(`${slug}.ics`, buildIcs(trip), 'text/calendar')}>
            <IconDownload size={18} /> {t('export.ics')}
          </Button>
          <Button
            variant="tinted"
            onClick={() => {
              onClose();
              setTimeout(() => window.print(), 300);
            }}
          >
            {t('export.print')}
          </Button>
        </div>
      </Section>
      {!trip.days.some((d) => d.date) && <p className="px-4 text-[0.8125rem] text-label-2">{t('export.ics.noDate')}</p>}
    </Sheet>
  );
}

/** À l'ouverture d'un lien de partage : proposer d'ajouter le voyage. */
export function SharedTripPrompt({ app }: { app: AppState }) {
  const { t } = useI18n();
  const [shared, setShared] = useState<Trip | null>(null);
  useEffect(() => {
    const check = () => {
      if (!location.hash.includes('share=')) return;
      void readSharedTrip(location.hash).then((tr) => {
        history.replaceState(null, '', location.pathname + location.search);
        if (tr) setShared(tr);
        else app.toast(t('share.invalid'), { tone: 'error' });
      });
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!shared) return null;
  const stops = shared.days.reduce((a, d) => a + d.stops.filter((s) => !s.placeholder).length, 0);
  return (
    <Sheet open onClose={() => setShared(null)} title={t('share.received')}>
      <div className="rounded-[14px] bg-surface p-4">
        <p className="text-[1.25rem] font-semibold">{shared.name}</p>
        <p className="mt-1 text-[0.9375rem] text-label-2">{t('share.received.body', { days: shared.days.length, stops })}</p>
      </div>
      <Button
        variant="filled"
        size="lg"
        className="mt-4 w-full"
        onClick={() => {
          app.importSharedTrip(shared);
          setShared(null);
        }}
      >
        {t('share.open')}
      </Button>
      <Button variant="plain" className="mt-2 w-full" onClick={() => setShared(null)}>
        {t('common.cancel')}
      </Button>
    </Sheet>
  );
}
