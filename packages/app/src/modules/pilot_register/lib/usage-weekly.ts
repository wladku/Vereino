// The Monday weekly summary of the operator usage statistics (spec *Rules* → Weekly summary; REQ-US13, DD-US12;
// #1397). Pure: the week a run covers (the 7 club days ending the day before the run), its ISO week label and the
// dispatch idempotency key, and one line per watched register row — club name, group, accounts signed in during the
// last 7 days with the trend, sessions held and with attendance recorded, quiet since — sorted quiet first, then by
// group and club name. Club names and numbers only.
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import { STAGING_PILOT_GROUP, usageGroup, type UsageGroup } from './staging-pilot'
import { PILOT_STATUSES, type PilotStatus } from './status'
import { foldMetric, valueOn, type UsageRow } from './usage-periods'
import { usageMailAllowed } from './usage-quiet'
import { usageTrend, type TrendDirection } from './usage-trend'

const DAY_MS = 24 * 60 * 60 * 1000

/** The ISO 8601 week of a calendar day: `YYYY-Www` (the week-numbering year may differ from the day's year). */
export function isoWeekOf(day: CalendarDate): string {
  const date = new Date(`${day}T00:00:00Z`)
  // The Thursday of the same week decides the week-numbering year.
  const weekday = (date.getUTCDay() + 6) % 7
  const thursday = new Date(date.getTime() + (3 - weekday) * DAY_MS)
  const year = thursday.getUTCFullYear()
  const firstThursday = new Date(Date.UTC(year, 0, 4))
  const firstWeekday = (firstThursday.getUTCDay() + 6) % 7
  const week1Monday = firstThursday.getTime() - firstWeekday * DAY_MS
  const week = Math.floor((thursday.getTime() - week1Monday) / (7 * DAY_MS)) + 1
  return `${String(year)}-W${String(week).padStart(2, '0')}`
}

export type SummaryWeek = { from: CalendarDate; to: CalendarDate; isoWeek: string }

/** The week a run on `today` covers: the 7 days ending yesterday, labelled by yesterday's ISO week. */
export function summaryWeek(today: CalendarDate): SummaryWeek {
  const to = addCalendarDays(today, -1)
  return { from: addCalendarDays(to, -6), to, isoWeek: isoWeekOf(to) }
}

/** The dispatch idempotency key: `usage-weekly:<operator org>:<ISO week>`. */
export function weeklySummaryKey(operatorOrganizationId: string, isoWeek: string): string {
  return `usage-weekly:${operatorOrganizationId}:${isoWeek}`
}

export type WeeklyRow = {
  id: string
  clubName: string
  counted: boolean
  stagingPilot: boolean
  status: PilotStatus
  clubDeleted: boolean
  quietSince: CalendarDate | null
}

export type WeeklyLine = {
  clubName: string
  group: UsageGroup
  active7d: number | null
  trend: TrendDirection | null
  trendPercent: number | null
  sessionsHeld: number | null
  sessionsAttendance: number | null
  quietSince: CalendarDate | null
}

const GROUP_ORDER: readonly UsageGroup[] = [...PILOT_STATUSES, STAGING_PILOT_GROUP]

/** One line: the latest `signins_7d.any` in the week against 7 days earlier; sessions summed over the week. */
export function weeklyLine(row: WeeklyRow, rows: readonly UsageRow[], week: SummaryWeek): WeeklyLine {
  const active = foldMetric(rows, 'signins_7d.any', week)
  const activeDay = rows
    .filter((entry) => entry.metric === 'signins_7d.any' && entry.day >= week.from && entry.day <= week.to)
    .reduce<CalendarDate | null>((latest, entry) => (latest === null || entry.day > latest ? entry.day : latest), null)
  const earlier = activeDay ? valueOn(rows, 'signins_7d.any', addCalendarDays(activeDay, -7)) : null
  const trend = usageTrend(active, earlier)
  return {
    clubName: row.clubName,
    group: usageGroup(row),
    active7d: active,
    trend: trend?.direction ?? null,
    trendPercent: trend?.percent ?? null,
    sessionsHeld: foldMetric(rows, 'sessions.held', week),
    sessionsAttendance: foldMetric(rows, 'sessions.attendance_recorded', week),
    quietSince: row.quietSince,
  }
}

function compareLines(a: WeeklyLine, b: WeeklyLine): number {
  const quiet = Number(b.quietSince !== null) - Number(a.quietSince !== null)
  if (quiet !== 0) return quiet
  const group = GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)
  return group !== 0 ? group : a.clubName.localeCompare(b.clubName)
}

/**
 * The summary's lines: every live register row the operator is e-mailed about (a counted row where the register acts,
 * a staging pilot), sorted quiet first, then by group and club name. Empty: no e-mail.
 */
export function weeklyLines(
  rows: readonly WeeklyRow[],
  usage: ReadonlyMap<string, readonly UsageRow[]>,
  week: SummaryWeek,
  registerActs: boolean,
): WeeklyLine[] {
  return rows
    .filter((row) => !row.clubDeleted && usageMailAllowed(row, registerActs))
    .map((row) => weeklyLine(row, usage.get(row.id) ?? [], week))
    .sort(compareLines)
}
