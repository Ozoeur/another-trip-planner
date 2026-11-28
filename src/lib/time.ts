/** "HH:MM" -> minutes depuis minuit. Accepte aussi "9h30", "9:30 AM", "9 pm". */
export function toMinutes(value: string | undefined | null): number | null {
  if (!value) return null;
  const m = value.trim().toLowerCase().match(/^(\d{1,2})(?:\s*[:h.]\s*(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function fromMinutes(total: number): string {
  const t = Math.max(0, Math.round(total));
  const h = Math.floor(t / 60) % 24;
  const m = t % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(minutes: number, lang: 'fr' | 'en' = 'fr'): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (lang === 'fr') return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function addDays(isoDate: string, n: number): string {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function weekdayName(isoDate: string | undefined, lang: 'fr' | 'en'): string | undefined {
  if (!isoDate) return undefined;
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long' });
}

export function formatDate(isoDate: string | undefined, lang: 'fr' | 'en'): string | undefined {
  if (!isoDate) return undefined;
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
