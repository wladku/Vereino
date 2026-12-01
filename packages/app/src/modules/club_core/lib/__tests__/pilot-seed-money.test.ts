import { describe, expect, it } from '@jest/globals'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import {
  PILOT_FEE_DUE_DAY,
  PILOT_UNPAID_CHARGES,
  buildPilotMoney,
  feeAmount,
  periodOf,
  pilotMoneyCounts,
  pilotMoneyKeys,
  previousPeriod,
  unpaidChildren,
} from '../pilot-seed/money'
import { seededRng } from '../pilot-seed/names'
import { buildPilotPlan } from '../pilot-seed/plan'
import { parsePilotProfile, type PilotProfile } from '../pilot-seed/profile'

function profile(change?: (raw: Record<string, unknown>) => void): PilotProfile {
  const raw = structuredClone(exampleJson) as Record<string, unknown>
  change?.(raw)
  const parsed = parsePilotProfile(JSON.stringify(raw))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.profile
}

describe('pilot fee periods and amounts', () => {
  it('takes the month of a date and the month before, across the year end', () => {
    expect(periodOf('2026-12-01')).toBe('2026-12')
    expect(previousPeriod('2026-12')).toBe('2026-11')
    expect(previousPeriod('2027-01')).toBe('2026-12')
  })

  it('turns the profile fee in PLN into grosz', () => {
    expect(feeAmount({ monthlyFee: 120 })).toBe(12000)
    expect(feeAmount({ monthlyFee: 99.99 })).toBe(9999)
    expect(feeAmount({ monthlyFee: 0 })).toBe(0)
  })
})

describe('unpaidChildren', () => {
  const charged = [
    { childKey: 'child:1:1', guardianKey: 'person:test_parent' },
    { childKey: 'child:1:2', guardianKey: 'guardian:1:2' },
    { childKey: 'child:1:3', guardianKey: 'guardian:1:3' },
    { childKey: 'child:2:1', guardianKey: 'person:test_parent' },
    { childKey: 'child:2:2', guardianKey: 'guardian:2:2' },
  ]

  it('chooses distinct children outside the test parent’s care, in plan order', () => {
    const chosen = unpaidChildren(seededRng('x'), charged, 'person:test_parent', 2)
    expect(chosen).toHaveLength(2)
    expect(chosen.some((key) => key === 'child:1:1' || key === 'child:2:1')).toBe(false)
    expect(chosen).toEqual([...chosen].sort())
  })

  it('chooses fewer when fewer children qualify', () => {
    expect(unpaidChildren(seededRng('x'), charged, 'person:test_parent', 5)).toEqual([
      'child:1:2',
      'child:1:3',
      'child:2:2',
    ])
  })
})

describe('buildPilotMoney (pilot club seed spec PL-REQ-10)', () => {
  const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')
  const { money } = plan

  it('is deterministic per slug', () => {
    expect(buildPilotPlan('orly-testowo', profile(), '2026-12-01').money).toEqual(money)
  })

  it('gives each group a monthly fee due on the 10th, valid from the previous month', () => {
    expect(money.fees).toEqual([
      {
        key: 'fee:1',
        groupKey: 'group:1',
        name: 'Składka miesięczna – Żaki',
        amount: 12000,
        dueDay: PILOT_FEE_DUE_DAY,
        validFrom: '2026-11-01',
      },
      {
        key: 'fee:2',
        groupKey: 'group:2',
        name: 'Składka miesięczna – Orliki',
        amount: 15000,
        dueDay: PILOT_FEE_DUE_DAY,
        validFrom: '2026-11-01',
      },
    ])
    expect(money.generations).toEqual([
      { key: 'generation:2026-11', period: '2026-11' },
      { key: 'generation:2026-12', period: '2026-12' },
    ])
  })

  it('pays the previous month in its first ten days except three, never the test parent’s, and leaves this month open', () => {
    const previous = money.charges.filter((charge) => charge.period === '2026-11')
    const current = money.charges.filter((charge) => charge.period === '2026-12')
    expect(previous).toHaveLength(18)
    expect(current).toHaveLength(18)
    expect(current.every((charge) => charge.payment === null)).toBe(true)
    const unpaid = previous.filter((charge) => charge.payment === null).map((charge) => charge.childKey)
    expect(unpaid).toEqual(money.unpaidChildKeys)
    expect(unpaid).toHaveLength(PILOT_UNPAID_CHARGES)
    expect(unpaid).not.toContain('child:1:1')
    expect(unpaid).not.toContain('child:2:1')
    for (const charge of previous.filter((entry) => entry.payment)) {
      const payment = charge.payment as NonNullable<typeof charge.payment>
      expect(payment.key).toBe(charge.key.replace('charge:', 'payment:'))
      expect(payment.paidOn >= '2026-11-01' && payment.paidOn <= '2026-11-10').toBe(true)
      expect(payment.reference === null).toBe(payment.method === 'cash')
    }
    const methods = new Set(previous.flatMap((charge) => (charge.payment ? [charge.payment.method] : [])))
    expect(methods).toEqual(new Set(['transfer', 'cash']))
    expect(previous[0]).toMatchObject({ key: 'charge:1:1:2026-11', feeKey: 'fee:1', childKey: 'child:1:1' })
  })

  it('lists unique keys and counts', () => {
    const keys = pilotMoneyKeys(money)
    expect(new Set(keys).size).toBe(keys.length)
    const counts = pilotMoneyCounts(money)
    expect(counts).toMatchObject({ fees: 2, chargeGenerations: 2, charges: 36, payments: 15, unpaidCharges: 3 })
    expect(counts.cashPayments).toBeGreaterThan(0)
    expect(counts.cashPayments).toBeLessThan(15)
  })

  it('bills no group whose fee is 0 and generates nothing when no group pays', () => {
    const free = buildPilotMoney({
      slug: 'free',
      anchorDate: '2027-01-05',
      groups: plan.groups.map((group) => ({ ...group, monthlyFee: group.index === 1 ? 0 : group.monthlyFee })),
      persons: plan.persons,
      guardianships: plan.guardianships,
      testParentKey: 'person:test_parent',
    })
    expect(free.previousPeriod).toBe('2026-12')
    expect(free.fees.map((fee) => fee.key)).toEqual(['fee:2'])
    expect(free.charges.every((charge) => charge.feeKey === 'fee:2')).toBe(true)
    const none = buildPilotMoney({
      slug: 'free',
      anchorDate: '2027-01-05',
      groups: plan.groups.map((group) => ({ ...group, monthlyFee: 0 })),
      persons: plan.persons,
      guardianships: plan.guardianships,
      testParentKey: 'person:test_parent',
    })
    expect(none).toMatchObject({ fees: [], generations: [], charges: [], unpaidChildKeys: [] })
  })
})
