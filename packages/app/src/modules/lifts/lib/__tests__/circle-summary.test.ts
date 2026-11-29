import { describe, expect, it } from '@jest/globals'
import { callerView, composeCircle, decidersFor, mayRead, passengersAllowed } from '../circle'
import { chatSummary } from '../summary'

const circle = composeCircle({
  participants: [
    { personId: 'c1', adult: false },
    { personId: 'c2', adult: false },
    { personId: 'c3', adult: false },
    { personId: 'c4', adult: false },
    { personId: 'a1', adult: true },
    { personId: 'a2', adult: true },
  ],
  guardiansOf: new Map([
    ['c1', ['g1', 'g2']],
    ['c2', ['g1', 'g1']],
    ['c3', ['g3']],
  ]),
  staff: ['k1'],
  consented: new Set(['g1', 'a1', 'g3']),
})

describe('composeCircle', () => {
  it('collects the eligible people and the members', () => {
    expect([...circle.eligible].sort()).toEqual(['a1', 'a2', 'g1', 'g2', 'g3', 'k1'])
    expect([...circle.members].sort()).toEqual(['a1', 'g1', 'g3', 'k1'])
    expect(circle.wardsOf.get('g1')).toEqual(['c1', 'c2'])
  })

  it('describes the caller', () => {
    expect(callerView(circle, 'g1')).toMatchObject({ eligible: true, member: true, staff: false, wards: ['c1', 'c2'] })
    expect(callerView(circle, 'g2')).toMatchObject({ eligible: true, member: false })
    expect(callerView(circle, 'k1')).toMatchObject({ staff: true, member: true, wards: [] })
    expect(callerView(circle, 'c1')).toMatchObject({ eligible: false, minorParticipant: true })
    expect(mayRead(callerView(circle, 'c1'))).toBe(true)
    expect(mayRead(callerView(circle, 'g2'))).toBe(true)
    expect(mayRead(callerView(circle, 'x'))).toBe(false)
  })

  it("allows only the requester's wards or the adult themselves as passengers", () => {
    expect(passengersAllowed(callerView(circle, 'g1'), ['c1', 'c2'])).toBe(true)
    expect(passengersAllowed(callerView(circle, 'g1'), ['c3'])).toBe(false)
    expect(passengersAllowed(callerView(circle, 'g1'), [])).toBe(false)
    expect(passengersAllowed(callerView(circle, 'a1'), ['a1'])).toBe(true)
    expect(passengersAllowed(callerView(circle, 'k1'), ['k1'])).toBe(false)
  })

  it('names the consenting deciders of passengers', () => {
    expect([...decidersFor(circle, ['c1'])]).toEqual(['g1'])
    expect([...decidersFor(circle, ['a1'])]).toEqual(['a1'])
    expect([...decidersFor(circle, ['a2'])]).toEqual([])
  })
})

describe('chatSummary', () => {
  it('lists offers per direction without children', () => {
    const text = chatSummary(
      {
        offers: [
          { direction: 'to', driverName: 'Jan K.', freeSeats: 2, seats: 3, pickupPlace: 'School', pickupTime: '16:30' },
          { direction: 'to', driverName: 'Ewa M.', freeSeats: 0, seats: 2, pickupPlace: 'Park', pickupTime: '16:20' },
        ],
        openRequests: 1,
        link: 'https://x/club/occurrences/1',
      },
      {
        title: 'Lifts',
        direction: (direction) => (direction === 'to' ? 'To' : 'Back'),
        offer: (offer) => `${offer.driverName} ${String(offer.freeSeats)}/${String(offer.seats)}`,
        none: 'nobody',
        footer: (count, link) => `Open: ${String(count)} ${link}`,
      },
    )
    expect(text).toBe('Lifts\nTo: Jan K. 2/3; Ewa M. 0/2\nBack: nobody\nOpen: 1 https://x/club/occurrences/1')
  })
})
