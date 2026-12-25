// Display of the bulk import pages' instants (#1984): the title, history and status lines show a date-time in the UI
// language ("25.12.2026, 10:15" in Polish, "12/25/2026, 10:15 AM" in English), never in the browser's own locale.

const INSTANT_FORMAT: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}

/** An ISO instant as a date-time in `locale` (the viewer's time zone); empty for no value. */
export function instantLabel(value: string | null, locale: string): string {
  return value ? new Intl.DateTimeFormat(locale, INSTANT_FORMAT).format(new Date(value)) : ''
}
