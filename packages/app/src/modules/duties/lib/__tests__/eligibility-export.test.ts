import { describe, expect, it } from '@jest/globals'
import { DUTIES_CLUB_JOBS, DUTIES_DAILY_JOB, DUTIES_TICK_JOB } from '../club-jobs'
import { DUTIES_CLUB_TABLES } from '../club-tables'
import { DUTIES_EXPORT_ACTIVITY, DUTIES_EXPORT_MODULE, signupExportRow } from '../data-export'
import { accessOf, composeAudience, ineligibleSignups, rosterStaffSessions } from '../eligibility'
import { errorCodes } from '../error-codes'
import { DUTIES_WRITES_PER_USER, dutiesWriteLimit, retryAfterFromHeader } from '../write-limits'

describe('composeAudience', () => {
  const circle = composeAudience({
    participants: [
      { personId: 'kid', adult: false },
      { personId: 'adult', adult: true },
      { personId: 'orphan', adult: false },
    ],
    guardiansOf: new Map([['kid', ['mum', 'dad']]]),
  })

  it('makes the guardians of minors and the adult participants eligible', () => {
    expect([...circle.eligible].sort()).toEqual(['adult', 'dad', 'mum'])
  })

  it('keeps the minors read-only', () => {
    expect([...circle.minors].sort()).toEqual(['kid', 'orphan'])
  })

  it('tells each reader what they are on the slot', () => {
    expect(accessOf(circle, 'mum')).toBe('eligible')
    expect(accessOf(circle, 'kid')).toBe('minor')
    expect(accessOf(circle, 'stranger')).toBe('none')
    expect(accessOf(circle, null)).toBe('none')
  })
})

describe('ineligibleSignups', () => {
  const circle = composeAudience({
    participants: [
      { personId: 'kid', adult: false },
      { personId: 'adult', adult: true },
    ],
    guardiansOf: new Map([['kid', ['mum']]]),
  })
  const circles = new Map([['s1', circle]])
  const circleOf = (slotId: string) => circles.get(slotId) ?? null

  it('reports the people no longer eligible for their slot and keeps the eligible ones', () => {
    const signups = [
      { id: 'a', personId: 'mum', slotId: 's1' },
      { id: 'b', personId: 'adult', slotId: 's1' },
      { id: 'c', personId: 'dad', slotId: 's1' },
      { id: 'd', personId: 'kid', slotId: 's1' },
    ]
    expect(ineligibleSignups(signups, circleOf).map((row) => row.id)).toEqual(['c', 'd'])
  })

  it('skips sign-ups whose slot has no known target', () => {
    expect(ineligibleSignups([{ id: 'e', personId: 'stranger', slotId: 'gone' }], circleOf)).toEqual([])
  })
})

describe('rosterStaffSessions', () => {
  const sessions = [
    { id: 's-coach', groupId: 'g1', occurrenceDate: '2026-12-10', coachPersonId: null },
    { id: 's-assistant', groupId: 'g2', occurrenceDate: '2026-12-10', coachPersonId: null },
    { id: 's-before', groupId: 'g1', occurrenceDate: '2026-12-01', coachPersonId: null },
    { id: 's-after', groupId: 'g3', occurrenceDate: '2026-12-20', coachPersonId: null },
    { id: 's-participant', groupId: 'g4', occurrenceDate: '2026-12-10', coachPersonId: null },
    { id: 's-assigned', groupId: 'g9', occurrenceDate: '2026-12-10', coachPersonId: 'me' },
    { id: 's-other', groupId: 'g9', occurrenceDate: '2026-12-10', coachPersonId: 'someone' },
  ]
  const memberships = [
    { groupId: 'g1', role: 'coach', validFrom: '2026-12-05', validTo: null },
    { groupId: 'g2', role: 'assistant', validFrom: '2026-12-01', validTo: '2026-12-10' },
    { groupId: 'g3', role: 'coach', validFrom: '2026-12-01', validTo: '2026-12-15' },
    { groupId: 'g4', role: 'participant', validFrom: '2026-12-01', validTo: null },
  ]

  it('finds the sessions where the person leads the group that day or is the assigned coach', () => {
    expect([...rosterStaffSessions('me', memberships, sessions)].sort()).toEqual([
      's-assigned',
      's-assistant',
      's-coach',
    ])
  })

  it('finds nothing without a person', () => {
    expect(rosterStaffSessions(null, memberships, sessions).size).toBe(0)
  })
})

describe('signupExportRow', () => {
  const row = {
    id: 'su-1',
    slotId: 'sl-1',
    status: 'confirmed',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    slotStartsAt: new Date('2026-12-12T09:00:00Z'),
    slotEndsAt: new Date('2026-12-12T13:00:00Z'),
  }

  it('names the slot and the session', () => {
    expect(signupExportRow(row, { name: 'Kiosk', occurrenceId: 'o-1' })).toEqual({
      id: 'su-1',
      slotId: 'sl-1',
      slotName: 'Kiosk',
      occurrenceId: 'o-1',
      clubEventId: null,
      startsAt: '2026-12-12T09:00:00.000Z',
      endsAt: '2026-12-12T13:00:00.000Z',
      status: 'confirmed',
      createdAt: '2026-12-01T00:00:00.000Z',
    })
  })

  it('names the club event of a slot on the event as a whole', () => {
    expect(signupExportRow(row, { name: 'Kiosk', occurrenceId: null, clubEventId: 'e-1' })).toMatchObject({
      occurrenceId: null,
      clubEventId: 'e-1',
    })
  })

  it('keeps the row when the slot is gone', () => {
    expect(signupExportRow(row, null)).toMatchObject({ slotName: null, occurrenceId: null, clubEventId: null })
  })

  it('belongs to the duties module and its RoPA activity', () => {
    expect(DUTIES_EXPORT_MODULE).toBe('duties')
    expect(DUTIES_EXPORT_ACTIVITY).toBe('A21')
  })
})

describe('module tables, jobs, error codes and limits', () => {
  it('lists every table with a tenant id', () => {
    expect(DUTIES_CLUB_TABLES).toEqual(['duties_settings', 'duties_slots', 'duties_signups', 'duties_templates'])
  })

  it('declares the daily job and the 15-minute tick', () => {
    expect(DUTIES_CLUB_JOBS.map((job) => job.key)).toEqual([DUTIES_DAILY_JOB, DUTIES_TICK_JOB])
    expect(DUTIES_CLUB_JOBS.find((job) => job.key === DUTIES_TICK_JOB)?.schedule).toEqual({ everyMinutes: 15 })
  })

  it('declares unique error codes under duties.errors', () => {
    const codes = errorCodes.map((entry) => entry.code)
    expect(new Set(codes).size).toBe(codes.length)
    for (const entry of errorCodes) expect(entry.messageKey).toBe(`duties.errors.${entry.code}`)
  })

  it('counts 30 writes a minute per tenant and user', () => {
    expect(dutiesWriteLimit({ tenantId: 't', userId: 'u' })).toEqual({
      config: { points: 30, duration: 60, keyPrefix: 'duties_write_user' },
      key: 't:u',
    })
    expect(dutiesWriteLimit({ tenantId: 't', userId: 'u' }).config).not.toBe(DUTIES_WRITES_PER_USER)
  })

  it('reads Retry-After as whole seconds of at least 1', () => {
    expect(retryAfterFromHeader('2.5')).toBe(3)
    expect(retryAfterFromHeader(null)).toBe(1)
    expect(retryAfterFromHeader('nope')).toBe(1)
  })
})
