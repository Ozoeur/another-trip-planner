import { useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { IconMinus, IconPlus } from './icons';
import { useI18n } from '../i18n';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

/* ---------- Boutons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'filled' | 'tinted' | 'plain' | 'destructive';
  size?: 'md' | 'lg';
};

export function Button({ variant = 'tinted', size = 'md', className, ...rest }: BtnProps) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold transition-[opacity,background-color,transform] active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100',
        size === 'lg' ? 'min-h-[50px] px-5 text-[1.0625rem]' : 'min-h-[44px] px-4 text-[0.9375rem]',
        variant === 'filled' && 'bg-primary text-on-primary',
        variant === 'tinted' && 'border border-separator bg-transparent text-label',
        variant === 'plain' && 'text-accent',
        variant === 'destructive' && 'bg-danger/10 text-danger',
        className,
      )}
    />
  );
}

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand transition-colors hover:bg-surface-3/60 active:bg-surface-3 disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

/* ---------- Contrôle segmenté ---------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-[10px] bg-surface-3/70 p-[3px]">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-[36px] flex-1 rounded-[8px] px-2 text-[0.875rem] font-semibold transition-all',
              active ? 'bg-bg text-label ring-1 ring-separator' : 'text-label-2',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Interrupteur ---------- */

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors',
        checked ? 'bg-primary' : 'bg-surface-3',
      )}
    >
      <span
        className={cx(
          'absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.2)] transition-transform',
          checked && 'translate-x-[20px]',
        )}
      />
    </button>
  );
}

/* ---------- Stepper ---------- */

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  format,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="tabular min-w-[3ch] text-right font-semibold" aria-live="polite">
        {format ? format(value) : value}
      </span>
      <div className="flex overflow-hidden rounded-[9px] bg-surface-3/70">
        <button
          type="button"
          aria-label={`${label} −`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-[36px] w-[48px] items-center justify-center disabled:opacity-30"
        >
          <IconMinus size={18} />
        </button>
        <span className="my-2 w-px bg-separator" />
        <button
          type="button"
          aria-label={`${label} +`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-[36px] w-[48px] items-center justify-center disabled:opacity-30"
        >
          <IconPlus size={18} />
        </button>
      </div>
    </div>
  );
}

/* ---------- Puces ---------- */

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'min-h-[36px] rounded-full px-3.5 text-[0.9375rem] font-medium transition-colors',
        selected ? 'bg-accent-soft text-accent ring-1 ring-accent' : 'bg-surface-3/70 text-label',
      )}
    >
      {children}
    </button>
  );
}

/* ---------- Listes groupées (style Réglages) ---------- */

export function Section({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-7">
      {title && <h3 className="mb-1.5 px-4 text-[0.75rem] font-semibold uppercase tracking-[0.06em] text-label-2">{title}</h3>}
      <div className="overflow-hidden rounded-[14px] bg-surface">{children}</div>
      {footer && <div className="mt-1.5 px-4 text-[0.8125rem] text-label-2">{footer}</div>}
    </section>
  );
}

export function Row({ label, children, htmlFor, stacked }: { label: ReactNode; children?: ReactNode; htmlFor?: string; stacked?: boolean }) {
  return (
    <div
      className={cx(
        'relative flex min-h-[48px] gap-3 px-4 py-2 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden',
        stacked ? 'flex-col items-stretch py-3' : 'items-center justify-between',
      )}
    >
      <label htmlFor={htmlFor} className="text-[1.0625rem]">
        {label}
      </label>
      {children}
    </div>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  multiline,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const cls = 'w-full bg-transparent text-[1.0625rem] outline-none placeholder:text-label-3';
  return (
    <div className="relative px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
      <label htmlFor={id} className="block text-[0.8125rem] text-label-2">
        {label}
      </label>
      {multiline ? (
        <textarea id={id} value={value} rows={3} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(cls, 'resize-none')} />
      ) : (
        <input id={id} type={type} value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cls} />
      )}
    </div>
  );
}

/* ---------- Feuille modale ---------- */

export function Sheet({
  open,
  onClose,
  title,
  children,
  leading,
  trailing,
  tall,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  tall?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(0);
  const startY = useRef<number | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      // Le focus clavier reste dans la feuille (VoiceOver, clavier).
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => el.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const t = setTimeout(() => panel.current?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (startY.current !== null) setDrag(Math.max(0, e.clientY - startY.current));
  };
  const onPointerUp = () => {
    if (drag > 110) onClose();
    setDrag(0);
    startY.current = null;
  };

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-end justify-center md:items-center">
      <div className="fade-enter absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined }}
        className={cx(
          'sheet-enter relative flex w-full flex-col rounded-t-[20px] bg-bg shadow-[var(--shadow-lg)] outline-none md:max-w-[560px] md:rounded-[20px]',
          tall ? 'h-[94dvh] md:h-[85dvh]' : 'max-h-[94dvh] md:max-h-[85dvh]',
        )}
      >
        <div
          className="flex cursor-grab touch-none justify-center pt-2 pb-1 md:hidden"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <span className="h-[5px] w-9 rounded-full bg-label-3/50" />
        </div>
        <header className="grid grid-cols-[1fr_auto_1fr] items-center px-2 pb-2 md:pt-3">
          <div className="justify-self-start">{leading}</div>
          <h2 id={titleId} className="px-2 text-center text-[1.0625rem] font-semibold">
            {title}
          </h2>
          <div className="justify-self-end">{trailing}</div>
        </header>
        <div className="pb-safe flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Alerte de confirmation ---------- */

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  destructive,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  destructive?: boolean;
}) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-6">
      <div className="fade-enter absolute inset-0 bg-black/40" onClick={onCancel} aria-hidden />
      <div role="alertdialog" aria-modal="true" aria-label={title} className="fade-enter relative w-full max-w-[300px] overflow-hidden rounded-[14px] bg-surface text-center">
        <div className="px-4 pt-5 pb-4">
          <h2 className="text-[1.0625rem] font-semibold">{title}</h2>
          {message && <p className="mt-1 text-[0.8125rem] text-label-2">{message}</p>}
        </div>
        <div className="grid grid-cols-2 border-t border-separator/70">
          <button ref={cancelRef} type="button" onClick={onCancel} className="min-h-[46px] border-r border-separator/70 text-[1.0625rem] text-accent">
            {t('common.cancel')}
          </button>
          <button type="button" onClick={onConfirm} className={cx('min-h-[46px] text-[1.0625rem] font-semibold', destructive ? 'text-danger' : 'text-accent')}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Menu contextuel ---------- */

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

export function Menu({ trigger, items, label }: { trigger: ReactNode; items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Le menu s'affiche au-dessus de tout (portail en position fixe) : il n'est plus coupé
  // par une liste ou une carte au contenu masqué. Il s'ouvre vers le haut s'il manque de place.
  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const height = items.length * 45 + 8;
    const right = Math.max(8, window.innerWidth - r.right);
    const below = window.innerHeight - r.bottom;
    setPos(below < height + 16 && r.top > below ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
  };
  useEffect(() => {
    if (!open) return;
    place();
    const close = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const shut = () => setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', shut);
    window.addEventListener('scroll', shut, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', shut);
      window.removeEventListener('scroll', shut, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="relative">
      <IconButton label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {trigger}
      </IconButton>
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: 'fixed', top: pos.top, bottom: pos.bottom, right: pos.right }}
            className="fade-enter z-[1300] w-64 max-w-[calc(100vw-16px)] overflow-hidden rounded-[14px] border border-separator bg-surface shadow-[var(--shadow-lg)]"
          >
            {items.map((item, i) => (
              <button
                key={i}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={cx(
                  'flex min-h-[44px] w-full items-center justify-between gap-3 border-b border-separator/60 px-4 text-left text-[1.0625rem] last:border-b-0 hover:bg-surface-2 disabled:opacity-40',
                  item.destructive ? 'text-danger' : 'text-label',
                )}
              >
                <span>{item.label}</span>
                <span className={item.destructive ? 'text-danger' : 'text-label-2'}>{item.icon}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ---------- Indicateur d'activité ---------- */

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      role="progressbar"
      aria-busy="true"
      className={cx('inline-block animate-spin rounded-full border-[2.5px] border-current border-r-transparent opacity-70', className)}
      style={{ width: size, height: size }}
    />
  );
}
