// The prices block of the public section page (payments spec REQ-026, TEST-038; club spec DD-28, Q-024; issue #112,
// E07-S05): for each public group of the section, the fee schedules valid on the club's today — amount in grosz and
// period — and the sibling discount that covers the fee's period. Only what a guest may see: no fee or rule name, no
// custom discount (those name persons), no charge. A course fee (course fees spec REQ-CF05, #1489) is shown from the
// day it is saved until its term ends, with its sessions and term, and the number of instalments when the club split it
// (REQ-CF05 phase 3 wording, #1640). Pure: the rows and the club's today are passed in.
import { isActiveAt, type CalendarDate } from '@vereino/core'
import { FEE_PERIODS, type DiscountConditions, type DiscountKind, type FeePeriod } from './payments-rules'

/** A fee schedule row as the provider reads it. */
export type PublicFeeRow = {
  groupId: string | null
  amount: number
  period: FeePeriod
  validFrom: CalendarDate
  validTo: CalendarDate | null
  /** A course fee's number of sessions; null for other periods. */
  sessionCount?: number | null
  /** A course fee's number of instalments (2–12, REQ-CF08); null or absent for one payment. */
  instalmentCount?: number | null
}

/** A discount rule row as the provider reads it. */
export type PublicDiscountRuleRow = {
  kind: DiscountKind
  percent: number | null
  conditions: DiscountConditions
  validFrom: CalendarDate
  validTo: CalendarDate | null
}

/** One fee on a group card: grosz, the period and the sibling discount in whole percent (null without one). */
export type PublicFee = {
  amount: number
  currency: 'PLN'
  period: FeePeriod
  siblingDiscountPercent: number | null
  /** A course fee's sessions and term (`period` `course` only). */
  course?: PublicCourse
}

/**
 * A course on a group card: "{price} for {N} sessions, {start}–{end}", and "or in {k} instalments" when the fee is split
 * (`instalmentCount`, absent for one payment; #1640). Only the count: amounts and due dates stay off public pages.
 */
export type PublicCourse = {
  sessionCount: number
  startsOn: CalendarDate
  endsOn: CalendarDate
  instalmentCount?: number
}

export type PublicGroupPrices = { groupId: string; fees: PublicFee[] }

/** The `prices` block of a section page; null when no public group has a valid fee. */
export type PublicPricesBlock = { groups: PublicGroupPrices[] }

/** The most favorable sibling percent valid today for a fee period, or null. */
export function siblingPercentFor(
  rules: readonly PublicDiscountRuleRow[],
  period: FeePeriod,
  today: CalendarDate,
): number | null {
  let best: number | null = null
  for (const rule of rules) {
    if (rule.kind !== 'sibling' || rule.percent === null) continue
    if (!rule.conditions.feePeriods.includes(period)) continue
    if (!isActiveAt({ validFrom: rule.validFrom, validTo: rule.validTo }, today)) continue
    if (best === null || rule.percent > best) best = rule.percent
  }
  return best
}

/**
 * Whether a fee is on the public page today: a fee valid today, or a course fee whose term has not ended (it is sold
 * before the term starts).
 */
export function publicFeeShown(fee: PublicFeeRow, today: CalendarDate): boolean {
  if (fee.period === 'course') return Boolean(fee.validTo && fee.sessionCount) && today <= (fee.validTo as string)
  return isActiveAt({ validFrom: fee.validFrom, validTo: fee.validTo }, today)
}

/**
 * The prices of the public groups, in the groups' order: each group's fees shown today, ordered by period
 * (monthly, one-off, per session, course) and amount; a group without a shown fee is left out.
 */
export function publicPricesBlock(
  groupIds: readonly string[],
  fees: readonly PublicFeeRow[],
  rules: readonly PublicDiscountRuleRow[],
  today: CalendarDate,
): PublicPricesBlock | null {
  const groups: PublicGroupPrices[] = []
  for (const groupId of new Set(groupIds)) {
    const own = fees
      .filter((fee) => fee.groupId === groupId && publicFeeShown(fee, today))
      .sort((a, b) => FEE_PERIODS.indexOf(a.period) - FEE_PERIODS.indexOf(b.period) || a.amount - b.amount)
    if (own.length === 0) continue
    groups.push({
      groupId,
      fees: own.map((fee) => ({
        amount: fee.amount,
        currency: 'PLN',
        period: fee.period,
        siblingDiscountPercent: siblingPercentFor(rules, fee.period, today),
        ...(fee.period === 'course'
          ? {
              course: {
                sessionCount: fee.sessionCount as number,
                startsOn: fee.validFrom,
                endsOn: fee.validTo as string,
                ...(fee.instalmentCount && fee.instalmentCount > 1 ? { instalmentCount: fee.instalmentCount } : {}),
              },
            }
          : {}),
      })),
    })
  }
  return groups.length > 0 ? { groups } : null
}
