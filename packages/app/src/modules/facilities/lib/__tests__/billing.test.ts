import { describe, expect, it } from '@jest/globals'
import {
  NO_BILLING_DETAILS,
  billingDetailsDiffer,
  billingList,
  billingListCsv,
  rentalsBySeries,
  seriesPeriod,
  billingMonthWindow,
  hasBillingDetails,
  hasBillingInput,
  rentalPaid,
  resolveBillingDetails,
  type BilledRental,
} from '../billing'

const VALID_NIP = '1234563218'

describe('billing details (REQ-SR06)', () => {
  it('knows whether a form sent any billing field', () => {
    expect(hasBillingInput({})).toBe(false)
    expect(hasBillingInput({ needsInvoice: false })).toBe(true)
    expect(hasBillingInput({ billingName: null })).toBe(true)
  })

  it('knows whether details hold anything', () => {
    expect(hasBillingDetails(NO_BILLING_DETAILS)).toBe(false)
    expect(hasBillingDetails({ ...NO_BILLING_DETAILS, billingTaxId: VALID_NIP })).toBe(true)
    expect(hasBillingDetails({ ...NO_BILLING_DETAILS, needsInvoice: true })).toBe(true)
  })

  it('applies the input over the stored values, trims texts, clears empty ones and stores the NIP digits', () => {
    const stored = { billingName: 'FC Example', billingAddress: 'Main St 1', billingTaxId: null, needsInvoice: false }
    expect(
      resolveBillingDetails(stored, { billingTaxId: 'PL 123-456-32-18', billingName: '  FC Example Ltd ' }),
    ).toEqual({
      ok: true,
      details: {
        billingName: 'FC Example Ltd',
        billingAddress: 'Main St 1',
        billingTaxId: VALID_NIP,
        needsInvoice: false,
      },
    })
    expect(resolveBillingDetails(stored, { billingAddress: '  ', billingName: null })).toEqual({
      ok: true,
      details: NO_BILLING_DETAILS,
    })
    expect(resolveBillingDetails(stored, {})).toEqual({ ok: true, details: stored })
  })

  it('refuses an invalid NIP and an invoice without a name or an address', () => {
    expect(resolveBillingDetails(NO_BILLING_DETAILS, { billingTaxId: '1234563217' })).toEqual({
      ok: false,
      field: 'billingTaxId',
    })
    expect(resolveBillingDetails(NO_BILLING_DETAILS, { needsInvoice: true, billingAddress: 'Main St 1' })).toEqual({
      ok: false,
      field: 'billingName',
    })
    expect(resolveBillingDetails(NO_BILLING_DETAILS, { needsInvoice: true, billingName: 'FC Example' })).toEqual({
      ok: false,
      field: 'billingAddress',
    })
    expect(
      resolveBillingDetails(NO_BILLING_DETAILS, { needsInvoice: true, billingName: 'A', billingAddress: 'B' }),
    ).toEqual({ ok: true, details: { billingName: 'A', billingAddress: 'B', billingTaxId: null, needsInvoice: true } })
  })

  it('compares two snapshots field by field', () => {
    expect(billingDetailsDiffer(NO_BILLING_DETAILS, { ...NO_BILLING_DETAILS })).toBe(false)
    expect(billingDetailsDiffer(NO_BILLING_DETAILS, { ...NO_BILLING_DETAILS, needsInvoice: true })).toBe(true)
  })
})

describe('billing month', () => {
  it('covers the month in the club zone, December included', () => {
    expect(billingMonthWindow('2028-02', 'Europe/Warsaw')).toEqual({
      start: new Date('2028-01-31T23:00:00Z'),
      end: new Date('2028-02-29T23:00:00Z'),
    })
    expect(billingMonthWindow('2027-12', 'Europe/Warsaw')).toEqual({
      start: new Date('2027-11-30T23:00:00Z'),
      end: new Date('2027-12-31T23:00:00Z'),
    })
  })
})

describe('rentalPaid', () => {
  it('reads a charge, else the rental register', () => {
    expect(rentalPaid({ status: 'cancelled_late', chargeState: 'paid' })).toBe(true)
    expect(rentalPaid({ status: 'done', chargeState: 'open' })).toBe(false)
    expect(rentalPaid({ status: 'done', chargeState: 'none' })).toBe(true)
    expect(rentalPaid({ status: 'no_show', chargeState: 'none' })).toBe(false)
  })
})

function rental(overrides: Partial<BilledRental>): BilledRental {
  return {
    id: 'r1',
    placeId: 'pitch',
    placeName: 'Pitch',
    renterType: 'institution',
    renterId: 'inst-1',
    renterDisplayName: 'FC Example',
    start: new Date('2028-02-01T18:00:00Z'),
    end: new Date('2028-02-01T19:30:00Z'),
    units: 1,
    amount: 12000,
    status: 'done',
    chargeState: 'none',
    series: null,
    ...NO_BILLING_DETAILS,
    ...overrides,
  }
}

const OPTIONS = { month: '2028-02', timeZone: 'Europe/Warsaw', currency: 'PLN', needsInvoice: false }

describe('billingList (REQ-SR07)', () => {
  const details = {
    billingName: 'FC Example Ltd',
    billingAddress: 'Main St 1',
    billingTaxId: VALID_NIP,
    needsInvoice: true,
  }
  const rows = [
    rental({
      id: 'r2',
      start: new Date('2028-02-08T18:00:00Z'),
      end: new Date('2028-02-08T19:30:00Z'),
      chargeState: 'open',
      ...details,
    }),
    rental({ id: 'r1' }),
    rental({
      id: 'r3',
      start: new Date('2028-02-15T18:00:00Z'),
      end: new Date('2028-02-15T19:30:00Z'),
      renterDisplayName: 'FC Example (renamed)',
    }),
    rental({
      id: 'u1',
      renterType: 'unregistered',
      renterId: null,
      renterDisplayName: 'Amateurs',
      amount: 9000,
      status: 'no_show',
    }),
    rental({
      id: 'u2',
      renterType: 'unregistered',
      renterId: null,
      renterDisplayName: 'Amateurs',
      amount: 9000,
      status: 'confirmed',
    }),
  ]

  it('groups a registered renter, keeps each unregistered rental apart and sums paid and open', () => {
    const list = billingList(rows, OPTIONS)
    expect(list.items.map((item) => item.key)).toEqual(['rental:u1', 'rental:u2', 'institution:inst-1'])
    const registered = list.items[2]
    expect(registered.renter).toEqual({ type: 'institution', id: 'inst-1', name: 'FC Example (renamed)' })
    expect(registered.billing).toEqual(details)
    expect(registered.rentals.map((item) => [item.id, item.paid])).toEqual([
      ['r1', true],
      ['r2', false],
      ['r3', true],
    ])
    expect(registered).toMatchObject({ total: 36000, paid: 24000, open: 12000 })
    expect(list.items[0]).toMatchObject({ billing: null, total: 9000, paid: 0, open: 9000 })
    expect(list.totals).toEqual({ amount: 54000, paid: 33000, open: 21000 })
    expect(list.total).toBe(3)
    expect(list).toMatchObject({ month: '2028-02', timeZone: 'Europe/Warsaw', currency: 'PLN' })
  })

  it('keeps only the renters that need an invoice when asked', () => {
    const list = billingList(rows, { ...OPTIONS, needsInvoice: true })
    expect(list.items.map((item) => item.key)).toEqual(['institution:inst-1'])
  })

  it('writes one CSV line per rental with neutralized texts', () => {
    const list = billingList(
      [
        rental({ id: 'r1', billingName: '=cmd|calc', billingAddress: 'Główna 1, Kraków', needsInvoice: true }),
        rental({
          id: 'u1',
          renterType: 'unregistered',
          renterId: null,
          renterDisplayName: 'Amateurs',
          status: 'confirmed',
          chargeState: 'open',
        }),
      ],
      OPTIONS,
    )
    expect(billingListCsv(list).split('\r\n')).toEqual([
      'renter,renter_type,billing_name,billing_address,billing_tax_id,needs_invoice,date,from,to,place,units,amount,currency,status,charge_state,paid,series_id,series_period',
      'Amateurs,unregistered,,,,no,2028-02-01,19:00,20:30,Pitch,1,120.00,PLN,confirmed,open,no,,',
      `FC Example,institution,'=cmd|calc,"Główna 1, Kraków",,yes,2028-02-01,19:00,20:30,Pitch,1,120.00,PLN,done,none,yes,,`,
      '',
    ])
  })

  describe('season series (#1302)', () => {
    const season = { id: 's1', startsOn: '2028-01-10', endsOn: '2028-06-26' }
    const unregistered = { renterType: 'unregistered' as const, renterId: null, renterDisplayName: 'Amateurs' }
    const seriesRows = [
      rental({ id: 'u1', ...unregistered, series: season, chargeState: 'open' }),
      rental({
        id: 'u2',
        ...unregistered,
        series: season,
        start: new Date('2028-02-08T18:00:00Z'),
        end: new Date('2028-02-08T19:30:00Z'),
        chargeState: 'paid',
      }),
      rental({ id: 'u3', ...unregistered, status: 'confirmed' }),
      rental({ id: 'r1', series: { id: 's2', startsOn: null, endsOn: null } }),
      rental({ id: 'r2', start: new Date('2028-02-02T18:00:00Z'), end: new Date('2028-02-02T19:30:00Z') }),
    ]

    it("keeps an unregistered renter's series as one item and names the series of every rental", () => {
      const list = billingList(seriesRows, OPTIONS)
      expect(list.items.map((item) => item.key)).toEqual(['rental:u3', 'series:s1', 'institution:inst-1'])
      expect(list.items[1].rentals.map((item) => [item.id, item.series?.id])).toEqual([
        ['u1', 's1'],
        ['u2', 's1'],
      ])
      expect(list.items[1]).toMatchObject({ total: 24000, paid: 12000, open: 12000 })
      expect(list.items[2].rentals.map((item) => [item.id, item.series])).toEqual([
        ['r1', { id: 's2', startsOn: null, endsOn: null }],
        ['r2', null],
      ])
    })

    it('groups an item’s rentals per series in the order they first appear', () => {
      const [, , registered] = billingList(seriesRows, OPTIONS).items
      expect(
        rentalsBySeries(registered.rentals).map((group) => [group.series?.id ?? null, group.rentals.map((r) => r.id)]),
      ).toEqual([
        ['s2', ['r1']],
        [null, ['r2']],
      ])
      expect(rentalsBySeries([])).toEqual([])
    })

    it('writes the series id and period in the CSV', () => {
      expect(seriesPeriod(season)).toBe('2028-01-10/2028-06-26')
      expect(seriesPeriod({ id: 's2', startsOn: '2028-01-10', endsOn: null })).toBe('')
      expect(seriesPeriod(null)).toBe('')
      const lines = billingListCsv(billingList(seriesRows, OPTIONS)).split('\r\n')
      expect(lines[2]).toBe(
        'Amateurs,unregistered,,,,no,2028-02-01,19:00,20:30,Pitch,1,120.00,PLN,done,open,no,s1,2028-01-10/2028-06-26',
      )
      expect(lines[5]).toBe('FC Example,institution,,,,no,2028-02-02,19:00,20:30,Pitch,1,120.00,PLN,done,none,yes,,')
      expect(lines[4]).toMatch(/,s2,$/)
    })
  })
})
