import { useEffect, useId, useState } from 'react';
import type { Place, SearchResult } from '../types';
import { searchPlaces } from '../services/nominatim';
import { useI18n } from '../i18n';
import { IconClose, IconSearch } from './icons';
import { Spinner, cx } from './ui';

interface Props {
  label: string;
  placeholder?: string;
  value?: Place;
  onSelect: (r: SearchResult) => void;
  onClear: () => void;
  viewbox?: [number, number, number, number];
  icon?: React.ReactNode;
  hint?: string;
  /** Texte libre (ex. ville) à garder synchronisé. */
  onTextChange?: (text: string) => void;
}

export function PlaceField({ label, placeholder, value, onSelect, onClear, viewbox, icon, hint, onTextChange }: Props) {
  const { lang } = useI18n();
  const [text, setText] = useState(value?.name ?? '');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();

  useEffect(() => {
    if (value?.name !== undefined) setText(value.name);
  }, [value?.name]);

  useEffect(() => {
    if (text.trim().length < 3 || text === value?.name) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await searchPlaces(text, { language: lang, viewbox, signal: ctrl.signal });
        setResults(r);
        setOpen(true);
        setActive(-1);
      } catch {
        /* annulé ou réseau */
      } finally {
        setLoading(false);
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [text, lang, viewbox, value?.name]);

  const choose = (r: SearchResult) => {
    setText(r.name);
    setOpen(false);
    setResults([]);
    onSelect(r);
  };

  return (
    <div className="relative px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separator/70 last:after:hidden">
      <label htmlFor={id} className="block text-[0.8125rem] text-label-2">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <span className="text-label-3">{icon ?? <IconSearch size={18} />}</span>
        <input
          id={id}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            onTextChange?.(e.target.value);
            if (!e.target.value) onClear();
          }}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!open || !results.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(results.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(results[Math.max(0, active)]);
            }
          }}
          className="min-h-[32px] w-full bg-transparent text-[1.0625rem] outline-none placeholder:text-label-3"
        />
        {loading && <Spinner size={16} className="text-label-3" />}
        {text && !loading && (
          <button
            type="button"
            aria-label="Effacer"
            onClick={() => {
              setText('');
              setResults([]);
              onTextChange?.('');
              onClear();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-label-3"
          >
            <IconClose size={16} />
          </button>
        )}
      </div>
      {hint && <p className="mt-0.5 text-[0.8125rem] text-label-2">{hint}</p>}
      {open && results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="fade-enter -mx-4 mt-2 border-t border-separator/70">
          {results.map((r, i) => (
            <li
              key={r.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(r)}
              className={cx('min-h-[48px] cursor-pointer border-b border-separator/60 py-2 pr-4 pl-11 last:border-b-0', i === active ? 'bg-surface-2' : 'hover:bg-surface-2')}
            >
              <div className="text-[1rem] font-medium">{r.name}</div>
              <div className="truncate text-[0.8125rem] text-label-2">{r.displayName}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
