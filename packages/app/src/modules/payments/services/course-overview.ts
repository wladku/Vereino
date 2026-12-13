// The reads of the treasurer's course overview (course fees spec REQ-CF07, `GET /api/fees/{id}/course-overview`;
// #1491): the course fee in the caller's club, its live course charges with what was paid on them, the participants'
// memberships of the course's group in the term, their names and (#1492) their leave settlements with the club's rule. Everything is narrowed to the session's
// organization; the rows, the summary and the page are computed by `lib/course-overview.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { Charge, Fee } from '../data/entities'
import {
  courseOverviewPage,
  courseOverviewRows,
  courseOverviewSummary,
  type CourseOverviewQuery,
  type CourseOverviewRow,
  type CourseOverviewSummary,
} from '../lib/course-overview'
import { COURSE_LEAVE_HISTORY_FROM, type CourseLeaveRule } from '../lib/course-leave'
import { courseLeaveRuleOf, overviewLeavesOf } from './course-leaves'
import { findPersons, membershipsOf, type PaymentsScope } from './directory'
import { paidTotals } from './ledger'

/** A `date` column as `YYYY-MM-DD` (the driver may hand back a Date at midnight UTC). */
function calendarDayOf(value: unknown): CalendarDate | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return typeof value === 'string' ? value.slice(0, 10) : null
}

/** A live fee of the club by id, or null (another club's id reads as unknown). */
export function findLiveFee(container: AwilixContainer, scope: PaymentsScope, id: string): Promise<Fee | null> {
  return container
    .resolve<EntityManager>('em')
    .fork()
    .findOne(Fee, { ...scope, id, deletedAt: null })
}

export type CourseOverview = {
  items: CourseOverviewRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  summary: CourseOverviewSummary & {
    feeId: string
    feeName: string
    amount: number
    sessionCount: number | null
    startsOn: CalendarDate
    endsOn: CalendarDate | null
    instalmentCount: number | null
    /** The club's leave rule and the settlements in this course (#1492). */
    leaveRule: CourseLeaveRule
    settlementsToReview: number
    refundOutstanding: number
  }
}

/** The overview of a course fee on `today` (the club's calendar day). */
export async function courseOverview(
  container: AwilixContainer,
  scope: PaymentsScope,
  fee: Fee,
  today: CalendarDate,
  query: CourseOverviewQuery,
): Promise<CourseOverview> {
  const em = container.resolve<EntityManager>('em').fork()
  const charges = await em.find(
    Charge,
    {
      ...scope,
      sourceType: 'fee',
      sourceId: fee.id,
      periodLabel: { $like: 'course%' },
      status: { $ne: 'cancelled' },
      deletedAt: null,
    },
    {
      fields: ['id', 'personId', 'periodLabel', 'amount', 'discountAmount', 'status', 'dueDate'],
      orderBy: { createdAt: 'asc', periodLabel: 'asc', id: 'asc' },
    },
  )
  const personIds = [...new Set(charges.flatMap((charge) => (charge.personId ? [charge.personId] : [])))]
  const validTo = fee.validTo ?? fee.validFrom
  const [paid, persons, memberships, leaves, leaveRule] = await Promise.all([
    paidTotals(
      container,
      scope,
      charges.map((charge) => charge.id),
    ),
    findPersons(container, scope, personIds),
    fee.groupId && personIds.length > 0
      ? // From the club's history: a membership that ended before the term starts is a leave before the term (#1492).
        membershipsOf(container, scope, personIds, { from: COURSE_LEAVE_HISTORY_FROM, to: validTo })
      : Promise.resolve([]),
    overviewLeavesOf(container, scope, fee.id),
    courseLeaveRuleOf(em, scope),
  ])
  const rows = courseOverviewRows({
    term: { validFrom: fee.validFrom, validTo },
    today,
    charges: charges.flatMap((charge) =>
      charge.personId
        ? [
            {
              personId: charge.personId,
              periodLabel: charge.periodLabel ?? 'course',
              amount: charge.amount,
              discountAmount: charge.discountAmount,
              status: charge.status,
              dueDate: calendarDayOf(charge.dueDate),
              paid: paid.get(charge.id) ?? 0,
            },
          ]
        : [],
    ),
    memberships: memberships
      .filter((membership) => membership.groupId === fee.groupId && membership.role === 'participant')
      .map((membership) => ({
        personId: membership.personId,
        validFrom: membership.validFrom,
        validTo: membership.validTo,
      })),
    leaves,
    names: new Map(
      personIds.flatMap((id) => {
        const person = persons.get(id)
        return person ? [[id, { firstName: person.firstName, lastName: person.lastName }] as const] : []
      }),
    ),
  })
  return {
    ...courseOverviewPage(rows, query),
    summary: {
      ...courseOverviewSummary(rows),
      feeId: fee.id,
      feeName: fee.name,
      amount: fee.amount,
      sessionCount: fee.sessionCount ?? null,
      startsOn: fee.validFrom,
      endsOn: fee.validTo ?? null,
      instalmentCount: fee.instalments?.length ? fee.instalments.length : null,
      leaveRule,
      settlementsToReview: [...leaves.values()].filter((leave) => leave.status === 'proposed').length,
      refundOutstanding: [...leaves.values()].reduce((sum, leave) => sum + leave.refundOutstanding, 0),
    },
  }
}
