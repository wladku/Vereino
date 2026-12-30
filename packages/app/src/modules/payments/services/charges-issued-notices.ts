// The "charges issued" notice (P63 of the gap analysis round 5, #2139; owner decision of 2026-12-30): once a month's
// generation committed (the manual `payments.charges.generate` or the daily `payments.charges.generate_due`), the
// persistent subscriber `payments:charges-issued` runs this for that one run. Each payer of its charges gets one
// dispatch of `payments.charges_issued` — an e-mail listing what was issued for them with the total and the payer
// code, and the in-app notice of the same type when they have an account — on the channels of the overdue reminder
// (`reminderChannels`) to the payer the charge names. Nothing is sent for a course issue, an undone run, a back-filled
// earlier month, or a charge without a payer. The dispatch key `payments:charges-issued:{period}:{payer}` is the "sent"
// marker: a retried event, a repeated run or a re-generation after an undo sends no second notice for that month.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { Recipient } from '@vereino/core'
import { contactResolver, messageVocabulary, type DispatchService } from '@/modules/foundation'
import { Charge, ChargeGeneration } from '../data/entities'
import { CHARGES_ISSUED_TEMPLATE, type ChargesIssuedParams } from '../emails/templates'
import { OPEN_CHARGE_STATUSES, amountDueOf } from '../lib/charge-ledger'
import { chargesIssuedKey, chargesIssuedNoticeDue, issuedBatches } from '../lib/charges-issued'
import { reminderChannels } from '../lib/group-charges'
import { clubClock, findPersons, type PaymentsScope } from './directory'
import { ensurePayerCode } from './payer-overview'

const logger = createLogger('payments').child({ component: 'charges-issued-notices' })

export type ChargesIssuedCounts = {
  /** Payers with a charge of the run. */
  payers: number
  /** Payers a dispatch was written or found for. */
  sent: number
  /** Payers without an e-mail address or an account: nothing sent. */
  unreachable: number
  /** Payers whose notice failed; the event's retry looks again (the key keeps it to one). */
  failed: number
}

export type ChargesIssuedRun =
  | { sent: true; period: string; counts: ChargesIssuedCounts }
  | { sent: false; reason: 'not_found' | 'not_a_month' | 'undone' | 'earlier_month' }

function calendarDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

/**
 * Sends the notices of one month's generation of the club, read in the club's own scope. A failing payer is counted,
 * logged and the others still go out; the run throws at the end so the persistent event is retried for them.
 */
export async function sendChargesIssuedNotices(
  container: AwilixContainer,
  scope: PaymentsScope,
  generationId: string,
  now: Date = new Date(),
): Promise<ChargesIssuedRun> {
  const em = container.resolve<EntityManager>('em').fork()
  const generation = await em.findOne(ChargeGeneration, { id: generationId, ...scope, deletedAt: null })
  if (!generation) return { sent: false, reason: 'not_found' }
  if (generation.kind !== 'period') return { sent: false, reason: 'not_a_month' }
  if (generation.undoneAt) return { sent: false, reason: 'undone' }
  const { today } = await clubClock(container, scope, now)
  if (!chargesIssuedNoticeDue(generation.period, today)) return { sent: false, reason: 'earlier_month' }

  const rows = await em.find(
    Charge,
    {
      ...scope,
      generationId: generation.id,
      deletedAt: null,
      status: { $in: [...OPEN_CHARGE_STATUSES] },
      payerPersonId: { $ne: null },
    },
    { orderBy: { id: 'asc' } },
  )
  const batches = issuedBatches(
    rows.map((row) => ({
      id: row.id,
      payerPersonId: row.payerPersonId ?? null,
      personId: row.personId ?? null,
      description: row.description,
      amountDue: amountDueOf(row),
      dueDate: calendarDate(row.dueDate),
    })),
  )
  const counts: ChargesIssuedCounts = { payers: batches.size, sent: 0, unreachable: 0, failed: 0 }
  if (batches.size === 0) return { sent: true, period: generation.period, counts }

  const persons = await findPersons(container, scope, [
    ...new Set([...batches.values()].flatMap((batch) => batch.personIds)),
  ])
  const resolverCtx = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
  const contacts = new Map(
    (await contactResolver(container).contacts([...batches.keys()], resolverCtx)).map((row) => [row.personId, row]),
  )
  const dispatch = container.resolve<DispatchService>('foundationDispatch')

  for (const [payerPersonId, batch] of batches) {
    try {
      const contact = contacts.get(payerPersonId)
      const channels = reminderChannels(contact)
      if (!contact || channels.length === 0) {
        counts.unreachable += 1
        continue
      }
      const recipient: Recipient = {
        personId: contact.personId,
        userId: contact.userId,
        email: contact.email,
        locale: contact.locale,
        reasons: ['direct'],
        channels,
      }
      const params: ChargesIssuedParams = {
        childName: batch.personIds
          .flatMap((id) => {
            const person = persons.get(id)
            return person ? [`${person.firstName} ${person.lastName}`] : []
          })
          .join(', '),
        period: generation.period,
        lines: batch.listed.map((charge) => ({
          description: charge.description,
          amount: charge.amountDue,
          dueDate: charge.dueDate,
        })),
        total: batch.total,
        payerCode: await ensurePayerCode(container, scope, payerPersonId),
      }
      // The words of the one child's groups' sections, or the club's for several children (REQ-SV08, #1683).
      const vocabulary = await messageVocabulary(
        container,
        scope,
        batch.personIds.length === 1 ? { personId: batch.personIds[0], role: 'participant' } : { club: true },
      )
      const enqueued = await container
        .resolve<EntityManager>('em')
        .fork()
        .transactional((tx) =>
          dispatch.enqueue(
            tx,
            {
              template: CHARGES_ISSUED_TEMPLATE,
              params,
              recipients: [recipient],
              source: { module: 'payments', type: 'payments:charge_generation', id: generation.id },
              idempotencyKey: chargesIssuedKey(generation.period, payerPersonId),
              actor: { userId: null, actingRole: 'system' },
              vocabulary,
            },
            { ...resolverCtx, em: tx },
          ),
        )
      await dispatch.publish(enqueued.dispatchId, scope)
      counts.sent += 1
    } catch (error: unknown) {
      counts.failed += 1
      logger.warn('The charges issued notice failed for one payer; the event retry looks again', {
        ...scope,
        generationId: generation.id,
        err: error,
      })
    }
  }
  if (counts.failed > 0) {
    throw new Error(`[internal] charges issued notices failed: ${generation.id}, ${String(counts.failed)}`)
  }
  return { sent: true, period: generation.period, counts }
}
