const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/** Building a formatter is costly next to using one: keep one per locale. */
const formatters = new Map<string, Intl.RelativeTimeFormat>();

function formatterFor(locale: string | undefined): Intl.RelativeTimeFormat {
  const key = locale ?? '';
  let rtf = formatters.get(key);
  if (!rtf) {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    formatters.set(key, rtf);
  }
  return rtf;
}

/** "just now", "5 minutes ago", "yesterday"… in the user's language. */
export function formatRelativeTime(
  date: string | Date,
  now: number = Date.now(),
  locale?: string,
): string {
  const seconds = Math.round((new Date(date).getTime() - now) / 1000);
  const rtf = formatterFor(locale);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size)
      return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'second'); // "now"
}
