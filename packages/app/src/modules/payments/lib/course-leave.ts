// Leaving mid-course (course fees spec REQ-CF09, DD-CF05, DD-CF06, *Domain Vocabulary* → Leaver, Leave settlement;
// #1492): the club's leave rule, the leave day of a participant, the settlement Vereino proposes and the checks of the
// treasurer's decision. Pure: the service reads the memberships, the course charges and what was paid on them; the
// commands write the decision.
import type { CalendarDate } from '@vereino/core'
import { amountDueOf } from './charge-ledger'
import type { ChargeStatus } from './payments-rules'

/**
 * The club's rule for a child leaving mid-course (`payments_settings.course_leave_rule`, Q-CF07): `none` (default —
 * every charge stays as issued) or `unused_sessions` (Vereino proposes a settlement by the sessions used).
 */
export const COURSE_LEAVE_RULES = ['none', 'unused_sessions'] as const
export type CourseLeaveRule = (typeof COURSE_LEAVE_RULES)[number]

/** `proposed` → `confirmed` or `waived` by the treasurer; `superseded` when the leave day changed or was undone. */
export const COURSE_LEAVE_STATUSES = ['proposed', 'confirmed', 'waived', 'superseded'] as const
export type CourseLeaveStatus = (typeof COURSE_LEAVE_STATUSES)[number]

/** The `period_label` of the one charge a confirmed settlement issues when less was paid than is owed. */
export const COURSE_SETTLEMENT_LABEL = 'course-settlement'

/** A settlement charge is due this many days after the confirmation (*Domain Vocabulary* → Leave settlement). */
export const COURSE_SETTLEMENT_DUE_DAYS = 14

/** The treasurer's reason for an edited refund or a waiver: at most 200 characters. */
export const MAX_COURSE_LEAVE_REASON = 200

export type LeaveMembership = { validFrom: CalendarDate; validTo: CalendarDate | null }

/**
 * The window the leave of a participant is read in: every membership of the course's group up to the term's end,
 * including those that ended before the term starts (a leave before the term, #1492). A membership that ended long
 * ago counts only when no later one is open: a person with a live course charge and no membership left is a leaver.
 */
export const COURSE_LEAVE_HISTORY_FROM: CalendarDate = '1900-01-01'

/** True when the membership overlaps the inclusive term. */
export function overlapsTerm(
  membership: LeaveMembership,
  term: { validFrom: CalendarDate; validTo: CalendarDate },
): boolean {
  return membership.validFrom <= term.validTo && (membership.validTo === null || membership.validTo >= term.validFrom)
}

/**
 * The day a participant left the course's group (*Domain Vocabulary* → Leaver): the last end of their memberships of
 * the group up to the term's end (those that ended before the term starts included) when every one of them has ended
 * before the term's end; null while one is open-ended or reaches the term end, and for no membership at all (nothing
 * tells the leave day).
 */
export function courseLeaveDay(
  memberships: readonly LeaveMembership[],
  term: { validTo: CalendarDate },
): CalendarDate | null {
  if (memberships.length === 0) return null
  const ends = memberships.map((membership) => membership.validTo)
  if (ends.includes(null)) return null
  const last = (ends as CalendarDate[]).sort().at(-1) as CalendarDate
  return last < term.validTo ? last : null
}

/**
 * The join day of a participant in the course: the earliest start of their memberships overlapping the term; for a
 * leave before the term (no membership overlaps it) the start of the membership that ended last; null without any.
 */
export function courseJoinDay(
  memberships: readonly LeaveMembership[],
  term: { validFrom: CalendarDate; validTo: CalendarDate },
): CalendarDate | null {
  const inTerm = memberships.filter((membership) => overlapsTerm(membership, term))
  if (inTerm.length > 0) return inTerm.map((membership) => membership.validFrom).sort()[0]
  const ended = memberships
    .filter((membership) => membership.validTo !== null)
    .sort((a, b) => (a.validTo as CalendarDate).localeCompare(b.validTo as CalendarDate))
    .at(-1)
  return ended ? ended.validFrom : null
}

/**
 * Whether a leave gets a proposal: under the rule `unused_sessions` always; under `none` only a leave before the term
 * starts (its unpaid course charges are cancelled whatever the rule).
 */
export function courseLeaveApplies(rule: CourseLeaveRule, leftOn: CalendarDate, termStart: CalendarDate): boolean {
  return rule === 'unused_sessions' || leftOn < termStart
}

/** A live course charge of the leaver (the settlement's own charge is never part of a proposal). */
export type LeaveCharge = {
  id: string
  periodLabel: string
  amount: number
  discountAmount: number
  status: ChargeStatus
  /** Grosz paid on it (reversing entries included). */
  paid: number
  courseBasis: number | null
}

export type CourseLeaveProposal = {
  usedSessions: number
  basisSessions: number
  /** Grosz, net of discounts. */
  chargedAmount: number
  paidAmount: number
  owedAmount: number
  refundAmount: number
  /** What the settlement charge `course-settlement` asks for; 0 when what was paid covers what is owed. */
  settlementAmount: number
  /** The open course charges with nothing paid: cancelled by the confirmation. */
  cancelChargeIds: string[]
}

/** `numerator / denominator` rounded half up to a whole grosz (non-negative integers, no floating point). */
function roundedShare(amount: number, used: number, basis: number): number {
  return Math.floor((2 * amount * used + basis) / (2 * basis))
}

/**
 * The settlement Vereino proposes (*Domain Vocabulary* → Leave settlement): `used` is the planned sessions from the
 * join day (or the term start) to the leave day, never above the basis — the sessions the charges stand for
 * (`course_basis`; for a late joiner the sessions left when they joined). `owed = round(charged × used / basis)`, never
 * above `charged`; a course without a basis owes what was charged. A leave before the term starts owes nothing under
 * `unused_sessions` and, under `none`, keeps what was paid. When `paid ≥ owed` the open charges are cancelled and the
 * rest is refunded; otherwise they are cancelled and one settlement charge asks for `owed − paid`. A partly paid charge
 * cannot be cancelled: it stays, and the confirmed settlement stands for what remains on it. Null when the leaver has
 * no live course charge or nothing would change.
 */
export function courseLeaveProposal(input: {
  charges: readonly LeaveCharge[]
  usedSessions: number
  beforeTerm: boolean
  rule: CourseLeaveRule
}): CourseLeaveProposal | null {
  const charges = input.charges.filter(
    (charge) => charge.status !== 'cancelled' && charge.periodLabel !== COURSE_SETTLEMENT_LABEL,
  )
  if (charges.length === 0) return null
  const basis = Math.max(0, ...charges.map((charge) => charge.courseBasis ?? 0))
  const charged = charges.reduce((sum, charge) => sum + amountDueOf(charge), 0)
  const paid = charges.reduce((sum, charge) => sum + charge.paid, 0)
  const used = input.beforeTerm ? 0 : Math.min(Math.max(0, input.usedSessions), basis)
  let owed: number
  if (input.beforeTerm) owed = input.rule === 'none' ? Math.min(paid, charged) : 0
  else owed = basis > 0 ? Math.min(charged, roundedShare(charged, used, basis)) : charged
  const cancelChargeIds = charges
    .filter((charge) => charge.status === 'open' && charge.paid === 0)
    .map((charge) => charge.id)
  const refund = Math.max(0, paid - owed)
  const settlement = Math.max(0, owed - paid)
  if (cancelChargeIds.length === 0 && refund === 0 && settlement === 0) return null
  return {
    usedSessions: used,
    basisSessions: basis,
    chargedAmount: charged,
    paidAmount: paid,
    owedAmount: owed,
    refundAmount: refund,
    settlementAmount: settlement,
    cancelChargeIds,
  }
}

/** True when a recomputed proposal differs from the stored one in anything the confirmation acts on. */
export function courseLeaveChanged(
  stored: Pick<CourseLeaveProposal, 'chargedAmount' | 'paidAmount' | 'owedAmount' | 'cancelChargeIds'>,
  current: CourseLeaveProposal | null,
): boolean {
  if (!current) return true
  if (
    stored.chargedAmount !== current.chargedAmount ||
    stored.paidAmount !== current.paidAmount ||
    stored.owedAmount !== current.owedAmount
  ) {
    return true
  }
  const before = [...stored.cancelChargeIds].sort().join(',')
  const after = [...current.cancelChargeIds].sort().join(',')
  return before !== after
}

export type CourseLeaveDecisionRefusal =
  'course_leave_stale' | 'course_leave_refund_exceeds_paid' | 'course_leave_reason_required'

/**
 * Why the treasurer's confirmation is refused, or null: a proposal that is no longer `proposed` or was read in another
 * version is stale (409); an edited refund needs a reason and may not exceed what can be refunded — what was paid, or
 * nothing while a settlement charge is due (422).
 */
export function courseLeaveConfirmRefusal(input: {
  status: CourseLeaveStatus
  sameVersion: boolean
  proposedRefund: number
  refundAmount: number
  paidAmount: number
  settlementAmount: number
  reason: string | null
}): CourseLeaveDecisionRefusal | null {
  if (input.status !== 'proposed' || !input.sameVersion) return 'course_leave_stale'
  if (input.refundAmount > courseLeaveRefundable(input)) return 'course_leave_refund_exceeds_paid'
  if (input.refundAmount !== input.proposedRefund && !input.reason) return 'course_leave_reason_required'
  return null
}

/** What a confirmation may refund: what was paid, or nothing while the settlement asks for more. */
export function courseLeaveRefundable(input: { paidAmount: number; settlementAmount: number }): number {
  return input.settlementAmount > 0 ? 0 : input.paidAmount
}

/**
 * The refund still to pay out of a confirmed settlement: its refund less what was refunded on the leaver's course
 * charges since the decision (reversing entries and online refunds are negative payments), never below zero.
 */
export function courseLeaveRefundOutstanding(refundAmount: number, refundedSinceDecision: number): number {
  return Math.max(0, refundAmount - refundedSinceDecision)
}
