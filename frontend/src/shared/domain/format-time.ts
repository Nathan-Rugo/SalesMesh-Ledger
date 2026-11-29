/** Every timestamp the PWA shows is in Nairobi time (Africa/Nairobi, UTC+3, no daylight saving), whatever the device's own zone. */
export const NAIROBI = 'Africa/Nairobi';

export type TimeStyle = 'datetime' | 'date' | 'time';

const OPTIONS: Record<TimeStyle, Intl.DateTimeFormatOptions> = {
  datetime: { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false },
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit', hour12: false },
};

/** "30 Nov 2026, 09:45", "30 Nov 2026" or "09:45" in Nairobi time; an unparseable value gives "n/a". */
export function formatNairobi(value: number | string | Date | null | undefined, style: TimeStyle = 'datetime'): string {
  if (value === null || value === undefined) return 'n/a';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return 'n/a';
  return new Intl.DateTimeFormat('en-KE', { ...OPTIONS[style], timeZone: NAIROBI }).format(d);
}

/** The calendar day (YYYY-MM-DD) of an instant in Nairobi: the key for "today" and for per-day totals. */
export function nairobiDay(value: number | string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat('en-CA', { timeZone: NAIROBI, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); // en-CA is YYYY-MM-DD
}
