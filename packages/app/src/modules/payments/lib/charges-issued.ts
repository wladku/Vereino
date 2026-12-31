// The "charges issued" notice (P63 of the gap analysis round 5, #2139; owner decision of 2026-12-30): once a month's
// generation committed, each payer of its charges hears once, before anything is overdue, what was issued for them.
// Pure rules only; the sending is `services/charges-issued-notices.ts`.
import type { CalendarDate } from '@vereino/core'

/** The template's limit of listed charges; the total still covers them all (as the overdue reminder's). */
export const MAX_ISSUED_LINES = 50

/** One charge of the generation, as the notice needs it. */
export type IssuedCharge = {
  id: string
  payerPersonId: string | null
  personId: string | null
  description: string
  /** What the payer owes on it: the amount less the discount, in grosze. */
  amountDue: number
  dueDate: string
}

export type IssuedBatch = {
  /** The payer's charges, by due date, then description, then id; at most `MAX_ISSUED_LINES`. */
  listed: IssuedCharge[]
  /** The sum of all the payer's charges of the run, also those beyond the list. */
  total: number
  /** The children (or the payer themselves) the charges are for, in the order first met in the sorted list. */
  personIds: string[]
}

/**
 * Whether a month's generation of `period` is announced: only the club's current month or a later one. A month that
 * has already begun before the club's current one is a back-fill (a club setting up its history), not news to the
 * payer; its overdue charges reach them through the overdue reminder.
 */
export function chargesIssuedNoticeDue(period: string, today: CalendarDate): boolean {
  return period >= today.slice(0, 7)
}

/** One notice per payer and month: a retried event, a repeated run or a re-generation after an undo sends no second. */
export function chargesIssuedKey(period: string, payerPersonId: string): string {
  return `payments:charges-issued:${period}:${payerPersonId}`
}

function byDueDate(a: IssuedCharge, b: IssuedCharge): number {
  return a.dueDate.localeCompare(b.dueDate) || a.description.localeCompare(b.description) || a.id.localeCompare(b.id)
}

/** The run's charges grouped by payer; a charge without a payer (or with nothing to pay) is never announced. */
export function issuedBatches(charges: readonly IssuedCharge[]): Map<string, IssuedBatch> {
  const byPayer = new Map<string, IssuedCharge[]>()
  for (const charge of charges) {
    if (!charge.payerPersonId || charge.amountDue <= 0) continue
    const own = byPayer.get(charge.payerPersonId) ?? []
    own.push(charge)
    byPayer.set(charge.payerPersonId, own)
  }
  const batches = new Map<string, IssuedBatch>()
  const payers = [...byPayer.entries()].sort(([a], [b]) => a.localeCompare(b))
  for (const [payerPersonId, own] of payers) {
    const sorted = [...own].sort(byDueDate)
    batches.set(payerPersonId, {
      listed: sorted.slice(0, MAX_ISSUED_LINES),
      total: sorted.reduce((sum, charge) => sum + charge.amountDue, 0),
      personIds: [...new Set(sorted.flatMap((charge) => (charge.personId ? [charge.personId] : [])))],
    })
  }
  return batches
}
