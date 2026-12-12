// The course quote (course fees spec *API, Command, and Error Contracts* → `payments.courseQuote`, J-CF03 step 3,
// REQ-CF03, REQ-CF05; #1490): what a child accepted into a group on a start day will be charged by the group's course
// fee — the same amount the next course issue charges a participant who joined on that day (`courseAmount`, DD-CF04).
// Pure: the group's course fees and the planned session counts are passed in.
import type { CalendarDate } from '@vereino/core'
import { courseAmount, type LateJoinRule } from './payments-rules'

/** A course fee of the group as the quote reads it. */
export type CourseQuoteFee = {
  id: string
  amount: number
  validFrom: CalendarDate
  validTo: CalendarDate | null
  sessionCount: number | null
  lateJoinRule: LateJoinRule | null
}

/** How the quoted amount comes about: the price, a pro rata part, or nothing (no planned session left). */
export type CourseQuoteCharge = 'full' | 'pro_rata' | 'none'

/** The quote of one course fee for a start day; amounts in grosz. */
export type CourseQuote = {
  feeId: string
  /** The amount the child will be charged (0 when no session is left). */
  amount: number
  /** The course price. */
  price: number
  currency: 'PLN'
  charge: CourseQuoteCharge
  /** The planned sessions from the start day (or the term start, if later) to the term end. */
  sessionsLeft: number
  /** The planned sessions of the whole term (the pro rata basis). */
  sessionsInTerm: number
  /** The course's number of sessions as the club sells it. */
  sessionCount: number
  rule: LateJoinRule
  startsOn: CalendarDate
  endsOn: CalendarDate
}

type CompleteCourseFee = CourseQuoteFee & { validTo: CalendarDate; sessionCount: number; lateJoinRule: LateJoinRule }

function complete(fee: CourseQuoteFee): fee is CompleteCourseFee {
  return Boolean(fee.validTo && fee.sessionCount && fee.lateJoinRule)
}

/**
 * The course fee a child starting on `startOn` takes part in: of the group's complete course fees whose term has not
 * ended by that day, the one whose term starts first (the running term, else the next one); null without one.
 */
export function quotedCourseFee(fees: readonly CourseQuoteFee[], startOn: CalendarDate): CompleteCourseFee | null {
  const open = fees
    .filter(complete)
    .filter((fee) => startOn <= fee.validTo)
    .sort((a, b) => a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id))
  return open.at(0) ?? null
}

/** The first day the sessions left are counted from: the start day, or the term start when the child starts before. */
export function quoteSessionsFrom(fee: Pick<CourseQuoteFee, 'validFrom'>, startOn: CalendarDate): CalendarDate {
  return startOn > fee.validFrom ? startOn : fee.validFrom
}

/**
 * The quote of `fee` for a child starting on `startOn`, with the group's planned sessions in the term and from the
 * start day: the price for a start on or before the term start (or under the rule `full`), otherwise the pro rata part
 * `courseAmount` gives; 0 with `none` when no planned session is left.
 */
export function courseQuoteOf(
  fee: CompleteCourseFee,
  startOn: CalendarDate,
  sessions: { sessionsInTerm: number; sessionsLeft: number },
): CourseQuote {
  const sessionsLeft = startOn > fee.validFrom ? sessions.sessionsLeft : sessions.sessionsInTerm
  const result = courseAmount({
    price: fee.amount,
    termStart: fee.validFrom,
    joinedOn: startOn,
    sessionsInTerm: sessions.sessionsInTerm,
    sessionsLeft,
    rule: fee.lateJoinRule,
  })
  const charge: CourseQuoteCharge = !result ? 'none' : result.amount === fee.amount ? 'full' : 'pro_rata'
  return {
    feeId: fee.id,
    amount: result?.amount ?? 0,
    price: fee.amount,
    currency: 'PLN',
    charge,
    sessionsLeft,
    sessionsInTerm: sessions.sessionsInTerm,
    sessionCount: fee.sessionCount,
    rule: fee.lateJoinRule,
    startsOn: fee.validFrom,
    endsOn: fee.validTo,
  }
}
