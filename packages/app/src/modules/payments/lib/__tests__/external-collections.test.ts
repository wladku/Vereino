import { describe, expect, it } from '@jest/globals'
import { settledStatus } from '../charge-ledger'
import { checkoutRefusal } from '../checkout-rules'
import {
  COLLECTOR_KEY_PATTERN,
  EXTERNAL_COLLECTION_METHODS,
  GROUP_CHARGE_LIST_STATUSES,
  externalCollectionRefusal,
  groupChargeEntries,
  listedGroupCharge,
  settlingPayment,
  takesReceiptNumber,
  type CollectibleCharge,
  type GroupChargeSource,
  type LedgerRow,
} from '../external-collections'

const TODAY = '2026-12-21'
const open: CollectibleCharge = { status: 'open', sourceType: 'fee', remaining: 10000 }

describe('externalCollectionRefusal (PC-5)', () => {
  it('accepts a payment up to what remains, on or before the club day', () => {
    expect(externalCollectionRefusal({ charge: open, amount: 10000, paidOn: TODAY, today: TODAY })).toBeNull()
    expect(externalCollectionRefusal({ charge: open, amount: 4000, paidOn: '2026-12-01', today: TODAY })).toBeNull()
    expect(
      externalCollectionRefusal({
        charge: { status: 'partially_paid', sourceType: 'order', remaining: 500 },
        amount: 500,
        paidOn: TODAY,
        today: TODAY,
      }),
    ).toBeNull()
  })

  it('refuses an unknown charge and one paid to the facility owner', () => {
    expect(externalCollectionRefusal({ charge: null, amount: 1, paidOn: TODAY, today: TODAY })).toBe(
      'cash_charges_invalid',
    )
    expect(
      externalCollectionRefusal({ charge: { ...open, sourceType: 'rental' }, amount: 1, paidOn: TODAY, today: TODAY }),
    ).toBe('cash_charges_invalid')
  })

  it('keeps the refusals of "Accept cash" for one charge', () => {
    const refuse = (charge: CollectibleCharge, amount = 100, paidOn = TODAY) =>
      externalCollectionRefusal({ charge, amount, paidOn, today: TODAY })
    expect(refuse({ ...open, status: 'cancelled', remaining: 0 })).toBe('charge_not_payable')
    expect(refuse({ ...open, status: 'forfeited' })).toBe('charge_not_payable')
    expect(refuse({ ...open, status: 'paid', remaining: 0 })).toBe('charge_already_paid')
    expect(refuse({ ...open, status: 'partially_paid', remaining: 0 })).toBe('charge_already_paid')
    expect(refuse(open, 10001)).toBe('cash_exceeds_selected')
    expect(refuse(open, 100, '2026-12-22')).toBe('payment_date_in_future')
  })

  // The service row-locks the charge, so concurrent calls run one after the other on what the first left behind.
  it('lets one of two collections of the same charge win; the other answers charge_already_paid', () => {
    const first = externalCollectionRefusal({ charge: open, amount: 10000, paidOn: TODAY, today: TODAY })
    expect(first).toBeNull()
    const afterFirst: CollectibleCharge = {
      status: settledStatus('open', 10000, 10000),
      sourceType: 'fee',
      remaining: 0,
    }
    expect(afterFirst.status).toBe('paid')
    expect(externalCollectionRefusal({ charge: afterFirst, amount: 10000, paidOn: TODAY, today: TODAY })).toBe(
      'charge_already_paid',
    )
  })

  it('races the online checkout on the charge lock: whichever pays it first wins, the other answers 409', () => {
    // Collection first: the checkout of the now paid charge answers 409 charge_not_open.
    expect(externalCollectionRefusal({ charge: open, amount: 10000, paidOn: TODAY, today: TODAY })).toBeNull()
    expect(checkoutRefusal([{ visible: true, payerMissing: false, status: settledStatus('open', 10000, 10000) }])).toBe(
      'charge_not_open',
    )
    // Online payment first: the collection of the now paid charge answers 409 charge_already_paid.
    expect(checkoutRefusal([{ visible: true, payerMissing: false, status: 'open' }])).toBeNull()
    expect(
      externalCollectionRefusal({
        charge: { status: settledStatus('open', 10000, 10000), sourceType: 'fee', remaining: 0 },
        amount: 10000,
        paidOn: TODAY,
        today: TODAY,
      }),
    ).toBe('charge_already_paid')
  })

  it('gives a KP receipt number to cash only, and accepts only cash and transfer', () => {
    expect(EXTERNAL_COLLECTION_METHODS).toEqual(['cash', 'transfer'])
    expect(takesReceiptNumber('cash')).toBe(true)
    expect(takesReceiptNumber('transfer')).toBe(false)
  })

  it('takes a module key as collector type and origin', () => {
    for (const key of ['venue', 'my_module.collector', 'a.b_c.d1']) expect(COLLECTOR_KEY_PATTERN.test(key)).toBe(true)
    for (const key of ['', 'Upper', '1abc', 'a..b', 'a.', 'a-b', 'a b'])
      expect(COLLECTOR_KEY_PATTERN.test(key)).toBe(false)
  })
})

function row(overrides: Partial<LedgerRow>): LedgerRow {
  return {
    id: 'p1',
    amount: 5000,
    method: 'cash',
    paidOn: '2026-12-10',
    createdAt: '2026-12-10T10:00:00.000Z',
    reversesPaymentId: null,
    collectorType: null,
    ...overrides,
  }
}

describe('settlingPayment (PC-6)', () => {
  it('is the latest live payment by day, then by when it was recorded', () => {
    const rows = [
      row({ id: 'early', paidOn: '2026-12-01' }),
      row({ id: 'late-a', paidOn: '2026-12-10', createdAt: '2026-12-10T09:00:00.000Z' }),
      row({ id: 'late-b', paidOn: '2026-12-10', createdAt: '2026-12-10T11:00:00.000Z', method: 'transfer' }),
    ]
    expect(settlingPayment(rows)?.id).toBe('late-b')
  })

  it('skips a reversed payment and the reversing entry; null when none is live', () => {
    const rows = [
      row({ id: 'kept', paidOn: '2026-12-01', collectorType: 'some.collector' }),
      row({ id: 'reversed', paidOn: '2026-12-10' }),
      row({ id: 'reversal', paidOn: '2026-12-11', amount: -5000, reversesPaymentId: 'reversed' }),
    ]
    expect(settlingPayment(rows)).toMatchObject({ id: 'kept', collectorType: 'some.collector' })
    expect(settlingPayment([row({ id: 'x' }), row({ id: 'y', amount: -5000, reversesPaymentId: 'x' })])).toBeNull()
    expect(settlingPayment([])).toBeNull()
  })
})

describe('listedGroupCharge (PC-6)', () => {
  const period = { from: '2026-12-01', to: '2026-12-31' }
  it('lists open, partially paid and paid charges due in the period, both days included', () => {
    expect(GROUP_CHARGE_LIST_STATUSES).toEqual(['open', 'partially_paid', 'paid'])
    expect(listedGroupCharge({ status: 'open', dueDate: '2026-12-01' }, period)).toBe(true)
    expect(listedGroupCharge({ status: 'paid', dueDate: '2026-12-31' }, period)).toBe(true)
    expect(listedGroupCharge({ status: 'partially_paid', dueDate: '2026-12-15' }, period)).toBe(true)
  })

  it('leaves out cancelled and forfeited charges and due dates outside the period', () => {
    expect(listedGroupCharge({ status: 'cancelled', dueDate: '2026-12-15' }, period)).toBe(false)
    expect(listedGroupCharge({ status: 'forfeited', dueDate: '2026-12-15' }, period)).toBe(false)
    expect(listedGroupCharge({ status: 'open', dueDate: '2026-11-30' }, period)).toBe(false)
    expect(listedGroupCharge({ status: 'open', dueDate: '2027-01-01' }, period)).toBe(false)
  })
})

function source(overrides: Partial<GroupChargeSource>): GroupChargeSource {
  return {
    chargeId: 'c1',
    groupId: 'g1',
    personId: 'p1',
    feeName: 'Monthly fee',
    amountDue: 10000,
    dueDate: '2026-12-10',
    status: 'open',
    ledger: [],
    ...overrides,
  }
}

describe('groupChargeEntries (PC-6)', () => {
  const period = { from: '2026-12-01', to: '2026-12-31' }
  const names = new Map([
    ['p1', { firstName: 'Zofia', lastName: 'Łuczak' }],
    ['p2', { firstName: 'Adam', lastName: 'Lis' }],
    ['p3', { firstName: 'Former member', lastName: '', anonymized: true }],
  ])

  it('names each listed charge, adds the settling payment of a paid one and sorts by group, name, due date', () => {
    const entries = groupChargeEntries(
      [
        source({ chargeId: 'c3', groupId: 'g2', personId: 'p2' }),
        source({
          chargeId: 'c2',
          personId: 'p1',
          status: 'paid',
          dueDate: '2026-12-05',
          ledger: [row({ id: 'pay', method: 'cash', paidOn: '2026-12-04', collectorType: 'some.collector' })],
        }),
        source({ chargeId: 'c1', personId: 'p1', status: 'partially_paid', ledger: [row({ id: 'part' })] }),
        source({ chargeId: 'c0', personId: 'p2' }),
      ],
      names,
      period,
    )
    expect(entries.map((entry) => entry.chargeId)).toEqual(['c0', 'c2', 'c1', 'c3'])
    expect(entries[1]).toEqual({
      chargeId: 'c2',
      groupId: 'g1',
      personId: 'p1',
      firstName: 'Zofia',
      lastName: 'Łuczak',
      feeName: 'Monthly fee',
      amountDue: 10000,
      dueDate: '2026-12-05',
      status: 'paid',
      paidOn: '2026-12-04',
      method: 'cash',
      collectorType: 'some.collector',
    })
    // Only a paid charge names how it was paid.
    expect(entries[2]).toMatchObject({ status: 'partially_paid', paidOn: null, method: null, collectorType: null })
  })

  it('leaves out unknown and anonymised persons and charges outside the list; breaks ties by charge id', () => {
    const entries = groupChargeEntries(
      [
        source({ chargeId: 'b', personId: 'p2' }),
        source({ chargeId: 'a', personId: 'p2' }),
        source({ chargeId: 'unknown', personId: 'nobody' }),
        source({ chargeId: 'anon', personId: 'p3' }),
        source({ chargeId: 'cancelled', personId: 'p2', status: 'cancelled' }),
        source({ chargeId: 'paid-no-ledger', personId: 'p2', status: 'paid', dueDate: '2026-12-11' }),
      ],
      names,
      period,
    )
    expect(entries.map((entry) => entry.chargeId)).toEqual(['a', 'b', 'paid-no-ledger'])
    expect(entries[2]).toMatchObject({ paidOn: null, method: null })
  })
})
