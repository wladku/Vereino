import { describe, expect, it } from '@jest/globals'
import {
  blankToNull,
  defaultPickupPlace,
  displayName,
  freeSeats,
  isActiveStatus,
  noticePath,
  notificationKey,
  offerDirections,
  pickupTimeValid,
  purgeCutoff,
  seatsFit,
  seatsProblem,
  sessionLiftsPath,
  sessionOpen,
  shortName,
  transitionAllowed,
  wardsCanAsk,
} from '../rules'
import { errorCodes } from '../error-codes'
import { LIFTS_CLUB_TABLES } from '../club-tables'
import { LIFTS_CLUB_JOBS } from '../club-jobs'
import { LIFTS_NOTICE_VERSION } from '../notice'

describe('lifts rules', () => {
  it('knows the active statuses', () => {
    expect(isActiveStatus('open')).toBe(true)
    expect(isActiveStatus('proposed')).toBe(true)
    expect(isActiveStatus('agreed')).toBe(true)
    expect(isActiveStatus('withdrawn')).toBe(false)
    expect(isActiveStatus('cancelled')).toBe(false)
  })

  it('turns "both" into two directions', () => {
    expect(offerDirections('both')).toEqual(['to', 'from'])
    expect(offerDirections('to')).toEqual(['to'])
    expect(offerDirections('from')).toEqual(['from'])
  })

  it('allows each request action only from its states and audiences', () => {
    expect(transitionAllowed('accept', 'open', 'offer')).toBe(true)
    expect(transitionAllowed('accept', 'open', 'circle')).toBe(false)
    expect(transitionAllowed('accept', 'open', null)).toBe(false)
    expect(transitionAllowed('accept', 'agreed', 'offer')).toBe(false)
    expect(transitionAllowed('propose', 'open', 'circle')).toBe(true)
    expect(transitionAllowed('send', 'open', 'returned')).toBe(true)
    expect(transitionAllowed('send', 'open', 'circle')).toBe(false)
    expect(transitionAllowed('acceptProposal', 'proposed', null)).toBe(true)
    expect(transitionAllowed('withdraw', 'agreed', 'offer')).toBe(true)
    expect(transitionAllowed('withdraw', 'cancelled', null)).toBe(false)
    expect(transitionAllowed('confirm', 'agreed', null)).toBe(true)
    expect(transitionAllowed('end', 'open', 'offer')).toBe(false)
  })

  it('counts seats and refuses an overbooking', () => {
    expect(freeSeats(3, 1)).toBe(2)
    expect(freeSeats(1, 3)).toBe(0)
    expect(seatsFit(3, 1, 2)).toBe(true)
    expect(seatsFit(3, 2, 2)).toBe(false)
    expect(seatsFit(3, 0, 0)).toBe(false)
    expect(seatsProblem(2, 3)).toBe('lifts_seats_below_taken')
    expect(seatsProblem(3, 3)).toBeNull()
  })

  it('closes a session at its start or when it is no longer planned', () => {
    const startAt = '2026-12-01T16:00:00.000Z'
    expect(sessionOpen({ status: 'planned', startAt }, new Date('2026-12-01T15:59:00Z'))).toBe(true)
    expect(sessionOpen({ status: 'planned', startAt }, new Date('2026-12-01T16:00:00Z'))).toBe(false)
    expect(sessionOpen({ status: 'cancelled', startAt: new Date(startAt) }, new Date('2026-12-01T10:00:00Z'))).toBe(
      false,
    )
  })

  it('checks pickup times per direction', () => {
    const session = { startAt: '2026-12-01T16:00:00.000Z', endAt: new Date('2026-12-01T17:30:00.000Z') }
    expect(pickupTimeValid('to', new Date('2026-12-01T15:30:00Z'), session)).toBe(true)
    expect(pickupTimeValid('to', new Date('2026-12-01T16:00:00Z'), session)).toBe(false)
    expect(pickupTimeValid('from', new Date('2026-12-01T17:00:00Z'), session)).toBe(true)
    expect(pickupTimeValid('from', new Date('2026-12-01T16:59:00Z'), session)).toBe(false)
  })

  it('cuts off 30 days back', () => {
    expect(purgeCutoff(new Date('2026-12-31T00:00:00Z')).toISOString()).toBe('2026-12-01T00:00:00.000Z')
  })

  it('shortens names and joins display names', () => {
    expect(shortName(' Anna  Maria ', 'kowalska')).toBe('Anna Maria K.')
    expect(shortName('Anna', '')).toBe('Anna')
    expect(shortName('', 'Nowak')).toBe('N.')
    expect(shortName('', '')).toBe('—')
    expect(displayName('Jan', ' Kowalski ')).toBe('Jan Kowalski')
    expect(displayName('', '')).toBe('—')
  })

  it('keys notifications by event, record, version and recipient', () => {
    expect(notificationKey('agreed', 'r1', new Date(1000), 'p1')).toBe('lifts:agreed:r1:1000:p1')
    expect(notificationKey('agreed', 'r1', '1970-01-01T00:00:02.000Z', 'p2')).toBe('lifts:agreed:r1:2000:p2')
  })

  it('links a notice to its session, the lifts-disabled notice to Today', () => {
    expect(noticePath('agreed', 'o1')).toBe('/club/occurrences/o1#lifts-title')
    expect(noticePath('session_moved', 'o1')).toBe('/club/occurrences/o1#lifts-title')
    expect(noticePath('disabled', 'o1')).toBe('/club')
    expect(sessionLiftsPath('o2')).toBe('/club/occurrences/o2#lifts-title')
  })

  it('trims free text to null', () => {
    expect(blankToNull('  a ')).toBe('a')
    expect(blankToNull('   ')).toBeNull()
    expect(blankToNull(null)).toBeNull()
    expect(blankToNull(undefined)).toBeNull()
  })

  it('starts a sheet with the offer place, else the session place for a lift back home (#976)', () => {
    expect(defaultPickupPlace('to', 'Parking przy szkole', 'Boisko A')).toBe('Parking przy szkole')
    expect(defaultPickupPlace('from', 'Parking przy szkole', 'Boisko A')).toBe('Parking przy szkole')
    expect(defaultPickupPlace('from', null, 'Boisko A')).toBe('Boisko A')
    expect(defaultPickupPlace('from', '', null)).toBe('')
    expect(defaultPickupPlace('to', undefined, 'Boisko A')).toBe('')
  })

  it('lets a guardian ask only while a ward is free in that direction (#976)', () => {
    const wards = [{ busy: ['to' as const] }, { busy: ['to' as const, 'from' as const] }]
    expect(wardsCanAsk(wards, 'to')).toBe(false)
    expect(wardsCanAsk(wards, 'from')).toBe(true)
    expect(wardsCanAsk([], 'to')).toBe(false)
  })
})

describe('lifts declarations', () => {
  it('declares every error code with a lifts message key', () => {
    for (const entry of errorCodes) {
      expect(entry.messageKey).toBe(`lifts.errors.${entry.code}`)
      expect([403, 404, 409, 422, 429]).toContain(entry.status)
    }
  })

  it('lists its club tables, its daily job and the notice version', () => {
    expect(LIFTS_CLUB_TABLES).toContain('lifts_offers')
    expect(LIFTS_CLUB_JOBS.map((job) => job.key)).toEqual(['lifts:daily'])
    expect(LIFTS_NOTICE_VERSION.length).toBeGreaterThan(0)
  })
})
