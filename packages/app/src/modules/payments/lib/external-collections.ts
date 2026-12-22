// Pure rules of two generic `payments` seams for other modules (#1860, decision D-067):
//
// - PC-5, `payments.externalCollections`: a payment on one charge recorded for an *external collector* the calling
//   module names (its own collector type and id, the label the receipt prints, the module's origin). The refusals
//   are those of "Accept cash" (`lib/cash.ts`) on one charge, plus a charge the club is not paid for (a rental is paid
//   to the facility owner, #291).
// - PC-6, `payments.chargesOfGroups`: the open and paid fee charges of a set of groups for a period, with the child's
//   name and, once paid, the day and method of the payment that settled it; never a discount or a payer contact.
//
// Time is a parameter (engineering standards S3.5); nothing here reads the database.
import type { CalendarDate } from '@vereino/core'
import { cashRefusal, type CashRefusal } from './cash'
import type { ChargeStatus } from './payments-rules'

/** The methods an external collector may record: money in hand, or a transfer it received. */
export const EXTERNAL_COLLECTION_METHODS = ['cash', 'transfer'] as const
export type ExternalCollectionMethod = (typeof EXTERNAL_COLLECTION_METHODS)[number]

/** A collector type or an origin: a module's own key, lower case, e.g. `my_module.collector`. */
export const COLLECTOR_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/
export const COLLECTOR_KEY_MAX = 64
export const COLLECTOR_LABEL_MAX = 160

export type ExternalCollectionRefusal = 'cash_charges_invalid' | CashRefusal

/** The charge as the refusal needs it; null when it is not a live charge of the caller's club. */
export type CollectibleCharge = { status: ChargeStatus; sourceType: string; remaining: number }

/**
 * Why an external collection is refused, or null: an unknown charge or one the club is not paid for (a rental, paid
 * to the facility owner) is invalid (422); then the rules of "Accept cash" for one charge: cancelled or forfeited
 * (409 `charge_not_payable`), nothing left (409 `charge_already_paid`), more than remains (422), a future day (422).
 */
export function externalCollectionRefusal(input: {
  charge: CollectibleCharge | null
  amount: number
  paidOn: CalendarDate
  today: CalendarDate
}): ExternalCollectionRefusal | null {
  if (!input.charge || input.charge.sourceType === 'rental') return 'cash_charges_invalid'
  return cashRefusal({ charges: [input.charge], amount: input.amount, paidOn: input.paidOn, today: input.today })
}

/** Only cash gets the club's `KP` receipt number; a transfer is documented by the transfer itself. */
export function takesReceiptNumber(method: ExternalCollectionMethod): boolean {
  return method === 'cash'
}

/** A ledger row as `settlingPayment` reads it. */
export type LedgerRow = {
  id: string
  amount: number
  method: string
  paidOn: CalendarDate
  createdAt: string
  reversesPaymentId: string | null
  collectorType: string | null
}

/**
 * The payment that settled a charge: its latest live payment (neither a reversing entry nor reversed), by day and
 * then by when it was recorded; null when none is live.
 */
export function settlingPayment(rows: readonly LedgerRow[]): LedgerRow | null {
  const reversed = new Set(rows.map((row) => row.reversesPaymentId).filter((id): id is string => id !== null))
  const live = rows.filter((row) => row.reversesPaymentId === null && row.amount > 0 && !reversed.has(row.id))
  const latest = [...live].sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.createdAt.localeCompare(a.createdAt))
  return latest[0] ?? null
}

/** The statuses PC-6 lists: a charge still to pay or paid; never a cancelled or forfeited one. */
export const GROUP_CHARGE_LIST_STATUSES: readonly ChargeStatus[] = ['open', 'partially_paid', 'paid']

/** A period of due dates, both days included. */
export type DuePeriod = { from: CalendarDate; to: CalendarDate }

/** Whether a charge belongs in a PC-6 list: a listed status and a due date in the period. */
export function listedGroupCharge(charge: { status: ChargeStatus; dueDate: CalendarDate }, period: DuePeriod): boolean {
  return (
    GROUP_CHARGE_LIST_STATUSES.includes(charge.status) && charge.dueDate >= period.from && charge.dueDate <= period.to
  )
}

/** One charge of PC-6: no discount, no payer, no contact. */
export type GroupChargeEntry = {
  chargeId: string
  groupId: string
  personId: string
  firstName: string
  lastName: string
  feeName: string
  amountDue: number
  dueDate: CalendarDate
  status: ChargeStatus
  /** The day and method of the payment that settled a `paid` charge; null otherwise. */
  paidOn: CalendarDate | null
  method: string | null
  /** The external collector type of that payment (PC-5), or null when the core recorded it. */
  collectorType: string | null
}

/** A charge with what PC-6 joins onto it. */
export type GroupChargeSource = {
  chargeId: string
  groupId: string
  personId: string
  feeName: string
  amountDue: number
  dueDate: CalendarDate
  status: ChargeStatus
  ledger: readonly LedgerRow[]
}

/**
 * The PC-6 entries: the listed charges whose person the directory names (an unknown or anonymised person is left
 * out), with the settling payment of a paid charge, by group, surname, first name, due date and charge id.
 */
export function groupChargeEntries(
  charges: readonly GroupChargeSource[],
  names: ReadonlyMap<string, { firstName: string; lastName: string; anonymized?: boolean }>,
  period: DuePeriod,
): GroupChargeEntry[] {
  const collator = new Intl.Collator('pl', { sensitivity: 'base' })
  const entries: GroupChargeEntry[] = []
  for (const charge of charges) {
    const name = names.get(charge.personId)
    if (!name || name.anonymized || !listedGroupCharge(charge, period)) continue
    const settling = charge.status === 'paid' ? settlingPayment(charge.ledger) : null
    entries.push({
      chargeId: charge.chargeId,
      groupId: charge.groupId,
      personId: charge.personId,
      firstName: name.firstName,
      lastName: name.lastName,
      feeName: charge.feeName,
      amountDue: charge.amountDue,
      dueDate: charge.dueDate,
      status: charge.status,
      paidOn: settling?.paidOn ?? null,
      method: settling?.method ?? null,
      collectorType: settling?.collectorType ?? null,
    })
  }
  return entries.sort(
    (a, b) =>
      a.groupId.localeCompare(b.groupId) ||
      collator.compare(a.lastName, b.lastName) ||
      collator.compare(a.firstName, b.firstName) ||
      a.dueDate.localeCompare(b.dueDate) ||
      a.chargeId.localeCompare(b.chargeId),
  )
}
