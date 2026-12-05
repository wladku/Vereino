import { describe, expect, it } from '@jest/globals'
import { categoryFull, signupState } from '../board'
import { OPEN_EVENTS_CLUB_TABLES } from '../club-tables'
import { errorCodes } from '../error-codes'
import { namesOrganisers, organiserRole, selfPersonOf } from '../organisers'

const now = new Date('2026-12-05T10:00:00Z')
const deadline = new Date('2026-12-10T19:00:00Z')
const on = { signupEnabled: true, signupClosesAt: deadline, cancelledAt: null }
const planned = { isPublic: true, status: 'planned' }

describe('signupState (REQ-OE02, REQ-OE10)', () => {
  it('is open while on, public and before the deadline', () => {
    expect(signupState(on, planned, now)).toBe('open')
  })

  it('is closed when off, not public, without a deadline or after it', () => {
    expect(signupState({ ...on, signupEnabled: false }, planned, now)).toBe('closed')
    expect(signupState(on, { ...planned, isPublic: false }, now)).toBe('closed')
    expect(signupState({ ...on, signupClosesAt: null }, planned, now)).toBe('closed')
    expect(signupState(on, planned, deadline)).toBe('closed')
  })

  it('is cancelled when the club event or the open event is cancelled', () => {
    expect(signupState(on, { ...planned, status: 'cancelled' }, now)).toBe('cancelled')
    expect(signupState({ ...on, cancelledAt: now }, planned, now)).toBe('cancelled')
  })
})

describe('categoryFull (BR-OE4)', () => {
  it('is full only with places reached', () => {
    expect(categoryFull(null, 100)).toBe(false)
    expect(categoryFull(2, 1)).toBe(false)
    expect(categoryFull(2, 2)).toBe(true)
  })
})

describe('organiserRole (BR-OE5, DD-OE12)', () => {
  const section = { sectionId: 's1' }
  const club = { sectionId: null }

  it('lets an administrator organise every event', () => {
    expect(organiserRole([{ kind: 'club_admin' }], section, [])).toBe('club_admin')
    expect(namesOrganisers([{ kind: 'club_admin' }], section)).toBe(true)
  })

  it('lets a coordinator organise the own section and every whole-club event', () => {
    const grants = [{ kind: 'coordinator' as const, ids: ['s1'] }]
    expect(organiserRole(grants, section, [])).toBe('coordinator')
    expect(organiserRole(grants, club, [])).toBe('coordinator')
    expect(organiserRole(grants, { sectionId: 's2' }, [])).toBeNull()
    expect(organiserRole([{ kind: 'coordinator' }], section, [])).toBeNull()
    expect(namesOrganisers(grants, section)).toBe(true)
    expect(namesOrganisers(grants, { sectionId: 's2' })).toBe(false)
  })

  it('lets a named person organise, but not name others', () => {
    const grants = [
      { kind: 'self' as const, ids: ['p1'] },
      { kind: 'coach' as const, ids: ['g1'] },
    ]
    expect(organiserRole(grants, section, ['p1'])).toBe('self')
    expect(organiserRole(grants, section, ['p2'])).toBeNull()
    expect(organiserRole([{ kind: 'coach', ids: ['g1'] }], section, ['p1'])).toBeNull()
    expect(namesOrganisers(grants, section)).toBe(false)
    expect(selfPersonOf(grants)).toBe('p1')
    expect(selfPersonOf([{ kind: 'self' }])).toBeNull()
  })
})

describe('module tables and error codes', () => {
  it('lists every table and declares unique codes', () => {
    expect(OPEN_EVENTS_CLUB_TABLES).toEqual([
      'open_events_events',
      'open_events_categories',
      'open_events_entries',
      'open_events_confirmation_links',
      'open_events_entry_links',
      'open_events_category_stats',
      'open_events_standings',
    ])
    expect(new Set(errorCodes.map((entry) => entry.code)).size).toBe(errorCodes.length)
  })
})
