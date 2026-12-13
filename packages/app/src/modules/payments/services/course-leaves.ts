// Leaving mid-course (course fees spec REQ-CF09, DD-CF05, DD-CF06, *Events, Jobs, Notifications* → the
// `groups.membership.updated|deleted` subscriber and the daily re-check; #1492): the leave settlement of one
// participant of one course fee is reconciled with the group's memberships — a leave inside the term (or before it)
// gets a `proposed` settlement under the club's rule, a changed leave day supersedes the old proposal and proposes
// again, a restored membership supersedes it, and a pending proposal follows the charges (a payment recorded since).
// A decided settlement (confirmed or waived) stands; the treasurer's undo brings it back to `proposed`. Each
// reconciliation runs in its own transaction; the partial unique index keeps one proposal per fee and person, so a
// racing subscriber and daily pass write it once. The treasurers are told about a new proposal after the commit.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import type { CalendarDate } from '@vereino/core'
import { Charge, CourseLeave, Fee, PaymentsSettings } from '../data/entities'
import { chargeIdsOfConfirmedLeaves } from '../data/queries'
import { emitPaymentsEvent } from '../events'
import { COURSE_LEAVE_PROPOSED_TEMPLATE, type CourseLeaveProposedParams } from '../emails/templates'
import { handoverConfirmerIds } from '../lib/cash-handovers'
import {
  COURSE_LEAVE_HISTORY_FROM,
  courseJoinDay,
  courseLeaveApplies,
  courseLeaveChanged,
  courseLeaveDay,
  courseLeaveProposal,
  courseLeaveRefundOutstanding,
  type CourseLeaveProposal,
  type CourseLeaveRule,
  type LeaveCharge,
} from '../lib/course-leave'
import type { CourseOverviewLeave } from '../lib/course-overview'
import {
  clubClock,
  findPersons,
  handoverConfirmerRoles,
  membershipsOf,
  plannedSessionCount,
  type PaymentsScope,
} from './directory'
import { paidTotals } from './ledger'

const logger = createLogger('payments').child({ component: 'course-leaves' })

const FOUNDATION_DISPATCH = 'foundationDispatch'

/** A `date` column as `YYYY-MM-DD` (the driver may hand back a Date at midnight UTC). */
function calendarDayOf(value: unknown): CalendarDate {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

/** The club's leave rule (`none` until the settings row says otherwise). */
export async function courseLeaveRuleOf(em: EntityManager, scope: PaymentsScope): Promise<CourseLeaveRule> {
  const row = await em.findOne(PaymentsSettings, { ...scope, deletedAt: null }, { fields: ['id', 'courseLeaveRule'] })
  return row?.courseLeaveRule ?? 'none'
}

/** The person's live course charges of the fee (the settlement's own charge included), with what was paid on each. */
export async function leaveChargesOf(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  feeId: string,
  personId: string,
): Promise<LeaveCharge[]> {
  const charges = await em.find(
    Charge,
    {
      ...scope,
      sourceType: 'fee',
      sourceId: feeId,
      personId,
      periodLabel: { $like: 'course%' },
      status: { $ne: 'cancelled' },
      deletedAt: null,
    },
    { orderBy: { periodLabel: 'asc', id: 'asc' } },
  )
  const paid = await paidTotals(
    container,
    scope,
    charges.map((charge) => charge.id),
    em,
  )
  return charges.map((charge) => ({
    id: charge.id,
    periodLabel: charge.periodLabel as string,
    amount: charge.amount,
    discountAmount: charge.discountAmount,
    status: charge.status,
    paid: paid.get(charge.id) ?? 0,
    courseBasis: charge.courseBasis ?? null,
  }))
}

/** The leave of a participant in a course: the leave day and the membership that ended on it, or null. */
async function leaveOf(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  fee: Fee,
  personId: string,
): Promise<{ leftOn: CalendarDate; membershipId: string; joinedOn: CalendarDate } | null> {
  const term = { validFrom: fee.validFrom, validTo: fee.validTo as string }
  // A membership that ended before the term starts counts too: that is a leave before the term (#1492).
  const own = (
    await membershipsOf(container, scope, [personId], { from: COURSE_LEAVE_HISTORY_FROM, to: term.validTo }, em)
  ).filter((membership) => membership.groupId === fee.groupId && membership.role === 'participant')
  const leftOn = courseLeaveDay(own, term)
  if (!leftOn) return null
  const ended = own.find((membership) => membership.validTo === leftOn) as (typeof own)[number]
  const joinedOn = courseJoinDay(own, term) as CalendarDate
  return { leftOn, membershipId: ended.id, joinedOn }
}

/** The proposal for a leave on `leftOn` under `rule`, from the charges as they are now; null when nothing changes. */
export async function proposalFor(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  fee: Fee,
  leave: { personId: string; leftOn: CalendarDate; joinedOn: CalendarDate },
  rule: CourseLeaveRule,
): Promise<CourseLeaveProposal | null> {
  const charges = await leaveChargesOf(container, em, scope, fee.id, leave.personId)
  const beforeTerm = leave.leftOn < fee.validFrom
  const from = leave.joinedOn > fee.validFrom ? leave.joinedOn : fee.validFrom
  const usedSessions =
    beforeTerm || !fee.groupId
      ? 0
      : await plannedSessionCount(container, scope, { groupId: fee.groupId, from, to: leave.leftOn }, em)
  return courseLeaveProposal({ charges, usedSessions, beforeTerm, rule })
}

/** Writes the proposal's values on the row (a new proposal or a refreshed one). */
function applyProposal(row: CourseLeave, proposal: CourseLeaveProposal): void {
  row.usedSessions = proposal.usedSessions
  row.basisSessions = proposal.basisSessions
  row.chargedAmount = proposal.chargedAmount
  row.paidAmount = proposal.paidAmount
  row.owedAmount = proposal.owedAmount
  row.refundAmount = proposal.refundAmount
  row.cancelChargeIds = [...proposal.cancelChargeIds]
}

export type LeaveReconciliation = 'proposed' | 'refreshed' | 'superseded' | 'unchanged'

/**
 * Reconciles one participant's settlement in one course fee with the memberships and charges as they are, in `em`'s
 * transaction. Returns what changed and, for a new proposal, the row (the caller notifies after the commit).
 */
export async function reconcileCourseLeave(
  container: AwilixContainer,
  em: EntityManager,
  scope: PaymentsScope,
  fee: Fee,
  personId: string,
  rule: CourseLeaveRule,
): Promise<{ outcome: LeaveReconciliation; created: CourseLeave | null }> {
  const rows = await em.find(
    CourseLeave,
    { ...scope, feeId: fee.id, personId, deletedAt: null },
    { orderBy: { createdAt: 'desc' } },
  )
  // A decided settlement stands: the treasurer's undo brings it back to a proposal.
  if (rows.some((row) => row.status === 'confirmed' || row.status === 'waived')) {
    return { outcome: 'unchanged', created: null }
  }
  const pending = rows.find((row) => row.status === 'proposed') ?? null
  const now = new Date()
  const supersede = async (): Promise<void> => {
    if (!pending) return
    pending.status = 'superseded'
    pending.updatedAt = now
    await em.flush()
  }
  const leave = fee.validTo ? await leaveOf(container, em, scope, fee, personId) : null
  if (!leave) {
    await supersede()
    return { outcome: pending ? 'superseded' : 'unchanged', created: null }
  }
  if (pending && calendarDayOf(pending.leftOn) === leave.leftOn) {
    // The same leave: the proposal follows the charges (a payment recorded or a charge cancelled since).
    const current = await proposalFor(container, em, scope, fee, { personId, ...leave }, rule)
    if (!current) {
      await supersede()
      return { outcome: 'superseded', created: null }
    }
    if (!courseLeaveChanged(pending, current)) {
      return { outcome: 'unchanged', created: null }
    }
    applyProposal(pending, current)
    pending.updatedAt = now
    await em.flush()
    return { outcome: 'refreshed', created: null }
  }
  // A new leave day (or none proposed yet). The rule decides a new proposal only: a pending one under an older rule
  // is replaced only when the leave day changed (the rule applies to leaves after its change).
  if (!courseLeaveApplies(rule, leave.leftOn, fee.validFrom)) {
    await supersede()
    return { outcome: pending ? 'superseded' : 'unchanged', created: null }
  }
  const proposal = await proposalFor(container, em, scope, fee, { personId, ...leave }, rule)
  await supersede()
  if (!proposal) return { outcome: pending ? 'superseded' : 'unchanged', created: null }
  const row = em.create(CourseLeave, {
    id: randomUUID(),
    ...scope,
    feeId: fee.id,
    personId,
    membershipId: leave.membershipId,
    leftOn: leave.leftOn,
    usedSessions: proposal.usedSessions,
    basisSessions: proposal.basisSessions,
    chargedAmount: proposal.chargedAmount,
    paidAmount: proposal.paidAmount,
    owedAmount: proposal.owedAmount,
    refundAmount: proposal.refundAmount,
    cancelChargeIds: [...proposal.cancelChargeIds],
    status: 'proposed',
    createdAt: now,
    updatedAt: now,
  })
  em.persist(row)
  await em.flush()
  return { outcome: 'proposed', created: row }
}

/** The course fees of a group the person has a live course charge of, whose term has an end. */
async function courseFeesOfParticipant(
  em: EntityManager,
  scope: PaymentsScope,
  filter: { groupId?: string; personId: string },
): Promise<Fee[]> {
  const charges = await em.find(
    Charge,
    {
      ...scope,
      sourceType: 'fee',
      personId: filter.personId,
      periodLabel: { $like: 'course%' },
      status: { $ne: 'cancelled' },
      deletedAt: null,
    },
    { fields: ['id', 'sourceId'] },
  )
  const feeIds = [...new Set(charges.flatMap((charge) => (charge.sourceId ? [charge.sourceId] : [])))]
  if (feeIds.length === 0) return []
  return em.find(Fee, {
    ...scope,
    id: { $in: feeIds },
    period: 'course',
    validTo: { $ne: null },
    ...(filter.groupId ? { groupId: filter.groupId } : {}),
  })
}

type ReconcileSummary = { proposed: number; refreshed: number; superseded: number; failed: number }

/** Reconciles each (fee, person) in its own transaction; notifies the treasurers of each new proposal. */
async function reconcileEach(
  container: AwilixContainer,
  scope: PaymentsScope,
  pairs: ReadonlyArray<{ feeId: string; personId: string }>,
): Promise<ReconcileSummary> {
  const summary: ReconcileSummary = { proposed: 0, refreshed: 0, superseded: 0, failed: 0 }
  for (const pair of pairs) {
    try {
      const em = container.resolve<EntityManager>('em').fork()
      const result = await em.transactional(async (tx) => {
        const fee = await tx.findOne(Fee, { ...scope, id: pair.feeId, period: 'course' })
        if (!fee) return { outcome: 'unchanged' as const, created: null, fee: null }
        const rule = await courseLeaveRuleOf(tx, scope)
        return { ...(await reconcileCourseLeave(container, tx, scope, fee, pair.personId, rule)), fee }
      })
      if (result.outcome === 'proposed') summary.proposed += 1
      if (result.outcome === 'refreshed') summary.refreshed += 1
      if (result.outcome === 'superseded') summary.superseded += 1
      if (result.created && result.fee) {
        const created = result.created
        await emitPaymentsEvent(
          'payments.course_leave.proposed',
          { id: created.id, feeId: created.feeId, personId: created.personId, ...scope },
          { persistent: true, ...scope },
        )
        await notifyCourseLeaveProposed(container, scope, result.fee, created)
      }
    } catch (error: unknown) {
      summary.failed += 1
      logger.warn('A course leave could not be reconciled', { ...scope, feeId: pair.feeId, err: error })
    }
  }
  return summary
}

/**
 * The subscriber's part (`groups.membership.updated|deleted`): the person's course fees of the group are reconciled.
 * Idempotent; a failure is logged and the daily pass looks again.
 */
export async function reconcileLeavesOfMembership(
  container: AwilixContainer,
  scope: PaymentsScope,
  membership: { groupId: string; personId: string },
): Promise<ReconcileSummary> {
  const fees = await courseFeesOfParticipant(container.resolve<EntityManager>('em').fork(), scope, membership)
  return reconcileEach(
    container,
    scope,
    fees.map((fee) => ({ feeId: fee.id, personId: membership.personId })),
  )
}

/**
 * The daily re-check (inside the daily `payments:generate-charges` job): every participant with a live course charge
 * of a course fee whose term ended at most a week ago, so a missed membership event is caught the next morning.
 */
export async function reconcileDueLeaves(
  container: AwilixContainer,
  scope: PaymentsScope,
  today: CalendarDate,
): Promise<ReconcileSummary> {
  const em = container.resolve<EntityManager>('em').fork()
  const weekAgo = new Date(`${today}T00:00:00Z`)
  weekAgo.setUTCDate(weekAgo.getUTCDate() - 7)
  const fees = await em.find(
    Fee,
    { ...scope, period: 'course', deletedAt: null, validTo: { $gte: weekAgo.toISOString().slice(0, 10) } },
    { fields: ['id'] },
  )
  if (fees.length === 0) return { proposed: 0, refreshed: 0, superseded: 0, failed: 0 }
  const charges = await em.find(
    Charge,
    {
      ...scope,
      sourceType: 'fee',
      sourceId: { $in: fees.map((fee) => fee.id) },
      periodLabel: { $like: 'course%' },
      status: { $ne: 'cancelled' },
      deletedAt: null,
    },
    { fields: ['id', 'sourceId', 'personId'] },
  )
  const pairs = new Map<string, { feeId: string; personId: string }>()
  for (const charge of charges) {
    if (!charge.sourceId || !charge.personId) continue
    pairs.set(`${charge.sourceId}:${charge.personId}`, { feeId: charge.sourceId, personId: charge.personId })
  }
  return reconcileEach(container, scope, [...pairs.values()])
}

/** The treasurers and club administrators of the day are told a settlement waits for them. */
export async function notifyCourseLeaveProposed(
  container: AwilixContainer,
  scope: PaymentsScope,
  fee: Fee,
  leave: CourseLeave,
): Promise<number> {
  try {
    const { today } = await clubClock(container, scope)
    const roles = await handoverConfirmerRoles(container, scope, today)
    const personIds = handoverConfirmerIds({ ...roles, collectorPersonId: leave.personId })
    if (personIds.length === 0) return 0
    const context = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
    const audience = await resolveMembers(
      personIds.map((personId) => ({ personId, reason: 'direct' as const })),
      context,
    )
    const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
    if (recipients.length === 0) return 0
    const person = (await findPersons(container, scope, [leave.personId])).get(leave.personId)
    const params: CourseLeaveProposedParams = {
      leaveId: leave.id,
      feeId: fee.id,
      courseName: fee.name,
      participantName: person ? `${person.firstName} ${person.lastName}` : null,
      refundAmount: leave.refundAmount,
      settlementAmount: Math.max(0, leave.owedAmount - leave.paidAmount),
    }
    const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
    const em = container.resolve<EntityManager>('em').fork()
    const enqueued = await em.transactional((tx) =>
      dispatch.enqueue(
        tx,
        {
          template: COURSE_LEAVE_PROPOSED_TEMPLATE,
          params,
          recipients,
          source: { module: 'payments', type: 'payments:course_leave', id: leave.id },
          idempotencyKey: `payments:course-leave:${leave.id}:proposed`,
          actor: { userId: null, actingRole: 'system' },
        },
        { ...context, em: tx },
      ),
    )
    if (!enqueued.created) return 0
    await dispatch.publish(enqueued.dispatchId, scope)
    return recipients.length
  } catch (error: unknown) {
    logger.warn('The course leave notice to the treasurers failed', { ...scope, leaveId: leave.id, err: error })
    return 0
  }
}

/**
 * The settlement of each participant of a course fee who has one (the latest that is not superseded), by person id,
 * for the course overview: the values, the refund still to pay out of a confirmed one, and the lock token.
 */
export async function overviewLeavesOf(
  container: AwilixContainer,
  scope: PaymentsScope,
  feeId: string,
): Promise<Map<string, CourseOverviewLeave>> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await em.find(
    CourseLeave,
    { ...scope, feeId, status: { $ne: 'superseded' }, deletedAt: null },
    { orderBy: { createdAt: 'asc' } },
  )
  const refunded = await refundedSinceDecision(em, scope, rows)
  const result = new Map<string, CourseOverviewLeave>()
  for (const row of rows) {
    result.set(row.personId, {
      id: row.id,
      status: row.status as CourseOverviewLeave['status'],
      leftOn: calendarDayOf(row.leftOn),
      usedSessions: row.usedSessions,
      basisSessions: row.basisSessions,
      chargedAmount: row.chargedAmount,
      paidAmount: row.paidAmount,
      owedAmount: row.owedAmount,
      refundAmount: row.refundAmount,
      settlementAmount: Math.max(0, row.owedAmount - row.paidAmount),
      cancelCount: row.cancelChargeIds.length,
      refundOutstanding:
        row.status === 'confirmed' ? courseLeaveRefundOutstanding(row.refundAmount, refunded.get(row.id) ?? 0) : 0,
      // Read without decryption: the overview shows whether there is a reason, the dialog its own text.
      decisionReason: null,
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    })
  }
  return result
}

/**
 * What was refunded on each confirmed settlement's course charges since its decision: the negative payments (reversing
 * entries and online refunds) of the leaver's course charges of the fee recorded after `decided_at`, by leave id.
 */
export async function refundedSinceDecision(
  em: EntityManager,
  scope: PaymentsScope,
  leaves: readonly CourseLeave[],
): Promise<Map<string, number>> {
  const confirmed = leaves.filter((row) => row.status === 'confirmed' && row.decidedAt)
  const result = new Map<string, number>()
  for (const leave of confirmed) {
    const chargeIds = await chargeIdsOfConfirmedLeaves(em, scope, [leave.id])
    if (chargeIds.length === 0) continue
    const rows = await em.execute<{ refunded: string | null }[]>(
      `select coalesce(-sum(p.amount), 0) as refunded
         from payments_payments p
        where p.tenant_id = ? and p.organization_id = ? and p.deleted_at is null and p.amount < 0
          and p.charge_id = any(?::uuid[]) and p.created_at >= ?`,
      [scope.tenantId, scope.organizationId, `{${chargeIds.join(',')}}`, leave.decidedAt],
    )
    result.set(leave.id, Number(rows[0]?.refunded ?? 0))
  }
  return result
}
