// The course issue's plan (course fees spec DD-CF03, DD-CF04, DD-CF08, *Domain Vocabulary* → Course charge, Course
// participant, Course amount; REQ-CF02, REQ-CF03, REQ-CF10; #1489). Given one course fee, its participants with their
// join days and the sessions left from each, the persons' birth dates, the primary payers, the discount rules and the
// fee's live course charges, it returns the charges to create and the summary "created X, skipped Y (already existed),
// without payer Z". Its own plan, apart from the monthly `planCharges`: the monthly path never sees a course fee.
// Pure: the command loads the inputs and persists the result.
import type { CalendarDate } from '@vereino/core'
import { bestDiscount, payerOf, siblingDiscounted, type PlanRule } from './charge-plan'
import { COURSE_PERIOD_LABEL, courseAmount, courseDueDate, type LateJoinRule } from './payments-rules'

export type CoursePlanFee = {
  id: string
  name: string
  /** The price of the whole course, grosz. */
  amount: number
  /** The term (the fee's validity). */
  validFrom: CalendarDate
  validTo: CalendarDate
  dueOn: CalendarDate
  lateJoinRule: LateJoinRule
  /** The group's planned, not cancelled sessions in the term. */
  sessionsInTerm: number
}

/** A participant of the course: the join day (the membership's start) and the planned sessions from it to the end. */
export type CourseParticipant = { personId: string; joinedOn: CalendarDate; sessionsLeft: number }

/** A live (not cancelled) course charge of the fee. */
export type ExistingCourseCharge = { personId: string; payerPersonId: string | null; periodLabel: string }

export type CoursePlanInput = {
  /** The day the issue runs (the club's today); ages and payers are read on it. */
  issueDay: CalendarDate
  fee: CoursePlanFee
  participants: readonly CourseParticipant[]
  birthDates: ReadonlyMap<string, CalendarDate | null>
  primaryPayers: ReadonlyMap<string, string>
  /** The discount rules valid on the issue day; only those listing `course` apply. */
  rules: readonly PlanRule[]
  existing: readonly ExistingCourseCharge[]
}

export type PlannedCourseCharge = {
  personId: string
  payerPersonId: string | null
  payerMissing: boolean
  periodLabel: string
  description: string
  amount: number
  discountAmount: number
  discountRuleId: string | null
  dueDate: CalendarDate
  /** The session basis of the amount (sessions in the term, or those left for a late joiner). */
  courseBasis: number
}

export type CoursePlan = {
  charges: PlannedCourseCharge[]
  /** Participants who already have a live course charge of the fee. */
  skipped: number
  /** Created charges without a payer. */
  payerMissing: number
}

/** The charges one course issue creates, and its summary. A second issue of the same day plans nothing. */
export function planCourseCharges(input: CoursePlanInput): CoursePlan {
  const { fee } = input
  const charged = new Set(input.existing.map((charge) => charge.personId))
  const fresh: Array<{ personId: string; payerPersonId: string | null; amount: number; basis: number }> = []
  const seen = new Set<string>()
  let skipped = 0
  for (const participant of input.participants) {
    if (seen.has(participant.personId)) continue
    seen.add(participant.personId)
    if (charged.has(participant.personId)) {
      skipped += 1
      continue
    }
    const due = courseAmount({
      price: fee.amount,
      termStart: fee.validFrom,
      joinedOn: participant.joinedOn,
      sessionsInTerm: fee.sessionsInTerm,
      sessionsLeft: participant.sessionsLeft,
      rule: fee.lateJoinRule,
    })
    if (!due) continue
    fresh.push({
      personId: participant.personId,
      payerPersonId: payerOf(participant.personId, { ...input, referenceDate: input.issueDay }),
      amount: due.amount,
      basis: due.basis,
    })
  }

  // The fee's existing charges take part in the sibling ranking (a child added later is ranked against them).
  const candidates = [...input.existing, ...fresh].map((charge) => ({
    feeId: fee.id,
    personId: charge.personId,
    payerPersonId: charge.payerPersonId,
    period: 'course' as const,
  }))
  const siblings = siblingDiscounted(input.rules, candidates, input.birthDates)
  const dueDate = courseDueDate(fee.dueOn, input.issueDay)
  const charges = fresh.map((candidate): PlannedCourseCharge => {
    const discount = bestDiscount({ ...candidate, period: 'course' }, input.rules, siblings)
    return {
      personId: candidate.personId,
      payerPersonId: candidate.payerPersonId,
      payerMissing: candidate.payerPersonId === null,
      periodLabel: COURSE_PERIOD_LABEL,
      description: fee.name,
      amount: candidate.amount,
      discountAmount: discount?.amount ?? 0,
      discountRuleId: discount?.ruleId ?? null,
      dueDate,
      courseBasis: candidate.basis,
    }
  })
  return { charges, skipped, payerMissing: charges.filter((charge) => charge.payerMissing).length }
}
