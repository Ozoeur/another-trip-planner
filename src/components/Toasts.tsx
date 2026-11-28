import { IconClose } from './icons';
import type { Toast } from '../state';
import { cx } from './ui';

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+64px)] z-[1200] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={cx(
            'fade-enter pointer-events-auto flex max-w-[520px] items-center gap-3 rounded-[14px] px-4 py-3 text-[0.9375rem] shadow-[var(--shadow-lg)]',
            t.tone === 'error' ? 'bg-danger text-[color:var(--bg)]' : 'bg-label text-[color:var(--bg)]',
          )}
        >
          <span className="flex-1 whitespace-pre-line break-words">{t.message}</span>
          {t.action && (
            <button
              type="button"
              className="min-h-[36px] shrink-0 font-semibold underline-offset-2 hover:underline"
              onClick={() => {
                t.action!.run();
                onDismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          {!t.action && (
            <button type="button" aria-label="Fermer" className="min-h-[36px] shrink-0 px-1 opacity-70" onClick={() => onDismiss(t.id)}>
              <IconClose size={18} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
