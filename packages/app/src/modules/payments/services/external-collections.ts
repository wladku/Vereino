// `payments.externalCollections` (#1860, decision D-067 PC-5): a generic write seam any module may resolve with
// `hasRegistration` to record a payment on a club charge for an *external collector* it names — someone outside the
// club's people who took the money (cash in hand, or a transfer to them) for the club. The calling module authorizes
// its own caller first; the scope it passes must be its trusted scope (never a payload's). The seam keeps every rule of
// "Accept cash" (`commands/cash.ts`) for one charge:
//
// - the charge is row-locked (`FOR UPDATE`) in its own transaction, so two collections of the same charge, or a
//   collection and the online checkout's booking or creation (which lock the same row), never both take what remains:
//   the later one answers 409 `charge_already_paid` (or the checkout 409 `charge_not_open`; a capture booked after the
//   charge was paid becomes an overpayment "to refund", Q-049, as today);
// - 409 `charge_not_payable`, 422 `cash_exceeds_selected`, 422 `payment_date_in_future` in the club's calendar, and 422
//   `cash_charges_invalid` for a charge unknown in the club or paid to the facility owner (a rental, #291);
// - a cash payment takes the club's next `KP/YYYY/MM/NNN` number under the club's numbering lock; a transfer takes none.
//
// The payment row carries the collector's type, id and label (the label is encrypted at rest) and the origin, no
// collecting person (the core holds no cash for it: no handover), and emits `payments.payment.recorded` after commit.
// A mistake is corrected with the core reversal (`payments.payments.reverse`), which copies the collector fields. The
// calling module records the action in its own audit log.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { paymentsErrors } from '../api/errors'
import { emitAfterCommit } from '../commands/shared'
import { Charge, Payment } from '../data/entities'
import { lastReceiptNumber, lockReceiptNumbering } from '../data/queries'
import { externalCollectionSchema } from '../data/validators'
import { nextReceiptNumber, receiptPrefix, receiptSequence } from '../lib/cash'
import { amountDueOf, paidTotal, remainingOf, settledStatus } from '../lib/charge-ledger'
import {
  externalCollectionRefusal,
  takesReceiptNumber,
  type ExternalCollectionMethod,
} from '../lib/external-collections'
import type { ChargeStatus } from '../lib/payments-rules'
import { clubClock, type PaymentsScope } from './directory'

/** The DI token a consumer resolves. */
export const PAYMENTS_EXTERNAL_COLLECTIONS = 'payments.externalCollections'

export type ExternalCollector = { type: string; id: string; label: string }

export type ExternalCollectionInput = {
  chargeId: string
  method: ExternalCollectionMethod
  /** Grosz. */
  amount: number
  paidOn: CalendarDate
  collector: ExternalCollector
  origin: string
  /** The signed-in user on whose action the module records it, kept on the payment; null for a job. */
  recordedByUserId?: string | null
}

export type ExternalCollectionResult = {
  paymentId: string
  chargeId: string
  amount: number
  method: ExternalCollectionMethod
  paidOn: CalendarDate
  /** `KP/YYYY/MM/NNN` for cash, null for a transfer. */
  receiptNumber: string | null
  collector: ExternalCollector
  origin: string
  chargeStatus: ChargeStatus
  remaining: number
  chargeUpdatedAt: string
}

export type ExternalCollections = {
  record(scope: PaymentsScope, input: ExternalCollectionInput): Promise<ExternalCollectionResult>
}

/** `now` is the clock of the club's today (tests pass one); the service reads no other time. */
export function createExternalCollections(
  container: AwilixContainer,
  clock: () => Date = () => new Date(),
): ExternalCollections {
  return {
    async record(scope, rawInput) {
      const input = externalCollectionSchema.parse(rawInput)
      const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      // Read on its own pooled connection before the transaction holds one (#549).
      const { today } = await clubClock(container, trusted, clock())
      const em = container.resolve<EntityManager>('em').fork()
      const result = await em.transactional(async (tx) => {
        const charge = await tx.findOne(
          Charge,
          { id: input.chargeId, ...trusted, deletedAt: null },
          { lockMode: LockMode.PESSIMISTIC_WRITE },
        )
        // An online overpayment "to refund" (#110, Q-049) is not a payment of the charge, as in `ledgerOf`.
        const ledger = charge
          ? await tx.find(Payment, { chargeId: charge.id, ...trusted, isOverpayment: false, deletedAt: null })
          : []
        const amountDue = charge ? amountDueOf(charge) : 0
        const paidBefore = paidTotal(ledger)
        const refusal = externalCollectionRefusal({
          charge: charge
            ? {
                status: charge.status,
                sourceType: charge.sourceType,
                remaining: charge.status === 'cancelled' ? 0 : remainingOf(amountDue, paidBefore),
              }
            : null,
          amount: input.amount,
          paidOn: input.paidOn,
          today,
        })
        if (refusal === 'cash_exceeds_selected') {
          await paymentsErrors.throw(refusal, { selectedAmount: remainingOf(amountDue, paidBefore) })
        } else if (refusal) {
          await paymentsErrors.throw(refusal)
        }
        const row = charge as Charge
        let receiptNumber: string | null = null
        if (takesReceiptNumber(input.method)) {
          await lockReceiptNumbering(tx, trusted.organizationId)
          const last = await lastReceiptNumber(tx, trusted, receiptPrefix(input.paidOn))
          receiptNumber = nextReceiptNumber(input.paidOn, (last && receiptSequence(last)) || 0)
        }
        const now = new Date()
        const payment = tx.create(Payment, {
          id: randomUUID(),
          ...trusted,
          chargeId: row.id,
          amount: input.amount,
          method: input.method,
          paidOn: input.paidOn,
          reference: null,
          recordedByPersonId: null,
          recordedByUserId: input.recordedByUserId ?? null,
          collectedByPersonId: null,
          receiptNumber,
          collectorType: input.collector.type,
          collectorId: input.collector.id,
          collectorLabel: input.collector.label,
          origin: input.origin,
          createdAt: now,
          updatedAt: now,
        })
        tx.persist(payment)
        const paid = paidBefore + input.amount
        row.status = settledStatus(row.status, amountDue, paid)
        row.updatedAt = now
        await tx.flush()
        return {
          paymentId: payment.id,
          chargeId: row.id,
          amount: input.amount,
          method: input.method,
          paidOn: input.paidOn,
          receiptNumber,
          collector: { ...input.collector },
          origin: input.origin,
          chargeStatus: row.status,
          remaining: remainingOf(amountDue, paid),
          chargeUpdatedAt: now.toISOString(),
        }
      })
      await emitAfterCommit('payments.payment.recorded', trusted, {
        id: result.paymentId,
        chargeId: result.chargeId,
        method: result.method,
        ...(result.receiptNumber ? { receiptNumber: result.receiptNumber } : {}),
      })
      return result
    },
  }
}
