// Check-in on the day of an open event (open tournaments spec M-OE4, REQ-OE13, *API* → `check_in`; #1114): the
// organiser marks each accepted entry arrived, with the players a team brought, from the day before the event until
// the day after it ends (club time zone); the page counts "8 / 12 arrived". Pure and client-safe.
import { addDays, calendarDateInZone, type CalendarDate } from '@vereino/core'

export type CheckInWindow = { from: CalendarDate; to: CalendarDate }

/**
 * The club days check-in is allowed on: the event's first day − 1 to its last day + 1. Null for an event without a
 * start (no part yet): there is no day to check in on.
 */
export function checkInWindow(
  eventStartsAt: Date | null,
  eventEndsAt: Date | null,
  timeZone: string,
): CheckInWindow | null {
  if (!eventStartsAt) return null
  const first = calendarDateInZone(eventStartsAt, timeZone)
  const last = calendarDateInZone(eventEndsAt ?? eventStartsAt, timeZone)
  return { from: addDays(first, -1), to: addDays(last, 1) }
}

/** Whether the club's today lies in the window (409 `check_in_closed` otherwise). */
export function checkInOpen(window: CheckInWindow | null, today: CalendarDate): boolean {
  return window !== null && today >= window.from && today <= window.to
}

export type CheckInValues = { checkedIn: boolean; players: number | null }

/**
 * The stored check-in of an entry: an arrived team keeps the players the organiser typed, else the count it signed up
 * with; an individual entry is one player and stores no count; "not arrived" clears everything.
 */
export function checkInValues(
  kind: string,
  input: { arrived: boolean; players?: number | null },
  signedUpPlayers: number | null,
): CheckInValues {
  if (!input.arrived) return { checkedIn: false, players: null }
  if (kind !== 'team') return { checkedIn: true, players: null }
  return { checkedIn: true, players: input.players ?? signedUpPlayers }
}

/** The counter of M-OE4: arrived entries of all the accepted ones. */
export function arrivedCount(entries: readonly { checkedInAt: string | null }[]): { arrived: number; total: number } {
  return { arrived: entries.filter((entry) => entry.checkedInAt !== null).length, total: entries.length }
}
