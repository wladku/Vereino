// The fees of a pilot club (pilot club seed spec PL-REQ-10, *Proposed Solution* 3–4; #968): a monthly fee per group
// (a group with a fee of 0 has none), the charges of the month before the anchor's and of the anchor's month (one
// generation each, as the payments module writes them), the previous month's charges paid in its first ten days by
// transfer or in cash except three, and the current month's charges open. The three unpaid children are never in the
// test parent's care, so the test parent sees last month paid and this month open. Everything follows from the slug,
// the profile and the anchor date (Q-PL06). Pure.
import type { CalendarDate } from '@vereino/core'
import type {
  PilotPlanCharge,
  PilotPlanFee,
  PilotPlanGroup,
  PilotPlanGuardianship,
  PilotPlanMoney,
  PilotPlanPerson,
} from '@/modules/foundation'
import { pickIndex, seededRng, type Rng } from './names'

/** The payment day of the seeded fees: the 10th of each month. */
export const PILOT_FEE_DUE_DAY = 10
/** How many of the previous month's charges stay unpaid. */
export const PILOT_UNPAID_CHARGES = 3
/** The share of the previous month's payments made by transfer (the rest in cash). */
export const PILOT_TRANSFER_SHARE = 0.7
/** The seeded payments arrive in the first ten days of their month. */
const PAID_IN_FIRST_DAYS = 10

/** `YYYY-MM` of a date. */
export function periodOf(date: CalendarDate): string {
  return date.slice(0, 7)
}

/** `YYYY-MM` of the month before `period`. */
export function previousPeriod(period: string): string {
  const year = Number(period.slice(0, 4))
  const month = Number(period.slice(5, 7))
  return month === 1 ? `${String(year - 1)}-12` : `${String(year)}-${String(month - 1).padStart(2, '0')}`
}

/** The fee of a group in grosz (the profile gives PLN with two decimals). */
export function feeAmount(group: Pick<PilotPlanGroup, 'monthlyFee'>): number {
  return Math.round(group.monthlyFee * 100)
}

/**
 * The children whose previous month's charge stays unpaid: `count` distinct children chosen by `rng` among those not
 * in the test parent's care, in plan order.
 */
export function unpaidChildren(
  rng: Rng,
  charged: readonly { childKey: string; guardianKey: string }[],
  testParentKey: string,
  count: number,
): string[] {
  const pool = charged.filter((entry) => entry.guardianKey !== testParentKey).map((entry) => entry.childKey)
  const chosen = new Set<string>()
  while (chosen.size < count && pool.length > 0) chosen.add(pool.splice(pickIndex(rng, pool.length), 1)[0])
  return charged.map((entry) => entry.childKey).filter((key) => chosen.has(key))
}

/** Builds the fees of a pilot club; `groups`, `persons` and `guardianships` are the plan's own. */
export function buildPilotMoney(input: {
  slug: string
  anchorDate: CalendarDate
  groups: readonly PilotPlanGroup[]
  persons: readonly PilotPlanPerson[]
  guardianships: readonly PilotPlanGuardianship[]
  testParentKey: string
}): PilotPlanMoney {
  // A stream of its own, so the people and the calendar keep what they drew.
  const rng = seededRng(`pilot:${input.slug}:money`)
  const currentPeriod = periodOf(input.anchorDate)
  const previous = previousPeriod(currentPeriod)
  const fees: PilotPlanFee[] = input.groups
    .filter((group) => feeAmount(group) > 0)
    .map((group) => ({
      key: `fee:${String(group.index)}`,
      groupKey: group.key,
      name: `Składka miesięczna – ${group.name}`,
      amount: feeAmount(group),
      dueDay: PILOT_FEE_DUE_DAY,
      validFrom: `${previous}-01`,
    }))
  const payerOf = new Map(input.guardianships.map((entry) => [entry.childKey, entry.guardianKey]))
  const personOf = new Map(input.persons.map((person) => [person.key, person]))
  const charged = fees.flatMap((fee) =>
    input.persons
      .filter((person) => person.role === 'child' && person.groupKey === fee.groupKey)
      .map((child) => ({ fee, childKey: child.key, guardianKey: payerOf.get(child.key) as string })),
  )
  const unpaid = unpaidChildren(rng, charged, input.testParentKey, PILOT_UNPAID_CHARGES)
  const chargeKey = (childKey: string, period: string) =>
    `charge:${childKey.slice(childKey.indexOf(':') + 1)}:${period}`
  const charges: PilotPlanCharge[] = []
  for (const period of [previous, currentPeriod]) {
    for (const { fee, childKey } of charged) {
      const key = chargeKey(childKey, period)
      const paid = period === previous && !unpaid.includes(childKey)
      const method = rng() < PILOT_TRANSFER_SHARE ? 'transfer' : 'cash'
      const day = String(pickIndex(rng, PAID_IN_FIRST_DAYS) + 1).padStart(2, '0')
      const child = personOf.get(childKey) as PilotPlanPerson
      charges.push({
        key,
        feeKey: fee.key,
        childKey,
        period,
        payment: paid
          ? {
              key: key.replace(/^charge:/, 'payment:'),
              method,
              paidOn: `${period}-${day}`,
              reference: method === 'transfer' ? `Składka ${period} – ${child.firstName} ${child.lastName}` : null,
            }
          : null,
      })
    }
  }
  return {
    previousPeriod: previous,
    currentPeriod,
    fees,
    // No fee, nothing to generate (every group free of charge).
    generations:
      fees.length === 0 ? [] : [previous, currentPeriod].map((period) => ({ key: `generation:${period}`, period })),
    charges,
    unpaidChildKeys: unpaid,
  }
}

/** Every natural key of the fees (the ledger keys their writer records). */
export function pilotMoneyKeys(money: PilotPlanMoney): string[] {
  return [
    ...money.fees.map((fee) => fee.key),
    ...money.generations.map((generation) => generation.key),
    ...money.charges.flatMap((charge) => [charge.key, ...(charge.payment ? [charge.payment.key] : [])]),
  ]
}

/** Planned fee record counts per kind, for the dry run. */
export function pilotMoneyCounts(money: PilotPlanMoney): Record<string, number> {
  const payments = money.charges.flatMap((charge) => (charge.payment ? [charge.payment] : []))
  return {
    fees: money.fees.length,
    chargeGenerations: money.generations.length,
    charges: money.charges.length,
    payments: payments.length,
    cashPayments: payments.filter((payment) => payment.method === 'cash').length,
    unpaidCharges: money.unpaidChildKeys.length,
  }
}
