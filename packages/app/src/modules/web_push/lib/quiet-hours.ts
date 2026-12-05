// Quiet hours (web push spec *Domain Vocabulary* → Quiet hours; REQ-WP04, REQ-WP06, DD-WP08; #1123): per user, in the
// club's time zone, default on 21:00–07:00. The window may cross midnight; start = end is refused at input. A non-urgent
// push written inside the window waits until the window ends (`quietEndAfter`).
import { addCalendarDays, calendarDateInZone, zonedInstant } from '@vereino/core'

export type QuietHours = { enabled: boolean; start: string; end: string }

export const DEFAULT_QUIET_HOURS: QuietHours = { enabled: true, start: '21:00', end: '07:00' }

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

/** Minutes after midnight of an `HH:MM` value, or null for anything else. */
export function clockMinutes(value: string): number | null {
  const match = CLOCK.exec(value)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** Whether a start and end form a window: both `HH:MM` and not equal. */
export function isValidWindow(start: string, end: string): boolean {
  const from = clockMinutes(start)
  const to = clockMinutes(end)
  return from !== null && to !== null && from !== to
}

function wallMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const read = (type: string) => Number((parts.find((part) => part.type === type) as Intl.DateTimeFormatPart).value)
  return read('hour') * 60 + read('minute')
}

/**
 * The instant the quiet window that contains `now` ends, or null when `now` is outside it (or quiet hours are off or
 * malformed). A window crossing midnight ends on the next club day when `now` is before midnight.
 */
export function quietEndAfter(now: Date, timeZone: string, quiet: QuietHours): Date | null {
  if (!quiet.enabled || !isValidWindow(quiet.start, quiet.end)) return null
  const from = clockMinutes(quiet.start) as number
  const to = clockMinutes(quiet.end) as number
  const at = wallMinutes(now, timeZone)
  const crossesMidnight = from > to
  const inside = crossesMidnight ? at >= from || at < to : at >= from && at < to
  if (!inside) return null
  const today = calendarDateInZone(now, timeZone)
  const endDay = crossesMidnight && at >= from ? addCalendarDays(today, 1) : today
  return zonedInstant(endDay, `${quiet.end}:00`, timeZone)
}
