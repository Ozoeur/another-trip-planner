import type { Trip } from '../types';
import { useI18n, type MessageKey } from '../i18n';
import { dayBudget } from '../lib/route';
import { formatDate, formatDuration } from '../lib/time';

/** Version imprimable (ou PDF) de tout le voyage : invisible à l'écran, seule visible à l'impression. */
export function PrintView({ trip }: { trip: Trip | null }) {
  const { t, lang } = useI18n();
  if (!trip) return null;
  return (
    <div className="hidden bg-white text-black print:block" aria-hidden>
      <h1 className="mb-1 text-[1.75rem] font-bold">{trip.name}</h1>
      <p className="mb-6 text-[0.8125rem] text-neutral-600">
        {trip.days.length} {t('print.days')}
        {trip.startDate ? ` · ${formatDate(trip.startDate, lang)}` : ''}
      </p>
      {trip.days.map((d, i) => {
        const b = dayBudget(d, trip.options.priceLevels);
        return (
          <section key={d.id} className="mb-6 break-inside-avoid-page">
            <h2 className="border-b border-neutral-300 pb-1 text-[1.125rem] font-semibold">
              {t('plan.day', { n: i + 1 })}
              {d.date ? ` · ${formatDate(d.date, lang)}` : ''}
              {d.theme ? ` — ${d.theme}` : ''}
            </h2>
            <p className="mt-1 text-[0.75rem] text-neutral-600">
              {[d.weather && `${d.weather.tMin}–${d.weather.tMax} °C, ${d.weather.rainProb} %`, d.holiday && d.holiday.localName, b.total > 0 && t('budget.day', { total: b.total })]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <table className="mt-2 w-full border-collapse text-[0.75rem]">
              <tbody>
                {d.start && (
                  <tr>
                    <td className="w-14 py-1 align-top font-semibold">{trip.options.dayStart}</td>
                    <td className="py-1">{d.start.name}</td>
                  </tr>
                )}
                {d.stops.map((s) => (
                  <tr key={s.id} className="break-inside-avoid border-t border-neutral-200">
                    <td className="w-14 py-1 align-top font-semibold">{s.time}</td>
                    <td className="py-1">
                      <strong>{s.name}</strong>
                      <span className="text-neutral-600">
                        {' '}
                        · {s.meal ? t(`opt.${s.meal}` as MessageKey) : t(`stop.cat.${s.category}` as MessageKey)} · {formatDuration(s.durationMin, lang)}
                        {s.leg ? ` · ${t(`it.transport.${s.leg.transport}` as MessageKey)} ${formatDuration(s.leg.minutes, lang)}` : ''}
                      </span>
                      {s.description && <div className="text-neutral-700">{s.description}</div>}
                      {s.booking && <div>✓ {s.booking}</div>}
                      {s.note && <div className="italic">{s.note}</div>}
                      <div className="text-neutral-500">
                        {s.lat.toFixed(5)}, {s.lng.toFixed(5)}
                      </div>
                    </td>
                  </tr>
                ))}
                {d.end && (
                  <tr className="border-t border-neutral-200">
                    <td className="w-14 py-1 align-top font-semibold">{d.endTime}</td>
                    <td className="py-1">{d.end.name}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}
