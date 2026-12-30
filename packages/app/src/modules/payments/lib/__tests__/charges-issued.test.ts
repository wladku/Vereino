import { describe, expect, it } from '@jest/globals'
import {
  MAX_ISSUED_LINES,
  chargesIssuedKey,
  chargesIssuedNoticeDue,
  issuedBatches,
  type IssuedCharge,
} from '../charges-issued'

const charge = (overrides: Partial<IssuedCharge> & Pick<IssuedCharge, 'id'>): IssuedCharge => ({
  payerPersonId: 'payer-a',
  personId: 'child-1',
  description: 'Żaki — 2027-01',
  amountDue: 10000,
  dueDate: '2027-01-10',
  ...overrides,
})

describe('chargesIssuedNoticeDue', () => {
  it('announces the club’s current month and later ones', () => {
    expect(chargesIssuedNoticeDue('2027-01', '2027-01-01')).toBe(true)
    expect(chargesIssuedNoticeDue('2027-01', '2027-01-31')).toBe(true)
    expect(chargesIssuedNoticeDue('2027-02', '2027-01-31')).toBe(true)
  })

  it('never announces a back-filled earlier month', () => {
    expect(chargesIssuedNoticeDue('2026-12', '2027-01-01')).toBe(false)
  })
})

describe('chargesIssuedKey', () => {
  it('is one key per month and payer', () => {
    expect(chargesIssuedKey('2027-01', 'payer-a')).toBe('payments:charges-issued:2027-01:payer-a')
    expect(chargesIssuedKey('2027-01', 'payer-a')).not.toBe(chargesIssuedKey('2027-02', 'payer-a'))
  })
})

describe('issuedBatches', () => {
  it('groups the run’s charges by payer, one batch each, with the total and the children', () => {
    const batches = issuedBatches([
      charge({ id: 'c2', personId: 'child-2', description: 'Orliki — 2027-01', amountDue: 9000 }),
      charge({ id: 'c1' }),
      charge({ id: 'c3', payerPersonId: 'payer-b', personId: 'child-3' }),
    ])
    expect([...batches.keys()]).toEqual(['payer-a', 'payer-b'])
    const a = batches.get('payer-a')
    expect(a?.listed.map((row) => row.id)).toEqual(['c2', 'c1'])
    expect(a?.total).toBe(19000)
    expect(a?.personIds).toEqual(['child-2', 'child-1'])
    expect(batches.get('payer-b')?.personIds).toEqual(['child-3'])
  })

  it('orders by due date, then description, then id', () => {
    const batch = issuedBatches([
      charge({ id: 'b', dueDate: '2027-01-15' }),
      charge({ id: 'z', dueDate: '2027-01-10', description: 'A' }),
      charge({ id: 'y', dueDate: '2027-01-10', description: 'A' }),
      charge({ id: 'x', dueDate: '2027-01-10', description: 'B' }),
    ]).get('payer-a')
    expect(batch?.listed.map((row) => row.id)).toEqual(['y', 'z', 'x', 'b'])
  })

  it('leaves out charges without a payer or with nothing to pay', () => {
    const batches = issuedBatches([
      charge({ id: 'c1', payerPersonId: null }),
      charge({ id: 'c2', amountDue: 0 }),
      charge({ id: 'c3', personId: null }),
    ])
    expect([...batches.keys()]).toEqual(['payer-a'])
    expect(batches.get('payer-a')?.listed.map((row) => row.id)).toEqual(['c3'])
    expect(batches.get('payer-a')?.personIds).toEqual([])
  })

  it('lists at most the template’s limit, while the total covers every charge', () => {
    const many = Array.from({ length: MAX_ISSUED_LINES + 2 }, (_, index) =>
      charge({ id: `c${String(index).padStart(3, '0')}`, amountDue: 100 }),
    )
    const batch = issuedBatches(many).get('payer-a')
    expect(batch?.listed).toHaveLength(MAX_ISSUED_LINES)
    expect(batch?.total).toBe(100 * (MAX_ISSUED_LINES + 2))
  })

  it('is empty for no charges', () => {
    expect(issuedBatches([]).size).toBe(0)
  })
})
