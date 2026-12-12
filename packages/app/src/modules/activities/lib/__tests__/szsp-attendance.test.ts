import { describe, expect, it } from '@jest/globals'
import {
  SZSP_ATTENDANCE_STATUSES,
  SZSP_LOCK_REMINDER_HOURS,
  SZSP_STATUS_LABELS,
  isSzspAttendanceStatus,
  sortSzspPlayers,
  szspAttendanceLockAt,
  szspAttendanceLocked,
  szspEffectiveStatus,
  szspLockBase,
  szspLockDigests,
  szspLockHours,
  szspLockReminderDue,
  szspLockReminderWindow,
  szspMappedStatus,
} from '../szsp-attendance'
import { szspCopiedChanged, szspCopiedFingerprint, szspLockReminderKey } from '../szsp-fingerprint'

// TEST-SZ08 (SZSP copy view spec, phase-3 functions; #1022): the SZSP statuses, the lock times, the lock reminder
// window and digests, and the copied fingerprint.
const START = new Date('2026-12-08T16:00:00Z')
const BEFORE = new Date('2026-12-08T10:00:00Z')
const AFTER = new Date('2026-12-08T16:30:00Z')

describe('SZSP attendance statuses', () => {
  it('lists the three statuses with SZSP’s Polish words', () => {
    expect(SZSP_ATTENDANCE_STATUSES).toEqual(['present', 'excused', 'absent'])
    expect(SZSP_STATUS_LABELS).toEqual({ present: 'Obecny', excused: 'Usprawiedliwiony', absent: 'Nieobecny' })
    expect(isSzspAttendanceStatus('excused')).toBe(true)
    expect(isSzspAttendanceStatus('late')).toBe(false)
    expect(isSzspAttendanceStatus(null)).toBe(false)
  })

  it('maps marks and declarations like the CSV (Q-SZ02: excused = declared before the session)', () => {
    const facts = (actual: string | null, declaredAt: Date | null = null) => ({
      actual,
      declared: declaredAt ? 'no' : 'unknown',
      declarationStatus: 'final',
      declaredAt,
    })
    expect(szspMappedStatus(undefined, START)).toBeNull()
    expect(szspMappedStatus(facts(null), START)).toBeNull()
    expect(szspMappedStatus(facts('present'), START)).toBe('present')
    expect(szspMappedStatus(facts('late'), START)).toBe('present')
    expect(szspMappedStatus(facts('absent', BEFORE), START)).toBe('excused')
    expect(szspMappedStatus(facts('absent', AFTER), START)).toBe('absent')
    expect(szspMappedStatus(facts('absent'), START)).toBe('absent')
  })

  it('prefers the coordinator’s override and says so', () => {
    const absent = { actual: 'absent', declared: 'unknown', declarationStatus: 'final', declaredAt: null }
    expect(szspEffectiveStatus('excused', absent, START)).toEqual({ status: 'excused', overridden: true })
    expect(szspEffectiveStatus(null, absent, START)).toEqual({ status: 'absent', overridden: false })
    expect(szspEffectiveStatus('bogus', undefined, START)).toEqual({ status: null, overridden: false })
  })

  it('sorts players by surname, first name and id in Polish order', () => {
    const players = [
      { personId: 'c', lastName: 'Łukasik', firstName: 'Jan' },
      { personId: 'b', lastName: 'Lis', firstName: 'Ola' },
      { personId: 'a', lastName: 'Lis', firstName: 'Ola' },
      { personId: 'd', lastName: 'Lis', firstName: 'Anna' },
    ]
    expect(sortSzspPlayers(players).map((player) => player.personId)).toEqual(['d', 'a', 'b', 'c'])
  })
})

describe('SZSP attendance lock', () => {
  // A 90-minute session: 16:00–17:30 UTC. SZSP counts the lock from the end (Q-SZ06, #1526).
  const END = new Date('2026-12-08T17:30:00Z')
  const SESSION = { startAt: START, endAt: END }

  it('locks 216 h after the end at green and 72 h after it at bronze, silver and gold', () => {
    expect(szspLockHours('green')).toBe(216)
    expect(szspLockHours('silver')).toBe(72)
    expect(szspAttendanceLockAt('green', SESSION).toISOString()).toBe('2026-12-17T17:30:00.000Z')
    expect(szspAttendanceLockAt('bronze', SESSION).toISOString()).toBe('2026-12-11T17:30:00.000Z')
    expect(szspAttendanceLockAt('gold', SESSION).toISOString()).toBe('2026-12-11T17:30:00.000Z')
    // Locked from the start + 72 h before #1526; not any more: the session length is still open.
    expect(szspAttendanceLocked('bronze', SESSION, new Date('2026-12-11T16:00:00Z'))).toBe(false)
    expect(szspAttendanceLocked('bronze', SESSION, new Date('2026-12-11T17:29:59Z'))).toBe(false)
    expect(szspAttendanceLocked('bronze', SESSION, new Date('2026-12-11T17:30:00Z'))).toBe(true)
    expect(szspAttendanceLocked('green', SESSION, new Date('2026-12-17T17:29:59Z'))).toBe(false)
    expect(szspAttendanceLocked('green', SESSION, new Date('2026-12-17T17:30:00Z'))).toBe(true)
  })

  it('falls back to the start for a session without an end time or with an end not after its start', () => {
    expect(szspLockBase(SESSION)).toBe(END)
    expect(szspLockBase({ startAt: START })).toBe(START)
    expect(szspLockBase({ startAt: START, endAt: null })).toBe(START)
    expect(szspLockBase({ startAt: START, endAt: START })).toBe(START)
    expect(szspAttendanceLockAt('green', { startAt: START }).toISOString()).toBe('2026-12-17T16:00:00.000Z')
    expect(szspAttendanceLockAt('bronze', { startAt: START, endAt: null }).toISOString()).toBe(
      '2026-12-11T16:00:00.000Z',
    )
    expect(szspAttendanceLocked('bronze', { startAt: START }, new Date('2026-12-11T16:00:00Z'))).toBe(true)
  })

  it('reads the ends whose lock falls within the next 24 h', () => {
    const now = new Date('2026-12-11T12:00:00Z')
    const window = szspLockReminderWindow('gold', now)
    expect(window.after.toISOString()).toBe('2026-12-08T12:00:00.000Z')
    expect(window.until.toISOString()).toBe('2026-12-09T12:00:00.000Z')
    expect(szspLockReminderWindow('green', now).after.toISOString()).toBe('2026-12-02T12:00:00.000Z')
    expect(SZSP_LOCK_REMINDER_HOURS).toBe(24)
  })

  it('is due from 24 h before the end-based lock until the lock, once, for a session neither cancelled nor copied', () => {
    const session = { status: 'done', ...SESSION }
    expect(szspLockReminderDue('gold', session, new Date('2026-12-10T17:29:59Z'))).toBe(false)
    expect(szspLockReminderDue('gold', session, new Date('2026-12-10T17:30:00Z'))).toBe(true)
    expect(szspLockReminderDue('gold', session, new Date('2026-12-11T17:29:59Z'))).toBe(true)
    expect(szspLockReminderDue('gold', session, new Date('2026-12-11T17:30:00Z'))).toBe(false)
    expect(szspLockReminderDue('green', session, new Date('2026-12-16T17:30:00Z'))).toBe(true)
    expect(szspLockReminderDue('green', session, new Date('2026-12-16T17:29:59Z'))).toBe(false)
    const due = new Date('2026-12-11T10:00:00Z')
    expect(szspLockReminderDue('gold', { ...session, status: 'planned' }, due)).toBe(true)
    expect(szspLockReminderDue('gold', { ...session, status: 'cancelled' }, due)).toBe(false)
    expect(szspLockReminderDue('gold', { ...session, szspCopiedAt: due }, due)).toBe(false)
    expect(szspLockReminderDue('gold', { ...session, szspLockRemindedAt: due }, due)).toBe(false)
    expect(szspLockReminderDue('green', session, due)).toBe(false)
    // Without an end time the reminder keeps the start-based fallback.
    const noEnd = { status: 'done', startAt: START }
    expect(szspLockReminderDue('gold', noEnd, new Date('2026-12-10T16:00:00Z'))).toBe(true)
    expect(szspLockReminderDue('gold', noEnd, new Date('2026-12-11T16:00:00Z'))).toBe(false)
  })
})

describe('SZSP lock digests', () => {
  it('builds one digest per recipient with sessions counted per team', () => {
    const digests = szspLockDigests([
      { occurrenceId: 's3', groupId: 'g2', team: 'U12', recipientIds: ['coach2', 'coord'] },
      { occurrenceId: 's1', groupId: 'g1', team: 'U10', recipientIds: ['coach1', 'coord', 'coord'] },
      { occurrenceId: 's2', groupId: 'g1', team: 'U10', recipientIds: ['coach1', 'coord'] },
      { occurrenceId: 's4', groupId: 'g0', team: 'U10', recipientIds: ['coord'] },
    ])
    expect(digests.get('coord')).toEqual({
      teams: [
        { groupId: 'g0', name: 'U10', sessions: 1 },
        { groupId: 'g1', name: 'U10', sessions: 2 },
        { groupId: 'g2', name: 'U12', sessions: 1 },
      ],
      occurrenceIds: ['s1', 's2', 's3', 's4'],
    })
    expect(digests.get('coach1')).toEqual({
      teams: [{ groupId: 'g1', name: 'U10', sessions: 2 }],
      occurrenceIds: ['s1', 's2'],
    })
    expect(szspLockDigests([]).size).toBe(0)
  })

  it('keys a digest by the person and the set of sessions, in any order', () => {
    const key = szspLockReminderKey('p1', ['b', 'a'])
    expect(key).toMatch(/^szsp-lock:p1:[0-9a-f]{32}$/)
    expect(szspLockReminderKey('p1', ['a', 'b'])).toBe(key)
    expect(szspLockReminderKey('p1', ['a'])).not.toBe(key)
  })
})

describe('SZSP copied fingerprint', () => {
  const entries = [
    { personId: 'p2', status: 'absent' },
    { personId: 'p1', status: null },
  ]

  it('hashes the statuses per person, whatever the order', () => {
    const fingerprint = szspCopiedFingerprint(entries)
    expect(fingerprint).toMatch(/^v1:[0-9a-f]{64}$/)
    expect(szspCopiedFingerprint([...entries].reverse())).toBe(fingerprint)
    expect(szspCopiedChanged(fingerprint, entries)).toBe(false)
  })

  it('flags a changed status, a new player and an unknown version', () => {
    const fingerprint = szspCopiedFingerprint(entries)
    expect(szspCopiedChanged(fingerprint, [{ personId: 'p2', status: 'excused' }, entries[1]])).toBe(true)
    expect(szspCopiedChanged(fingerprint, [...entries, { personId: 'p3', status: 'present' }])).toBe(true)
    expect(szspCopiedChanged(`v9:${fingerprint.slice(3)}`, entries)).toBe(true)
  })
})
