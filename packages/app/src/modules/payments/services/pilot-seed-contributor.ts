// `club_core.pilotSeed.payments` (pilot club seed spec PL-REQ-10, PL-D04, PL-D05, Q-PL04, Q-PL06; #968): the fees of a
// pilot club. The fee, generation and payment commands need a signed-in club user and emit events (cash receipts are
// e-mailed), so the step writes through the module's own code without events, never by a route (step `payments.fees`,
// one transaction):
// - a monthly fee per group (the profile's amount, due on the 10th, valid from the first day of the previous month);
// - one charge generation of the previous month and one of the anchor's month through `writeGeneration`, the path of
//   the manual and the daily generation, under the club's generation lock: the same charges, payers and due dates, and
//   the daily `payments.charges.generate_due` finds the current month generated;
// - the previous month's charges paid except three: the whole amount due, by transfer (with a title) or in cash (a
//   `KP` receipt number of the payment's month taken under `lockReceiptNumbering`, the cash with the club, no
//   collector), the charge's status derived by `settledStatus`; so `payments.invariants.verify` stays clean.
// Ids of other modules' records (groups, persons) come from the ledger only.
// `seed-pilot --refresh` (pilot club refresh spec PF-REQ-08, #1608, phase 2) reuses the same paths: step
// `payments.refresh_fees` generates the anchor's month through `writeGeneration` when it has no month's generation, and
// pays a fully open previous month (no payment on any of its charges) except three persons, with no event.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type {
  PilotPlanCharge,
  PilotRefreshContext,
  PilotRefreshFacts,
  PilotSeedContributor,
  PilotSeedLedger,
  PilotSeedScope,
} from '@/modules/foundation'
import { Charge, ChargeGeneration, Fee, Payment } from '../data/entities'
import { lastReceiptNumber, lockReceiptNumbering, tryLockGeneration } from '../data/queries'
import { nextReceiptNumber, receiptPrefix, receiptSequence } from '../lib/cash'
import { amountDueOf, paidTotal, remainingOf, settledStatus } from '../lib/charge-ledger'
import { periodOfDate, periodWindow, shiftPeriod } from '../lib/payments-rules'
import { clubClock } from './directory'
import { writeGeneration } from './generation'

const MODULE = 'payments'

/** The live charge the generation made for the planned one (fee, child, month), or null. */
async function generatedCharge(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  planned: PilotPlanCharge,
): Promise<string | null> {
  const charge = await em.findOne(Charge, {
    ...scope,
    sourceType: 'fee',
    sourceId: ledger.requireId(planned.feeKey),
    personId: ledger.requireId(planned.childKey),
    periodLabel: planned.period,
    status: { $ne: 'cancelled' },
    deletedAt: null,
  })
  return charge?.id ?? null
}

/** Pays the charge `chargeId` in full, as recording a transfer or accepting cash does; returns the payment's id. */
async function payCharge(
  em: EntityManager,
  scope: PilotSeedScope,
  chargeId: string,
  payment: { method: 'transfer' | 'cash'; paidOn: string; reference: string | null },
  label: string,
): Promise<string> {
  const charge = await em.findOneOrFail(Charge, { ...scope, id: chargeId, deletedAt: null })
  const paid = paidTotal(
    await em.find(Payment, { ...scope, chargeId: charge.id, isOverpayment: false, deletedAt: null }),
  )
  const amountDue = amountDueOf(charge)
  const amount = remainingOf(amountDue, paid)
  if (amount <= 0) throw new Error(`[internal] pilot seed: nothing remains to pay on ${label}`)
  const { method, paidOn, reference } = payment
  let receiptNumber: string | null = null
  if (method === 'cash') {
    await lockReceiptNumbering(em, scope.organizationId)
    const last = await lastReceiptNumber(em, scope, receiptPrefix(paidOn))
    receiptNumber = nextReceiptNumber(paidOn, (last && receiptSequence(last)) || 0)
  }
  const now = new Date()
  const row = em.create(Payment, {
    id: randomUUID(),
    ...scope,
    chargeId: charge.id,
    amount,
    method,
    paidOn,
    reference,
    // Received by the club itself: no collector holds the cash, so it waits for no handover.
    recordedByPersonId: null,
    recordedByUserId: null,
    collectedByPersonId: null,
    receiptNumber,
    createdAt: now,
    updatedAt: now,
  })
  em.persist(row)
  charge.status = settledStatus(charge.status, amountDue, paid + amount)
  charge.updatedAt = now
  // Flushed one by one: the next cash payment reads this receipt number as the month's last.
  await em.flush()
  return row.id
}

/** Pays the planned charge in full; returns the payment's id. */
function pay(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  planned: PilotPlanCharge & { payment: NonNullable<PilotPlanCharge['payment']> },
): Promise<string> {
  return payCharge(em, scope, ledger.requireId(planned.key), planned.payment, planned.key)
}

/** The live month's generation of `period` (a course issue never stands for the month). */
function liveMonthGeneration(em: EntityManager, scope: PilotSeedScope, period: string) {
  return em.findOne(ChargeGeneration, { ...scope, period, kind: 'period', undoneAt: null, deletedAt: null })
}

/**
 * Refresh facts (pilot club refresh spec PF-REQ-08, *Proposed Solution* 4.8; #1608, phase 2), from the module's own
 * tables: whether the club has a fee valid in the anchor's month, which of the previous and the anchor's month have a
 * month's generation (an undone one counts, as for the daily job), and the previous month's live generation with its
 * live charges and whether each carries a payment.
 */
async function refreshFacts(ctx: PilotRefreshContext, facts: PilotRefreshFacts): Promise<void> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const { scope } = ctx
  const current = periodOfDate(facts.anchorDate)
  const previous = shiftPeriod(current, -1)
  const window = periodWindow(current)
  facts.hasFees =
    (await em.count(Fee, {
      ...scope,
      deletedAt: null,
      validFrom: { $lte: window.to },
      $or: [{ validTo: null }, { validTo: { $gte: window.from } }],
    })) > 0
  const generations = await em.find(
    ChargeGeneration,
    { ...scope, period: { $in: [previous, current] }, kind: 'period', deletedAt: null },
    { fields: ['id', 'period'] },
  )
  facts.generatedPeriods = [...new Set(generations.map((row) => row.period))].sort()
  const month = await liveMonthGeneration(em, scope, previous)
  if (!month) return
  const charges = await em.find(
    Charge,
    { ...scope, generationId: month.id, status: { $ne: 'cancelled' }, deletedAt: null },
    { fields: ['id', 'personId'], orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const payments = charges.length
    ? await em.find(
        Payment,
        { ...scope, chargeId: { $in: charges.map((charge) => charge.id) }, deletedAt: null },
        { fields: ['id', 'chargeId'] },
      )
    : []
  const paidIds = new Set(payments.map((row) => row.chargeId))
  facts.previousMonth = {
    period: previous,
    generationId: month.id,
    charges: charges.map((charge) => ({
      id: charge.id,
      personId: charge.personId ?? null,
      paid: paidIds.has(charge.id),
    })),
  }
}

export const paymentsPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  refreshFacts,
  refreshSteps: [
    {
      // This month's charges through the generation path, and a fully open previous month paid except three persons.
      name: 'payments.refresh_fees',
      async apply(em, ctx, plan, ledger) {
        const { scope } = ctx
        const { generation, payments } = plan.fees
        if (generation && !ledger.idOf(generation.key)) {
          if (!(await tryLockGeneration(em, scope.organizationId))) {
            throw new Error('[internal] pilot refresh: a charge generation of the club is running')
          }
          // Re-read under the lock: the daily job or an administrator may have generated the month since the facts.
          const generated =
            (await em.count(ChargeGeneration, {
              ...scope,
              period: generation.period,
              kind: 'period',
              deletedAt: null,
            })) > 0
          if (!generated) {
            const { timeZone } = await clubClock(ctx.container, scope, undefined, em)
            // `automatic` records no generation when nothing is to be charged (a fee with no roster).
            const written = await writeGeneration(ctx.container, em, {
              id: randomUUID(),
              scope,
              period: generation.period,
              clock: { today: plan.anchorDate, timeZone },
              automatic: true,
            })
            if (written.generation) {
              const id = written.generation.id
              await em.flush()
              await ledger.ensure(em, { key: generation.key, module: MODULE, entity: 'ChargeGeneration' }, () =>
                Promise.resolve(id),
              )
            }
          }
        }
        const ordered = [...payments].sort((a, b) => `${a.paidOn}|${a.key}`.localeCompare(`${b.paidOn}|${b.key}`))
        for (const entry of ordered) {
          await ledger.ensure(
            em,
            { key: entry.key, module: MODULE, entity: 'Payment' },
            () => payCharge(em, scope, entry.chargeId, entry, entry.key),
            // A payment recorded on the charge meanwhile (by a person or a run that stopped) is kept, never doubled.
            async () =>
              (await em.findOne(Payment, { ...scope, chargeId: entry.chargeId, deletedAt: null }, { fields: ['id'] }))
                ?.id ?? null,
          )
        }
      },
    },
  ],
  steps: [
    {
      name: 'payments.fees',
      async apply(em, ctx, plan, ledger) {
        const { scope } = ctx
        const { money } = plan
        for (const fee of money.fees) {
          await ledger.ensure(em, { key: fee.key, module: MODULE, entity: 'Fee' }, async () => {
            const row = em.create(Fee, {
              ...scope,
              name: fee.name,
              amount: fee.amount,
              period: 'monthly',
              groupId: ledger.requireId(fee.groupKey),
              activityId: null,
              dueDay: fee.dueDay,
              validFrom: fee.validFrom,
              validTo: null,
            })
            await em.persist(row).flush()
            return row.id
          })
        }
        if (money.generations.some((generation) => !ledger.idOf(generation.key))) {
          if (!(await tryLockGeneration(em, scope.organizationId))) {
            throw new Error('[internal] pilot seed: a charge generation of the club is running')
          }
        }
        // The generation reads rosters and payers on the anchor day, as a generation run on that day would.
        const { timeZone } = await clubClock(ctx.container, scope, undefined, em)
        for (const generation of money.generations) {
          await ledger.ensure(
            em,
            { key: generation.key, module: MODULE, entity: 'ChargeGeneration' },
            async () => {
              const written = await writeGeneration(ctx.container, em, {
                id: randomUUID(),
                scope,
                period: generation.period,
                clock: { today: plan.anchorDate, timeZone },
              })
              if (!written.generation)
                throw new Error(`[internal] pilot seed: the generation wrote nothing for ${generation.key}`)
              return written.generation.id
            },
            // The month already generated (the daily job, or a run that stopped before this ledger row) is kept.
            async () =>
              (
                await em.findOne(ChargeGeneration, {
                  ...scope,
                  period: generation.period,
                  undoneAt: null,
                  deletedAt: null,
                })
              )?.id ?? null,
          )
        }
        for (const charge of money.charges) {
          await ledger.ensure(
            em,
            { key: charge.key, module: MODULE, entity: 'Charge' },
            () => Promise.reject(new Error(`[internal] pilot seed: the generation made no charge for ${charge.key}`)),
            () => generatedCharge(em, scope, ledger, charge),
          )
        }
        const paidCharges = money.charges
          .filter((charge): charge is typeof charge & { payment: NonNullable<typeof charge.payment> } =>
            Boolean(charge.payment),
          )
          .sort((a, b) => `${a.payment.paidOn}|${a.key}`.localeCompare(`${b.payment.paidOn}|${b.key}`))
        for (const charge of paidCharges) {
          await ledger.ensure(em, { key: charge.payment.key, module: MODULE, entity: 'Payment' }, () =>
            pay(em, scope, ledger, charge),
          )
        }
      },
    },
  ],
}
