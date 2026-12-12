// The treasurer's course overview (course fees spec REQ-CF07, *UI and Interaction Contracts* → Course overview;
// #1491): per participant of a course fee — the person with a live course charge of it — what was charged (net of
// discounts), paid and is outstanding, the join day (late joiners marked) and the day the participant left the group
// inside the term; then the summary over all of them, and the sort, filter and page the route answers with. Pure: the
// service reads the charges, the payments and the memberships.
import type { CalendarDate } from '@vereino/core'
import { OPEN_CHARGE_STATUSES, amountDueOf, isOverdue, remainingOf } from './charge-ledger'
import type { ChargeStatus } from './payments-rules'

/** A live (not cancelled) course charge of the fee, with what was paid on it. */
export type OverviewCharge = {
  personId: string
  amount: number
  discountAmount: number
  status: ChargeStatus
  dueDate: CalendarDate | null
  paid: number
}

/** A participant's membership of the course's group overlapping the term. */
export type OverviewMembership = { personId: string; validFrom: CalendarDate; validTo: CalendarDate | null }

/** `paid` (nothing outstanding), `overdue` (an open charge past its due date), `partially_paid` or `open`. */
export const COURSE_OVERVIEW_STATUSES = ['overdue', 'open', 'partially_paid', 'paid'] as const
export type CourseOverviewStatus = (typeof COURSE_OVERVIEW_STATUSES)[number]

export type CourseOverviewRow = {
  personId: string
  firstName: string | null
  lastName: string | null
  /** The start of the participant's membership in the term; null when the membership is gone. */
  joinedOn: CalendarDate | null
  lateJoiner: boolean
  /** The end of the participant's membership when it ends before the term does; null otherwise. */
  leftOn: CalendarDate | null
  /** The participant's live course charges (one, or one per instalment). */
  chargeCount: number
  /** Grosz, net of discounts. */
  charged: number
  paid: number
  outstanding: number
  status: CourseOverviewStatus
}

export type CourseOverviewSummary = {
  participants: number
  charged: number
  paid: number
  outstanding: number
  lateJoiners: number
  left: number
}

export type CourseOverviewInput = {
  term: { validFrom: CalendarDate; validTo: CalendarDate }
  today: CalendarDate
  charges: readonly OverviewCharge[]
  memberships: readonly OverviewMembership[]
  names: ReadonlyMap<string, { firstName: string; lastName: string }>
}

/** One row per participant with a live course charge, in the order of their first charge. */
export function courseOverviewRows(input: CourseOverviewInput): CourseOverviewRow[] {
  const byPerson = new Map<string, OverviewCharge[]>()
  for (const charge of input.charges) {
    const list = byPerson.get(charge.personId) ?? []
    list.push(charge)
    byPerson.set(charge.personId, list)
  }
  return [...byPerson].map(([personId, charges]) => {
    const charged = charges.reduce((sum, charge) => sum + amountDueOf(charge), 0)
    const paid = charges.reduce((sum, charge) => sum + charge.paid, 0)
    const outstanding = charges.reduce(
      (sum, charge) =>
        sum + (OPEN_CHARGE_STATUSES.includes(charge.status) ? remainingOf(amountDueOf(charge), charge.paid) : 0),
      0,
    )
    const overdue = charges.some((charge) => isOverdue(charge, input.today))
    const own = input.memberships.filter((membership) => membership.personId === personId)
    const joinedOn = own.reduce<CalendarDate | null>(
      (first, membership) => (first === null || membership.validFrom < first ? membership.validFrom : first),
      null,
    )
    // Left: every membership in the term has ended before the term's end (an open-ended one keeps the person in).
    const ends = own.map((membership) => membership.validTo)
    const lastEnd = ends.includes(null) ? null : (ends.sort().at(-1) ?? null)
    const name = input.names.get(personId)
    return {
      personId,
      firstName: name?.firstName ?? null,
      lastName: name?.lastName ?? null,
      joinedOn,
      lateJoiner: joinedOn !== null && joinedOn > input.term.validFrom,
      leftOn: lastEnd && lastEnd < input.term.validTo ? lastEnd : null,
      chargeCount: charges.length,
      charged,
      paid,
      outstanding,
      status: overviewStatus({ outstanding, overdue, paid }),
    }
  })
}

function overviewStatus(row: { outstanding: number; overdue: boolean; paid: number }): CourseOverviewStatus {
  if (row.outstanding === 0) return 'paid'
  if (row.overdue) return 'overdue'
  return row.paid > 0 ? 'partially_paid' : 'open'
}

/** The totals over every participant (whatever the filter). */
export function courseOverviewSummary(rows: readonly CourseOverviewRow[]): CourseOverviewSummary {
  return {
    participants: rows.length,
    charged: rows.reduce((sum, row) => sum + row.charged, 0),
    paid: rows.reduce((sum, row) => sum + row.paid, 0),
    outstanding: rows.reduce((sum, row) => sum + row.outstanding, 0),
    lateJoiners: rows.filter((row) => row.lateJoiner).length,
    left: rows.filter((row) => row.leftOn !== null).length,
  }
}

export const COURSE_OVERVIEW_SORTS = ['name', 'outstanding', 'status', 'joinedOn'] as const
export type CourseOverviewSort = (typeof COURSE_OVERVIEW_SORTS)[number]
export const COURSE_OVERVIEW_FILTERS = ['all', 'left', 'late', 'outstanding'] as const
export type CourseOverviewFilter = (typeof COURSE_OVERVIEW_FILTERS)[number]

export type CourseOverviewQuery = {
  page: number
  pageSize: number
  sortField: CourseOverviewSort
  sortDir: 'asc' | 'desc'
  filter: CourseOverviewFilter
}

const nameKey = (row: CourseOverviewRow) => `${row.lastName ?? ''}\u0000${row.firstName ?? ''}`.toLocaleLowerCase('pl')

const joinKey = (row: CourseOverviewRow) => row.joinedOn ?? ''

function compare(a: CourseOverviewRow, b: CourseOverviewRow, field: CourseOverviewSort): number {
  switch (field) {
    case 'outstanding':
      return a.outstanding - b.outstanding
    case 'status':
      return COURSE_OVERVIEW_STATUSES.indexOf(a.status) - COURSE_OVERVIEW_STATUSES.indexOf(b.status)
    case 'joinedOn':
      return joinKey(a).localeCompare(joinKey(b))
    case 'name':
      return 0
  }
}

/**
 * The page of rows the query asks for: filtered (left, late joiners, anything outstanding), sorted by the field and
 * then by name (and person id, so the order is stable), and paged as every list (S6.4).
 */
export function courseOverviewPage(
  rows: readonly CourseOverviewRow[],
  query: CourseOverviewQuery,
): { items: CourseOverviewRow[]; total: number; page: number; pageSize: number; totalPages: number } {
  const kept = rows.filter((row) => {
    if (query.filter === 'left') return row.leftOn !== null
    if (query.filter === 'late') return row.lateJoiner
    if (query.filter === 'outstanding') return row.outstanding > 0
    return true
  })
  const direction = query.sortDir === 'desc' ? -1 : 1
  const sorted = [...kept].sort(
    (a, b) =>
      direction * compare(a, b, query.sortField) ||
      direction * nameKey(a).localeCompare(nameKey(b)) ||
      a.personId.localeCompare(b.personId),
  )
  const start = (query.page - 1) * query.pageSize
  return {
    items: sorted.slice(start, start + query.pageSize),
    total: kept.length,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.max(1, Math.ceil(kept.length / query.pageSize)),
  }
}
