// The comparison by group of the operator usage statistics (spec *UI* → `/backend/operator/usage/summary`, *API* →
// `GET /api/pilot_register/usage/summary`; REQ-US04, DD-US08, J-US03; #1397). Pure: the period a request names (the
// last 7 or 30 club days, or a calendar month), each watched club's headline values over it, and per group (register
// status or "Staging pilot") the number of clubs and the median of each value. Unmarked not counted rows are never
// compared; a club is grouped by its register status today. A club without a value is left out of that median.
import { addCalendarDays, calendarDaysBetween, type CalendarDate } from '@vereino/core'
import { STAGING_PILOT_GROUP, isWatched, usageGroup, type UsageGroup } from './staging-pilot'
import { PILOT_STATUSES, type PilotStatus } from './status'
import { foldMetric, type UsagePeriod, type UsageRow } from './usage-periods'

export const SUMMARY_PERIODS = ['7d', '30d', 'month'] as const
export type SummaryPeriodKind = (typeof SUMMARY_PERIODS)[number]

/** The groups compared, in display order. */
export const SUMMARY_GROUPS: readonly UsageGroup[] = [...PILOT_STATUSES, STAGING_PILOT_GROUP]

/** The period of a request on `today`: the last 7 or 30 club days ending yesterday, or the month `YYYY-MM`. */
export function summaryPeriod(kind: SummaryPeriodKind, today: CalendarDate, month?: string): UsagePeriod {
  if (kind === 'month') {
    const first = `${month ?? today.slice(0, 7)}-01`
    const next = new Date(`${first}T00:00:00Z`)
    next.setUTCMonth(next.getUTCMonth() + 1)
    return { from: first, to: addCalendarDays(next.toISOString().slice(0, 10), -1) }
  }
  const to = addCalendarDays(today, -1)
  return { from: addCalendarDays(to, kind === '7d' ? -6 : -29), to }
}

export type SummaryRow = { id: string; counted: boolean; stagingPilot: boolean; status: PilotStatus }

/** One club's headline values over a period; per week = the period's sum scaled to 7 days. */
export type ClubHeadline = {
  active7d: number | null
  sessionsPerWeek: number | null
  attendanceShare: number | null
  paymentsPerWeek: number | null
  messagesPerWeek: number | null
}

export const HEADLINE_KEYS = [
  'active7d',
  'sessionsPerWeek',
  'attendanceShare',
  'paymentsPerWeek',
  'messagesPerWeek',
] as const satisfies readonly (keyof ClubHeadline)[]

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function perWeek(sum: number | null, days: number): number | null {
  return sum === null ? null : round1((sum * 7) / days)
}

function sumOf(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null)
  return present.length === 0 ? null : present.reduce((total, value) => total + value, 0)
}

export function clubHeadline(rows: readonly UsageRow[], period: UsagePeriod): ClubHeadline {
  const days = calendarDaysBetween(period.from, period.to) + 1
  const held = foldMetric(rows, 'sessions.held', period)
  const recorded = foldMetric(rows, 'sessions.attendance_recorded', period)
  return {
    active7d: foldMetric(rows, 'signins_7d.any', period),
    sessionsPerWeek: perWeek(held, days),
    attendanceShare: held && recorded !== null ? round1((recorded / held) * 100) : null,
    paymentsPerWeek: perWeek(foldMetric(rows, 'payments.recorded', period), days),
    messagesPerWeek: perWeek(
      sumOf([foldMetric(rows, 'messages.staff', period), foldMetric(rows, 'messages.family', period)]),
      days,
    ),
  }
}

/** The median of the present values, or null without any. */
export function median(values: ReadonlyArray<number | null>): number | null {
  const sorted = values.filter((value): value is number => value !== null).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : round1((sorted[middle - 1] + sorted[middle]) / 2)
}

export type SummaryGroup = { group: UsageGroup; clubs: number } & ClubHeadline

/** One entry per compared group (all of them, also with no club), medians over the group's watched clubs. */
export function summarizeGroups(
  rows: readonly SummaryRow[],
  usage: ReadonlyMap<string, readonly UsageRow[]>,
  period: UsagePeriod,
): SummaryGroup[] {
  const headlines = new Map<UsageGroup, ClubHeadline[]>()
  for (const row of rows) {
    if (!isWatched(row)) continue
    const group = usageGroup(row)
    headlines.set(group, [...(headlines.get(group) ?? []), clubHeadline(usage.get(row.id) ?? [], period)])
  }
  return SUMMARY_GROUPS.map((group) => {
    const clubs = headlines.get(group) ?? []
    const medians = Object.fromEntries(
      HEADLINE_KEYS.map((key) => [key, median(clubs.map((club) => club[key]))]),
    ) as ClubHeadline
    return { group, clubs: clubs.length, ...medians }
  })
}
