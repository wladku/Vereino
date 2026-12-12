// `payments.courseQuote` (course fees spec *API, Command, and Error Contracts*, DI row of phase 2; J-CF03 step 3,
// REQ-CF03, REQ-CF05; #1490): what a child accepted into a group on a start day will be charged by the group's course
// fee, for the E26 accept sheet. `enrolment` resolves it with `hasRegistration` and shows only the course rule without
// it. Read only, in the caller's scope (the coordinator's club): the group's live course fees and the planned sessions
// of the term and from the start day (`activities.plannedSessionCount`, the count the course issue uses).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { Fee } from '../data/entities'
import { courseQuoteOf, quoteSessionsFrom, quotedCourseFee, type CourseQuote } from '../lib/course-quote'
import { plannedSessionCount, type PaymentsScope } from './directory'

export const PAYMENTS_COURSE_QUOTE = 'payments.courseQuote' as const

export type { CourseQuote }

export type CourseQuoteService = {
  /** The quote of the group's course for a child starting on `startOn`; null when the group has no open course fee. */
  quote(scope: PaymentsScope, input: { groupId: string; startOn: CalendarDate }): Promise<CourseQuote | null>
}

export function createCourseQuote(container: AwilixContainer): CourseQuoteService {
  return {
    async quote(scope, { groupId, startOn }) {
      const em = container.resolve<EntityManager>('em').fork()
      const fees = await em.find(
        Fee,
        { ...scope, groupId, period: 'course', deletedAt: null },
        { fields: ['id', 'amount', 'validFrom', 'validTo', 'sessionCount', 'lateJoinRule'] },
      )
      const fee = quotedCourseFee(
        fees.map((row) => ({
          id: row.id,
          amount: row.amount,
          validFrom: row.validFrom,
          validTo: row.validTo ?? null,
          sessionCount: row.sessionCount ?? null,
          lateJoinRule: row.lateJoinRule ?? null,
        })),
        startOn,
      )
      if (!fee) return null
      const sessionsInTerm = await plannedSessionCount(
        container,
        scope,
        { groupId, from: fee.validFrom, to: fee.validTo },
        em,
      )
      const from = quoteSessionsFrom(fee, startOn)
      const sessionsLeft =
        from === fee.validFrom
          ? sessionsInTerm
          : await plannedSessionCount(container, scope, { groupId, from, to: fee.validTo }, em)
      return courseQuoteOf(fee, startOn, { sessionsInTerm, sessionsLeft })
    },
  }
}
