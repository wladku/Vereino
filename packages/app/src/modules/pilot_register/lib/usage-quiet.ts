// The "gone quiet" rule of the operator usage statistics (spec *Rules* → Watched row, Gone quiet, Quiet spell, Quiet
// e-mails; DD-US07, REQ-US07, Q-US09, Q-US10; #1397). Pure: which rows are watched for silence, whether a row is quiet
// on the day its counts were recorded, what the spell state becomes on a run (start, reminder n, back, cleared) and
// the dispatch idempotency key of each e-mail.
import { calendarDaysBetween, type CalendarDate } from '@vereino/core'
import type { PilotStatus } from './status'

/** The default threshold: 14 days without a sign-in by a coach or a club administrator (Q-US09). */
export const QUIET_DAYS_DEFAULT = 14
export const QUIET_DAYS_MIN = 1
export const QUIET_DAYS_MAX = 90
/** A reminder goes every 7 days while a spell lasts. */
export const QUIET_REMINDER_DAYS = 7

type Env = Readonly<Record<string, string | undefined>>

/** `VEREINO_USAGE_QUIET_DAYS` when it is a whole number of 1–90 days; otherwise the 14-day default. */
export function quietThreshold(env: Env): number {
  const raw = (env.VEREINO_USAGE_QUIET_DAYS ?? '').trim()
  if (!/^\d+$/.test(raw)) return QUIET_DAYS_DEFAULT
  const days = Number(raw)
  return days >= QUIET_DAYS_MIN && days <= QUIET_DAYS_MAX ? days : QUIET_DAYS_DEFAULT
}

export type QuietRow = {
  counted: boolean
  stagingPilot: boolean
  status: PilotStatus
  startDate: CalendarDate | null
  stagingPilotSince: CalendarDate | null
  clubDeleted: boolean
}

const NEVER_QUIET: readonly PilotStatus[] = ['awaiting_activation', 'ended']

/**
 * Whether the row can go quiet: a counted row whose pilot has started and not ended, or a staging pilot; never a
 * deleted club's row and never an unmarked not counted row.
 */
export function isQuietWatched(row: QuietRow): boolean {
  if (row.clubDeleted) return false
  if (row.counted) return !NEVER_QUIET.includes(row.status)
  return row.stagingPilot
}

/** When the watch started: a counted row's start date, a staging pilot's marking day. */
export function quietWatchStart(row: QuietRow): CalendarDate | null {
  return row.counted ? row.startDate : row.stagingPilotSince
}

/** The latest stored `staff_days_since_signin` of the row: its club day and value. */
export type StaffSignal = { day: CalendarDate; daysSince: number }

/**
 * Whether the row is quiet on `day` (the club day the run recorded): the latest staff value, carried forward to `day`,
 * reaches the threshold; or, without any staff value, the watch started at least the threshold's days before `day`.
 */
export function isQuietOn(
  day: CalendarDate,
  staff: StaffSignal | null,
  watchStart: CalendarDate | null,
  threshold: number,
): boolean {
  if (staff) return staff.daysSince + Math.max(0, calendarDaysBetween(staff.day, day)) >= threshold
  return watchStart !== null && calendarDaysBetween(watchStart, day) >= threshold
}

export type QuietState = { quietSince: CalendarDate | null; lastNotice: number | null }

export type QuietNotice = { kind: 'start' } | { kind: 'reminder'; n: number } | { kind: 'back' }

export type QuietStep = {
  /** The state to store; equal to the input when nothing changes. */
  next: QuietState
  changed: boolean
  /** The e-mail due on this run, if any. */
  notice: QuietNotice | null
  /** The event to publish: a spell started or ended. */
  event: 'started' | 'ended' | null
}

const CLEARED: QuietState = { quietSince: null, lastNotice: null }

function unchanged(state: QuietState): QuietStep {
  return { next: state, changed: false, notice: null, event: null }
}

/**
 * One run's move of the spell state on the club's `today`:
 * - not watched (any more): a running spell is cleared without an e-mail;
 * - quiet without a spell: the spell starts today (start e-mail);
 * - quiet in a spell: reminder n on the first run on or after `quietSince + 7·n`, only the latest one due;
 * - not quiet in a spell: it ends because staff signed in again (back e-mail).
 */
export function quietStep(input: {
  watched: boolean
  quiet: boolean
  today: CalendarDate
  state: QuietState
}): QuietStep {
  const { state } = input
  if (!input.watched || (!input.quiet && state.quietSince)) {
    if (!state.quietSince) return unchanged(state)
    return { next: CLEARED, changed: true, notice: input.watched ? { kind: 'back' } : null, event: 'ended' }
  }
  if (!input.quiet) return unchanged(state)
  if (!state.quietSince) {
    return {
      next: { quietSince: input.today, lastNotice: 0 },
      changed: true,
      notice: { kind: 'start' },
      event: 'started',
    }
  }
  const due = Math.floor(calendarDaysBetween(state.quietSince, input.today) / QUIET_REMINDER_DAYS)
  if (due <= (state.lastNotice ?? 0)) return unchanged(state)
  return {
    next: { quietSince: state.quietSince, lastNotice: due },
    changed: true,
    notice: { kind: 'reminder', n: due },
    event: null,
  }
}

/** The dispatch idempotency key: `usage-quiet:<club org>:<quietSince>:start|reminder:<n>|back`. */
export function quietNoticeKey(clubOrganizationId: string, quietSince: CalendarDate, notice: QuietNotice): string {
  const suffix = notice.kind === 'reminder' ? `reminder:${String(notice.n)}` : notice.kind
  return `usage-quiet:${clubOrganizationId}:${quietSince}:${suffix}`
}

/** Quiet e-mails and the weekly summary go about a counted row only where the register acts, or a staging pilot. */
export function usageMailAllowed(row: { counted: boolean; stagingPilot: boolean }, registerActs: boolean): boolean {
  return (registerActs && row.counted) || row.stagingPilot
}
