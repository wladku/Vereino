import { describe, expect, it } from '@jest/globals'
import {
  compareFairness,
  countDuty,
  familiesOf,
  familyCounts,
  familyLabel,
  noDuties,
  type FairnessRow,
} from '../families'
import { assignmentExpired, assignmentExpiresAt, transition } from '../rules'
import { PERIOD_MAX_DAYS, periodInstants, periodOf, seasonOf } from '../season'

// Phase 4 of the volunteer duty spec (REQ-VD14, REQ-VD15, VD-D06, VD-D10, Q-VD07, Q-VD11; #1129): the assignment
// transitions and deadline, the families of the fairness view and the season.

const at = (iso: string) => new Date(iso)
const HOUR = 3_600_000

describe('assignment transitions', () => {
  it('accepts, declines or expires only an unanswered assignment', () => {
    expect(transition('proposed', 'accept')).toBe('confirmed')
    expect(transition('proposed', 'decline')).toBe('declined')
    expect(transition('proposed', 'expire')).toBe('expired')
    for (const status of ['confirmed', 'swap_requested', 'declined', 'expired', 'cancelled']) {
      expect(transition(status, 'accept')).toBeNull()
      expect(transition(status, 'decline')).toBeNull()
      expect(transition(status, 'expire')).toBeNull()
    }
  })

  it('lets the volunteer withdraw only a confirmed duty, never an unanswered assignment', () => {
    expect(transition('proposed', 'withdraw')).toBeNull()
  })
})

describe('assignmentExpiresAt (VD-D10, Q-VD11)', () => {
  const startsAt = at('2026-12-12T09:00:00Z')

  it('expires at the cut-off when made well before it', () => {
    const assignedAt = new Date(startsAt.getTime() - 96 * HOUR)
    expect(assignmentExpiresAt({ startsAt, cutoffHours: 24, assignedAt })).toEqual(
      new Date(startsAt.getTime() - 24 * HOUR),
    )
  })

  it('waits 12 hours when made after (or shortly before) the cut-off', () => {
    const assignedAt = new Date(startsAt.getTime() - 30 * HOUR)
    expect(assignmentExpiresAt({ startsAt, cutoffHours: 24, assignedAt })).toEqual(
      new Date(assignedAt.getTime() + 12 * HOUR),
    )
  })

  it('never waits past the slot start', () => {
    const assignedAt = new Date(startsAt.getTime() - 3 * HOUR)
    expect(assignmentExpiresAt({ startsAt, cutoffHours: 24, assignedAt })).toEqual(startsAt)
  })

  it('expires at its deadline or at the slot start, whichever comes first', () => {
    const slotStartsAt = at('2026-12-12T09:00:00Z')
    const expiresAt = at('2026-12-11T09:00:00Z')
    expect(assignmentExpired({ expiresAt, slotStartsAt }, at('2026-12-11T08:59:00Z'))).toBe(false)
    expect(assignmentExpired({ expiresAt, slotStartsAt }, expiresAt)).toBe(true)
    // A slot moved earlier than the deadline: the start wins.
    expect(assignmentExpired({ expiresAt: at('2026-12-13T09:00:00Z'), slotStartsAt }, slotStartsAt)).toBe(true)
    expect(assignmentExpired({ expiresAt: null, slotStartsAt }, at('2026-12-12T08:00:00Z'))).toBe(false)
    expect(assignmentExpired({ expiresAt: null, slotStartsAt }, slotStartsAt)).toBe(true)
  })
})

describe('familiesOf (VD-D06)', () => {
  it('joins the guardians who share a ward, transitively, and keeps adults and volunteers alone', () => {
    const families = familiesOf({
      participants: [
        { personId: 'c1', adult: false },
        { personId: 'c2', adult: false },
        { personId: 'c3', adult: false },
        { personId: 'c4', adult: false },
        { personId: 'a1', adult: true },
        { personId: 'g9', adult: true },
      ],
      guardiansOf: new Map([
        // Mum and dad of c1; dad and his new partner of c2: one family of three.
        ['c1', ['g-mum', 'g-dad']],
        ['c2', ['g-partner', 'g-dad']],
        ['c3', ['g-single']],
        // c4 has a guardian who is also an adult participant.
        ['c4', ['g9']],
      ]),
      volunteers: ['g-left', 'g-single'],
    })
    expect(families).toEqual([
      { memberIds: ['a1'], wardIds: [] },
      { memberIds: ['g-dad', 'g-mum', 'g-partner'], wardIds: ['c1', 'c2'] },
      { memberIds: ['g-left'], wardIds: [] },
      { memberIds: ['g-single'], wardIds: ['c3'] },
      { memberIds: ['g9'], wardIds: ['c4'] },
    ])
  })

  it('leaves out a minor nobody guards', () => {
    expect(
      familiesOf({ participants: [{ personId: 'c1', adult: false }], guardiansOf: new Map(), volunteers: [] }),
    ).toEqual([])
  })

  it('merges families whose roots meet from either side', () => {
    const families = familiesOf({
      participants: [
        { personId: 'w1', adult: false },
        { personId: 'w2', adult: false },
        { personId: 'w3', adult: false },
        { personId: 'w4', adult: false },
      ],
      guardiansOf: new Map([
        ['w1', ['z', 'y']],
        ['w2', ['b', 'a']],
        ['w3', ['a', 'z']],
        // Already one family: nothing more to join.
        ['w4', ['b', 'y']],
      ]),
      volunteers: [],
    })
    expect(families).toEqual([{ memberIds: ['a', 'b', 'y', 'z'], wardIds: ['w1', 'w2', 'w3', 'w4'] }])
  })
})

describe('duty counts', () => {
  const now = at('2026-12-05T12:00:00Z')
  const past = at('2026-12-01T12:00:00Z')
  const future = at('2026-12-10T12:00:00Z')

  it('counts done, upcoming, swapped and released; ignores everything else', () => {
    const counts = noDuties()
    for (const record of [
      { personId: 'p', status: 'confirmed', slotEndsAt: past },
      { personId: 'p', status: 'swap_requested', slotEndsAt: now },
      { personId: 'p', status: 'confirmed', slotEndsAt: future },
      { personId: 'p', status: 'swapped', slotEndsAt: past },
      { personId: 'p', status: 'released', slotEndsAt: future },
      { personId: 'p', status: 'proposed', slotEndsAt: future },
      { personId: 'p', status: 'declined', slotEndsAt: future },
    ]) {
      countDuty(counts, record, now)
    }
    expect(counts).toEqual({ done: 2, upcoming: 1, swapped: 1, released: 1 })
  })

  it('adds each sign-up to its family; a person in no family adds nothing', () => {
    const families = [
      { memberIds: ['a', 'b'], wardIds: ['w'] },
      { memberIds: ['c'], wardIds: [] },
    ]
    const counts = familyCounts(
      families,
      [
        { personId: 'a', status: 'confirmed', slotEndsAt: past },
        { personId: 'b', status: 'confirmed', slotEndsAt: future },
        { personId: 'x', status: 'confirmed', slotEndsAt: past },
      ],
      now,
    )
    expect(counts).toEqual([
      { done: 1, upcoming: 1, swapped: 0, released: 0 },
      { done: 0, upcoming: 0, swapped: 0, released: 0 },
    ])
  })
})

describe('familyLabel and order', () => {
  it('joins the distinct last names', () => {
    expect(familyLabel([{ lastName: 'Nowak' }, { lastName: ' Kowalska ' }, { lastName: 'Nowak' }])).toBe(
      'Kowalska / Nowak',
    )
    expect(familyLabel([{ lastName: '' }])).toBe('—')
    expect(familyLabel([{ lastName: 'Żak' }, { lastName: 'Zając' }], 'en')).toBe('Zając / Żak')
  })

  it('orders by duties done, then upcoming, then name', () => {
    const row = (familyLabel: string, done: number, upcoming: number): FairnessRow => ({
      familyLabel,
      done,
      upcoming,
      swapped: 0,
      released: 0,
    })
    const rows = [row('B', 1, 0), row('C', 0, 1), row('A', 0, 1), row('D', 0, 0)]
    expect(rows.sort((a, b) => compareFairness(a, b)).map((r) => r.familyLabel)).toEqual(['D', 'A', 'C', 'B'])
    expect(compareFairness(row('Ą', 0, 0), row('B', 0, 0), 'en')).toBeLessThan(0)
  })
})

describe('season (Q-VD07)', () => {
  it('runs from 1 September to 31 August', () => {
    expect(seasonOf('2026-12-05')).toEqual({ from: '2026-09-01', to: '2027-08-31' })
    expect(seasonOf('2027-08-31')).toEqual({ from: '2026-09-01', to: '2027-08-31' })
    expect(seasonOf('2027-09-01')).toEqual({ from: '2027-09-01', to: '2028-08-31' })
  })

  it('takes the season by default, or a from–to of at most 400 days', () => {
    expect(periodOf('2026-12-05', undefined, undefined)).toEqual({ from: '2026-09-01', to: '2027-08-31' })
    expect(periodOf('2026-12-05', '2026-01-01', '2026-03-31')).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(periodOf('2026-12-05', '2026-01-01', '2026-01-01')).toEqual({ from: '2026-01-01', to: '2026-01-01' })
    const last = new Date(Date.UTC(2026, 0, PERIOD_MAX_DAYS)).toISOString().slice(0, 10)
    expect(periodOf('2026-12-05', '2026-01-01', last)).toEqual({ from: '2026-01-01', to: last })
    const tooLong = new Date(Date.UTC(2026, 0, PERIOD_MAX_DAYS + 1)).toISOString().slice(0, 10)
    expect(periodOf('2026-12-05', '2026-01-01', tooLong)).toBeNull()
    expect(periodOf('2026-12-05', '2026-03-01', '2026-01-01')).toBeNull()
    expect(periodOf('2026-12-05', '2026-01-01', undefined)).toBeNull()
    expect(periodOf('2026-12-05', undefined, '2026-01-01')).toBeNull()
    expect(periodOf('2026-12-05', '2026-02-30', '2026-03-01')).toBeNull()
  })

  it('reads a period as the instants of its club-zone days', () => {
    expect(periodInstants({ from: '2026-09-01', to: '2027-08-31' }, 'Europe/Warsaw')).toEqual({
      startsAt: at('2026-08-31T22:00:00Z'),
      endsBefore: at('2027-08-31T22:00:00Z'),
    })
  })
})
