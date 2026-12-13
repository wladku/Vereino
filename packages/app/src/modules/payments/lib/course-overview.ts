// The treasurer's course overview (course fees spec REQ-CF07, *UI and Interaction Contracts* → Course overview;
// #1491): per participant of a course fee — the person with a live course charge of it — what was charged (net of
// discounts), paid and is outstanding, the join day (late joiners marked) and the day the participant left the group
// inside the term; then the summary over all of them, and the sort, filter and page the route answers with. Pure: the
// service reads the charges, the payments and the memberships.
import type { CalendarDate } from '@vereino/core'
import { OPEN_CHARGE_STATUSES, amountDueOf, isOverdue, remainingOf } from './charge-ledger'
import { COURSE_SETTLEMENT_LABEL, courseJoinDay, courseLeaveDay, type CourseLeaveStatus } from './course-leave'
import type { ChargeStatus } from './payments-rules'

/** A live (not cancelled) course charge of the fee, with what was paid on it. */
export type OverviewCharge = {
  personId: string
  /** `course`, `course-{i}` or `course-settlement` (#1492). */
  periodLabel: string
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

/**
 * The participant's latest settlement (course fees spec REQ-CF09, phase 4; #1492): the proposal with its values, or
 * the treasurer's decision. A superseded one is never shown.
 */
export type CourseOverviewLeave = {
  id: string
  status: Exclude<CourseLeaveStatus, 'superseded'>
  leftOn: CalendarDate
  usedSessions: number
  basisSessions: number
  chargedAmount: number
  paidAmount: number
  owedAmount: number
  refundAmount: number
  /** What the settlement charge asks for (`owed − paid` when above zero). */
  settlementAmount: number
  /** How many open course charges the confirmation cancels (or cancelled). */
  cancelCount: number
  /** What remains to refund of a confirmed settlement (0 otherwise). */
  refundOutstanding: number
  decisionReason: string | null
  decidedAt: string | null
  /** The lock token the confirmation and the waiver send. */
  updatedAt: string
}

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
  /** The settlement of a leaver; null without one. */
  leave: CourseOverviewLeave | null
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
  /** The settlement of each leaver who has one, by person id (#1492). */
  leaves?: ReadonlyMap<string, CourseOverviewLeave>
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
    const leave = input.leaves?.get(personId) ?? null
    // A confirmed settlement stands for the course charges it kept: only its own charge can still be due (#1492).
    const due =
      leave?.status === 'confirmed'
        ? charges.filter((charge) => charge.periodLabel === COURSE_SETTLEMENT_LABEL)
        : charges
    // A course charge a confirmed settlement kept counts for what was paid on it: the settlement stands for the rest,
    // so the row adds up (charged − paid = outstanding) for a partly paid leaver too (#1492).
    const charged = charges.reduce(
      (sum, charge) =>
        sum +
        (leave?.status === 'confirmed' && charge.periodLabel !== COURSE_SETTLEMENT_LABEL
          ? Math.min(amountDueOf(charge), Math.max(0, charge.paid))
          : amountDueOf(charge)),
      0,
    )
    const paid = charges.reduce((sum, charge) => sum + charge.paid, 0)
    const outstanding = due.reduce(
      (sum, charge) =>
        sum + (OPEN_CHARGE_STATUSES.includes(charge.status) ? remainingOf(amountDueOf(charge), charge.paid) : 0),
      0,
    )
    const overdue = due.some((charge) => isOverdue(charge, input.today))
    const own = input.memberships.filter((membership) => membership.personId === personId)
    const joinedOn = courseJoinDay(own, input.term)
    const name = input.names.get(personId)
    return {
      personId,
      firstName: name?.firstName ?? null,
      lastName: name?.lastName ?? null,
      joinedOn,
      lateJoiner: joinedOn !== null && joinedOn > input.term.validFrom,
      // Left: every membership has ended before the term's end, before its start included (an open-ended one keeps
      // the person in).
      leftOn: courseLeaveDay(own, input.term),
      chargeCount: charges.length,
      charged,
      paid,
      outstanding,
      status: overviewStatus({ outstanding, overdue, paid }),
      leave,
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
