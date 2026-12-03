// `payments.chargeService` (payments parity spec REQ-C01, DD-C01, Contract 1; facilities spec DD-19; #291): the charge
// of a rental, written in the rental's own transaction. `facilities` resolves the token with `hasRegistration` and
// declares the contract in its own `facilities/services/charges.ts`; the type is declared again here, structurally
// equal, so neither module imports the other. The service writes only through the caller's `em`, takes the tenant
// and organization from the caller's command context (never from the input), emits nothing itself and returns
// `afterCommit`, which the caller runs once its transaction has committed.
//
// The entry fee of an open event (open tournaments spec DD-OE09, Q-OE06 approved by the owner on #1080; #1113) uses the
// same contract with `{ sourceType: 'event_entry', payee: 'club' }`, declared again in `open_events/services/fees.ts`.
// `recordSourcePayment` records the whole remaining amount of such a charge as paid in cash or by transfer: the charge
// has no payer person, so "Accept cash" (`payments.cash.record`) cannot take it, and the organiser who records it holds
// no `payments` feature — `open_events` vouches for the caller (BR-OE5). A cash payment gets the club's next receipt
// number and is held by the recording person until their next cash handover (D-042).
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { trustedScopeOf } from '@/modules/foundation'
import { paymentsErrors } from '../api/errors'
import { emitAfterCommit } from '../commands/shared'
import { Charge, Payment } from '../data/entities'
import { lastReceiptNumber, lockReceiptNumbering } from '../data/queries'
import { cashRefusal, nextReceiptNumber, receiptPrefix, receiptSequence } from '../lib/cash'
import {
  amountDueOf,
  paidTotal,
  remainingOf,
  settledStatus,
  sourceAmountValid,
  sourceCancelDecision,
  sourceChargeStatus,
  sourcePayerOf,
} from '../lib/charge-ledger'
import type { ChargeStatus } from '../lib/payments-rules'
import type { PaymentsScope } from './directory'

export const PAYMENTS_CHARGE_SERVICE = 'payments.chargeService' as const

/** The sources a module may charge through this service, each with its payee. */
export type ChargeSource = 'rental' | 'event_entry'

type SourcePayee =
  | { sourceType: 'rental'; payee: 'owner_institution'; payeeInstitutionId: string | null }
  /** An open event's entry fee (DD-OE09): paid to the club itself, so no payee institution. */
  | { sourceType: 'event_entry'; payee: 'club'; payeeInstitutionId: null }

export type SourceChargeInput = SourcePayee & {
  sourceId: string
  payerInstitutionId?: string | null
  payerPersonId?: string | null
  /** The typed-in name of an unregistered renter (DD-C01): the payer when neither id is given. */
  payerDisplayName?: string | null
  /** Grosz. */
  amount: number
  /** `YYYY-MM-DD` in the club's calendar. */
  dueDate: string
  description: string
}

export type SourceChargeOutcome = 'cancelled' | 'forfeited'

/**
 * What a moved source changes on its charge (#221 L2): the due date from the new payment deadline, the description
 * naming the new slot, and the amount and payee re-quoted for a new place. The payer never changes.
 */
export type SourceChargeReschedule = {
  sourceType: ChargeSource
  sourceId: string
  payeeInstitutionId: string | null
  /** Grosz. */
  amount: number
  /** `YYYY-MM-DD` in the club's calendar. */
  dueDate: string
  description: string
}

export type SourcePaymentInput = {
  sourceType: 'event_entry'
  sourceId: string
  method: 'cash' | 'transfer'
  /** `YYYY-MM-DD` in the club's calendar: the day the money arrived. */
  paidOn: string
  /** The club's today (`YYYY-MM-DD`), read by the caller before its transaction opened (#549). */
  today: string
  recordedByUserId: string | null
  /** The person who took the cash in hand, or null; the cash joins their next handover (D-042). */
  recordedByPersonId: string | null
}

export type SourcePaymentResult = {
  chargeId: string
  paymentId: string
  /** Grosz: the remaining amount the payment covered. */
  amount: number
  chargeStatus: ChargeStatus
  /** `KP/YYYY/MM/NNN` of a cash payment; null for a transfer. */
  receiptNumber: string | null
  afterCommit: () => Promise<void>
}

export type PaymentsChargeService = {
  createForSource(
    em: EntityManager,
    input: SourceChargeInput,
    ctx: CommandRuntimeContext,
  ): Promise<{ chargeId: string; afterCommit: () => Promise<void> }>
  cancelForSource(
    em: EntityManager,
    input: { sourceType: ChargeSource; sourceId: string; outcome: SourceChargeOutcome },
    ctx: CommandRuntimeContext,
  ): Promise<{ warning?: 'charge_paid'; afterCommit?: () => Promise<void> }>
  /**
   * Rewrites the live charge of a moved source in the caller's transaction (#221 L2): only while no payment was ever
   * recorded on it; a charge holding a payment is left as it is and answers the warning `charge_paid`. Nothing happens
   * when the source has no live charge.
   */
  rescheduleForSource(
    em: EntityManager,
    input: SourceChargeReschedule,
    ctx: CommandRuntimeContext,
  ): Promise<{ warning?: 'charge_paid' }>
  /**
   * Records the whole remaining amount of a source's live charge as paid in cash or by transfer on `paidOn`, in the
   * caller's transaction (DD-OE09; #1113). Only for a charge without a payer person (`event_entry`): refuses 409
   * `charge_not_payable` without a live charge, 409 `charge_already_paid` when nothing remains, 422
   * `payment_date_in_future` after the club's `today`. A cash payment takes the club's next receipt number and is held
   * by `recordedByPersonId` until their next cash handover (D-042); with no person it is with the club at once.
   */
  recordSourcePayment(
    em: EntityManager,
    input: SourcePaymentInput,
    ctx: CommandRuntimeContext,
  ): Promise<SourcePaymentResult>
  /**
   * The stored status of each of the given charges of the caller's organization; unknown or foreign ids are absent.
   * Read with `em` when given — the caller's write transaction, so no second pooled connection (#836).
   */
  statusOf(
    chargeIds: readonly string[],
    ctx: CommandRuntimeContext,
    em?: EntityManager,
  ): Promise<Map<string, ChargeStatus>>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/

const noEffect = async (): Promise<void> => {}

/** The caller's trusted tenant and organization; a call without one fails closed. */
function scopeOf(ctx: CommandRuntimeContext): PaymentsScope {
  // A staff command carries a session; the rental lifecycle worker runs as a job (`jobCommandContext`).
  const scope = trustedScopeOf(ctx) ?? trustedScopeOf(ctx, { job: true })
  if (!scope) throw new Error('[internal] payments.chargeService needs a command context with a trusted scope')
  return scope
}

/** The live (not cancelled) charge of a source, row-locked in the caller's transaction when `lock` is set. */
function liveSourceCharge(
  em: EntityManager,
  scope: PaymentsScope,
  source: { sourceType: ChargeSource; sourceId: string },
  lock: boolean,
): Promise<Charge | null> {
  return em.findOne(
    Charge,
    {
      ...scope,
      sourceType: source.sourceType,
      sourceId: source.sourceId,
      status: { $ne: 'cancelled' as const },
      deletedAt: null,
    },
    lock ? { lockMode: LockMode.PESSIMISTIC_WRITE } : {},
  )
}

export function createChargeService(): PaymentsChargeService {
  return {
    async createForSource(em, input, ctx) {
      const scope = scopeOf(ctx)
      // Idempotent per source: a second create returns the live charge and writes nothing.
      const existing = await liveSourceCharge(em, scope, input, false)
      if (existing) return { chargeId: existing.id, afterCommit: noEffect }
      const payer = sourcePayerOf(input)
      if (!payer) return paymentsErrors.throw('charge_payer_required')
      if (!sourceAmountValid(input.amount) || !CALENDAR_DATE.test(input.dueDate)) {
        await paymentsErrors.throw('charge_amount_invalid')
      }
      const now = new Date()
      const charge = em.create(Charge, {
        id: randomUUID(),
        ...scope,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        personId: null,
        ...payer,
        payerMissing: false,
        payee: input.payee,
        payeeInstitutionId: input.payeeInstitutionId,
        description: input.description,
        amount: input.amount,
        dueDate: input.dueDate,
        status: sourceChargeStatus(input.amount),
        createdAt: now,
        updatedAt: now,
      })
      em.persist(charge)
      await em.flush()
      return {
        chargeId: charge.id,
        afterCommit: () =>
          emitAfterCommit('payments.charge.created', scope, { chargeIds: [charge.id], sourceType: input.sourceType }),
      }
    },

    async cancelForSource(em, input, ctx) {
      const scope = scopeOf(ctx)
      const charge = await liveSourceCharge(em, scope, input, true)
      if (!charge) return {}
      const payments = await em.count(Payment, { ...scope, chargeId: charge.id, deletedAt: null })
      const decision = sourceCancelDecision({ status: charge.status, hasPayments: payments > 0 })
      if (decision === 'charge_paid') return { warning: 'charge_paid' }
      if (decision === 'none') return {}
      const now = new Date()
      charge.status = input.outcome
      charge.cancelledAt = now
      charge.updatedAt = now
      await em.flush()
      return {
        afterCommit: () =>
          emitAfterCommit('payments.charge.cancelled', scope, {
            id: charge.id,
            chargeIds: [charge.id],
            sourceType: input.sourceType,
            outcome: input.outcome,
          }),
      }
    },

    async rescheduleForSource(em, input, ctx) {
      const scope = scopeOf(ctx)
      if (!sourceAmountValid(input.amount) || !CALENDAR_DATE.test(input.dueDate)) {
        await paymentsErrors.throw('charge_amount_invalid')
      }
      const charge = await liveSourceCharge(em, scope, input, true)
      if (!charge) return {}
      const payments = await em.count(Payment, { ...scope, chargeId: charge.id, deletedAt: null })
      // The same rule as a cancellation: a charge that ever held money keeps its terms, so a move never reprices or
      // re-dates money already paid.
      const decision = sourceCancelDecision({ status: charge.status, hasPayments: payments > 0 })
      if (decision === 'charge_paid') return { warning: 'charge_paid' }
      if (decision === 'none') return {}
      charge.dueDate = input.dueDate
      charge.description = input.description
      charge.amount = input.amount
      charge.payeeInstitutionId = input.payeeInstitutionId
      charge.status = sourceChargeStatus(input.amount)
      charge.updatedAt = new Date()
      await em.flush()
      return {}
    },

    async recordSourcePayment(em, input, ctx) {
      const scope = scopeOf(ctx)
      if (!CALENDAR_DATE.test(input.paidOn) || !CALENDAR_DATE.test(input.today)) {
        await paymentsErrors.throw('charge_amount_invalid')
      }
      const charge = await liveSourceCharge(em, scope, input, true)
      // Only a charge without a payer person: one with a payer is paid through "Accept cash" and the payer's views.
      if (!charge || charge.payerPersonId) return paymentsErrors.throw('charge_not_payable')
      // An online overpayment "to refund" (#110, Q-049) is not a payment of the charge, as in `ledgerOf`.
      const ledger = await em.find(Payment, { ...scope, chargeId: charge.id, isOverpayment: false, deletedAt: null })
      const amountDue = amountDueOf(charge)
      const paid = paidTotal(ledger)
      const remaining = remainingOf(amountDue, paid)
      const refusal = cashRefusal({
        charges: [{ status: charge.status, remaining }],
        amount: remaining,
        paidOn: input.paidOn,
        today: input.today,
      })
      if (refusal) return paymentsErrors.throw(refusal)
      let receiptNumber: string | null = null
      if (input.method === 'cash') {
        await lockReceiptNumbering(em, scope.organizationId)
        const last = await lastReceiptNumber(em, scope, receiptPrefix(input.paidOn))
        receiptNumber = nextReceiptNumber(input.paidOn, (last && receiptSequence(last)) || 0)
      }
      const now = new Date()
      const payment = em.create(Payment, {
        id: randomUUID(),
        ...scope,
        chargeId: charge.id,
        amount: remaining,
        method: input.method,
        paidOn: input.paidOn,
        reference: null,
        recordedByPersonId: input.recordedByPersonId,
        recordedByUserId: input.recordedByUserId,
        // D-042: the recorder holds the cash until a handover; a transfer is on the club's account already.
        collectedByPersonId: input.method === 'cash' ? input.recordedByPersonId : null,
        receiptNumber,
        createdAt: now,
        updatedAt: now,
      })
      em.persist(payment)
      charge.status = settledStatus(charge.status, amountDue, paid + remaining)
      charge.updatedAt = now
      await em.flush()
      return {
        chargeId: charge.id,
        paymentId: payment.id,
        amount: remaining,
        chargeStatus: charge.status,
        receiptNumber,
        afterCommit: () =>
          emitAfterCommit('payments.payment.recorded', scope, {
            id: payment.id,
            chargeId: charge.id,
            method: input.method,
            ...(receiptNumber ? { receiptNumber } : {}),
          }),
      }
    },

    async statusOf(chargeIds, ctx, txEm) {
      const scope = scopeOf(ctx)
      const ids = [...new Set(chargeIds)].filter((id) => UUID.test(id))
      if (ids.length === 0) return new Map()
      const em = txEm ? txEm.fork({ keepTransactionContext: true }) : ctx.container.resolve<EntityManager>('em').fork()
      const rows = await em.find(Charge, { id: { $in: ids }, ...scope, deletedAt: null }, { fields: ['id', 'status'] })
      return new Map(rows.map((row) => [row.id, row.status]))
    },
  }
}
