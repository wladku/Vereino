import { describe, expect, it } from '@jest/globals'
import {
  ATTENDANCE_SUMMARY_MAX_DAYS,
  ATTENDANCE_SUMMARY_MAX_GROUPS,
  checkSummaryQuery,
  leadCoachPersonIds,
  sessionLengthMinutes,
  summarizeSessions,
  type SummaryAttendanceRow,
  type SummarySessionRow,
} from '../attendance-summary'

const G1 = '11111111-1111-4111-8111-111111111111'
const G2 = '22222222-2222-4222-8222-222222222222'

function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

describe('checkSummaryQuery', () => {
  it('accepts a valid query, de-duplicates the group ids and defaults named to false', () => {
    expect(checkSummaryQuery({ groupIds: [G1, G2, G1], from: '2026-01-01', to: '2026-01-31' })).toEqual({
      ok: true,
      query: { groupIds: [G1, G2], from: '2026-01-01', to: '2026-01-31', named: false },
    })
    expect(checkSummaryQuery({ groupIds: [], from: '2026-01-01', to: '2026-01-01', named: true })).toEqual({
      ok: true,
      query: { groupIds: [], from: '2026-01-01', to: '2026-01-01', named: true },
    })
  })

  it('takes named only when it is exactly true', () => {
    const loose = { groupIds: [G1], from: '2026-01-01', to: '2026-01-02', named: 'yes' as unknown as boolean }
    expect(checkSummaryQuery(loose)).toMatchObject({ ok: true, query: { named: false } })
  })

  it('accepts 200 distinct group ids and refuses 201', () => {
    const ids = Array.from({ length: ATTENDANCE_SUMMARY_MAX_GROUPS + 1 }, (_, index) => uuid(index))
    expect(checkSummaryQuery({ groupIds: ids.slice(0, 200), from: '2026-01-01', to: '2026-01-01' }).ok).toBe(true)
    expect(checkSummaryQuery({ groupIds: ids, from: '2026-01-01', to: '2026-01-01' })).toEqual({
      ok: false,
      refusal: 'too_many_groups',
    })
  })

  it('counts distinct ids against the limit', () => {
    const ids = [...Array.from({ length: 200 }, (_, index) => uuid(index)), uuid(0)]
    expect(checkSummaryQuery({ groupIds: ids, from: '2026-01-01', to: '2026-01-01' }).ok).toBe(true)
  })

  it('accepts a range of 400 days both ends included and refuses 401', () => {
    expect(ATTENDANCE_SUMMARY_MAX_DAYS).toBe(400)
    // 2026-01-01 + 399 days = 2027-02-04.
    expect(checkSummaryQuery({ groupIds: [G1], from: '2026-01-01', to: '2027-02-04' }).ok).toBe(true)
    expect(checkSummaryQuery({ groupIds: [G1], from: '2026-01-01', to: '2027-02-05' })).toEqual({
      ok: false,
      refusal: 'query_invalid',
    })
  })

  it.each([
    ['from after to', { groupIds: [G1], from: '2026-02-01', to: '2026-01-31' }],
    ['an impossible date', { groupIds: [G1], from: '2026-02-30', to: '2026-03-01' }],
    ['a malformed to', { groupIds: [G1], from: '2026-01-01', to: '2026-1-31' }],
    ['a group id that is no uuid', { groupIds: ['group-1'], from: '2026-01-01', to: '2026-01-31' }],
    ['a group id that is no string', { groupIds: [42 as unknown as string], from: '2026-01-01', to: '2026-01-31' }],
    ['group ids that are no array', { groupIds: G1 as unknown as string[], from: '2026-01-01', to: '2026-01-31' }],
  ])('refuses %s', (_label, query) => {
    expect(checkSummaryQuery(query)).toEqual({ ok: false, refusal: 'query_invalid' })
  })
})

describe('sessionLengthMinutes', () => {
  it('is the calendar length in whole minutes', () => {
    expect(sessionLengthMinutes(new Date('2026-03-02T16:00:00Z'), new Date('2026-03-02T17:30:00Z'))).toBe(90)
    expect(sessionLengthMinutes(new Date('2026-03-02T16:00:00Z'), new Date('2026-03-02T16:45:40Z'))).toBe(46)
  })

  it('is never negative', () => {
    expect(sessionLengthMinutes(new Date('2026-03-02T17:00:00Z'), new Date('2026-03-02T16:00:00Z'))).toBe(0)
  })

  it('counts a session across a DST change by its instants', () => {
    // Europe/Warsaw moves from CET to CEST at 02:00 local on 2026-03-29: 01:00 local to 04:00 local is 2 hours.
    expect(sessionLengthMinutes(new Date('2026-03-29T00:00:00Z'), new Date('2026-03-29T02:00:00Z'))).toBe(120)
  })
})

describe('leadCoachPersonIds', () => {
  it('is the session coach, or nobody', () => {
    expect(leadCoachPersonIds('coach-1')).toEqual(['coach-1'])
    expect(leadCoachPersonIds(null)).toEqual([])
    expect(leadCoachPersonIds(undefined)).toEqual([])
  })
})

describe('summarizeSessions', () => {
  const sessions: SummarySessionRow[] = [
    {
      id: 'b-session',
      groupId: G2,
      status: 'cancelled',
      startAt: new Date('2026-03-03T16:00:00Z'),
      endAt: new Date('2026-03-03T17:00:00Z'),
      coachPersonId: null,
    },
    {
      id: 'a-session',
      groupId: G1,
      status: 'done',
      // 23:30 UTC on 2 March is 00:30 on 3 March in Warsaw.
      startAt: new Date('2026-03-02T23:30:00Z'),
      endAt: new Date('2026-03-03T01:00:00Z'),
      coachPersonId: 'coach-1',
    },
    {
      id: 'c-session',
      groupId: G1,
      status: 'planned',
      startAt: new Date('2026-03-03T16:00:00Z'),
      endAt: new Date('2026-03-03T17:15:00Z'),
      coachPersonId: 'coach-2',
    },
  ]
  const attendances: SummaryAttendanceRow[] = [
    { occurrenceId: 'a-session', personId: 'p-3', actual: 'late' },
    { occurrenceId: 'a-session', personId: 'p-1', actual: 'present' },
    { occurrenceId: 'a-session', personId: 'p-2', actual: 'absent' },
    { occurrenceId: 'a-session', personId: 'p-4', actual: null },
    { occurrenceId: 'c-session', personId: 'p-1', actual: null },
    { occurrenceId: 'unknown', personId: 'p-9', actual: 'present' },
  ]

  it('orders by start then id and returns the club-zone day, time, length, coaches, status and present count', () => {
    expect(summarizeSessions(sessions, attendances, 'Europe/Warsaw', false)).toEqual([
      {
        id: 'a-session',
        groupId: G1,
        date: '2026-03-03',
        startTime: '00:30',
        lengthMinutes: 90,
        status: 'done',
        leadCoachPersonIds: ['coach-1'],
        attendanceCount: 2,
      },
      {
        id: 'b-session',
        groupId: G2,
        date: '2026-03-03',
        startTime: '17:00',
        lengthMinutes: 60,
        status: 'cancelled',
        leadCoachPersonIds: [],
        attendanceCount: 0,
      },
      {
        id: 'c-session',
        groupId: G1,
        date: '2026-03-03',
        startTime: '17:00',
        lengthMinutes: 75,
        status: 'planned',
        leadCoachPersonIds: ['coach-2'],
        attendanceCount: 0,
      },
    ])
  })

  it('adds the persons with a coach mark, by person id, only for a named query', () => {
    const result = summarizeSessions(sessions, attendances, 'Europe/Warsaw', true)
    expect(result.map((session) => session.attendances)).toEqual([
      [
        { personId: 'p-1', status: 'present' },
        { personId: 'p-2', status: 'absent' },
        { personId: 'p-3', status: 'late' },
      ],
      [],
      [],
    ])
    for (const session of summarizeSessions(sessions, attendances, 'Europe/Warsaw', false)) {
      expect(session).not.toHaveProperty('attendances')
    }
  })

  it('answers nothing for no sessions', () => {
    expect(summarizeSessions([], attendances, 'UTC', true)).toEqual([])
  })
})
