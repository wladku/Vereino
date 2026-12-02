// The "Do SZSP" copy view and its planning reminders (SZSP copy view spec REQ-SZ02…REQ-SZ04, Q-SZ03, DD-SZ10; #1020):
// PZPN's SZSP wants a certified school's sessions planned before each period — the microcycle (a Monday–Sunday week) at
// the green level, the mesocycle (a calendar month) at bronze, silver and gold. Pure calendar arithmetic on club-zone
// dates (`YYYY-MM-DD`); the instants are built by the caller with `zonedInstant`. Safe for the client bundle: the
// fingerprints, which need `node:crypto`, live in `szsp-fingerprint.ts`.
import { addCalendarDays, calendarDaysBetween, mondayOf, type CalendarDate } from '@vereino/core'

export const SZSP_LEVELS = ['green', 'bronze', 'silver', 'gold'] as const
export type SzspLevel = (typeof SZSP_LEVELS)[number]

/** The longest period the view lists (spec API table: `from`…`to` ≤ 92 days). */
export const SZSP_LIST_MAX_DAYS = 92

/** The most sessions one mark request names (spec *Security*: bulk marks capped at 100). */
export const SZSP_MARK_MAX_SESSIONS = 100

/** The SZSP login page; Vereino only links to it (REQ-SZ11). */
export const SZSP_URL = 'https://certyfikacja-pzpn.laczynaspilka.pl'

export type SzspPeriod = { from: CalendarDate; to: CalendarDate }

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** True for a real calendar date `YYYY-MM-DD`. */
function isCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
}

/** True at bronze, silver and gold (Elite): the period is a month and the attendance lock is 72 h. */
export function isHigherSzspLevel(level: SzspLevel): boolean {
  return level !== 'green'
}

/** Whether `from`…`to` is a valid list period of at most `SZSP_LIST_MAX_DAYS` days (both days included). */
export function isSzspListPeriod(from: string, to: string): boolean {
  if (!isCalendarDate(from) || !isCalendarDate(to)) return false
  const days = calendarDaysBetween(from, to) + 1
  return days >= 1 && days <= SZSP_LIST_MAX_DAYS
}

/** The first and last day of the month `date` falls in. */
function monthOfDate(date: CalendarDate): SzspPeriod {
  const from = `${date.slice(0, 8)}01`
  const nextMonth = addCalendarDays(from, 32)
  return { from, to: addCalendarDays(`${nextMonth.slice(0, 8)}01`, -1) }
}

/** The planning period `date` falls in: its Monday–Sunday week (green) or its calendar month (higher levels). */
export function szspPlanningPeriodOf(level: SzspLevel, date: CalendarDate): SzspPeriod {
  if (isHigherSzspLevel(level)) return monthOfDate(date)
  const from = mondayOf(date)
  return { from, to: addCalendarDays(from, 6) }
}

/**
 * The last day on which a period may still be planned in SZSP (Q-SZ03): green — the day before the week's Monday
 * (Sunday); higher levels — the day 7 days before the 1st of the month. The deadline is the end of that day.
 */
export function szspPlanningDeadlineDay(level: SzspLevel, periodFrom: CalendarDate): CalendarDate {
  return addCalendarDays(periodFrom, isHigherSzspLevel(level) ? -7 : -1)
}

/** The day after the deadline day: the deadline instant is its midnight in the club zone. */
export function szspPlanningDeadlineEndDay(level: SzspLevel, periodFrom: CalendarDate): CalendarDate {
  return addCalendarDays(szspPlanningDeadlineDay(level, periodFrom), 1)
}

export type SzspReminderPeriod = SzspPeriod & { deadlineDay: CalendarDate }

/**
 * The period the daily planning job reminds about on `today`, or null (spec *Planning reminder*): the next week from
 * the Saturday before it (green), the next month from 8 days before its 1st (higher levels), up to the deadline day; a
 * run that missed the first day still reminds on a later day before the deadline, none after it.
 */
export function szspReminderPeriod(level: SzspLevel, today: CalendarDate): SzspReminderPeriod | null {
  const next = isHigherSzspLevel(level)
    ? monthOfDate(addCalendarDays(monthOfDate(today).to, 1))
    : szspPlanningPeriodOf(level, addCalendarDays(mondayOf(today), 7))
  const deadlineDay = szspPlanningDeadlineDay(level, next.from)
  const reminderDay = addCalendarDays(deadlineDay, -1)
  if (today < reminderDay || today > deadlineDay) return null
  return { ...next, deadlineDay }
}

/**
 * The instant a session entered its period, for the "added after the SZSP planning deadline" flag: its creation, or —
 * for a session moved off its series slot — its last change, the closest instant to the move the row keeps.
 */
export function szspEntryInstant(session: { createdAt: Date; updatedAt: Date; moved: boolean }): Date {
  return session.moved && session.updatedAt > session.createdAt ? session.updatedAt : session.createdAt
}

/** The idempotency key of one recipient's planning digest for one period (DD-SZ10). */
export function szspPlanningReminderKey(personId: string, periodFrom: CalendarDate): string {
  return `szsp-plan:${personId}:${periodFrom}`
}

/** One school team of a planning run: the sessions of the period not marked as planned, and who hears about it. */
export type SzspPlanningTeam = { groupId: string; name: string; unplanned: number; recipientIds: readonly string[] }

export type SzspDigestTeam = { groupId: string; name: string; unplanned: number }

/**
 * One digest per recipient (DD-SZ10): every team with unplanned sessions the person coaches or coordinates, by team
 * name; teams with nothing to plan are left out, so a recipient of only those gets no digest.
 */
export function szspPlanningDigests(teams: readonly SzspPlanningTeam[]): Map<string, SzspDigestTeam[]> {
  const digests = new Map<string, SzspDigestTeam[]>()
  for (const team of teams) {
    if (team.unplanned <= 0) continue
    for (const personId of new Set(team.recipientIds)) {
      const list = digests.get(personId) ?? []
      list.push({ groupId: team.groupId, name: team.name, unplanned: team.unplanned })
      digests.set(personId, list)
    }
  }
  for (const list of digests.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name) || a.groupId.localeCompare(b.groupId))
  }
  return digests
}

/** The view's address for a team and a period, the link of a reminder. */
export function szspViewPath(groupId: string, period: SzspPeriod): string {
  const params = new URLSearchParams({ groupId, from: period.from, to: period.to })
  return `/club/reports/pzpn?${params.toString()}`
}
