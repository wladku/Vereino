// The operator's usage list (operator usage statistics spec *UI* → `/backend/operator/usage`, *API* → `GET
// /api/pilot_register/usage/clubs`; REQ-US03, REQ-US06; #1396): one item per register row with its group, the last
// staff sign-in, the accounts signed in during the last 7 days with the trend, and the sessions held and with
// attendance recorded over the last 7 club days. Watched rows (counted or staging pilot) and the "Not counted" tab
// are separate lists. Pure: one row per club, so filtered, sorted and paged in memory.
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import { isWatched, usageGroup, type UsageGroup } from './staging-pilot'
import type { PilotStatus } from './status'
import { foldMetric, latestDay, valueOn, type UsageRow } from './usage-periods'
import { usageTrend, type TrendDirection } from './usage-trend'

export type UsageListRow = {
  id: string
  clubName: string
  clubSlug: string | null
  status: PilotStatus
  counted: boolean
  stagingPilot: boolean
  clubDeleted: boolean
  /** The first day of the current "gone quiet" spell (#1397), or null. */
  quietSince: CalendarDate | null
}

export type UsageListItem = {
  pilotId: string
  clubName: string
  clubSlug: string | null
  status: PilotStatus
  counted: boolean
  stagingPilot: boolean
  clubDeleted: boolean
  quietSince: CalendarDate | null
  group: UsageGroup
  /** The latest club day with any stored count, or null before the first run. */
  latestDay: CalendarDate | null
  /** The latest day minus `staff_days_since_signin`; null when no staff user ever signed in (or no row). */
  lastStaffSignInDay: CalendarDate | null
  active7d: number | null
  active7dTrend: TrendDirection | null
  active7dTrendPercent: number | null
  sessionsHeld7d: number | null
  sessionsAttendance7d: number | null
}

/** The latest day that holds `metric`, or null. */
function latestDayOf(rows: readonly UsageRow[], metric: string): CalendarDate | null {
  return latestDay(rows.filter((row) => row.metric === metric))
}

/** One list item from a register row and that row's usage rows. */
export function usageListItem(row: UsageListRow, rows: readonly UsageRow[]): UsageListItem {
  const latest = latestDay(rows)
  const activeDay = latestDayOf(rows, 'signins_7d.any')
  const active7d = activeDay ? valueOn(rows, 'signins_7d.any', activeDay) : null
  const earlier = activeDay ? valueOn(rows, 'signins_7d.any', addCalendarDays(activeDay, -7)) : null
  const trend = usageTrend(active7d, earlier)
  const staffDay = latestDayOf(rows, 'staff_days_since_signin')
  const staffDays = staffDay ? valueOn(rows, 'staff_days_since_signin', staffDay) : null
  const week = latest ? { from: addCalendarDays(latest, -6), to: latest } : null
  return {
    pilotId: row.id,
    clubName: row.clubName,
    clubSlug: row.clubSlug,
    status: row.status,
    counted: row.counted,
    stagingPilot: row.stagingPilot,
    clubDeleted: row.clubDeleted,
    quietSince: row.quietSince,
    group: usageGroup(row),
    latestDay: latest,
    lastStaffSignInDay: staffDay && staffDays !== null ? addCalendarDays(staffDay, -staffDays) : null,
    active7d,
    active7dTrend: trend?.direction ?? null,
    active7dTrendPercent: trend?.percent ?? null,
    sessionsHeld7d: week ? foldMetric(rows, 'sessions.held', week) : null,
    sessionsAttendance7d: week ? foldMetric(rows, 'sessions.attendance_recorded', week) : null,
  }
}

/** `watched` (default): counted rows and staging pilots; `not_counted`: the other rows (their own tab). */
export const USAGE_LIST_SETS = ['watched', 'not_counted'] as const
export type UsageListSet = (typeof USAGE_LIST_SETS)[number]

/** `quiet` (the default, #1397): rows in a quiet spell first (the longest first), then by club name. */
export const USAGE_LIST_SORTS = ['quiet', 'club', 'active7d', 'trend', 'lastStaffSignIn'] as const
export type UsageListSort = (typeof USAGE_LIST_SORTS)[number]

export type UsageListFilter = {
  set: UsageListSet
  group?: UsageGroup
  /** true: only rows in a quiet spell; false: only rows not quiet (#1397). */
  quiet?: boolean
  q?: string
  sort: UsageListSort
  dir: 'asc' | 'desc'
  page: number
  pageSize: number
}

export type UsageList = {
  items: UsageListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  /** The latest club day stored for any listed row ("Data up to"); null before the first run. */
  dataUpTo: CalendarDate | null
}

function matchesQuery(item: UsageListItem, q: string): boolean {
  const needle = q.trim().toLowerCase()
  return item.clubName.toLowerCase().includes(needle) || (item.clubSlug ?? '').toLowerCase().includes(needle)
}

function inSet(item: UsageListItem, set: UsageListSet): boolean {
  return isWatched(item) === (set === 'watched')
}

/** A sort key; null values go last whatever the direction. */
function sortValue(item: UsageListItem, sort: UsageListSort): number | string | null {
  if (sort === 'active7d') return item.active7d
  if (sort === 'trend') return item.active7dTrendPercent
  if (sort === 'lastStaffSignIn') return item.lastStaffSignInDay
  if (sort === 'quiet') return item.quietSince
  return item.clubName.toLowerCase()
}

export function compareUsageItems(sort: UsageListSort, dir: 'asc' | 'desc') {
  const sign = dir === 'asc' ? 1 : -1
  return (a: UsageListItem, b: UsageListItem): number => {
    const x = sortValue(a, sort)
    const y = sortValue(b, sort)
    if (x !== y) {
      if (x === null) return 1
      if (y === null) return -1
      return (x < y ? -1 : 1) * sign
    }
    return a.clubName.localeCompare(b.clubName)
  }
}

export function filterUsageList(items: readonly UsageListItem[], filter: UsageListFilter): UsageList {
  const kept = items
    .filter((item) => inSet(item, filter.set))
    .filter((item) => !filter.group || item.group === filter.group)
    .filter((item) => filter.quiet === undefined || (item.quietSince !== null) === filter.quiet)
    .filter((item) => !filter.q || matchesQuery(item, filter.q))
    .sort(compareUsageItems(filter.sort, filter.dir))
  const total = kept.length
  const start = (filter.page - 1) * filter.pageSize
  return {
    items: kept.slice(start, start + filter.pageSize),
    total,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages: Math.max(1, Math.ceil(total / filter.pageSize)),
    dataUpTo: kept.reduce<CalendarDate | null>(
      (latest, item) =>
        item.latestDay !== null && (latest === null || item.latestDay > latest) ? item.latestDay : latest,
      null,
    ),
  }
}
