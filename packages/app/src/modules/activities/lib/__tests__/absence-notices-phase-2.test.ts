// Absence notices spec phase 2 (unit part; REQ-AN07, REQ-AN09–REQ-AN12; #1421): the coordinator's order, the coach's
// 24-hour window and recipients, the return check, retention and "to declare" in "All clubs".
import { describe, expect, it } from '@jest/globals'
import {
  ABSENCE_RETENTION_DAYS,
  awaitsDeclaration,
  coachNoticeDue,
  compareForCoordinator,
  retentionDue,
  retentionEndOn,
  returnCheckDue,
  sessionLeaderIds,
} from '../absence-notices'

describe('compareForCoordinator', () => {
  it('puts injuries first, then illness, other and a cleared category; then the earlier start; then the id', () => {
    const rows = [
      { id: 'f', category: null, startsOn: '2026-12-01' },
      { id: 'e', category: 'other' as const, startsOn: '2026-12-01' },
      { id: 'd', category: 'illness' as const, startsOn: '2026-12-01' },
      { id: 'c', category: 'injury' as const, startsOn: '2026-12-05' },
      { id: 'b', category: 'injury' as const, startsOn: '2026-12-02' },
      { id: 'a', category: 'injury' as const, startsOn: '2026-12-02' },
    ]
    expect([...rows].sort(compareForCoordinator).map((row) => row.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })
})

describe('coachNoticeDue', () => {
  const now = new Date('2026-12-10T12:00:00Z')

  it('is due for a session starting later within 24 hours', () => {
    expect(coachNoticeDue(new Date('2026-12-10T15:00:00Z'), now)).toBe(true)
    expect(coachNoticeDue(new Date('2026-12-11T12:00:00Z'), now)).toBe(true)
  })

  it('is not due for a session that started or starts later than 24 hours', () => {
    expect(coachNoticeDue(now, now)).toBe(false)
    expect(coachNoticeDue(new Date('2026-12-11T12:00:01Z'), now)).toBe(false)
  })
})

describe('sessionLeaderIds', () => {
  const roster = [
    { personId: 'p2', role: 'coach' },
    { personId: 'p1', role: 'assistant' },
    { personId: 'p2', role: 'coach' },
    { personId: 'kid', role: 'participant' },
  ]

  it('names the assigned coach only', () => {
    expect(sessionLeaderIds('c1', roster)).toEqual(['c1'])
  })

  it('falls back to the group coaches and assistants', () => {
    expect(sessionLeaderIds(null, roster)).toEqual(['p1', 'p2'])
    expect(sessionLeaderIds(null, [])).toEqual([])
  })
})

describe('returnCheckDue', () => {
  const open = { status: 'active' as const, endsOn: null, expectedReturnOn: '2026-12-10', lastRemindedOn: null }

  it('asks on the expected return date and later when never asked', () => {
    expect(returnCheckDue(open, '2026-12-10')).toBe(true)
    expect(returnCheckDue(open, '2026-12-12')).toBe(true)
  })

  it('does not ask before the date, without a date, with an end or when closed', () => {
    expect(returnCheckDue(open, '2026-12-09')).toBe(false)
    expect(returnCheckDue({ ...open, expectedReturnOn: null }, '2026-12-10')).toBe(false)
    expect(returnCheckDue({ ...open, endsOn: '2026-12-20' }, '2026-12-10')).toBe(false)
    expect(returnCheckDue({ ...open, status: 'ended' }, '2026-12-10')).toBe(false)
  })

  it('asks again a week later, and on a new expected date', () => {
    const asked = { ...open, lastRemindedOn: '2026-12-10' }
    expect(returnCheckDue(asked, '2026-12-10')).toBe(false)
    expect(returnCheckDue(asked, '2026-12-16')).toBe(false)
    expect(returnCheckDue(asked, '2026-12-17')).toBe(true)
    expect(returnCheckDue({ ...asked, expectedReturnOn: '2026-12-12' }, '2026-12-12')).toBe(true)
  })
})

describe('retention', () => {
  it('takes the withdrawal day of a withdrawn notice, else its last day', () => {
    expect(retentionEndOn({ status: 'withdrawn', endsOn: '2026-12-31', closedOn: '2026-12-05' })).toBe('2026-12-05')
    expect(retentionEndOn({ status: 'withdrawn', endsOn: null, closedOn: null })).toBeNull()
    expect(retentionEndOn({ status: 'withdrawn', endsOn: '2026-12-31', closedOn: null })).toBe('2026-12-31')
    expect(retentionEndOn({ status: 'ended', endsOn: '2026-12-04', closedOn: '2026-12-05' })).toBe('2026-12-04')
    expect(retentionEndOn({ status: 'active', endsOn: null, closedOn: null })).toBeNull()
  })

  it('clears more than 30 days after the end, never an open notice', () => {
    const ended = { status: 'ended' as const, endsOn: '2026-11-01', closedOn: '2026-11-02' }
    expect(ABSENCE_RETENTION_DAYS).toBe(30)
    expect(retentionDue(ended, '2026-12-01')).toBe(false)
    expect(retentionDue(ended, '2026-12-02')).toBe(true)
    expect(retentionDue(ended, '2026-11-10', 5)).toBe(true)
    expect(retentionDue({ status: 'active', endsOn: null, closedOn: null }, '2030-01-01')).toBe(false)
  })
})

describe('awaitsDeclaration', () => {
  it('waits for a person who may declare and has no answer', () => {
    expect(awaitsDeclaration({ canDeclare: true, declaration: null })).toBe(true)
    expect(awaitsDeclaration({ canDeclare: true, declaration: { declared: 'unknown', absenceNoticeId: null } })).toBe(
      true,
    )
  })

  it('does not wait for an answer, a notice or a person who may not declare', () => {
    expect(awaitsDeclaration({ canDeclare: false, declaration: null })).toBe(false)
    expect(awaitsDeclaration({ canDeclare: true, declaration: { declared: 'no', absenceNoticeId: 'n1' } })).toBe(false)
    expect(awaitsDeclaration({ canDeclare: true, declaration: { declared: 'yes', absenceNoticeId: null } })).toBe(false)
    expect(awaitsDeclaration({ canDeclare: true, declaration: { declared: 'unknown', absenceNoticeId: 'n1' } })).toBe(
      false,
    )
  })
})
