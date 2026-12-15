// Locale display of calendar dates on the club_core staff screens (#1577): the section coordinators list and the
// contracts table show "wt., 15 gru 2026" / "Tue, Dec 15, 2026" instead of the raw `YYYY-MM-DD`, as the facilities
// screens do (#1532/#1536). Display only: form inputs, API values, sorting and CSV exports keep the ISO date.

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/

/** A calendar date (`YYYY-MM-DD`) with its weekday and year: "wt., 15 gru 2026"; the input itself when it is no date. */
export function formatCalendarDate(date: string, locale: string): string {
  const at = CALENDAR_DATE.test(date) ? new Date(`${date}T12:00:00Z`) : null
  if (!at || Number.isNaN(at.getTime())) return date
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(at)
}

/** A nullable calendar date for display: the formatted date, or `fallback` when there is none. */
export function formatOptionalCalendarDate(date: string | null | undefined, locale: string, fallback: string): string {
  return date ? formatCalendarDate(date, locale) : fallback
}
