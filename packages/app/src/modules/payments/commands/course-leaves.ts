// The treasurer's decision on a leave settlement (course fees spec REQ-CF09, DD-CF05, *API, Command, and Error
// Contracts* → `payments.course_leaves.confirm|waive`; Q-CF08, Q-CF11 approved on #1456; #1492):
//
// - confirm: the proposal as read (its `updatedAt`; another version or a decided one answers 409
//   `course_leave_stale`) is checked against the charges as they are — a charge paid or cancelled since makes it
//   stale too, and the proposal is recomputed for the reload. Then the open course charges with nothing paid are
//   cancelled (reason `course_leave_settled`), a `course-settlement` charge of `owed − paid` is issued when less was
//   paid than is owed (due 14 days later), and the refund (edited with a reason, never above what can be refunded —
//   422 `course_leave_refund_exceeds_paid`) is recorded "to refund". No money moves: the treasurer pays the refund
//   through the existing paths (a Stripe refund, a transfer or cash reversal recorded by hand).
// - waive: the settlement is not applied; every charge stays as issued.
//
// Both are undoable while nothing was refunded on the leaver's course charges since the decision and the settlement
// charge is untouched (409 `course_leave_not_undoable`): the undo restores the cancelled charges, cancels the
// settlement charge and brings the proposal back.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { addCalendarDays } from '@vereino/core'
import { z } from 'zod'
import { authorizeScoped, type AuthorizeScopedSpec, type TargetLock } from '@/modules/foundation'
import { paymentsErrors } from '../api/errors'
import { Charge, CourseLeave, Fee } from '../data/entities'
import { courseLeaveConfirmSchema, courseLeaveWaiveSchema } from '../data/validators'
import {
  COURSE_SETTLEMENT_DUE_DAYS,
  COURSE_SETTLEMENT_LABEL,
  courseLeaveChanged,
  courseLeaveConfirmRefusal,
  courseLeaveProposal,
  courseLeaveRefundable,
  type CourseLeaveProposal,
  type CourseLeaveStatus,
} from '../lib/course-leave'
import {
  courseLeaveRuleOf,
  leaveChargesOf,
  reconcileCourseLeave,
  refundedSinceDecision,
} from '../services/course-leaves'
import { clubClock } from '../services/directory'
import { paidTotals } from '../services/ledger'
import {
  PAYMENTS_WRITE_KINDS,
  clubTarget,
  emitAfterCommit,
  emitAfterReplayCommit,
  inWriteTransaction,
  paymentsLog,
  trustedTenantId,
  type PaymentsCommandResult,
} from './shared'

export const COURSE_LEAVE_RESOURCE_KIND = 'payments.course_leave'

/** The reason stored on a course charge a confirmed settlement cancelled, and on a settlement charge its undo cancelled. */
export const COURSE_LEAVE_SETTLED_REASON = 'course_leave_settled'
export const COURSE_LEAVE_UNDONE_REASON = 'course_leave_undone'

export type CourseLeaveSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  feeId: string
  personId: string
  status: CourseLeaveStatus
  refundAmount: number
  settlementChargeId: string | null
  cancelChargeIds: string[]
}

export type CourseLeaveCommandResult = PaymentsCommandResult<CourseLeave, CourseLeaveSnapshot> & {
  cancelledChargeIds: string[]
  settlementChargeId: string | null
}

function snapshotOf(row: CourseLeave): CourseLeaveSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    feeId: row.feeId,
    personId: row.personId,
    status: row.status,
    refundAmount: row.refundAmount,
    settlementChargeId: row.settlementChargeId ?? null,
    cancelChargeIds: [...row.cancelChargeIds],
  }
}

function scopeOf(row: CourseLeave): { tenantId: string; organizationId: string } {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

/** The row-locked settlement of the trusted tenant; the scope check narrows it to the club (another club's id: 404). */
function leaveSpec<TSchema extends z.ZodType<{ id: string }>>(
  input: TSchema,
  ctx: CommandRuntimeContext,
): AuthorizeScopedSpec<TSchema, CourseLeave> {
  return {
    input,
    resourceKind: COURSE_LEAVE_RESOURCE_KIND,
    allowedKinds: PAYMENTS_WRITE_KINDS,
    // The proposal's version travels in the body and a mismatch answers `course_leave_stale`, not the platform 409.
    lock: 'none',
    loadTarget: (parsed, em: EntityManager, lock: TargetLock) => {
      const tenantId = trustedTenantId(ctx)
      if (!tenantId) return Promise.resolve(null)
      return em.findOne(CourseLeave, { id: parsed.id, tenantId, deletedAt: null }, lock)
    },
    resolveTarget: (_parsed, entity) => clubTarget(entity as CourseLeave),
  }
}

async function authorizeLeaveReplay(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<CourseLeave> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] course leave replay needs the replay transaction and the id')
  const { entity } = await authorizeScoped(leaveSpec(z.object({ id: z.uuid() }), ctx), { id }, ctx, em, {
    mode: 'replay',
  })
  return entity as CourseLeave
}

/** A `date` column as `YYYY-MM-DD` (the driver may hand back a Date at midnight UTC). */
function calendarDayOf(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : (value as string).slice(0, 10)
}

/** True when the version the client read is the row's. */
function sameVersion(row: CourseLeave, updatedAt: string): boolean {
  const read = new Date(updatedAt)
  return !Number.isNaN(read.getTime()) && read.getTime() === row.updatedAt.getTime()
}

/** The proposal recomputed from the charges as they are, with the sessions and the leave day stored on the row. */
async function currentProposal(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  leave: CourseLeave,
  fee: Fee,
): Promise<CourseLeaveProposal | null> {
  const scope = scopeOf(leave)
  const charges = await leaveChargesOf(ctx.container, em, scope, fee.id, leave.personId)
  return courseLeaveProposal({
    charges,
    usedSessions: leave.usedSessions,
    beforeTerm: calendarDayOf(leave.leftOn) < fee.validFrom,
    rule: await courseLeaveRuleOf(em, scope),
  })
}

/** Recomputes a stale proposal in its own transaction (the reload shows the new values), then answers 409. */
async function refreshAndRefuse(ctx: CommandRuntimeContext, leaveId: string): Promise<never> {
  const tenantId = trustedTenantId(ctx)
  if (tenantId) {
    const em = ctx.container.resolve<EntityManager>('em').fork()
    await em.transactional(async (tx) => {
      const leave = await tx.findOne(CourseLeave, { id: leaveId, tenantId, deletedAt: null })
      if (!leave || leave.status !== 'proposed') return
      const scope = scopeOf(leave)
      const fee = await tx.findOne(Fee, { ...scope, id: leave.feeId })
      if (!fee) return
      await reconcileCourseLeave(ctx.container, tx, scope, fee, leave.personId, await courseLeaveRuleOf(tx, scope))
    })
  }
  return paymentsErrors.throw('course_leave_stale')
}

type ConfirmOutcome = { stale: true; leaveId: string } | ({ stale: false } & CourseLeaveCommandResult)

const confirmCourseLeaveCommand: CommandHandler<Record<string, unknown>, CourseLeaveCommandResult> = {
  id: 'payments.course_leaves.confirm',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const outcome = await inWriteTransaction(
      ctx,
      'payments.course_leaves.confirm',
      async (em): Promise<ConfirmOutcome> => {
        const authorized = await authorizeScoped(leaveSpec(courseLeaveConfirmSchema, ctx), rawInput, ctx, em)
        const leave = authorized.entity as CourseLeave
        const { parsed } = authorized
        const scope = scopeOf(leave)
        const before = snapshotOf(leave)
        if (leave.status !== 'proposed' || !sameVersion(leave, parsed.updatedAt)) {
          await paymentsErrors.throw('course_leave_stale')
        }
        const fee = await em.findOne(Fee, { ...scope, id: leave.feeId })
        // The leaver's course charges are row-locked first: a payment recorded meanwhile waits, then makes it stale.
        if (fee) {
          await em.find(
            Charge,
            { ...scope, sourceType: 'fee', sourceId: fee.id, personId: leave.personId, deletedAt: null },
            { lockMode: LockMode.PESSIMISTIC_WRITE },
          )
        }
        const current = fee ? await currentProposal(ctx, em, leave, fee) : null
        if (!fee || !current || courseLeaveChanged(leave, current)) return { stale: true, leaveId: leave.id }
        const settlementAmount = current.settlementAmount
        const refundAmount = parsed.refundAmount ?? current.refundAmount
        const reason = parsed.reason ?? null
        const refusal = courseLeaveConfirmRefusal({
          status: leave.status,
          sameVersion: true,
          proposedRefund: current.refundAmount,
          refundAmount,
          paidAmount: current.paidAmount,
          settlementAmount,
          reason,
        })
        if (refusal === 'course_leave_refund_exceeds_paid') {
          await paymentsErrors.throw(refusal, { refundable: courseLeaveRefundable({ ...current }) })
        } else if (refusal) {
          await paymentsErrors.throw(refusal)
        }

        const now = new Date()
        const cancelled = await em.find(Charge, {
          ...scope,
          id: { $in: current.cancelChargeIds },
          status: 'open',
          deletedAt: null,
        })
        for (const charge of cancelled) {
          charge.status = 'cancelled'
          charge.cancelledAt = now
          charge.cancelReason = COURSE_LEAVE_SETTLED_REASON
          charge.updatedAt = now
        }
        let settlementChargeId: string | null = null
        if (settlementAmount > 0) {
          const { today } = await clubClock(ctx.container, scope, now, em)
          const payerOf = await em.findOne(
            Charge,
            {
              ...scope,
              sourceType: 'fee',
              sourceId: fee.id,
              personId: leave.personId,
              periodLabel: { $like: 'course%' },
              deletedAt: null,
            },
            { orderBy: { createdAt: 'asc' }, fields: ['id', 'payerPersonId', 'payerMissing'] },
          )
          settlementChargeId = randomUUID()
          em.persist(
            em.create(Charge, {
              id: settlementChargeId,
              ...scope,
              sourceType: 'fee',
              sourceId: fee.id,
              personId: leave.personId,
              payerPersonId: payerOf?.payerPersonId ?? null,
              payerMissing: !payerOf?.payerPersonId,
              periodLabel: COURSE_SETTLEMENT_LABEL,
              description: fee.name,
              amount: settlementAmount,
              discountAmount: 0,
              dueDate: addCalendarDays(today, COURSE_SETTLEMENT_DUE_DAYS),
              createdAt: now,
              updatedAt: now,
            }),
          )
        }
        leave.status = 'confirmed'
        leave.refundAmount = refundAmount
        leave.decisionReason = reason
        leave.decidedAt = now
        leave.decidedByUserId = ctx.auth?.sub ?? null
        leave.settlementChargeId = settlementChargeId
        leave.updatedAt = now
        await em.flush()
        return {
          stale: false,
          entity: leave,
          actingRole: authorized.actingRole,
          before,
          cancelledChargeIds: cancelled.map((charge) => charge.id),
          settlementChargeId,
        }
      },
    )
    if (outcome.stale) return refreshAndRefuse(ctx, outcome.leaveId)
    const result: CourseLeaveCommandResult = {
      entity: outcome.entity,
      actingRole: outcome.actingRole,
      before: outcome.before,
      cancelledChargeIds: outcome.cancelledChargeIds,
      settlementChargeId: outcome.settlementChargeId,
    }
    await emitDecisionEvents(result, 'payments.course_leave.confirmed')
    return result
  },
  buildLog: ({ result }) =>
    paymentsLog({
      result,
      resourceKind: COURSE_LEAVE_RESOURCE_KIND,
      labelKey: 'payments.audit.courseLeaves.confirm',
      fallback: 'Confirm a course leave settlement',
      after: snapshotOf(result.entity),
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeLeaveReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const leave = await authorizeLeaveReplay(ctx, logEntry.resourceId)
    const before = logEntry.snapshotBefore as CourseLeaveSnapshot | null | undefined
    await undoDecision(ctx, leave, before, 'confirmed')
  },
}

const waiveCourseLeaveCommand: CommandHandler<Record<string, unknown>, CourseLeaveCommandResult> = {
  id: 'payments.course_leaves.waive',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'payments.course_leaves.waive', async (em) => {
      const authorized = await authorizeScoped(leaveSpec(courseLeaveWaiveSchema, ctx), rawInput, ctx, em)
      const leave = authorized.entity as CourseLeave
      const before = snapshotOf(leave)
      if (leave.status !== 'proposed' || !sameVersion(leave, authorized.parsed.updatedAt)) {
        await paymentsErrors.throw('course_leave_stale')
      }
      const now = new Date()
      leave.status = 'waived'
      leave.decisionReason = authorized.parsed.reason ?? null
      leave.decidedAt = now
      leave.decidedByUserId = ctx.auth?.sub ?? null
      leave.updatedAt = now
      await em.flush()
      return {
        entity: leave,
        actingRole: authorized.actingRole,
        before,
        cancelledChargeIds: [] as string[],
        settlementChargeId: null,
      }
    })
    await emitDecisionEvents(result, 'payments.course_leave.waived')
    return result
  },
  buildLog: ({ result }) =>
    paymentsLog({
      result,
      resourceKind: COURSE_LEAVE_RESOURCE_KIND,
      labelKey: 'payments.audit.courseLeaves.waive',
      fallback: 'Waive a course leave settlement',
      after: snapshotOf(result.entity),
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeLeaveReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const leave = await authorizeLeaveReplay(ctx, logEntry.resourceId)
    const before = logEntry.snapshotBefore as CourseLeaveSnapshot | null | undefined
    await undoDecision(ctx, leave, before, 'waived')
  },
}

async function emitDecisionEvents(
  result: CourseLeaveCommandResult,
  eventId: 'payments.course_leave.confirmed' | 'payments.course_leave.waived',
): Promise<void> {
  const leave = result.entity
  const scope = scopeOf(leave)
  await emitAfterCommit(eventId, scope, { id: leave.id, feeId: leave.feeId, personId: leave.personId })
  if (result.cancelledChargeIds.length > 0) {
    await emitAfterCommit('payments.charge.cancelled', scope, { id: leave.id, chargeIds: result.cancelledChargeIds })
  }
  if (result.settlementChargeId) {
    await emitAfterCommit('payments.charge.created', scope, { id: leave.id, chargeIds: [result.settlementChargeId] })
  }
}

/**
 * Brings a decided settlement back to `proposed` in the replay transaction: refused (409 `course_leave_not_undoable`)
 * once anything was refunded on the leaver's course charges since the decision or the settlement charge was paid or
 * cancelled; otherwise the charges the confirmation cancelled are open again and the settlement charge is cancelled.
 */
async function undoDecision(
  ctx: CommandRuntimeContext,
  leave: CourseLeave,
  before: CourseLeaveSnapshot | null | undefined,
  decided: 'confirmed' | 'waived',
): Promise<void> {
  const em = ctx.transactionalEm as EntityManager
  if (!before?.id || leave.status !== decided) await paymentsErrors.throw('course_leave_not_undoable')
  const scope = scopeOf(leave)
  const restored: string[] = []
  let settlementCancelled: string | null = null
  if (decided === 'confirmed') {
    const refunded = (await refundedSinceDecision(em, scope, [leave])).get(leave.id) ?? 0
    const settlement = leave.settlementChargeId
      ? await em.findOne(Charge, { ...scope, id: leave.settlementChargeId, deletedAt: null })
      : null
    const settlementPaid = settlement
      ? ((await paidTotals(ctx.container, scope, [settlement.id], em)).get(settlement.id) ?? 0)
      : 0
    if (refunded > 0 || settlementPaid !== 0 || (settlement && settlement.status !== 'open')) {
      await paymentsErrors.throw('course_leave_not_undoable')
    }
    const now = new Date()
    if (settlement) {
      settlement.status = 'cancelled'
      settlement.cancelledAt = now
      settlement.cancelReason = COURSE_LEAVE_UNDONE_REASON
      settlement.updatedAt = now
      settlementCancelled = settlement.id
    }
    const cancelled = await em.find(Charge, {
      ...scope,
      id: { $in: [...leave.cancelChargeIds] },
      status: 'cancelled',
      cancelReason: COURSE_LEAVE_SETTLED_REASON,
      deletedAt: null,
    })
    for (const charge of cancelled) {
      charge.status = 'open'
      charge.cancelledAt = null
      charge.cancelReason = null
      charge.updatedAt = now
      restored.push(charge.id)
    }
  }
  leave.status = 'proposed'
  leave.refundAmount = (before as CourseLeaveSnapshot).refundAmount
  leave.decisionReason = null
  leave.decidedAt = null
  leave.decidedByUserId = null
  leave.settlementChargeId = null
  leave.updatedAt = new Date()
  await em.flush()
  if (settlementCancelled) {
    emitAfterReplayCommit(ctx, 'payments.charge.cancelled', scope, { id: leave.id, chargeIds: [settlementCancelled] })
  }
  if (restored.length > 0) {
    emitAfterReplayCommit(ctx, 'payments.charge.created', scope, { id: leave.id, chargeIds: restored })
  }
}

registerCommand(confirmCourseLeaveCommand)
registerCommand(waiveCourseLeaveCommand)
