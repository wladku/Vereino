import { describe, expect, it } from '@jest/globals'
import {
  afterCutoff,
  audienceFor,
  blankToNull,
  capacityBelowTaken,
  cutoffAt,
  defaultWindow,
  DUTIES_ENV,
  dutiesInstanceEnabled,
  eventWindow,
  freePlaces,
  fullName,
  isActiveStatus,
  noticeKey,
  retentionCutoff,
  sessionDutiesPath,
  shiftedWindow,
  shortName,
  slotOpen,
  transition,
  windowProblem,
  windowsOverlap,
} from '../rules'

const at = (iso: string) => new Date(iso)
const session = { startAt: at('2026-12-12T10:00:00Z'), endAt: at('2026-12-12T12:00:00Z') }

describe('the instance switch (#1263)', () => {
  it('is on only for a true token, case and spaces ignored', () => {
    expect(DUTIES_ENV).toBe('VEREINO_DUTIES')
    for (const value of ['1', 'true', 'yes', 'on', ' ON ', 'True']) {
      expect(dutiesInstanceEnabled({ VEREINO_DUTIES: value })).toBe(true)
    }
  })

  it('is off when unset, empty or anything else', () => {
    expect(dutiesInstanceEnabled({})).toBe(false)
    for (const value of ['', '0', 'false', 'off', 'no', 'enabled']) {
      expect(dutiesInstanceEnabled({ VEREINO_DUTIES: value })).toBe(false)
    }
  })
})

describe('statuses and transitions', () => {
  it('counts proposed, confirmed and swap_requested as active', () => {
    expect(isActiveStatus('proposed')).toBe(true)
    expect(isActiveStatus('confirmed')).toBe(true)
    expect(isActiveStatus('swap_requested')).toBe(true)
    expect(isActiveStatus('withdrawn')).toBe(false)
  })

  it('allows a withdrawal only from confirmed', () => {
    expect(transition('confirmed', 'withdraw')).toBe('withdrawn')
    expect(transition('swap_requested', 'withdraw')).toBeNull()
    expect(transition('withdrawn', 'withdraw')).toBeNull()
  })

  it('releases and cancels every active sign-up', () => {
    expect(transition('swap_requested', 'release')).toBe('released')
    expect(transition('proposed', 'cancel')).toBe('cancelled')
    expect(transition('released', 'release')).toBeNull()
  })
})

describe('windows', () => {
  it('defaults to the session window as new dates', () => {
    const window = defaultWindow(session)
    expect(window).toEqual({ startsAt: session.startAt, endsAt: session.endAt })
    expect(window.startsAt).not.toBe(session.startAt)
  })

  it('accepts a window inside the 12-hour margins', () => {
    expect(windowProblem({ startsAt: at('2026-12-12T08:00:00Z'), endsAt: at('2026-12-12T13:00:00Z') }, session)).toBe(
      false,
    )
  })

  it('refuses an empty, reversed or unreadable window', () => {
    expect(windowProblem({ startsAt: session.startAt, endsAt: session.startAt }, session)).toBe(true)
    expect(windowProblem({ startsAt: session.endAt, endsAt: session.startAt }, session)).toBe(true)
    expect(windowProblem({ startsAt: new Date('x'), endsAt: session.endAt }, session)).toBe(true)
  })

  it('refuses a window longer than 12 hours', () => {
    expect(windowProblem({ startsAt: at('2026-12-11T23:00:00Z'), endsAt: at('2026-12-12T11:30:00Z') }, session)).toBe(
      true,
    )
  })

  it('refuses a start earlier than 12 hours before the session', () => {
    expect(windowProblem({ startsAt: at('2026-12-11T21:00:00Z'), endsAt: at('2026-12-11T22:00:00Z') }, session)).toBe(
      true,
    )
  })

  it('refuses an end later than 12 hours after the session', () => {
    expect(windowProblem({ startsAt: at('2026-12-12T23:00:00Z'), endsAt: at('2026-12-13T00:30:00Z') }, session)).toBe(
      true,
    )
  })

  it('shifts a window by the start offset of a moved session', () => {
    const moved = { startAt: at('2026-12-12T11:00:00Z'), endAt: at('2026-12-12T13:00:00Z') }
    expect(shiftedWindow({ startsAt: session.startAt, endsAt: session.endAt }, session, moved)).toEqual({
      startsAt: moved.startAt,
      endsAt: moved.endAt,
    })
  })

  it('clamps a shifted window to 12 hours after the new end and keeps the shortest window', () => {
    const shorter = { startAt: at('2026-12-12T10:00:00Z'), endAt: at('2026-12-12T10:30:00Z') }
    const late = { startsAt: at('2026-12-12T22:50:00Z'), endsAt: at('2026-12-12T23:50:00Z') }
    expect(shiftedWindow(late, session, shorter)).toEqual({
      startsAt: at('2026-12-12T22:15:00Z'),
      endsAt: at('2026-12-12T22:30:00Z'),
    })
  })

  it('detects overlapping windows and lets touching ones pass', () => {
    const a = { startsAt: at('2026-12-12T09:00:00Z'), endsAt: at('2026-12-12T10:00:00Z') }
    expect(windowsOverlap(a, { startsAt: at('2026-12-12T09:30:00Z'), endsAt: at('2026-12-12T11:00:00Z') })).toBe(true)
    expect(windowsOverlap(a, { startsAt: at('2026-12-12T10:00:00Z'), endsAt: at('2026-12-12T11:00:00Z') })).toBe(false)
  })
})

describe('capacity and open slots', () => {
  it('computes free places, never negative', () => {
    expect(freePlaces(3, 1)).toBe(2)
    expect(freePlaces(1, 2)).toBe(0)
  })

  it('refuses a capacity below the places taken', () => {
    expect(capacityBelowTaken(1, 2)).toBe(true)
    expect(capacityBelowTaken(2, 2)).toBe(false)
  })

  it('keeps a slot open only while open, planned and not started', () => {
    const slot = { status: 'open', startsAt: session.startAt }
    expect(slotOpen(slot, 'planned', at('2026-12-12T09:00:00Z'))).toBe(true)
    expect(slotOpen(slot, 'planned', session.startAt)).toBe(false)
    expect(slotOpen(slot, 'cancelled', at('2026-12-12T09:00:00Z'))).toBe(false)
    expect(slotOpen({ ...slot, status: 'cancelled' }, 'planned', at('2026-12-12T09:00:00Z'))).toBe(false)
  })
})

describe('cut-off', () => {
  const base = { startsAt: session.startAt, cutoffHours: 24, movedAt: null, signedUpAt: at('2026-12-01T00:00:00Z') }

  it('is the start minus the cut-off hours', () => {
    expect(cutoffAt(session.startAt, 24)).toEqual(at('2026-12-11T10:00:00Z'))
  })

  it('lets a withdrawal through before the cut-off and refuses it from the cut-off on', () => {
    expect(afterCutoff({ ...base, now: at('2026-12-11T09:59:00Z') })).toBe(false)
    expect(afterCutoff({ ...base, now: at('2026-12-11T10:00:00Z') })).toBe(true)
  })

  it('lifts the cut-off after a move that came after the sign-up', () => {
    expect(afterCutoff({ ...base, movedAt: at('2026-12-11T12:00:00Z'), now: at('2026-12-12T09:00:00Z') })).toBe(false)
    expect(afterCutoff({ ...base, movedAt: at('2026-11-30T00:00:00Z'), now: at('2026-12-12T09:00:00Z') })).toBe(true)
  })
})

describe('retention, names and keys', () => {
  it('deletes rows of slots ended 13 months ago', () => {
    expect(retentionCutoff(at('2026-12-03T04:00:00Z'))).toEqual(at('2025-11-03T04:00:00Z'))
  })

  it('trims notes and turns blank ones into null', () => {
    expect(blankToNull('  first aid ')).toBe('first aid')
    expect(blankToNull('   ')).toBeNull()
    expect(blankToNull(null)).toBeNull()
    expect(blankToNull(undefined)).toBeNull()
  })

  it('shortens names to the first name and the initial', () => {
    expect(shortName(' Anna  Maria ', 'kowalska')).toBe('Anna Maria K.')
    expect(shortName('', 'kowalska')).toBe('K.')
    expect(shortName('', '')).toBe('—')
    expect(shortName('Anna', '')).toBe('Anna')
  })

  it('joins full names', () => {
    expect(fullName('Anna', 'Kowalska')).toBe('Anna Kowalska')
    expect(fullName(' ', ' ')).toBe('—')
  })

  it('keys a notice by kind, record and version', () => {
    expect(noticeKey('cancelled', 's-1', at('2026-12-01T00:00:00Z'))).toBe('duties:cancelled:s-1:1796083200000')
    expect(noticeKey('cancelled', 's-1', '2026-12-01T00:00:00Z')).toBe('duties:cancelled:s-1:1796083200000')
  })

  it('links to the session page, and to Today for a slot on a club event as a whole', () => {
    expect(sessionDutiesPath('o-1')).toBe('/club/occurrences/o-1#duties')
    expect(sessionDutiesPath(null)).toBe('/club')
  })
})

describe('slots on a club event as a whole (REQ-VD16)', () => {
  it('gives a session slot group or section and an event slot event only', () => {
    expect(audienceFor('session', undefined)).toBe('group')
    expect(audienceFor('session', 'section')).toBe('section')
    expect(audienceFor('session', 'event')).toBeNull()
    expect(audienceFor('event', undefined)).toBe('event')
    expect(audienceFor('event', 'event')).toBe('event')
    expect(audienceFor('event', 'group')).toBeNull()
  })

  it('spans the planned part sessions, and has no window without one', () => {
    expect(
      eventWindow([
        { status: 'planned', startAt: '2026-12-12T11:00:00Z', endAt: '2026-12-12T12:00:00Z' },
        { status: 'cancelled', startAt: '2026-12-12T07:00:00Z', endAt: '2026-12-12T20:00:00Z' },
        { status: 'planned', startAt: at('2026-12-12T09:00:00Z'), endAt: at('2026-12-12T10:00:00Z') },
        { status: 'planned', startAt: '2026-12-12T10:00:00Z', endAt: '2026-12-12T14:00:00Z' },
      ]),
    ).toEqual({ startAt: at('2026-12-12T09:00:00Z'), endAt: at('2026-12-12T14:00:00Z') })
    expect(
      eventWindow([{ status: 'cancelled', startAt: '2026-12-12T11:00:00Z', endAt: '2026-12-12T12:00:00Z' }]),
    ).toBeNull()
    expect(eventWindow([])).toBeNull()
  })
})
