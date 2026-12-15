import { describe, expect, it } from '@jest/globals'
import {
  KIT_ORDER_FILTERS,
  isHandOverReady,
  isOrderPaid,
  kitOrdersForHandOver,
  parseKitOrdersInput,
  type KitOrderRow,
  type KitOrdersSource,
} from '../kit-orders'

const CAMPAIGN = '11111111-1111-4111-8111-111111111111'

const products: KitOrdersSource['products'] = [
  { id: 'p-set', name: 'Kit set', kind: 'set', componentProductIds: ['p-shirt', 'p-shorts'], sort: 0 },
  { id: 'p-shirt', name: 'Shirt', kind: 'item', componentProductIds: [], sort: 1 },
  { id: 'p-shorts', name: 'Shorts', kind: 'item', componentProductIds: [], sort: 2 },
  { id: 'p-bag', name: 'Bag', kind: 'item', componentProductIds: [], sort: 3 },
]

function order(overrides: Partial<KitOrderRow> = {}): KitOrderRow {
  return {
    id: 'o-1',
    participantPersonId: 'person-1',
    status: 'submitted',
    chargeId: 'c-1',
    printName: 'JAS',
    printNumber: 7,
    handedOverAt: null,
    ...overrides,
  }
}

function source(overrides: Partial<KitOrdersSource> = {}): KitOrdersSource {
  return {
    campaign: { id: CAMPAIGN, status: 'delivered' },
    orders: [order()],
    lines: [
      { id: 'l-bag', orderId: 'o-1', productId: 'p-bag', size: null, componentSizes: null },
      { id: 'l-set', orderId: 'o-1', productId: 'p-set', size: null, componentSizes: { 'p-shirt': '128' } },
      { id: 'l-shirt', orderId: 'o-1', productId: 'p-shirt', size: '140' },
    ],
    products,
    charges: [{ id: 'c-1', amount: 25000, discountAmount: 0 }],
    payments: [{ chargeId: 'c-1', amount: 25000 }],
    ...overrides,
  }
}

describe('parseKitOrdersInput', () => {
  it('accepts a campaign uuid with or without the delivered filter', () => {
    expect(parseKitOrdersInput({ campaignId: CAMPAIGN })).toEqual({ campaignId: CAMPAIGN, status: 'delivered' })
    expect(parseKitOrdersInput({ campaignId: CAMPAIGN.toUpperCase(), status: 'delivered' })).toEqual({
      campaignId: CAMPAIGN,
      status: 'delivered',
    })
    expect(KIT_ORDER_FILTERS).toEqual(['delivered'])
  })

  it('refuses no input, a missing or malformed campaign id and an unsupported filter', () => {
    expect(parseKitOrdersInput(null)).toBeNull()
    expect(parseKitOrdersInput('x')).toBeNull()
    expect(parseKitOrdersInput({})).toBeNull()
    expect(parseKitOrdersInput({ campaignId: 'not-a-uuid' })).toBeNull()
    expect(parseKitOrdersInput({ campaignId: CAMPAIGN, status: 'handed_over' })).toBeNull()
  })
})

describe('isHandOverReady', () => {
  it('needs a delivered (or completed) campaign and a submitted order not handed over', () => {
    expect(isHandOverReady('delivered', order())).toBe(true)
    expect(isHandOverReady('completed', order())).toBe(true)
    expect(isHandOverReady('ordered', order())).toBe(false)
    expect(isHandOverReady('delivered', order({ status: 'cancelled' }))).toBe(false)
    expect(isHandOverReady('delivered', order({ handedOverAt: new Date('2026-12-01T10:00:00Z') }))).toBe(false)
  })
})

describe('isOrderPaid', () => {
  const charge = { id: 'c-1', amount: 25000, discountAmount: 5000 }

  it('is paid once the amount due less the discount is covered', () => {
    expect(isOrderPaid(charge, [{ chargeId: 'c-1', amount: 20000 }])).toBe(true)
    expect(isOrderPaid(charge, [{ chargeId: 'c-1', amount: 30000 }])).toBe(true)
  })

  it('is unpaid with anything left, reversing entries counted', () => {
    expect(isOrderPaid(charge, [])).toBe(false)
    expect(
      isOrderPaid(charge, [
        { chargeId: 'c-1', amount: 20000 },
        { chargeId: 'c-1', amount: -20000 },
      ]),
    ).toBe(false)
  })

  it('has nothing to pay without a charge, as the hand-over command reads it', () => {
    expect(isOrderPaid(undefined, [])).toBe(true)
  })
})

describe('kitOrdersForHandOver', () => {
  it('maps a delivered order with its lines, sizes and print fields in the form order', () => {
    expect(kitOrdersForHandOver(source())).toEqual([
      {
        orderId: 'o-1',
        personId: 'person-1',
        paid: true,
        handedOverAt: null,
        lines: [
          {
            lineId: 'l-set',
            productId: 'p-set',
            productName: 'Kit set',
            size: null,
            components: [
              { productId: 'p-shirt', productName: 'Shirt', size: '128' },
              { productId: 'p-shorts', productName: 'Shorts', size: null },
            ],
            printName: 'JAS',
            printNumber: 7,
            quantity: 1,
          },
          {
            lineId: 'l-shirt',
            productId: 'p-shirt',
            productName: 'Shirt',
            size: '140',
            components: [],
            printName: 'JAS',
            printNumber: 7,
            quantity: 1,
          },
          {
            lineId: 'l-bag',
            productId: 'p-bag',
            productName: 'Bag',
            size: null,
            components: [],
            printName: 'JAS',
            printNumber: 7,
            quantity: 1,
          },
        ],
      },
    ])
  })

  it('marks an order unpaid while its charge is open', () => {
    const [view] = kitOrdersForHandOver(source({ payments: [{ chargeId: 'c-1', amount: 1000 }] }))
    expect(view.paid).toBe(false)
  })

  it('leaves out handed-over and cancelled orders, and every order before the delivery', () => {
    const orders = [
      order(),
      order({ id: 'o-2', chargeId: 'c-2', handedOverAt: new Date('2026-12-01T10:00:00Z') }),
      order({ id: 'o-3', chargeId: 'c-3', status: 'cancelled' }),
    ]
    expect(kitOrdersForHandOver(source({ orders })).map((view) => view.orderId)).toEqual(['o-1'])
    expect(kitOrdersForHandOver(source({ orders, campaign: { id: CAMPAIGN, status: 'ordered' } }))).toEqual([])
    expect(kitOrdersForHandOver(source({ campaign: null }))).toEqual([])
  })

  it('keeps an order without lines, missing print fields and unknown products (sorted last, by line id)', () => {
    const orders = [order({ id: 'o-2', chargeId: 'c-2', printName: undefined, printNumber: undefined })]
    const lines = [
      { id: 'l-b', orderId: 'o-2', productId: 'p-gone' },
      { id: 'l-a', orderId: 'o-2', productId: 'p-gone-too' },
      { id: 'l-c', orderId: 'o-2', productId: 'p-bag' },
    ]
    const [view] = kitOrdersForHandOver(source({ orders, lines, charges: [], payments: [] }))
    expect(view.paid).toBe(true)
    expect(
      view.lines.map((line) => [line.lineId, line.productName, line.size, line.printName, line.printNumber]),
    ).toEqual([
      ['l-c', 'Bag', null, null, null],
      ['l-a', '', null, null, null],
      ['l-b', '', null, null, null],
    ])
    expect(kitOrdersForHandOver(source({ lines: [] }))[0].lines).toEqual([])
  })

  it('names a set component that was removed from the form with an empty name', () => {
    const setOnly = [{ id: 'p-set', name: 'Kit set', kind: 'set' as const, componentProductIds: ['p-x'], sort: 0 }]
    const lines = [{ id: 'l-set', orderId: 'o-1', productId: 'p-set', componentSizes: { 'p-x': 'M' } }]
    const [view] = kitOrdersForHandOver(source({ products: setOnly, lines }))
    expect(view.lines[0].components).toEqual([{ productId: 'p-x', productName: '', size: 'M' }])
  })
})
