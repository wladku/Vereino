import { describe, expect, it } from '@jest/globals'
import { nextAllowedOn, reminderKey } from '../reminders'
import {
  hasStatusReach,
  managesGroup,
  paperDateProblem,
  paperInstant,
  printsVersion,
  seesGroup,
  staffReach,
} from '../staff'

const groupA = { id: 'gA', sectionId: 's1' }
const groupB = { id: 'gB', sectionId: 's2' }
const loose = { id: 'gX', sectionId: null }

describe('staffReach', () => {
  it('reads the administrator, coordinator, coach and treasurer grants', () => {
    const reach = staffReach([
      { kind: 'coordinator', ids: ['s1'] },
      { kind: 'coordinator' },
      { kind: 'coach', ids: ['gB', 'occ1'] },
      { kind: 'treasurer' },
      { kind: 'guardian', ids: ['p1'] },
    ])
    expect(reach.clubWide).toBe(false)
    expect([...reach.coordinatorSectionIds]).toEqual(['s1'])
    expect([...reach.coachIds]).toEqual(['gB', 'occ1'])
    expect(reach.treasurer).toBe(true)
    expect(staffReach([{ kind: 'club_admin' }]).clubWide).toBe(true)
  })

  it('lets the administrator see and manage every group', () => {
    const reach = staffReach([{ kind: 'club_admin' }])
    expect(seesGroup(reach, groupA)).toBe(true)
    expect(managesGroup(reach, loose)).toBe(true)
    expect(hasStatusReach(reach)).toBe(true)
  })

  it('lets a coordinator manage their sections’ groups only', () => {
    const reach = staffReach([{ kind: 'coordinator', ids: ['s1'] }])
    expect(seesGroup(reach, groupA)).toBe(true)
    expect(managesGroup(reach, groupA)).toBe(true)
    expect(seesGroup(reach, groupB)).toBe(false)
    expect(managesGroup(reach, loose)).toBe(false)
    expect(seesGroup(reach, loose)).toBe(false)
    expect(hasStatusReach(reach)).toBe(true)
  })

  it('lets a coach see their groups, never manage them', () => {
    const reach = staffReach([{ kind: 'coach', ids: ['gB'] }])
    expect(seesGroup(reach, groupB)).toBe(true)
    expect(managesGroup(reach, groupB)).toBe(false)
    expect(seesGroup(reach, groupA)).toBe(false)
    expect(hasStatusReach(reach)).toBe(true)
  })

  it('gives a treasurer or a member no status reach', () => {
    expect(hasStatusReach(staffReach([{ kind: 'treasurer' }]))).toBe(false)
    expect(hasStatusReach(staffReach([{ kind: 'self', ids: ['p'] }]))).toBe(false)
  })
})

describe('printsVersion', () => {
  it('prints every version for the administrator and the treasurer', () => {
    expect(printsVersion(staffReach([{ kind: 'club_admin' }]), null)).toBe(true)
    expect(printsVersion(staffReach([{ kind: 'treasurer' }]), 's9')).toBe(true)
  })

  it('prints a coordinator’s sections only, never a club-wide document', () => {
    const reach = staffReach([{ kind: 'coordinator', ids: ['s1'] }])
    expect(printsVersion(reach, 's1')).toBe(true)
    expect(printsVersion(reach, 's2')).toBe(false)
    expect(printsVersion(reach, null)).toBe(false)
    expect(printsVersion(staffReach([{ kind: 'guardian', ids: ['p'] }]), 's1')).toBe(false)
  })
})

describe('paper date', () => {
  it('refuses a date after today or before the version', () => {
    expect(paperDateProblem('2026-12-18', '2026-12-01', '2026-12-17')).toBe('future')
    expect(paperDateProblem('2026-11-30', '2026-12-01', '2026-12-17')).toBe('before_publish')
    expect(paperDateProblem('2026-12-01', '2026-12-01', '2026-12-17')).toBeNull()
    expect(paperDateProblem('2026-12-17', '2026-12-01', '2026-12-17')).toBeNull()
  })

  it('stores the paper date at noon UTC', () => {
    expect(paperInstant('2026-12-05').toISOString()).toBe('2026-12-05T12:00:00.000Z')
  })
})

describe('nextAllowedOn', () => {
  it('is null without recipients or while one may be reminded today', () => {
    expect(nextAllowedOn('d', [], '2026-12-17', new Set())).toBeNull()
    const existing = new Set([reminderKey('d', 'a', '2026-12-17')])
    expect(nextAllowedOn('d', ['a', 'b'], '2026-12-17', existing)).toBeNull()
  })

  it('names the earliest date one of them may be reminded again', () => {
    const existing = new Set([
      reminderKey('d', 'a', '2026-12-17'),
      reminderKey('d', 'b', '2026-12-16'),
      reminderKey('d', 'b', '2026-12-15'),
    ])
    expect(nextAllowedOn('d', ['a', 'b', 'b'], '2026-12-17', existing)).toBe('2026-12-19')
    expect(nextAllowedOn('d', ['a'], '2026-12-17', existing)).toBe('2026-12-20')
    expect(nextAllowedOn('d', ['b', 'a'], '2026-12-17', existing)).toBe('2026-12-19')
  })
})
