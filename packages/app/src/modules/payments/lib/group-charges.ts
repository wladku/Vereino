// Pure rules of "My groups' payments", phase 4 step 10, the coach part (payments spec *Domain Vocabulary* → Group
// charges, DD-31, DD-32; REQ-033, TEST-045; issue #117 E07-S10; UX concept M-18): which groups a coach or coordinator
// sees, which charges of a group's child are shown (fees of the group's fee schedule per the club's "Coaches and
// payments" setting, orders of campaigns covering the group), whether cash may be accepted for a charge, the child's
// and the group's totals, the "To pay" filter, whose overdue charges a reminder goes to, when a kit may be handed
// over, which groups are the caller's own and M-18's address (REQ-C12, #300). Time is a parameter (engineering
// standards S3.5); nothing here reads the database.
import type { CalendarDate, Scope } from '@vereino/core'
import { OPEN_CHARGE_STATUSES, isOverdue } from './charge-ledger'
import type { CampaignStatus } from './order-campaigns'
import type { ChargeStatus, CoachFeeAccess } from './payments-rules'

/** The kinds of charge "My groups' payments" shows. */
export type GroupChargeKind = 'fee' | 'order'

/** The groups a scope covers: `null` = every group (club administrator), `undefined` = none. */
export type GroupFilter = { sectionIds: string[]; groupIds: string[] } | null | undefined

function grantIds(scope: Scope, kind: 'coordinator' | 'coach'): string[] {
  return [...new Set(scope.flatMap((grant) => (grant.kind === kind ? [...(grant.ids ?? [])] : [])))]
}

/**
 * The groups a caller sees on M-18: every group for the club administrator, the groups of a coordinator's sections and
 * the groups a coach leads (a coach grant also carries session ids, which match no group); none for anyone else.
 */
export function groupFilterOf(scope: Scope): GroupFilter {
  if (scope.some((grant) => grant.kind === 'club_admin')) return null
  const sectionIds = grantIds(scope, 'coordinator')
  const groupIds = grantIds(scope, 'coach')
  return sectionIds.length === 0 && groupIds.length === 0 ? undefined : { sectionIds, groupIds }
}

/**
 * What the club lets a coach do with membership fees (DD-32): the club administrator is not bound by the setting (it
 * is the treasurer's work, D-030); anyone else gets the club's `coach_fee_access`.
 */
export function effectiveFeeAccess(setting: CoachFeeAccess, clubAdmin: boolean): CoachFeeAccess {
  return clubAdmin ? 'collect' : setting
}

/**
 * A membership fee charge is shown while something remains to pay on it (current period or overdue), and the current
 * period's charge also once paid; a cancelled or forfeited charge never. Nothing with `coach_fee_access = none`.
 */
export function feeChargeVisible(
  charge: { status: ChargeStatus; periodLabel: string | null; remaining: number },
  currentPeriod: string,
  access: CoachFeeAccess,
): boolean {
  if (access === 'none' || charge.status === 'cancelled' || charge.status === 'forfeited') return false
  return (OPEN_CHARGE_STATUSES.includes(charge.status) && charge.remaining > 0) || charge.periodLabel === currentPeriod
}

/**
 * An order charge is shown once the campaign collects orders (not a draft), until the campaign is completed and the
 * charge paid; a cancelled charge (a cancelled order) never.
 */
export function orderChargeVisible(campaignStatus: CampaignStatus, chargeStatus: ChargeStatus): boolean {
  if (campaignStatus === 'draft' || chargeStatus === 'cancelled' || chargeStatus === 'forfeited') return false
  return !(campaignStatus === 'completed' && chargeStatus === 'paid')
}

export type CoachCashRefusal = 'coach_fee_cash_disabled' | 'charge_payer_missing'

/**
 * Why cash may not be accepted for a shown charge, or null: a membership fee only with `coach_fee_access = collect`
 * (403), and never a charge without a payer — "a matter for the treasurer" (422). Paid charges are refused later by
 * the shared cash rules (`cashRefusal`).
 */
export function coachCashRefusal(
  charge: { kind: GroupChargeKind; payerPersonId: string | null },
  access: CoachFeeAccess,
): CoachCashRefusal | null {
  if (charge.kind === 'fee' && access !== 'collect') return 'coach_fee_cash_disabled'
  return charge.payerPersonId ? null : 'charge_payer_missing'
}

export type GroupChargeLine = {
  kind: GroupChargeKind
  status: ChargeStatus
  dueDate: CalendarDate
  remaining: number
  payerPersonId: string | null
}

/** A shown charge with what the screen derives: overdue and whether "Accept cash" may select it. */
export function describeCharge<T extends GroupChargeLine>(
  charge: T,
  access: CoachFeeAccess,
  today: CalendarDate,
): T & { overdue: boolean; collectible: boolean } {
  return {
    ...charge,
    overdue: isOverdue(charge, today),
    collectible: charge.remaining > 0 && coachCashRefusal(charge, access) === null,
  }
}

export type ChildTotals = { due: number; overdue: boolean; payerMissing: boolean }

/** A child's total still to pay, whether any charge is overdue and whether a charge with something due has no payer. */
export function childTotals(
  charges: readonly { remaining: number; overdue: boolean; payerPersonId: string | null }[],
): ChildTotals {
  return {
    due: charges.reduce((sum, charge) => sum + charge.remaining, 0),
    overdue: charges.some((charge) => charge.overdue),
    payerMissing: charges.some((charge) => charge.remaining > 0 && !charge.payerPersonId),
  }
}

export type GroupTotals = { totalDue: number; peopleToPay: number; peopleOverdue: number }

/** The group card: the total due, how many children have something to pay and how many have an overdue charge. */
export function groupTotals(children: readonly Pick<ChildTotals, 'due' | 'overdue'>[]): GroupTotals {
  return {
    totalDue: children.reduce((sum, child) => sum + child.due, 0),
    peopleToPay: children.filter((child) => child.due > 0).length,
    peopleOverdue: children.filter((child) => child.overdue).length,
  }
}

export type CoachBadge = 'overdue' | 'paid' | 'partially_paid' | 'open'

/** The status badge of one charge line on the coach page: overdue wins over the stored status. */
export function coachChargeBadge(charge: { overdue: boolean; status: string }): CoachBadge {
  if (charge.overdue) return 'overdue'
  if (charge.status === 'paid' || charge.status === 'partially_paid') return charge.status
  return 'open'
}

/** The badge the child card itself shows: "Overdue" when a charge is overdue, "Paid" when nothing is due. */
export function coachChildBadge(child: { overdue: boolean; due: number }): CoachBadge | null {
  if (child.overdue) return 'overdue'
  return child.due > 0 ? null : 'paid'
}

/**
 * A charge line repeats no badge its child card already shows (#1466): nine overdue children read as nine "Overdue"
 * badges, not one per child and one per charge.
 */
export function chargeBadgeShown(charge: CoachBadge, child: CoachBadge | null): boolean {
  return charge !== child
}

/** "Everyone" keeps every child with a shown charge; "To pay" only those with something due. */
export function filterChildren<T extends { due: number }>(children: readonly T[], dueOnly: boolean): T[] {
  return dueOnly ? children.filter((child) => child.due > 0) : [...children]
}

/** The overdue charges with a payer, by payer, in the order given: one reminder per payer ("Send reminder"). */
export function overdueByPayer<T extends { overdue: boolean; remaining: number; payerPersonId: string | null }>(
  charges: readonly T[],
): Map<string, T[]> {
  const byPayer = new Map<string, T[]>()
  for (const charge of charges) {
    if (!charge.overdue || charge.remaining <= 0 || !charge.payerPersonId) continue
    byPayer.set(charge.payerPersonId, [...(byPayer.get(charge.payerPersonId) ?? []), charge])
  }
  return byPayer
}

export type ReminderChannel = 'email' | 'in_app'

/**
 * The channels an overdue reminder reaches a payer on (#301, #1799): e-mail when they have an address, in the app when
 * they have an account. None: the payer is unreachable and only a call or a word in person reaches them.
 */
export function reminderChannels(
  contact: { email?: string | null; userId?: string | null } | null | undefined,
): ReminderChannel[] {
  return [...(contact?.email ? (['email'] as const) : []), ...(contact?.userId ? (['in_app'] as const) : [])]
}

/**
 * What "Send reminder" did (#1799): `sent` payers got it, `withoutEmail` of them only in the app (no e-mail address),
 * `unreachable` payers have neither an address nor an account and got nothing.
 */
export type ReminderReach = { sent: number; withoutEmail: number; unreachable: number }

/** Counts one payer's channels into the reach of a "Send reminder". */
export function addReach(reach: ReminderReach, channels: readonly ReminderChannel[]): ReminderReach {
  if (channels.length === 0) return { ...reach, unreachable: reach.unreachable + 1 }
  return {
    ...reach,
    sent: reach.sent + 1,
    withoutEmail: reach.withoutEmail + (channels.includes('email') ? 0 : 1),
  }
}

/**
 * Whether "Send reminder" reaches anyone, before it is sent (#1799): `none` when the child has no payer to remind,
 * `nobody` when every payer of the overdue charges is unreachable, `some` when only part of them is, `all` otherwise.
 */
export function reminderReachability(
  charges: readonly { overdue: boolean; remaining: number; payerPersonId: string | null }[],
  unreachablePayerIds: readonly string[],
): 'none' | 'nobody' | 'some' | 'all' {
  const payers = [...overdueByPayer(charges).keys()]
  if (payers.length === 0) return 'none'
  const unreachable = payers.filter((id) => unreachablePayerIds.includes(id)).length
  if (unreachable === 0) return 'all'
  return unreachable === payers.length ? 'nobody' : 'some'
}

/** The campaign stages after the delivery, when kits are at the club and may be handed over. */
export const HAND_OVER_STATUSES: readonly CampaignStatus[] = ['delivered', 'completed']

export type HandOverRefusal = 'order_not_delivered' | 'order_already_handed_over' | 'order_unpaid_confirm_required'

/**
 * Why a kit may not be handed over, or null: not before the delivery (409), not twice (409), and an unpaid kit only
 * after the warning was confirmed (409 until `confirmUnpaid`; the charge stays open).
 */
export function handOverRefusal(input: {
  campaignStatus: CampaignStatus
  handedOver: boolean
  remaining: number
  confirmUnpaid: boolean
}): HandOverRefusal | null {
  if (!HAND_OVER_STATUSES.includes(input.campaignStatus)) return 'order_not_delivered'
  if (input.handedOver) return 'order_already_handed_over'
  return input.remaining > 0 && !input.confirmUnpaid ? 'order_unpaid_confirm_required' : null
}

/** A child's order with its campaign may be handed over now (the row action is shown). */
export function canHandOver(campaignStatus: CampaignStatus, handedOver: boolean): boolean {
  return HAND_OVER_STATUSES.includes(campaignStatus) && !handedOver
}

/**
 * The groups the caller leads as a coach (REQ-C12): M-18 lists them first and marks every other group it shows — a
 * coordinator's section, the administrator's club — with "(section)".
 */
export function ownGroupIds(scope: Scope): Set<string> {
  return new Set(grantIds(scope, 'coach'))
}

/** The groups with the caller's own first, each part in its given order. */
export function ownFirst<T extends { own: boolean }>(groups: readonly T[]): T[] {
  return [...groups.filter((group) => group.own), ...groups.filter((group) => !group.own)]
}

/** M-18's address: `/club/coach/payments`, with `?group=` and `&due=1` ("To pay") when set (REQ-C12). */
export const COACH_PAYMENTS_HREF = '/club/coach/payments'

export type CoachPaymentsUrlState = { groupId: string | null; due: boolean }

/** The M-18 state a link or a reload carries: the group (`group`) and the "To pay" filter (`due=1`). */
export function readCoachPaymentsUrl(get: (key: string) => string | null): CoachPaymentsUrlState {
  const groupId = get('group')?.trim()
  return { groupId: groupId ? groupId : null, due: get('due') === '1' }
}

export function coachPaymentsHref(state: CoachPaymentsUrlState): string {
  const params = new URLSearchParams()
  if (state.groupId) params.set('group', state.groupId)
  if (state.due) params.set('due', '1')
  const query = params.toString()
  return query ? `${COACH_PAYMENTS_HREF}?${query}` : COACH_PAYMENTS_HREF
}

/**
 * The group the Today tile opens M-18 on (REQ-C12): the caller's own group with people to pay, else their first own
 * group, else the first group they see; none without groups.
 */
export function tileGroupOf(groups: readonly { id: string; own: boolean; peopleToPay: number }[]): string | null {
  const own = groups.filter((group) => group.own)
  return (own.find((group) => group.peopleToPay > 0) ?? own[0] ?? groups[0])?.id ?? null
}
