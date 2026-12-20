import { describe, expect, it } from '@jest/globals'
import {
  COACH_PAYMENTS_HREF,
  HAND_OVER_STATUSES,
  addReach,
  canHandOver,
  chargeBadgeShown,
  coachChargeBadge,
  coachChildBadge,
  coachPaymentsHref,
  childTotals,
  coachCashRefusal,
  describeCharge,
  effectiveFeeAccess,
  feeChargeVisible,
  filterChildren,
  groupFilterOf,
  groupTotals,
  handOverRefusal,
  orderChargeVisible,
  overdueByPayer,
  ownFirst,
  ownGroupIds,
  readCoachPaymentsUrl,
  reminderChannels,
  reminderReachability,
  tileGroupOf,
} from '../group-charges'

describe('groupFilterOf', () => {
  it('gives the club administrator every group', () => {
    expect(groupFilterOf([{ kind: 'self', ids: ['p'] }, { kind: 'club_admin' }])).toBeNull()
  })

  it("collects a coordinator's sections and a coach's groups, once each", () => {
    expect(
      groupFilterOf([
        { kind: 'coordinator', ids: ['s1'] },
        { kind: 'coach', ids: ['g1', 'o1'] },
        { kind: 'coach', ids: ['g1'] },
        { kind: 'coordinator' },
      ]),
    ).toEqual({ sectionIds: ['s1'], groupIds: ['g1', 'o1'] })
  })

  it('covers nothing for a member or a guardian', () => {
    expect(
      groupFilterOf([
        { kind: 'self', ids: ['p'] },
        { kind: 'guardian', ids: ['w'] },
      ]),
    ).toBeUndefined()
  })
})

describe('effectiveFeeAccess', () => {
  it('binds everyone but the club administrator to the setting', () => {
    expect(effectiveFeeAccess('view', true)).toBe('collect')
    expect(effectiveFeeAccess('view', false)).toBe('view')
    expect(effectiveFeeAccess('none', false)).toBe('none')
  })
})

describe('feeChargeVisible', () => {
  const fee = (
    status: 'open' | 'partially_paid' | 'paid' | 'cancelled' | 'forfeited',
    periodLabel: string,
    remaining: number,
  ) => ({
    status,
    periodLabel,
    remaining,
  })

  it('shows open fees of any period and the current one once paid', () => {
    expect(feeChargeVisible(fee('open', '2026-09', 100), '2026-11', 'collect')).toBe(true)
    expect(feeChargeVisible(fee('partially_paid', '2026-10', 50), '2026-11', 'view')).toBe(true)
    expect(feeChargeVisible(fee('paid', '2026-11', 0), '2026-11', 'collect')).toBe(true)
  })

  it('hides older paid fees, cancelled and forfeited ones and every fee with "none"', () => {
    expect(feeChargeVisible(fee('paid', '2026-10', 0), '2026-11', 'collect')).toBe(false)
    expect(feeChargeVisible(fee('open', '2026-11', 0), '2026-10', 'collect')).toBe(false)
    expect(feeChargeVisible(fee('cancelled', '2026-11', 100), '2026-11', 'collect')).toBe(false)
    expect(feeChargeVisible(fee('forfeited', '2026-11', 100), '2026-11', 'collect')).toBe(false)
    expect(feeChargeVisible(fee('open', '2026-11', 100), '2026-11', 'none')).toBe(false)
  })
})

describe('orderChargeVisible', () => {
  it('shows orders from the collection on until the campaign is completed and paid', () => {
    expect(orderChargeVisible('open', 'open')).toBe(true)
    expect(orderChargeVisible('delivered', 'paid')).toBe(true)
    expect(orderChargeVisible('completed', 'partially_paid')).toBe(true)
    expect(orderChargeVisible('completed', 'paid')).toBe(false)
  })

  it('hides drafts and cancelled or forfeited charges', () => {
    expect(orderChargeVisible('draft', 'open')).toBe(false)
    expect(orderChargeVisible('open', 'cancelled')).toBe(false)
    expect(orderChargeVisible('open', 'forfeited')).toBe(false)
  })
})

describe('coachCashRefusal', () => {
  it('takes cash for fees only with "collect" and never without a payer', () => {
    expect(coachCashRefusal({ kind: 'fee', payerPersonId: 'p' }, 'collect')).toBeNull()
    expect(coachCashRefusal({ kind: 'fee', payerPersonId: 'p' }, 'view')).toBe('coach_fee_cash_disabled')
    expect(coachCashRefusal({ kind: 'order', payerPersonId: 'p' }, 'none')).toBeNull()
    expect(coachCashRefusal({ kind: 'order', payerPersonId: null }, 'collect')).toBe('charge_payer_missing')
  })
})

describe('describeCharge', () => {
  const line = {
    id: 'c',
    kind: 'fee' as const,
    status: 'open' as const,
    dueDate: '2026-10-05',
    remaining: 15000,
    payerPersonId: 'p',
  }

  it('marks an overdue, collectible charge', () => {
    expect(describeCharge(line, 'collect', '2026-11-09')).toEqual({ ...line, overdue: true, collectible: true })
  })

  it('is not collectible when paid, view-only or without a payer', () => {
    expect(describeCharge({ ...line, status: 'paid', remaining: 0 }, 'collect', '2026-11-09')).toMatchObject({
      overdue: false,
      collectible: false,
    })
    expect(describeCharge(line, 'view', '2026-10-01')).toMatchObject({ overdue: false, collectible: false })
    expect(describeCharge({ ...line, payerPersonId: null }, 'collect', '2026-11-09').collectible).toBe(false)
  })
})

describe('childTotals and groupTotals', () => {
  it("sums a child's due, overdue and missing payer", () => {
    expect(
      childTotals([
        { remaining: 15000, overdue: true, payerPersonId: 'p' },
        { remaining: 8500, overdue: false, payerPersonId: null },
        { remaining: 0, overdue: false, payerPersonId: null },
      ]),
    ).toEqual({ due: 23500, overdue: true, payerMissing: true })
    expect(childTotals([])).toEqual({ due: 0, overdue: false, payerMissing: false })
  })

  it('counts the people to pay and overdue in a group', () => {
    expect(
      groupTotals([
        { due: 23500, overdue: true },
        { due: 15000, overdue: false },
        { due: 0, overdue: false },
      ]),
    ).toEqual({ totalDue: 38500, peopleToPay: 2, peopleOverdue: 1 })
  })
})

describe('coach badges', () => {
  it('names the badge of a charge line, overdue first', () => {
    expect(coachChargeBadge({ overdue: true, status: 'partially_paid' })).toBe('overdue')
    expect(coachChargeBadge({ overdue: false, status: 'paid' })).toBe('paid')
    expect(coachChargeBadge({ overdue: false, status: 'partially_paid' })).toBe('partially_paid')
    expect(coachChargeBadge({ overdue: false, status: 'open' })).toBe('open')
  })

  it('names the badge of a child card', () => {
    expect(coachChildBadge({ overdue: true, due: 15000 })).toBe('overdue')
    expect(coachChildBadge({ overdue: false, due: 0 })).toBe('paid')
    expect(coachChildBadge({ overdue: false, due: 15000 })).toBeNull()
  })

  it('shows a charge badge only when it differs from the child card', () => {
    expect(chargeBadgeShown('overdue', 'overdue')).toBe(false)
    expect(chargeBadgeShown('paid', 'paid')).toBe(false)
    expect(chargeBadgeShown('open', 'overdue')).toBe(true)
    expect(chargeBadgeShown('partially_paid', null)).toBe(true)
  })
})

describe('filterChildren', () => {
  it('keeps everyone or only those with something due', () => {
    const children = [
      { id: 'a', due: 0 },
      { id: 'b', due: 100 },
    ]
    expect(filterChildren(children, false)).toEqual(children)
    expect(filterChildren(children, true)).toEqual([{ id: 'b', due: 100 }])
  })
})

describe('overdueByPayer', () => {
  it('groups overdue charges with a payer and something left by payer', () => {
    const a = { id: 'a', overdue: true, remaining: 100, payerPersonId: 'p1' }
    const b = { id: 'b', overdue: true, remaining: 100, payerPersonId: 'p2' }
    const c = { id: 'c', overdue: true, remaining: 50, payerPersonId: 'p1' }
    const skipped = [
      { id: 'd', overdue: false, remaining: 100, payerPersonId: 'p1' },
      { id: 'e', overdue: true, remaining: 0, payerPersonId: 'p1' },
      { id: 'f', overdue: true, remaining: 100, payerPersonId: null },
    ]
    expect([...overdueByPayer([a, ...skipped, b, c]).entries()]).toEqual([
      ['p1', [a, c]],
      ['p2', [b]],
    ])
  })
})

describe('reminderChannels', () => {
  it('reaches a payer by e-mail with an address and in the app with an account', () => {
    expect(reminderChannels({ email: 'payer@example.com', userId: 'u1' })).toEqual(['email', 'in_app'])
    expect(reminderChannels({ email: 'payer@example.com', userId: null })).toEqual(['email'])
    expect(reminderChannels({ email: null, userId: 'u1' })).toEqual(['in_app'])
  })

  it('reaches nobody without an address and an account, or without a contact', () => {
    expect(reminderChannels({ email: null, userId: null })).toEqual([])
    expect(reminderChannels({})).toEqual([])
    expect(reminderChannels(undefined)).toEqual([])
    expect(reminderChannels(null)).toEqual([])
  })
})

describe('addReach', () => {
  it('counts sent payers, those reached only in the app, and the unreachable', () => {
    const empty = { sent: 0, withoutEmail: 0, unreachable: 0 }
    const reach = [['email', 'in_app'], ['email'], ['in_app'], []].reduce(
      (acc, channels) => addReach(acc, channels as ('email' | 'in_app')[]),
      empty,
    )
    expect(reach).toEqual({ sent: 3, withoutEmail: 1, unreachable: 1 })
    expect(empty).toEqual({ sent: 0, withoutEmail: 0, unreachable: 0 })
  })
})

describe('reminderReachability', () => {
  const charge = (payerPersonId: string | null, overdue = true, remaining = 100) => ({
    overdue,
    remaining,
    payerPersonId,
  })

  it('is none without a payer of an overdue charge', () => {
    expect(reminderReachability([charge(null), charge('p1', false), charge('p2', true, 0)], ['p1'])).toBe('none')
  })

  it('tells whether all, some or none of the payers are reachable', () => {
    const charges = [charge('p1'), charge('p2'), charge('p1')]
    expect(reminderReachability(charges, [])).toBe('all')
    expect(reminderReachability(charges, ['p3'])).toBe('all')
    expect(reminderReachability(charges, ['p2'])).toBe('some')
    expect(reminderReachability(charges, ['p1', 'p2'])).toBe('nobody')
  })
})

describe('handOverRefusal and canHandOver', () => {
  const base = { campaignStatus: 'delivered' as const, handedOver: false, remaining: 0, confirmUnpaid: false }

  it('hands over a paid kit after the delivery', () => {
    expect(HAND_OVER_STATUSES).toEqual(['delivered', 'completed'])
    expect(handOverRefusal(base)).toBeNull()
    expect(handOverRefusal({ ...base, campaignStatus: 'completed' })).toBeNull()
    expect(canHandOver('delivered', false)).toBe(true)
  })

  it('refuses before the delivery and a second time', () => {
    expect(handOverRefusal({ ...base, campaignStatus: 'ordered' })).toBe('order_not_delivered')
    expect(handOverRefusal({ ...base, handedOver: true })).toBe('order_already_handed_over')
    expect(canHandOver('closed', false)).toBe(false)
    expect(canHandOver('delivered', true)).toBe(false)
  })

  it('hands over an unpaid kit only after the warning', () => {
    expect(handOverRefusal({ ...base, remaining: 100 })).toBe('order_unpaid_confirm_required')
    expect(handOverRefusal({ ...base, remaining: 100, confirmUnpaid: true })).toBeNull()
  })
})

describe('own groups (REQ-C12, #300)', () => {
  it("takes the coach's groups, not the coordinator's sections", () => {
    expect([
      ...ownGroupIds([
        { kind: 'coordinator', ids: ['s1'] },
        { kind: 'coach', ids: ['g1', 'g2'] },
        { kind: 'coach', ids: ['g1'] },
        { kind: 'club_admin' },
      ]),
    ]).toEqual(['g1', 'g2'])
    expect(ownGroupIds([{ kind: 'club_admin' }]).size).toBe(0)
  })

  it('lists the own groups first, each part in its order', () => {
    const groups = [
      { id: 'a', own: false },
      { id: 'b', own: true },
      { id: 'c', own: false },
      { id: 'd', own: true },
    ]
    expect(ownFirst(groups).map((group) => group.id)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe("M-18's address (REQ-C12, #300)", () => {
  const read = (query: string) => {
    const params = new URLSearchParams(query)
    return readCoachPaymentsUrl((key) => params.get(key))
  }

  it('reads the group and the "To pay" filter', () => {
    expect(read('group=g1&due=1')).toEqual({ groupId: 'g1', due: true })
    expect(read('group=%20&due=true')).toEqual({ groupId: null, due: false })
    expect(read('')).toEqual({ groupId: null, due: false })
  })

  it('writes only what is set', () => {
    expect(coachPaymentsHref({ groupId: 'g1', due: true })).toBe(`${COACH_PAYMENTS_HREF}?group=g1&due=1`)
    expect(coachPaymentsHref({ groupId: 'g1', due: false })).toBe(`${COACH_PAYMENTS_HREF}?group=g1`)
    expect(coachPaymentsHref({ groupId: null, due: true })).toBe(`${COACH_PAYMENTS_HREF}?due=1`)
    expect(coachPaymentsHref({ groupId: null, due: false })).toBe(COACH_PAYMENTS_HREF)
  })

  it('opens the Today tile on the own group with people to pay', () => {
    expect(
      tileGroupOf([
        { id: 'section', own: false, peopleToPay: 3 },
        { id: 'quiet', own: true, peopleToPay: 0 },
        { id: 'busy', own: true, peopleToPay: 2 },
      ]),
    ).toBe('busy')
    expect(
      tileGroupOf([
        { id: 'section', own: false, peopleToPay: 3 },
        { id: 'quiet', own: true, peopleToPay: 0 },
      ]),
    ).toBe('quiet')
    expect(tileGroupOf([{ id: 'section', own: false, peopleToPay: 0 }])).toBe('section')
    expect(tileGroupOf([])).toBeNull()
  })
})
