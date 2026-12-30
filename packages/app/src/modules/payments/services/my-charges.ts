// Reads of the payer's own charges and checkouts (`GET /api/payments/my-charges`, M-08; `POST
// /api/payments/checkouts/{id}/refresh`, M-09; payments spec API table, REQ-012; #110). The payer sees the charges
// they pay, and their own or their wards' charges without a payer — shown, but not payable online ("no payer —
// contact the club"). Cancelled charges are not listed. Since #111 the paid history (up to six) is read apart. Since
// #298 (payments parity spec REQ-C10) each charge names its discount rule, a `partially_paid` charge is payable for
// what remains (DD-C07), and the wards another guardian pays are named without amounts (DD-C06).
// Routes reach the ORM only through services (REQ-F16).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { Charge, Checkout, DiscountRule, Fee, Payment } from '../data/entities'
import { settledCourseChargeIds } from '../data/queries'
import { amountDueOf, isOverdue, paidTotal, remainingOf } from '../lib/charge-ledger'
import { isOnlinePayable, returnState } from '../lib/checkout-rules'
import { PAYMENT_HISTORY_LIMIT } from '../lib/payer-summary'
import type { Payer } from './checkout'
import { clubClock, findPersons } from './directory'
import { courseOfCharges, type ChargeCourse } from './course-charges'

/** The most recent checkouts returned with the list (the M-08 banner of a payment still in progress). */
const RECENT_CHECKOUTS = 10

function freshEm(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

function calendarDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
}

export type MyChargeItem = {
  id: string
  description: string
  personId: string | null
  person: { firstName: string; lastName: string } | null
  periodLabel: string | null
  /** A course charge's course (course fees spec REQ-CF04, #1489); null otherwise. */
  course: ChargeCourse | null
  /** The group of the fee the charge was issued for (#2122); null for a charge without one. */
  groupId: string | null
  dueDate: string
  amountDue: number
  /** The discount already deducted from `amountDue` (grosz). */
  discountAmount: number
  /** The name of the discount rule that granted it, or null. */
  discountName: string | null
  paid: number
  remaining: number
  status: string
  overdue: boolean
  payerMissing: boolean
  /** True when the caller may select it for an online payment: an `open` or `partially_paid` charge they pay. */
  payable: boolean
  /**
   * A course charge a confirmed leave settlement kept (#1492): the settlement stands for what remains on it, so it is
   * neither payable nor overdue and the page does not list it as still to pay.
   */
  settledByLeave: boolean
}

export type CheckoutSummary = {
  id: string
  status: string
  state: string
  chargeIds: string[]
  amount: number
  feeAmount: number
  total: number
  amountMismatch: boolean
  createdAt: string
}

export function checkoutSummary(row: Checkout): CheckoutSummary {
  return {
    id: row.id,
    status: row.status,
    state: returnState(row.status),
    chargeIds: row.chargeIds,
    amount: row.amount,
    feeAmount: row.feeAmount,
    total: row.amount + row.feeAmount,
    amountMismatch: row.amountMismatch,
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * A rental charge is paid to the facility owner's account, never through the club (payments parity spec, #291): no
 * payer page lists it and the checkout refuses it.
 */
const NOT_RENTAL = { $ne: 'rental' as const }

function visibleWhere(payer: Payer) {
  return {
    ...payer.scope,
    deletedAt: null,
    sourceType: NOT_RENTAL,
    status: { $ne: 'cancelled' as const },
    $or: [
      { payerPersonId: payer.personId },
      { payerMissing: true, personId: { $in: [payer.personId, ...payer.wardIds] } },
    ],
  }
}

/** The M-08 rows of charges: debtor's name, what was paid and remains, the overdue marker and whether it is payable. */
async function chargeItems(container: AwilixContainer, payer: Payer, rows: Charge[]): Promise<MyChargeItem[]> {
  const em = freshEm(container)
  const payments = rows.length
    ? await em.find(
        Payment,
        { ...payer.scope, chargeId: { $in: rows.map((row) => row.id) }, isOverpayment: false, deletedAt: null },
        { fields: ['id', 'chargeId', 'amount'] },
      )
    : []
  const ruleIds = [...new Set(rows.flatMap((row) => (row.discountRuleId ? [row.discountRuleId] : [])))]
  const feeIds = [...new Set(rows.flatMap((row) => (row.sourceType === 'fee' && row.sourceId ? [row.sourceId] : [])))]
  const [persons, clock, rules, courses, fees] = await Promise.all([
    findPersons(
      container,
      payer.scope,
      rows.flatMap((row) => (row.personId ? [row.personId] : [])),
    ),
    clubClock(container, payer.scope),
    // A rule deleted since still names the discount it granted.
    ruleIds.length ? em.find(DiscountRule, { id: { $in: ruleIds }, ...payer.scope }, { fields: ['id', 'name'] }) : [],
    courseOfCharges(container, payer.scope, rows),
    // A fee deleted since still names its group (#2122).
    feeIds.length ? em.find(Fee, { id: { $in: feeIds }, ...payer.scope }, { fields: ['id', 'groupId'] }) : [],
  ])
  const settled = await settledCourseChargeIds(
    em,
    payer.scope,
    rows.map((row) => row.id),
  )
  const ruleNames = new Map(rules.map((rule) => [rule.id, rule.name]))
  const feeGroups = new Map(fees.map((fee) => [fee.id, fee.groupId ?? null]))
  return rows.map((row): MyChargeItem => {
    const amountDue = amountDueOf(row)
    const paid = paidTotal(payments.filter((payment) => payment.chargeId === row.id))
    const dueDate = calendarDate(row.dueDate)
    const person = row.personId ? persons.get(row.personId) : undefined
    const remaining = remainingOf(amountDue, paid)
    const settledByLeave = settled.has(row.id)
    return {
      id: row.id,
      description: row.description,
      personId: row.personId ?? null,
      person: person ? { firstName: person.firstName, lastName: person.lastName } : null,
      periodLabel: row.periodLabel ?? null,
      course: courses.get(row.id) ?? null,
      groupId: row.sourceType === 'fee' && row.sourceId ? (feeGroups.get(row.sourceId) ?? null) : null,
      dueDate,
      amountDue,
      discountAmount: row.discountAmount,
      discountName: row.discountRuleId ? (ruleNames.get(row.discountRuleId) ?? null) : null,
      paid,
      remaining,
      status: row.status,
      overdue: !settledByLeave && isOverdue({ status: row.status, dueDate }, clock.today),
      payerMissing: row.payerMissing,
      payable:
        !settledByLeave &&
        isOnlinePayable(row.status) &&
        remaining > 0 &&
        !row.payerMissing &&
        row.payerPersonId === payer.personId,
      settledByLeave,
    }
  })
}

/** The payer's most recently due paid charges (M-08 history after the open ones, issue #111). */
export async function myPaymentHistory(container: AwilixContainer, payer: Payer): Promise<MyChargeItem[]> {
  const rows = await findWithDecryption(
    freshEm(container),
    Charge,
    { ...payer.scope, deletedAt: null, sourceType: NOT_RENTAL, status: 'paid' as const, payerPersonId: payer.personId },
    { orderBy: { dueDate: 'desc', id: 'desc' }, limit: PAYMENT_HISTORY_LIMIT },
    payer.scope,
  )
  return chargeItems(container, payer, rows)
}

/** The payer's charges as M-08 lists them, by due date (the page groups what is still to pay). */
export async function myCharges(
  container: AwilixContainer,
  payer: Payer,
  paging: { page: number; pageSize: number },
): Promise<{ items: MyChargeItem[]; total: number; checkouts: CheckoutSummary[] }> {
  const em = freshEm(container)
  const [rows, total] = await Promise.all([
    findWithDecryption(
      em,
      Charge,
      visibleWhere(payer),
      {
        orderBy: { dueDate: 'asc', id: 'asc' },
        limit: paging.pageSize,
        offset: (paging.page - 1) * paging.pageSize,
      },
      payer.scope,
    ),
    em.count(Charge, visibleWhere(payer)),
  ])
  const [items, checkouts] = await Promise.all([
    chargeItems(container, payer, rows),
    em.find(
      Checkout,
      { ...payer.scope, payerPersonId: payer.personId, deletedAt: null },
      { orderBy: { createdAt: 'desc' }, limit: RECENT_CHECKOUTS },
    ),
  ])
  return { items, total, checkouts: checkouts.map(checkoutSummary) }
}

/** One checkout of the payer, or null when it is not theirs (or unknown). */
export async function myCheckout(container: AwilixContainer, payer: Payer, id: string): Promise<Checkout | null> {
  return freshEm(container).findOne(Checkout, {
    id,
    ...payer.scope,
    payerPersonId: payer.personId,
    deletedAt: null,
  })
}

/** The charges of a checkout with their current status (M-09 lists what was paid). */
export async function checkoutCharges(
  container: AwilixContainer,
  payer: Payer,
  checkout: Checkout,
): Promise<{ id: string; description: string; status: string; amountDue: number }[]> {
  const rows = await findWithDecryption(
    freshEm(container),
    Charge,
    { id: { $in: checkout.chargeIds }, ...payer.scope, deletedAt: null },
    { orderBy: { dueDate: 'asc', id: 'asc' } },
    payer.scope,
  )
  return rows.map((row) => ({
    id: row.id,
    description: row.description,
    status: row.status,
    amountDue: amountDueOf(row),
  }))
}
