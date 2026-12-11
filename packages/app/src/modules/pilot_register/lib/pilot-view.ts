// What the operator reads of a pilot row and how the list filters it (pilot register spec *API* → `GET
// /api/pilot_register/pilots`, REQ-PR04; #993). Pure: the caller passes the instant (S3.5); "today" is the club's
// calendar date in its own time zone. The list holds one row per club, so it is filtered and paged in memory.
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import { lapseDates, type LapseStage } from './lapse'
import { daysLeft, effectiveFirstPaidMonth, priceGuaranteedUntil } from './pilot-dates'
import type { PilotStatus } from './status'

export type PilotRowData = {
  id: string
  clubOrganizationId: string
  clubName: string
  clubSlug: string | null
  clubTimeZone: string
  clubLocale: string
  counted: boolean
  status: PilotStatus
  startDate: CalendarDate | null
  lengthMonths: number
  endDate: CalendarDate | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
  agreedTierLabel: string | null
  decidedAt: Date | null
  clubDeletedAt: Date | null
  /** Phase 4 (#1027): the stored lapse (shown to the operator also while the switch is off, for the record). */
  lapseStage?: LapseStage | null
  lapseStartedOn?: CalendarDate | null
  /** Operator usage statistics (#1396): the staging pilot mark of a not counted row. */
  stagingPilot?: boolean
  stagingPilotSince?: CalendarDate | null
  createdAt: Date
  updatedAt: Date
}

export type PilotView = {
  id: string
  clubOrganizationId: string
  clubName: string
  clubSlug: string | null
  clubTimeZone: string
  clubLocale: string
  counted: boolean
  status: PilotStatus
  startDate: CalendarDate | null
  lengthMonths: number
  endDate: CalendarDate | null
  daysLeft: number | null
  firstPaidMonth: CalendarDate | null
  firstPaidMonthOverridden: boolean
  priceGuaranteedUntil: CalendarDate | null
  agreedTierLabel: string | null
  decidedAt: string | null
  clubDeletedAt: string | null
  /** The latest monthly count and its tier (phase 2, #994); null until a snapshot exists. */
  latestCount: number | null
  latestTier: string | null
  lapseStage: LapseStage | null
  lapseStartedOn: CalendarDate | null
  readOnlyFrom: CalendarDate | null
  /** The first day the club is due for deletion (nothing is deleted on it; the operator runs `delete-club`). */
  deletionDate: CalendarDate | null
  stagingPilot: boolean
  stagingPilotSince: CalendarDate | null
  createdAt: string
  updatedAt: string
}

/** The club's "today" for `now`; an unknown time zone falls back to Europe/Warsaw (the default of every club). */
export function clubToday(now: Date, timeZone: string): CalendarDate {
  try {
    return calendarDateInZone(now, timeZone)
  } catch {
    return calendarDateInZone(now, 'Europe/Warsaw')
  }
}

/** The latest snapshot of a row: its count and the tier stored with it. */
export type LatestCount = { count: number; tier: string | null }

export function pilotView(row: PilotRowData, now: Date, latest: LatestCount | null = null): PilotView {
  const today = clubToday(now, row.clubTimeZone)
  const firstPaidMonth = effectiveFirstPaidMonth(row.endDate, row.firstPaidMonth, row.firstPaidMonthOverridden)
  const stage = row.lapseStage ?? null
  const startedOn = row.lapseStartedOn ?? null
  const lapse = stage && startedOn ? { stage, startedOn, ...lapseDates(startedOn) } : null
  return {
    id: row.id,
    clubOrganizationId: row.clubOrganizationId,
    clubName: row.clubName,
    clubSlug: row.clubSlug,
    clubTimeZone: row.clubTimeZone,
    clubLocale: row.clubLocale,
    counted: row.counted,
    status: row.status,
    startDate: row.startDate,
    lengthMonths: row.lengthMonths,
    endDate: row.endDate,
    daysLeft: daysLeft(row.endDate, today),
    firstPaidMonth,
    firstPaidMonthOverridden: row.firstPaidMonthOverridden,
    priceGuaranteedUntil: firstPaidMonth ? priceGuaranteedUntil(firstPaidMonth) : null,
    agreedTierLabel: row.agreedTierLabel,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    clubDeletedAt: row.clubDeletedAt ? row.clubDeletedAt.toISOString() : null,
    latestCount: latest ? latest.count : null,
    latestTier: latest ? latest.tier : null,
    lapseStage: lapse?.stage ?? null,
    lapseStartedOn: lapse?.startedOn ?? null,
    readOnlyFrom: lapse?.readOnlyFrom ?? null,
    deletionDate: lapse?.deletionDate ?? null,
    stagingPilot: row.stagingPilot ?? false,
    stagingPilotSince: row.stagingPilotSince ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** `counted`: only counted rows (default), only rows not counted, or every row ("Show not counted"). */
export type CountedFilter = 'true' | 'false' | 'all'

export type PilotListFilter = {
  status?: PilotStatus
  /** Phase 4: rows in this lapse stage (`due_for_deletion` is the list's "Do usunięcia"). */
  lapseStage?: LapseStage
  /** Rows whose end is between today and today + N days (inclusive). */
  endingWithinDays?: number
  counted: CountedFilter
  q?: string
  page: number
  pageSize: number
}

export type PilotList = { items: PilotView[]; total: number; page: number; pageSize: number; totalPages: number }

function matchesQuery(view: PilotView, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (needle === '') return true
  return view.clubName.toLowerCase().includes(needle) || (view.clubSlug ?? '').toLowerCase().includes(needle)
}

function matchesCounted(view: PilotView, counted: CountedFilter): boolean {
  if (counted === 'all') return true
  return view.counted === (counted === 'true')
}

function endsWithin(view: PilotView, days: number): boolean {
  return view.daysLeft !== null && view.daysLeft >= 0 && view.daysLeft <= days
}

/** Rows with the nearest end first; rows without an end after them; then by club name. */
export function comparePilots(a: PilotView, b: PilotView): number {
  if (a.endDate !== b.endDate) {
    if (a.endDate === null) return 1
    if (b.endDate === null) return -1
    return a.endDate < b.endDate ? -1 : 1
  }
  return a.clubName.localeCompare(b.clubName)
}

export function filterPilots(views: readonly PilotView[], filter: PilotListFilter): PilotList {
  const kept = views
    .filter((view) => matchesCounted(view, filter.counted))
    .filter((view) => !filter.status || view.status === filter.status)
    .filter((view) => !filter.lapseStage || view.lapseStage === filter.lapseStage)
    .filter((view) => filter.endingWithinDays === undefined || endsWithin(view, filter.endingWithinDays))
    .filter((view) => !filter.q || matchesQuery(view, filter.q))
    .sort(comparePilots)
  const total = kept.length
  const totalPages = Math.max(1, Math.ceil(total / filter.pageSize))
  const start = (filter.page - 1) * filter.pageSize
  return {
    items: kept.slice(start, start + filter.pageSize),
    total,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages,
  }
}

/** The fields a history entry compares (the action log's before/after snapshots of a row). */
export const HISTORY_FIELDS = [
  'status',
  'counted',
  'startDate',
  'lengthMonths',
  'endDate',
  'firstPaidMonth',
  'agreedTierLabel',
  'note',
  'clubDeletedAt',
  'lapseStage',
  'lapseStartedOn',
  'stagingPilot',
  'stagingPilotSince',
] as const

export type HistoryField = (typeof HISTORY_FIELDS)[number]

export type HistoryChange = { field: HistoryField; before: unknown; after: unknown }

function plain(value: unknown): unknown {
  return value === undefined ? null : value
}

/**
 * The changed fields between two snapshots (null before = a created row). The note's text never leaves the log: a
 * changed note shows as changed, without its value.
 */
export function snapshotChanges(before: unknown, after: unknown): HistoryChange[] {
  const a = (before && typeof before === 'object' ? before : {}) as Record<string, unknown>
  const b = (after && typeof after === 'object' ? after : {}) as Record<string, unknown>
  const changes: HistoryChange[] = []
  for (const field of HISTORY_FIELDS) {
    const was = plain(a[field])
    const now = plain(b[field])
    if (JSON.stringify(was) === JSON.stringify(now)) continue
    changes.push(field === 'note' ? { field, before: null, after: null } : { field, before: was, after: now })
  }
  return changes
}
