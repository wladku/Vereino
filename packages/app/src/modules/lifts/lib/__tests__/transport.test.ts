import { describe, expect, it } from '@jest/globals'
import { listedAsOpen, transportOf, withoutLiftCount, withoutLiftState, type TransportFacts } from '../transport'

const offer = (id: string, direction: 'to' | 'from', overrides: Record<string, unknown> = {}) => ({
  id,
  direction,
  driverPersonId: `d-${id}`,
  driverKind: 'family',
  seats: 4,
  seatsTaken: 0,
  pickupTime: '16:30',
  status: 'open',
  ...overrides,
})

const request = (id: string, direction: 'to' | 'from', status: string, overrides: Record<string, unknown> = {}) => ({
  id,
  direction,
  requesterPersonId: `g-${id}`,
  status,
  audience: 'circle',
  offerId: null,
  needsConfirmation: false,
  ...overrides,
})

const facts: TransportFacts = {
  offers: [
    offer('o1', 'to', { seatsTaken: 2 }),
    offer('o2', 'to', { status: 'withdrawn' }),
    offer('o3', 'from', { driverKind: 'staff', seats: 2 }),
  ],
  requests: [
    request('r1', 'to', 'agreed', { offerId: 'o1', needsConfirmation: true }),
    request('r2', 'to', 'open'),
    request('r3', 'from', 'proposed'),
    request('r4', 'from', 'open', { audience: 'returned' }),
    request('r5', 'from', 'withdrawn'),
  ],
  // r2 has no passenger row (defensive: an empty list).
  passengers: new Map([
    ['r1', ['c1', 'c2']],
    ['r3', ['c3']],
    ['r4', ['c4']],
    ['r5', ['c1']],
  ]),
  present: new Set(['c1', 'c2', 'c3', 'c4', 'c5']),
}

describe('listedAsOpen', () => {
  it('lists waiting and proposed requests, not returned or settled ones', () => {
    expect(listedAsOpen({ status: 'open', audience: 'circle' })).toBe(true)
    expect(listedAsOpen({ status: 'open', audience: 'offer' })).toBe(true)
    expect(listedAsOpen({ status: 'open', audience: 'returned' })).toBe(false)
    expect(listedAsOpen({ status: 'proposed', audience: 'circle' })).toBe(true)
    expect(listedAsOpen({ status: 'agreed', audience: 'offer' })).toBe(false)
  })
})

describe('transportOf', () => {
  const view = transportOf(facts)

  it('lists the open offers as cars with the passengers of their agreed lifts', () => {
    expect(view.to.cars).toEqual([
      {
        offerId: 'o1',
        driverPersonId: 'd-o1',
        driverKind: 'family',
        seats: 4,
        freeSeats: 2,
        pickupTime: '16:30',
        lifts: [{ requestId: 'r1', passengerIds: ['c1', 'c2'], needsConfirmation: true }],
      },
    ])
    expect(view.from.cars.map((car) => [car.offerId, car.driverKind, car.lifts])).toEqual([['o3', 'staff', []]])
  })

  it('lists the present children without a lift per direction', () => {
    expect(view.to.withoutLift).toEqual(['c3', 'c4', 'c5'])
    expect(view.from.withoutLift).toEqual(['c1', 'c2', 'c3', 'c4', 'c5'])
  })

  it('lists the open and proposed requests, never a returned one', () => {
    expect(view.to.openRequests).toEqual([
      { requestId: 'r2', requesterPersonId: 'g-r2', passengerIds: [], status: 'open' },
    ])
    expect(view.from.openRequests).toEqual([
      { requestId: 'r3', requesterPersonId: 'g-r3', passengerIds: ['c3'], status: 'proposed' },
    ])
  })
})

describe('withoutLiftCount', () => {
  it('counts per direction and the children without a lift in either direction', () => {
    expect(withoutLiftCount(facts)).toEqual({ to: 3, from: 5, children: 5 })
  })

  it('is zero when every present child rides both ways', () => {
    expect(
      withoutLiftCount({
        offers: [],
        requests: [request('a', 'to', 'agreed'), request('b', 'from', 'agreed')],
        passengers: new Map([
          ['a', ['c1']],
          ['b', ['c1']],
        ]),
        present: new Set(['c1']),
      }),
    ).toEqual({ to: 0, from: 0, children: 0 })
  })
})

describe('an agreed request without passenger rows', () => {
  it('carries nobody and leaves every present child without a lift', () => {
    const view = transportOf({
      offers: [offer('o', 'to')],
      requests: [request('x', 'to', 'agreed', { offerId: 'o' })],
      passengers: new Map(),
      present: new Set(['c1']),
    })
    expect(view.to.cars[0]?.lifts).toEqual([{ requestId: 'x', passengerIds: [], needsConfirmation: false }])
    expect(view.to.withoutLift).toEqual(['c1'])
  })
})

describe('withoutLiftState (#974)', () => {
  it('lists the children without a lift first', () => {
    expect(withoutLiftState(2, 3, 4)).toBe('missing')
  })

  it('says nobody confirmed when nobody is present and some have not answered', () => {
    expect(withoutLiftState(0, 0, 5)).toBe('nobody_confirmed')
  })

  it('says nobody is present when nobody is present and nobody owes an answer', () => {
    expect(withoutLiftState(0, 0, 0)).toBe('nobody_present')
  })

  it('gives the all-clear only when someone is present and nobody owes an answer', () => {
    expect(withoutLiftState(0, 2, 0)).toBe('all_covered')
    expect(withoutLiftState(0, 2, 1)).toBe('covered_so_far')
  })
})
