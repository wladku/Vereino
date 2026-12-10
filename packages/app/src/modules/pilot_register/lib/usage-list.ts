// The operator's usage list (operator usage statistics spec *API* → `GET /api/pilot_register/usage/clubs`, *UI* →
// Usage; REQ-US03, REQ-US06; #1400). Pure: one view per register row from its stored usage rows and the club's
// "today" (the caller passes it), filtered, sorted and paged in memory (one row per club). Watched rows (counted rows
// and staging pilots) are the default; unmarked not counted rows only in the "Not counted" tab.
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import { isWatched, usageGroupOf, type UsageGroup } from './staging-pilot'
import type { PilotStatus } from './status'
import { lastOver, latestUsageDay, sumOver, type UsageDayRow } from './usage-periods'
import { usageTrend, type UsageTrend } from './usage-trend'

export type UsagePilotFacts = {
  id: string
  clubName: string
  clubSlug: string | null
  status: PilotStatus
  counted: boolean
  stagingPilot: boolean
}

export type UsageClubView = {
  pilotId: string
  clubName: string
  clubSlug: string | null
  status: PilotStatus
  counted: boolean
  stagingPilot: boolean
  /** The register status, `staging_pilot`, or null for an unmarked not counted row. */
  group: UsageGroup | null
  /** The latest club day with any stored row. */
  latestDay: CalendarDate | null
  /** The club day of the latest staff sign-in (`staff_days_since_signin` of the latest day that has it). */
  lastStaffSignInDay: CalendarDate | null
  /** `signins_7d.any` of the latest day that has it. */
  active7d: number | null
  active7dTrend: UsageTrend | null
  /** Sessions held and with attendance recorded over the last 7 club days (yesterday back). */
  sessionsHeld7d: number | null
  sessionsAttendance7d: number | null
}

const EVER = '0001-01-01'

export function usageClubView(
  pilot: UsagePilotFacts,
  rows: readonly UsageDayRow[],
  today: CalendarDate,
): UsageClubView {
  const yesterday = addCalendarDays(today, -1)
  const week = { from: addCalendarDays(today, -7), to: yesterday }
  const active = lastOver(rows, 'signins_7d.any', { from: EVER, to: yesterday })
  const earlierDay = active ? addCalendarDays(active.day, -7) : null
  const earlier = earlierDay ? lastOver(rows, 'signins_7d.any', { from: earlierDay, to: earlierDay }) : null
  const staff = lastOver(rows, 'staff_days_since_signin', { from: EVER, to: yesterday })
  return {
    pilotId: pilot.id,
    clubName: pilot.clubName,
    clubSlug: pilot.clubSlug,
    status: pilot.status,
    counted: pilot.counted,
    stagingPilot: pilot.stagingPilot,
    group: usageGroupOf(pilot),
    latestDay: latestUsageDay(rows),
    lastStaffSignInDay: staff ? addCalendarDays(staff.day, -staff.value) : null,
    active7d: active?.value ?? null,
    active7dTrend: usageTrend(active?.value ?? null, earlier?.value ?? null),
    sessionsHeld7d: sumOver(rows, 'sessions.held', week),
    sessionsAttendance7d: sumOver(rows, 'sessions.attendance_recorded', week),
  }
}

export const USAGE_SORTS = ['club', 'active', 'trend'] as const
export type UsageSort = (typeof USAGE_SORTS)[number]

export type UsageListFilter = {
  group?: UsageGroup
  /** `watched` (default): counted rows and staging pilots; `not_counted`: the unmarked rest. */
  counted: 'watched' | 'not_counted'
  q?: string
  sort: UsageSort
  page: number
  pageSize: number
}

export type UsageList = {
  items: UsageClubView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  /** The latest stored day of any listed club ("Data up to"). */
  dataUpTo: CalendarDate | null
}

function matches(view: UsageClubView, q: string): boolean {
  const needle = q.trim().toLowerCase()
  return view.clubName.toLowerCase().includes(needle) || (view.clubSlug ?? '').toLowerCase().includes(needle)
}

/** Ascending (`direction` 1) or descending (-1), nulls last in both. */
function byNumber(a: number | null, b: number | null, direction: 1 | -1): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return (a - b) * direction
}

/** The trend's percent (an up trend from zero counts as the highest). */
function trendValue(view: UsageClubView): number | null {
  if (!view.active7dTrend) return null
  return view.active7dTrend.percent ?? Number.MAX_SAFE_INTEGER
}

/** `club`: by name; `active`: most active first; `trend`: falling first. Ties by club name. */
export function compareUsage(sort: UsageSort): (a: UsageClubView, b: UsageClubView) => number {
  return (a, b) => {
    const order =
      sort === 'active'
        ? byNumber(a.active7d, b.active7d, -1)
        : sort === 'trend'
          ? byNumber(trendValue(a), trendValue(b), 1)
          : 0
    return order || a.clubName.localeCompare(b.clubName)
  }
}

export function filterUsageClubs(views: readonly UsageClubView[], filter: UsageListFilter): UsageList {
  const kept = views
    .filter((view) => isWatched(view) === (filter.counted === 'watched'))
    .filter((view) => !filter.group || view.group === filter.group)
    .filter((view) => !filter.q || matches(view, filter.q))
    .sort(compareUsage(filter.sort))
  const total = kept.length
  const start = (filter.page - 1) * filter.pageSize
  return {
    items: kept.slice(start, start + filter.pageSize),
    total,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages: Math.max(1, Math.ceil(total / filter.pageSize)),
    dataUpTo: kept.reduce<CalendarDate | null>(
      (latest, view) => (view.latestDay && (!latest || view.latestDay > latest) ? view.latestDay : latest),
      null,
    ),
  }
}
