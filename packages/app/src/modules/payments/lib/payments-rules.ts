// Pure rules of the `payments` module, phase 4 step 2 (payments spec *Domain Vocabulary* → Fee schedule, Sibling
// discount, Charge; REQ-011, REQ-018; issue #108): the fee periods, the discount kinds and their conditions, the
// "Coaches and payments" setting, the charge statuses and the billing period `YYYY-MM`. Time is a parameter
// (engineering standards S3.5); nothing here reads the database.
import { addCalendarDays, calendarDaysBetween, periodsOverlap, type CalendarDate } from '@vereino/core'

/**
 * `monthly` (one charge per month), `one_off` (one charge in all, e.g. a camp), `per_occurrence` (per session) or
 * `course` (a term of N sessions paid upfront; course fees spec DD-CF01, #1489).
 */
export const FEE_PERIODS = ['monthly', 'one_off', 'per_occurrence', 'course'] as const
export type FeePeriod = (typeof FEE_PERIODS)[number]

/** `sibling` (R12: the family's second and further children) or `custom` (named persons, e.g. a social relief). */
export const DISCOUNT_KINDS = ['sibling', 'custom'] as const
export type DiscountKind = (typeof DISCOUNT_KINDS)[number]

/** Which child of a payer pays the full rate under a sibling rule (R12 default: the oldest). */
export const FULL_RATE_CHILDREN = ['oldest', 'youngest'] as const
export type FullRateChild = (typeof FULL_RATE_CHILDREN)[number]

/** The "Coaches and payments" setting (R07, DD-32): fees and cash / fees view-only / orders only. */
export const COACH_FEE_ACCESS = ['collect', 'view', 'none'] as const
export type CoachFeeAccess = (typeof COACH_FEE_ACCESS)[number]

export const CHARGE_STATUSES = ['open', 'partially_paid', 'paid', 'cancelled', 'forfeited'] as const
export type ChargeStatus = (typeof CHARGE_STATUSES)[number]

/**
 * Where a charge comes from. `event_entry` is the entry fee of an open event (open tournaments spec DD-OE09, Q-OE06;
 * #1113): written by `payments.chargeService` for `open_events`, payable to the club, with a typed-in payer only.
 */
export const CHARGE_SOURCE_TYPES = ['fee', 'rental', 'order', 'manual', 'event_entry'] as const
export type ChargeSourceType = (typeof CHARGE_SOURCE_TYPES)[number]

/** The `period_label` of a one-off fee's charge: one charge per person in all, whatever month generates it. */
export const ONE_OFF_PERIOD_LABEL = 'one_off'

/** The payment day of a fee: 1–28, so it exists in every month. */
export const MIN_DUE_DAY = 1
export const MAX_DUE_DAY = 28

/** A fee amount in grosz: more than zero, at most PLN 100 000. */
export const MAX_AMOUNT = 10_000_000

/** How far a generated period may lie from the club's current month (B-21 validation: no earlier than 12 back). */
export const GENERATION_MONTHS_BACK = 12
export const GENERATION_MONTHS_AHEAD = 12

/** The conditions of a discount rule (stored in `payments_discount_rules.conditions`). */
export type DiscountConditions = {
  /** The fee periods the rule covers (R12 default for a sibling rule: monthly fees only). */
  feePeriods: FeePeriod[]
  /** Sibling rules: which child pays the full rate. */
  fullRate?: FullRateChild
  /** Custom rules: the persons (debtors) the rule applies to. */
  personIds?: string[]
}

export const DEFAULT_SIBLING_CONDITIONS: DiscountConditions = { feePeriods: ['monthly'], fullRate: 'oldest' }

/** True unless exactly one of the group and the activity is set (422 `fee_target_invalid`). */
export function feeTargetInvalid(target: { groupId?: string | null; activityId?: string | null }): boolean {
  return Boolean(target.groupId) === Boolean(target.activityId)
}

/**
 * Why a discount's value is refused (422 `discount_value_invalid`), or null: exactly one of a percent (1–100) and an
 * amount (grosz, more than zero) — and a sibling rule is always a percent (R12).
 */
export function discountValueInvalid(rule: {
  kind: DiscountKind
  percent?: number | null
  amount?: number | null
}): boolean {
  const hasPercent = rule.percent !== null && rule.percent !== undefined
  const hasAmount = rule.amount !== null && rule.amount !== undefined
  if (hasPercent === hasAmount) return true
  if (rule.kind === 'sibling' && !hasPercent) return true
  if (hasPercent)
    return !Number.isInteger(rule.percent) || (rule.percent as number) < 1 || (rule.percent as number) > 100
  return !Number.isInteger(rule.amount) || (rule.amount as number) < 1 || (rule.amount as number) > MAX_AMOUNT
}

/**
 * The stored conditions of a rule of `kind`, with the defaults filled in; a custom rule without persons is refused
 * (422 `discount_conditions_invalid`, returned as null).
 */
export function normalizeConditions(kind: DiscountKind, input: Partial<DiscountConditions> | null | undefined) {
  const feePeriods = FEE_PERIODS.filter((period) =>
    (input?.feePeriods ?? DEFAULT_SIBLING_CONDITIONS.feePeriods).includes(period),
  )
  if (feePeriods.length === 0) return null
  if (kind === 'sibling') return { feePeriods, fullRate: input?.fullRate ?? 'oldest' } satisfies DiscountConditions
  const personIds = [...new Set(input?.personIds ?? [])]
  if (personIds.length === 0) return null
  return { feePeriods, personIds } satisfies DiscountConditions
}

/** The discount a rule grants on an amount: the percent rounded to the grosz, or the fixed amount capped at it. */
export function discountOn(amount: number, rule: { percent: number | null; amount: number | null }): number {
  if (rule.percent !== null) return Math.round((amount * rule.percent) / 100)
  return Math.min(amount, rule.amount ?? 0)
}

// --- Billing periods ---

const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/

/** True for a billing period `YYYY-MM`. */
export function isBillingPeriod(value: unknown): value is string {
  return typeof value === 'string' && PERIOD_PATTERN.test(value)
}

function monthIndex(period: string): number {
  return Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1
}

function periodOfIndex(index: number): string {
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
}

/** The billing period a calendar date falls in. */
export function periodOfDate(date: CalendarDate): string {
  return date.slice(0, 7)
}

/** The period `offset` months after `period` (negative: before). */
export function shiftPeriod(period: string, offset: number): string {
  return periodOfIndex(monthIndex(period) + offset)
}

/** The first and last day of a billing period (both inclusive). */
export function periodWindow(period: string): { from: CalendarDate; to: CalendarDate } {
  const year = Number(period.slice(0, 4))
  const month = Number(period.slice(5, 7))
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { from: `${period}-01`, to: `${period}-${String(lastDay).padStart(2, '0')}` }
}

/** True when `period` lies from 12 months before to 12 months after the club's current month. */
export function periodInGenerationRange(period: string, today: CalendarDate): boolean {
  const offset = monthIndex(period) - monthIndex(periodOfDate(today))
  return offset >= -GENERATION_MONTHS_BACK && offset <= GENERATION_MONTHS_AHEAD
}

/**
 * The day memberships, guardianships and ages are read on when a period is generated: today inside the current month,
 * the first day of a future month and the last day of a past one.
 */
export function referenceDate(period: string, today: CalendarDate): CalendarDate {
  const window = periodWindow(period)
  if (today < window.from) return window.from
  if (today > window.to) return window.to
  return today
}

/** The due date of a fee's charge in a period: its payment day in that month. */
export function dueDateIn(period: string, dueDay: number): CalendarDate {
  return `${period}-${String(dueDay).padStart(2, '0')}`
}

/** True when a validity (`validFrom`–`validTo`, null = open) overlaps the billing period. */
export function activeInPeriod(validity: { validFrom: CalendarDate; validTo: CalendarDate | null }, period: string) {
  const window = periodWindow(period)
  return periodsOverlap(validity, { validFrom: window.from, validTo: window.to })
}

/** The `period_label` of a fee's charge: the period for monthly and per-session fees, `one_off` otherwise. */
export function periodLabelOf(feePeriod: FeePeriod, period: string): string {
  return feePeriod === 'one_off' ? ONE_OFF_PERIOD_LABEL : period
}

// --- Course fees (course fees spec DD-CF01–DD-CF04, DD-CF08, *Domain Vocabulary*; #1489) ---

/** The `period_label` of a course fee's single charge (one charge per person and course). */
export const COURSE_PERIOD_LABEL = 'course'

/** How a participant who joins after the term start is charged: pro rata by the sessions left (default) or in full. */
export const LATE_JOIN_RULES = ['pro_rata_sessions', 'full'] as const
export type LateJoinRule = (typeof LATE_JOIN_RULES)[number]

/** The number of sessions of a course: 1–200. */
export const MIN_COURSE_SESSIONS = 1
export const MAX_COURSE_SESSIONS = 200

/** A course charge issued after the fee's due date is due this many days after its issue day (Q-CF03). */
export const LATE_COURSE_DUE_DAYS = 7

/**
 * True for the `period_label` of a course charge: `course`, an instalment `course-{i}` or the settlement
 * `course-settlement` (the labels of phases 3 and 4).
 */
export function isCoursePeriodLabel(label: string | null | undefined): boolean {
  return typeof label === 'string' && /^course(-(\d+|settlement))?$/.test(label)
}

/** A course of instalments has 2–12 of them (course fees spec REQ-CF08, Q-CF06; #1491). */
export const MIN_COURSE_INSTALMENTS = 2
export const MAX_COURSE_INSTALMENTS = 12

/** One instalment of a course fee: its due date and its amount in grosz (`payments_fees.instalments`; #1491). */
export type CourseInstalment = { dueOn: CalendarDate; amount: number }

/** The `period_label` of instalment `index` (1-based) of a course: `course-{index}`. */
export function courseInstalmentLabel(index: number): string {
  return `${COURSE_PERIOD_LABEL}-${String(index)}`
}

/** The instalment (1-based) a course `period_label` names: 2 for `course-2`; null for `course` and any other label. */
export function courseInstalmentOf(label: string | null | undefined): number | null {
  const match = typeof label === 'string' ? /^course-(\d+)$/.exec(label) : null
  return match ? Number(match[1]) : null
}

/** The rule a course's instalments break (422 `course_instalments_invalid` with this `problem`). */
export type CourseInstalmentsProblem = 'count' | 'amount' | 'sum' | 'order' | 'afterTerm'

/**
 * Why a course's instalments are refused, or null (REQ-CF08, *Domain Vocabulary* → Instalment): 2–12 of them, each an
 * integer amount above 0, adding up to the price, with due dates strictly increasing and none after the term end.
 */
export function courseInstalmentsProblem(
  instalments: readonly CourseInstalment[],
  price: number,
  termEnd: CalendarDate,
): CourseInstalmentsProblem | null {
  if (instalments.length < MIN_COURSE_INSTALMENTS || instalments.length > MAX_COURSE_INSTALMENTS) return 'count'
  if (instalments.some((part) => !Number.isInteger(part.amount) || part.amount <= 0)) return 'amount'
  if (instalments.reduce((sum, part) => sum + part.amount, 0) !== price) return 'sum'
  if (instalments.some((part, index) => index > 0 && part.dueOn <= instalments[index - 1].dueOn)) return 'order'
  if (instalments[instalments.length - 1].dueOn > termEnd) return 'afterTerm'
  return null
}

/**
 * `total` split in the proportions of `weights` (*Domain Vocabulary* → Late joiner with instalments): each part is
 * `floor(total × weight / Σ weights)` and the last takes the remainder, so the parts always add up to `total`.
 */
export function spreadAmount(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0)
  const parts = weights.map((weight) => Math.floor((total * weight) / sum))
  parts[parts.length - 1] += total - parts.reduce((acc, part) => acc + part, 0)
  return parts
}

/**
 * A discount of `discount` grosz split over charges of `parts` grosz (Σ parts ≥ discount): each part gets its share
 * rounded down, and the grosze left over go to the parts from the last backwards, never above a part's own amount —
 * so no instalment is discounted below zero and the discounts add up to the course's one discount.
 */
export function spreadDiscount(discount: number, parts: readonly number[]): number[] {
  const total = parts.reduce((acc, part) => acc + part, 0)
  const shares = parts.map((part) => Math.floor((discount * part) / Math.max(total, 1)))
  let left = discount - shares.reduce((acc, share) => acc + share, 0)
  for (let index = parts.length - 1; index >= 0 && left > 0; index -= 1) {
    const extra = Math.min(left, parts[index] - shares[index])
    shares[index] += extra
    left -= extra
  }
  return shares
}

/** The course fields of a fee as the command checks them against the merged record. */
export type CourseFeeFields = {
  period: FeePeriod
  groupId: string | null
  activityId: string | null
  validFrom: CalendarDate
  validTo: CalendarDate | null
  sessionCount: number | null
  dueOn: CalendarDate | null
  lateJoinRule: LateJoinRule | null
  /** The instalments (#1491); with them the fee has no single due date. Absent or null: one payment. */
  instalments?: readonly CourseInstalment[] | null
}

/**
 * The field a course fee is refused on (422 `course_fee_invalid`), or null: a course bills a group (never an
 * activity), needs a term end (`validTo`), 1–200 sessions, a due date on or before the term end (unless it is paid in
 * instalments, which carry their own dates) and a late-join rule. A fee of another period is never refused here.
 */
export function courseFeeProblem(fee: CourseFeeFields): keyof CourseFeeFields | null {
  if (fee.period !== 'course') return null
  if (fee.activityId || !fee.groupId) return 'groupId'
  if (!fee.validTo) return 'validTo'
  if (
    fee.sessionCount === null ||
    !Number.isInteger(fee.sessionCount) ||
    fee.sessionCount < MIN_COURSE_SESSIONS ||
    fee.sessionCount > MAX_COURSE_SESSIONS
  ) {
    return 'sessionCount'
  }
  if (!fee.instalments && (!fee.dueOn || fee.dueOn > fee.validTo)) return 'dueOn'
  if (!fee.lateJoinRule) return 'lateJoinRule'
  return null
}

/** The default due date of a course's single payment: the day before the term starts (Q-CF03). */
export function defaultCourseDueOn(termStart: CalendarDate): CalendarDate {
  return addCalendarDays(termStart, -1)
}

/** The stored `due_day` of a course fee (never read by the course path): the day of its due date, clamped to 1–28. */
export function courseDueDay(dueOn: CalendarDate): number {
  return Math.min(MAX_DUE_DAY, Math.max(MIN_DUE_DAY, Number(dueOn.slice(8, 10))))
}

/** The due date of a course charge issued on `issueDay`: the fee's date, or 7 days after the issue once it passed. */
export function courseDueDate(dueOn: CalendarDate, issueDay: CalendarDate): CalendarDate {
  return issueDay <= dueOn ? dueOn : addCalendarDays(issueDay, LATE_COURSE_DUE_DAYS)
}

/**
 * The course amount of a participant who joined on `joinedOn` (DD-CF04): the price for a participant on the roster at
 * the term start; for a late joiner the price, under the rule `full`, or `price × sessionsLeft / sessionsInTerm`
 * rounded half up to the grosz and never above the price. A late joiner with no session left owes nothing (null). The
 * basis is the session count the amount stands for: the sessions in the term, or those left for a late joiner (read
 * by the leave settlement of phase 4).
 */
export function courseAmount(input: {
  price: number
  termStart: CalendarDate
  joinedOn: CalendarDate
  sessionsInTerm: number
  sessionsLeft: number
  rule: LateJoinRule
}): { amount: number; basis: number } | null {
  if (input.joinedOn <= input.termStart) return { amount: input.price, basis: input.sessionsInTerm }
  if (input.sessionsLeft <= 0) return null
  if (input.rule === 'full' || input.sessionsLeft >= input.sessionsInTerm) {
    return { amount: input.price, basis: input.sessionsLeft }
  }
  return { amount: Math.round((input.price * input.sessionsLeft) / input.sessionsInTerm), basis: input.sessionsLeft }
}

/**
 * The sessions a per-session fee charges in a period: the sessions that are not cancelled of its activity, or of every
 * activity of its group.
 */
export function countSessions(
  sessions: readonly { activityId: string; groupId: string; status: string }[],
  target: { groupId?: string | null; activityId?: string | null },
): number {
  return sessions.filter(
    (session) =>
      session.status !== 'cancelled' &&
      (target.activityId ? session.activityId === target.activityId : session.groupId === target.groupId),
  ).length
}

// --- Scheduled generation and overdue reminders (payments parity spec DD-C08, DD-C09; REQ-C13; #301) ---

/** The club's generation day: 1–28, so it exists in every month (B-20 "Automatic charges and reminders"). */
export const MIN_GENERATION_DAY = 1
export const MAX_GENERATION_DAY = 28

/** Days between two overdue reminders of one charge, and how many it gets at most (DD-C09, Q-C06). */
export const REMINDER_INTERVAL_DAYS = 7
export const MAX_REMINDERS = 4

/**
 * The first month the daily job generates: the month after the one in which migration B was applied, in the club's
 * calendar (owner's amendment of Q-C07, DD-C08) — the deploy month is never caught up mid-month.
 */
export function firstAutomaticPeriod(migrationAppliedOn: CalendarDate): string {
  return shiftPeriod(periodOfDate(migrationAppliedOn), 1)
}

export type GenerationSkipReason =
  'switched_off' | 'boundary_unknown' | 'before_first_month' | 'before_day' | 'generated'

export type GenerationDecision =
  { due: true; period: string } | { due: false; period: string; reason: GenerationSkipReason }

/**
 * Whether the daily job generates the current month today (DD-C08): the switch is on, migration B's day is known, the
 * month is not earlier than the first automatic month, today is on or after the generation day and the month has no
 * generation yet — an undone one counts, so an undone month is never regenerated automatically.
 */
export function generationDue(input: {
  today: CalendarDate
  autoGenerate: boolean
  generationDay: number
  migrationAppliedOn: CalendarDate | null
  monthGenerated: boolean
}): GenerationDecision {
  const period = periodOfDate(input.today)
  const skip = (reason: GenerationSkipReason): GenerationDecision => ({ due: false, period, reason })
  if (!input.autoGenerate) return skip('switched_off')
  if (!input.migrationAppliedOn) return skip('boundary_unknown')
  if (period < firstAutomaticPeriod(input.migrationAppliedOn)) return skip('before_first_month')
  if (Number(input.today.slice(8, 10)) < input.generationDay) return skip('before_day')
  if (input.monthGenerated) return skip('generated')
  return { due: true, period }
}

/**
 * Whether the daily job records the generation it planned (#666): a plan that creates no charge and skips none — a new
 * club without fee schedules or rosters yet — is not recorded, so the month stays ungenerated and a later daily run
 * generates it once fees exist. The manual generation records every plan.
 */
export function automaticGenerationRecorded(plan: { created: number; skipped: number }): boolean {
  return plan.created > 0 || plan.skipped > 0
}

/**
 * Whether a charge's payer is reminded of it today (DD-C09): past its due date in the club's calendar, fewer than four
 * reminders so far, and either none yet (the day after the due date at the earliest) or seven days since the last one.
 * The status, payer and source checks belong to the query.
 */
export function reminderDue(
  charge: { dueDate: CalendarDate; reminderCount: number; lastRemindedOn: CalendarDate | null },
  today: CalendarDate,
): boolean {
  if (charge.reminderCount >= MAX_REMINDERS || today <= charge.dueDate) return false
  if (charge.reminderCount === 0 || !charge.lastRemindedOn) return true
  return calendarDaysBetween(charge.lastRemindedOn, today) >= REMINDER_INTERVAL_DAYS
}

/** A charge as the overdue reminder job reads it: its ledger state, its payer and its reminder marker. */
export type ReminderCandidate = {
  id: string
  sourceType: ChargeSourceType
  status: ChargeStatus
  payerPersonId: string | null
  dueDate: CalendarDate
  remaining: number
  reminderCount: number
  lastRemindedOn: CalendarDate | null
}

/** One payer's reminder today: the charges the message lists, and those of them whose marker moves on. */
export type ReminderBatch = {
  /** Every overdue charge of the payer still below the cap, by due date, then id. */
  listed: ReminderCandidate[]
  /** The listed charges due a reminder today (`reminderDue`), in the same order; never empty. */
  reminded: ReminderCandidate[]
}

/**
 * The reminders the job sends today, one per payer (DD-C09): a payer is reminded when at least one of their charges is
 * due a reminder (`reminderDue`), and the message lists every overdue charge of theirs that is still below the cap.
 * Only the charges due a reminder count it (#404): each charge keeps its own 7-day cadence and its own four
 * reminders, however many other charges the message also lists. Rental charges (paid to the facility owner) and
 * charges without a payer are never reminded; a charge is overdue while `open` or `partially_paid` with something
 * remaining after its due date. Payers in id order, charges by due date, then id.
 */
export function reminderBatches(
  charges: readonly ReminderCandidate[],
  today: CalendarDate,
): Map<string, ReminderBatch> {
  const byPayer = new Map<string, ReminderCandidate[]>()
  for (const charge of charges) {
    const overdue =
      charge.sourceType !== 'rental' &&
      (charge.status === 'open' || charge.status === 'partially_paid') &&
      charge.remaining > 0 &&
      charge.reminderCount < MAX_REMINDERS &&
      today > charge.dueDate
    if (!overdue || !charge.payerPersonId) continue
    byPayer.set(charge.payerPersonId, [...(byPayer.get(charge.payerPersonId) ?? []), charge])
  }
  const batches = new Map<string, ReminderBatch>()
  for (const payer of [...byPayer.keys()].sort()) {
    const listed = [...(byPayer.get(payer) as ReminderCandidate[])].sort(
      (a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id),
    )
    const reminded = listed.filter((charge) => reminderDue(charge, today))
    if (reminded.length === 0) continue
    batches.set(payer, { listed, reminded })
  }
  return batches
}

/**
 * Whether a run of a 15-minute sweep (`payments.checkouts.reconcile`, `payments.order_campaigns.close_due`) changed
 * nothing: every count it reports is zero. Such a run writes no audit entry (#405), so a quiet club is not flooded
 * with ~192 empty entries a day; a run that changed or failed anything is still audited.
 */
export function sweepChangedNothing(counts: Record<string, number>): boolean {
  return Object.values(counts).every((count) => count === 0)
}
