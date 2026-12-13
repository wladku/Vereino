// Locale display of rental dates and amounts on the facilities staff and attendant screens (#1310): a short weekday and
// date in the club zone ("wt., 15 gru 19:30–21:00", "Tue, Dec 15 19:30–21:00") and money with the club currency
// ("250,00 zł"). Display only: form inputs, CSV exports and e-mails keep their machine-readable values
// (`minorToAmount`, `slotLabel`, `clubDateOf`).

const DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }

function instantOf(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? null : at
}

/** `YYYY-MM-DD` of an instant in `timeZone`: decides whether a slot ends on the day it starts. */
function zoneDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(at)
}

function zoneDay(at: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { ...DAY, timeZone }).format(at)
}

/** `HH:mm` in `timeZone`, 24-hour clock whatever the locale (as the member calendar, club spec DD-43). */
function zoneTime(at: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(at)
}

/**
 * A rental slot in the club zone: "wt., 15 gru 19:30–21:00"; a slot ending on a later day names both days
 * ("pt., 31 gru 22:00 – sob., 1 sty 02:00"). '' when either end is missing or invalid.
 */
export function formatRentalSlot(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  timeZone: string,
  locale: string,
): string {
  const start = instantOf(startsAt)
  const end = instantOf(endsAt)
  if (!start || !end) return ''
  const from = `${zoneDay(start, locale, timeZone)} ${zoneTime(start, locale, timeZone)}`
  if (zoneDate(start, timeZone) === zoneDate(end, timeZone)) return `${from}–${zoneTime(end, locale, timeZone)}`
  return `${from} – ${zoneDay(end, locale, timeZone)} ${zoneTime(end, locale, timeZone)}`
}

/**
 * A closure's "When" (B-26, #1532): the slot when both ends are known, otherwise the one known end; '' when neither is.
 */
export function formatRentalPeriod(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  timeZone: string,
  locale: string,
): string {
  return (
    formatRentalSlot(startsAt, endsAt, timeZone, locale) ||
    formatRentalInstant(startsAt, timeZone, locale) ||
    formatRentalInstant(endsAt, timeZone, locale)
  )
}

/** An instant in the club zone with its weekday: "sob., 12 gru 19:30"; '' when there is none. */
export function formatRentalInstant(iso: string | null | undefined, timeZone: string, locale: string): string {
  const at = instantOf(iso)
  return at ? `${zoneDay(at, locale, timeZone)} ${zoneTime(at, locale, timeZone)}` : ''
}

/** A calendar date (`YYYY-MM-DD`) with its weekday and year: "wt., 15 gru 2026"; the input itself when it is no date. */
export function formatCalendarDate(date: string, locale: string): string {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : null
  if (!at || Number.isNaN(at.getTime())) return date
  return new Intl.DateTimeFormat(locale, { ...DAY, year: 'numeric', timeZone: 'UTC' }).format(at)
}

/** Minor units (grosz) in the club currency: "250,00 zł" / "PLN 250.00". */
export function formatMoney(minor: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 100)
}
