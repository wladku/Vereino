// Entry fees through the optional `payments.chargeService` (open tournaments spec DD-OE09, DD-OE10, BR-OE7, BR-OE8;
// Q-OE06 and Q-OE07 approved by the owner on #1080, 2026-12-03; #1113). `open_events` resolves the token with
// `hasRegistration` and never imports `payments`: the contract is declared here again, structurally equal to
// `payments/services/charge-service.ts` (the `facilities` precedent, DD-19). Every call writes through the caller's
// `em`, inside the caller's transaction, and returns the `afterCommit` the caller runs once it committed. Without
// `payments` an accepted entry keeps its fee amount and no charge (fee state `none`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone } from '@vereino/core'
import { jobCommandContext, renderLocalized } from '@/modules/foundation'
import type { OpenEventEntry } from '../data/entities'
import { closingCancelsCharge, feeDueDate, feePayerLabel, feeStateOnClose } from '../lib/fees'
import type { OpenEventsScope } from './directory'

export const PAYMENTS_CHARGE_SERVICE = 'payments.chargeService' as const

export type EntryChargeInput = {
  sourceType: 'event_entry'
  sourceId: string
  payee: 'club'
  payeeInstitutionId: null
  payerDisplayName: string
  amount: number
  dueDate: string
  description: string
}

export type EntryPaymentInput = {
  sourceType: 'event_entry'
  sourceId: string
  method: 'cash' | 'transfer'
  paidOn: string
  today: string
  recordedByUserId: string | null
  recordedByPersonId: string | null
}

/** DD-OE09: the part of `payments.chargeService` an entry fee uses. */
export type EntryChargeService = {
  createForSource(
    em: EntityManager,
    input: EntryChargeInput,
    ctx: CommandRuntimeContext,
  ): Promise<{ chargeId: string; afterCommit: () => Promise<void> }>
  cancelForSource(
    em: EntityManager,
    input: { sourceType: 'event_entry'; sourceId: string; outcome: 'cancelled' },
    ctx: CommandRuntimeContext,
  ): Promise<{ warning?: 'charge_paid'; afterCommit?: () => Promise<void> }>
  recordSourcePayment(
    em: EntityManager,
    input: EntryPaymentInput,
    ctx: CommandRuntimeContext,
  ): Promise<{ chargeId: string; paymentId: string; amount: number; afterCommit: () => Promise<void> }>
  statusOf(chargeIds: readonly string[], ctx: CommandRuntimeContext, em?: EntityManager): Promise<Map<string, string>>
}

/** The registered charge service, or null while `payments` provides none. */
export function entryChargeService(container: AwilixContainer): EntryChargeService | null {
  if (!container.hasRegistration(PAYMENTS_CHARGE_SERVICE)) return null
  return container.resolve<EntryChargeService>(PAYMENTS_CHARGE_SERVICE)
}

/**
 * The context `payments` derives the club from. An organiser's command carries a session and a club job its job
 * scope; the entrant's own withdrawal (the status link) carries neither, so it passes a job context of the club the
 * link was found in — the scope that the slug lookup and the scoped token redeem already derived (DD-OE07).
 */
export function chargeContext(ctx: CommandRuntimeContext, scope: OpenEventsScope): CommandRuntimeContext {
  return ctx.auth || ctx.systemActor === true ? ctx : jobCommandContext(ctx.container, scope)
}

export type EntryChargeFacts = {
  /** The club's default locale (the charge description's language) and time zone. */
  locale: string
  timeZone: string
  eventName: string
  categoryName: string
  eventStartsAt: Date | null
}

/**
 * Creates the charge of an accepted entry (DD-OE09) and sets the fee columns: the amount from the category and the
 * confirmed tier (BR-OE7), the payer a team and its club or the guardian, never the child; the description names the
 * event and the category. A fee of 0, or no `payments`, creates nothing. `decrypted` is the entry read with its
 * contact decrypted (the payer label); `row` is the managed row the fee columns are written to.
 */
export async function chargeAcceptedEntry(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  input: {
    row: OpenEventEntry
    decrypted: Pick<OpenEventEntry, 'kind' | 'teamName' | 'clubName' | 'contactFirstName' | 'contactLastName'>
    tier: OpenEventEntry['feeTierClaim']
    amount: number
    facts: EntryChargeFacts
    now: Date
  },
): Promise<(() => Promise<void>) | null> {
  const { row } = input
  row.feeTier = input.tier
  row.feeAmount = input.amount
  row.feeState = 'none'
  row.feePaidAt = null
  const charges = entryChargeService(ctx.container)
  if (!charges || input.amount <= 0) return null
  const description = await renderLocalized(input.facts.locale, (t) =>
    t('open_events.fees.chargeDescription', 'Entry fee: {event} — {category}', {
      event: input.facts.eventName,
      category: input.facts.categoryName,
    }),
  )
  const today = calendarDateInZone(input.now, input.facts.timeZone)
  const eventDay = input.facts.eventStartsAt
    ? calendarDateInZone(input.facts.eventStartsAt, input.facts.timeZone)
    : null
  const created = await charges.createForSource(
    em,
    {
      sourceType: 'event_entry',
      sourceId: row.id,
      payee: 'club',
      payeeInstitutionId: null,
      payerDisplayName: feePayerLabel(input.decrypted),
      amount: input.amount,
      dueDate: feeDueDate(eventDay, today),
      description,
    },
    chargeContext(ctx, row),
  )
  row.chargeId = created.chargeId
  row.feeState = 'due'
  return created.afterCommit
}

export type ClosedFee = { afterCommit: (() => Promise<void>) | null; paidKept: boolean }

/**
 * The fee of an entry that closes (withdrawn, cancelled; DD-OE09, BR-OE8): its charge is cancelled when the closing
 * cancels it (`closingCancelsCharge`) and nothing was paid on it; a paid charge stays as it is (`paidKept`, the
 * "Paid fees of cancelled entries" list) and a withdrawal after the deadline keeps the charge open for the organiser.
 */
export async function closeEntryFee(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: OpenEventEntry,
  input: { reason: 'withdrawn' | 'event_cancelled'; signupClosesAt: Date | null; now: Date },
): Promise<ClosedFee> {
  const paidKept = row.feeState === 'paid'
  const charges = entryChargeService(ctx.container)
  if (!charges || !row.chargeId || row.feeState !== 'due') return { afterCommit: null, paidKept }
  if (!closingCancelsCharge(input.reason, input.signupClosesAt, input.now)) return { afterCommit: null, paidKept }
  return cancelEntryCharge(ctx, em, row, charges)
}

/** Cancels the due charge of an entry; a charge `payments` keeps (money recorded on it) leaves the fee due. */
export async function cancelEntryCharge(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: OpenEventEntry,
  charges: EntryChargeService,
): Promise<ClosedFee> {
  const outcome = await charges.cancelForSource(
    em,
    { sourceType: 'event_entry', sourceId: row.id, outcome: 'cancelled' },
    chargeContext(ctx, row),
  )
  row.feeState = feeStateOnClose(row.feeState, outcome.warning ? 'kept' : 'cancelled')
  return { afterCommit: outcome.afterCommit ?? null, paidKept: false }
}
