import { describe, expect, it } from '@jest/globals'
import { distinctEntries, judgeRentalSlot, slotsWindow, windowChunks, type SlotWindowFacts } from '../rental-slot-judge'
import type { OccupancyEntry } from '../rentals'

const PLACE = '00000000-0000-4000-8000-000000000001'
const ZONE = 'Europe/Warsaw'
// Tuesday 2027-09-07, 19:00–20:30 in Warsaw (UTC+2).
const START = new Date('2027-09-07T17:00:00.000Z')
const NOW = new Date('2027-09-01T10:00:00.000Z')

function facts(overrides: Partial<SlotWindowFacts> = {}): SlotWindowFacts {
  return {
    placeId: PLACE,
    timeZone: ZONE,
    entries: [],
    heldRequests: [],
    hours: null,
    zoneRules: [
      {
        placeId: PLACE,
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        timeFrom: '08:00',
        timeTo: '22:00',
        zone: 'reservable_paid',
        priority: 3,
        source: 'availability',
        validFrom: '2027-01-01',
        validTo: null,
      },
    ],
    rates: [
      {
        id: 'rate-1',
        placeId: PLACE,
        renterCategory: 'external_commercial',
        pricePer90: 25_000,
        seasonFrom: null,
        seasonTo: null,
        includesLighting: false,
        validFrom: '2027-01-01',
        validTo: null,
      },
    ],
    bans: [],
    agreement: null,
    ...overrides,
  }
}

const slot = { startsAt: START, units: 1, renterCategory: 'external_commercial' as const }

function entry(kind: OccupancyEntry['kind'], id: string = kind): OccupancyEntry {
  return { id, kind, placeId: PLACE, start: START, end: new Date(START.getTime() + 60 * 60_000) }
}

describe('judgeRentalSlot', () => {
  it('quotes a free slot with its amount, rate and deadlines', () => {
    const judged = judgeRentalSlot(facts(), slot, NOW)
    expect(judged.issues).toEqual([])
    expect(judged.warnings).toEqual([])
    expect(judged.amount).toBe(25_000)
    expect(judged.rateId).toBe('rate-1')
    expect(judged.appliedCategory).toBe('external_commercial')
    expect(judged.endsAt.toISOString()).toBe('2027-09-07T18:30:00.000Z')
    expect(judged.cancellationDeadline.toISOString()).toBe('2027-09-06T17:00:00.000Z')
    expect(judged.paymentDeadline.toISOString()).toBe('2027-09-04T17:00:00.000Z')
  })

  it('follows the agreement payment deadline', () => {
    const judged = judgeRentalSlot(facts({ agreement: { paymentDeadlineDays: 7, autoExpireUnpaid: false } }), slot, NOW)
    expect(judged.paymentDeadline.toISOString()).toBe('2027-09-01T10:00:00.000Z')
  })

  it('names a past start only when asked', () => {
    const late = new Date('2027-09-08T10:00:00.000Z')
    expect(judgeRentalSlot(facts(), slot, late).issues).toEqual([])
    expect(judgeRentalSlot(facts(), { ...slot, checkStart: true }, late).issues).toEqual([
      { code: 'rental_start_past' },
    ])
    expect(judgeRentalSlot(facts(), { ...slot, checkStart: true }, NOW).issues).toEqual([])
  })

  it('names invalid units and a missing rate, and skips the occupancy for bad units', () => {
    const judged = judgeRentalSlot(facts({ rates: [], entries: [entry('rental')] }), { ...slot, units: 9 }, NOW)
    expect(judged.issues.map((issue) => issue.code)).toEqual(['rental_units_invalid', 'rental_rate_missing'])
    expect(judged.amount).toBeNull()
    expect(judged.rateId).toBeNull()
    expect(judged.appliedCategory).toBeNull()
  })

  it('treats a closure or the opening hours as closed, with the closures listed', () => {
    const closed = judgeRentalSlot(facts({ entries: [entry('closure')] }), slot, NOW)
    expect(closed.issues).toEqual([
      {
        code: 'place_closed',
        conflicts: [{ kind: 'closure', id: 'closure', start: START.toISOString(), end: '2027-09-07T18:00:00.000Z' }],
      },
    ])
    const hours = { seasons: [{ from: '01-01', to: '12-31', windows: [{ weekday: 2, from: '08:00', to: '12:00' }] }] }
    expect(judgeRentalSlot(facts({ hours }), slot, NOW).issues).toEqual([{ code: 'place_closed' }])
  })

  it('names maintenance, the zone and other occupancy', () => {
    const judged = judgeRentalSlot(
      facts({ zoneRules: [], entries: [entry('maintenance'), entry('session', 's1'), entry('rental', 'r1')] }),
      slot,
      NOW,
    )
    expect(judged.issues.map((issue) => issue.code)).toEqual([
      'maintenance_scheduled',
      'zone_not_reservable',
      'rental_conflict',
    ])
    expect(judged.issues[2]?.conflicts?.map((conflict) => conflict.id)).toEqual(['s1', 'r1'])
  })

  it('leaves ignored entries and entries outside the slot out', () => {
    const outside: OccupancyEntry = {
      ...entry('rental', 'far'),
      start: new Date('2027-09-14T17:00:00.000Z'),
      end: new Date('2027-09-14T18:30:00.000Z'),
    }
    const judged = judgeRentalSlot(
      facts({ entries: [entry('rental', 'moved'), outside] }),
      { ...slot, ignoreIds: ['moved'] },
      NOW,
    )
    expect(judged.issues).toEqual([])
  })

  it('names an entry ban in force on the date', () => {
    const bans = [{ startsOn: '2027-09-01', endsOn: '2027-09-30', revokedAt: null }]
    expect(judgeRentalSlot(facts({ bans }), slot, NOW).issues).toEqual([{ code: 'entry_ban_active' }])
    const ended = [{ startsOn: '2027-08-01', endsOn: '2027-08-31', revokedAt: null }]
    expect(judgeRentalSlot(facts({ bans: ended }), slot, NOW).issues).toEqual([])
  })

  it('warns about an overlapping request on hold, unless it is the ignored one', () => {
    const held = [{ id: 'req', start: START, end: new Date(START.getTime() + 90 * 60_000) }]
    expect(judgeRentalSlot(facts({ heldRequests: held }), slot, NOW).warnings).toEqual(['pending_request'])
    expect(judgeRentalSlot(facts({ heldRequests: held }), { ...slot, ignoreIds: ['req'] }, NOW).warnings).toEqual([])
    const later = [
      { id: 'req', start: new Date('2027-09-07T19:00:00.000Z'), end: new Date('2027-09-07T20:00:00.000Z') },
    ]
    expect(judgeRentalSlot(facts({ heldRequests: later }), slot, NOW).warnings).toEqual([])
  })
})

describe('slotsWindow', () => {
  it('is null for no slots', () => {
    expect(slotsWindow([])).toBeNull()
  })

  it('spans the earliest start to the latest end, bad units counting as one', () => {
    const window = slotsWindow([
      { startsAt: new Date('2027-09-14T17:00:00.000Z'), units: 2 },
      { startsAt: START, units: 0 },
      { startsAt: new Date('2027-09-10T17:00:00.000Z'), units: 1 },
    ])
    expect(window?.start.toISOString()).toBe(START.toISOString())
    expect(window?.end.toISOString()).toBe('2027-09-14T20:00:00.000Z')
  })

  it('reads a single slot with bad units as one unit', () => {
    expect(slotsWindow([{ startsAt: START, units: 7 }])?.end.toISOString()).toBe('2027-09-07T18:30:00.000Z')
  })
})

describe('windowChunks and distinctEntries', () => {
  it('splits a long window into four-week parts and keeps a short one whole', () => {
    const start = new Date('2027-09-01T00:00:00.000Z')
    const end = new Date('2027-11-01T00:00:00.000Z')
    const chunks = windowChunks({ start, end })
    expect(chunks.map((chunk) => chunk.start.toISOString())).toEqual([
      '2027-09-01T00:00:00.000Z',
      '2027-09-29T00:00:00.000Z',
      '2027-10-27T00:00:00.000Z',
    ])
    expect(chunks.at(-1)?.end).toEqual(end)
    expect(windowChunks({ start, end: new Date('2027-09-02T00:00:00.000Z') }, 7)).toHaveLength(1)
    expect(windowChunks({ start, end: start })).toEqual([])
  })

  it('keeps each entry once by kind and id', () => {
    const a = { id: '1', kind: 'session' }
    expect(distinctEntries([a, { ...a }, { id: '1', kind: 'rental' }])).toEqual([a, { id: '1', kind: 'rental' }])
  })
})
