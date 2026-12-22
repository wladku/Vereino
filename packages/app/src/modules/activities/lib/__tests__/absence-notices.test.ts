// Absence notices spec (unit part; *Domain Vocabulary and Business Rules*, DD-AN02, DD-AN03, DD-AN07; #1420): the date
// rules, covered sessions, apply and un-apply per row, the status table and who reported.
import { describe, expect, it } from '@jest/globals'
import {
  ABSENCE_RANGE_MAX_DAYS,
  absenceNoticeTransitions,
  applyDecision,
  coveredSessions,
  endedOn,
  isOpenNotice,
  noticeDatesProblem,
  noteReadReference,
  noticeSource,
  rangeCovers,
  reportedAsFor,
  unapplies,
  type CandidateSession,
  type NoticeRow,
} from '../absence-notices'

const today = '2026-12-10'

describe('noticeDatesProblem', () => {
  it('accepts a session notice of one day', () => {
    expect(
      noticeDatesProblem({ kind: 'session', startsOn: today, endsOn: today, expectedReturnOn: null }, today),
    ).toBeNull()
  })

  it('refuses a session notice over several days or without an end', () => {
    expect(
      noticeDatesProblem({ kind: 'session', startsOn: today, endsOn: '2026-12-11', expectedReturnOn: null }, today),
    ).toBe('invalid_range')
    expect(noticeDatesProblem({ kind: 'session', startsOn: today, endsOn: null, expectedReturnOn: null }, today)).toBe(
      'invalid_range',
    )
  })

  it('refuses a start before today unless an edit keeps it', () => {
    const dates = { kind: 'range' as const, startsOn: '2026-12-01', endsOn: '2026-12-20', expectedReturnOn: null }
    expect(noticeDatesProblem(dates, today)).toBe('past_start')
    expect(noticeDatesProblem(dates, today, true)).toBeNull()
  })

  it('refuses an inverted range, a range over 180 days and an expected return on a range', () => {
    expect(
      noticeDatesProblem(
        { kind: 'range', startsOn: '2026-12-20', endsOn: '2026-12-19', expectedReturnOn: null },
        today,
      ),
    ).toBe('invalid_range')
    expect(
      noticeDatesProblem({ kind: 'range', startsOn: today, endsOn: '2027-06-09', expectedReturnOn: null }, today),
    ).toBe('invalid_range')
    expect(
      noticeDatesProblem({ kind: 'range', startsOn: today, endsOn: '2027-06-08', expectedReturnOn: null }, today),
    ).toBeNull()
    expect(ABSENCE_RANGE_MAX_DAYS).toBe(180)
    expect(
      noticeDatesProblem(
        { kind: 'range', startsOn: today, endsOn: '2026-12-20', expectedReturnOn: '2026-12-21' },
        today,
      ),
    ).toBe('invalid_range')
  })

  it('accepts an open notice without an end, with an expected return after the start', () => {
    expect(
      noticeDatesProblem({ kind: 'open', startsOn: today, endsOn: null, expectedReturnOn: null }, today),
    ).toBeNull()
    expect(
      noticeDatesProblem({ kind: 'open', startsOn: today, endsOn: null, expectedReturnOn: '2026-12-11' }, today),
    ).toBeNull()
    expect(noticeDatesProblem({ kind: 'open', startsOn: today, endsOn: null, expectedReturnOn: today }, today)).toBe(
      'invalid_range',
    )
    expect(
      noticeDatesProblem({ kind: 'open', startsOn: today, endsOn: '2026-12-12', expectedReturnOn: null }, today),
    ).toBe('invalid_range')
  })
})

describe('rangeCovers and endedOn', () => {
  it('covers both ends and everything after an open start', () => {
    const range = { startsOn: '2026-12-10', endsOn: '2026-12-12' }
    expect(rangeCovers(range, '2026-12-09')).toBe(false)
    expect(rangeCovers(range, '2026-12-10')).toBe(true)
    expect(rangeCovers(range, '2026-12-12')).toBe(true)
    expect(rangeCovers(range, '2026-12-13')).toBe(false)
    expect(rangeCovers({ startsOn: '2026-12-10', endsOn: null }, '2030-01-01')).toBe(true)
  })

  it('ends the day before the return, never later than the notice and never before it starts', () => {
    expect(endedOn({ startsOn: '2026-12-10', endsOn: null }, '2026-12-15')).toBe('2026-12-14')
    expect(endedOn({ startsOn: '2026-12-10', endsOn: '2026-12-20' }, '2026-12-15')).toBe('2026-12-14')
    expect(endedOn({ startsOn: '2026-12-10', endsOn: '2026-12-12' }, '2026-12-20')).toBe('2026-12-12')
    expect(endedOn({ startsOn: '2026-12-10', endsOn: null }, '2026-12-10')).toBeNull()
  })
})

describe('coveredSessions', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  const session = (overrides: Partial<CandidateSession>): CandidateSession => ({
    id: 's',
    groupId: 'g1',
    occurrenceDate: '2026-12-11',
    startAt: new Date('2026-12-11T16:00:00Z'),
    status: 'planned',
    ...overrides,
    startDate: overrides.startDate ?? overrides.occurrenceDate ?? '2026-12-11',
  })
  const periods = [
    { groupId: 'g1', validFrom: '2026-01-01', validTo: null },
    { groupId: 'g2', validFrom: '2026-01-01', validTo: '2026-12-12' },
  ]

  it('covers planned sessions of the person’s groups in the range, in start order, and counts started ones', () => {
    const result = coveredSessions(
      [
        session({ id: 'later', occurrenceDate: '2026-12-12', startAt: new Date('2026-12-12T16:00:00Z') }),
        session({ id: 'first' }),
        session({ id: 'same-start' }),
        session({ id: 'started', occurrenceDate: today, startAt: new Date('2026-12-10T11:00:00Z') }),
        session({ id: 'cancelled', status: 'cancelled' }),
        session({ id: 'outside', occurrenceDate: '2026-12-30', startAt: new Date('2026-12-30T16:00:00Z') }),
        session({ id: 'other-group', groupId: 'g3' }),
        session({
          id: 'g2-left',
          groupId: 'g2',
          occurrenceDate: '2026-12-13',
          startAt: new Date('2026-12-13T16:00:00Z'),
        }),
        session({ id: 'g2-in', groupId: 'g2' }),
        session({ id: 'before-member', groupId: 'g1', occurrenceDate: '2025-12-31' }),
        // Moved out of the range: the slot date is inside, the new start date is not.
        session({ id: 'moved-out', occurrenceDate: '2026-12-15', startDate: '2026-12-21' }),
        // Moved into the range: covered by its new start date; the roster date stays the slot's.
        session({
          id: 'moved-in',
          occurrenceDate: '2026-12-22',
          startDate: '2026-12-19',
          startAt: new Date('2026-12-19T16:00:00Z'),
        }),
      ],
      periods,
      { startsOn: '2025-12-01', endsOn: '2026-12-20' },
      now,
    )
    expect(result.covered).toEqual(['first', 'g2-in', 'same-start', 'later', 'moved-in'])
    expect(result.skippedStarted).toEqual(['started'])
  })

  it('sorts started sessions too', () => {
    const result = coveredSessions(
      [
        session({ id: 'b', occurrenceDate: today, startAt: new Date('2026-12-10T10:00:00Z') }),
        session({ id: 'a', occurrenceDate: today, startAt: new Date('2026-12-10T09:00:00Z') }),
      ],
      periods,
      { startsOn: today, endsOn: null },
      now,
    )
    expect(result).toEqual({ covered: [], skippedStarted: ['a', 'b'] })
  })
})

describe('applyDecision and unapplies', () => {
  const since = new Date('2026-12-10T10:00:00Z')
  const row = (overrides: Partial<NoticeRow>): NoticeRow => ({
    declared: 'unknown',
    declaredAt: null,
    absenceNoticeId: null,
    actual: null,
    ...overrides,
  })

  it('writes a missing row, keeps its own and skips another notice’s or a marked row', () => {
    expect(applyDecision(null, 'n1', since)).toBe('write')
    expect(applyDecision(row({ absenceNoticeId: 'n1', declared: 'no' }), 'n1', since)).toBe('keep')
    expect(applyDecision(row({ absenceNoticeId: 'n2', declared: 'no' }), 'n1', since)).toBe('skip')
    expect(applyDecision(row({ actual: 'present' }), 'n1', since)).toBe('skip')
  })

  it('overwrites an older answer and keeps one given after the notice', () => {
    expect(applyDecision(row({ declared: 'yes', declaredAt: new Date('2026-12-09T10:00:00Z') }), 'n1', since)).toBe(
      'write',
    )
    expect(applyDecision(row({ declared: 'yes', declaredAt: new Date('2026-12-11T10:00:00Z') }), 'n1', since)).toBe(
      'skip',
    )
    expect(applyDecision(row({ declared: 'unknown', declaredAt: new Date('2026-12-11T10:00:00Z') }), 'n1', since)).toBe(
      'write',
    )
    expect(applyDecision(row({ declared: 'no', declaredAt: null }), 'n1', since)).toBe('write')
  })

  it('un-applies only an unmarked row still holding the notice', () => {
    expect(unapplies(row({ absenceNoticeId: 'n1' }), 'n1')).toBe(true)
    expect(unapplies(row({ absenceNoticeId: 'n2' }), 'n1')).toBe(false)
    expect(unapplies(row({ absenceNoticeId: 'n1', actual: 'absent' }), 'n1')).toBe(false)
  })
})

describe('status, reporter and openness', () => {
  it('moves an active notice to ended or withdrawn and nowhere back', () => {
    expect(absenceNoticeTransitions.canTransition('active', 'ended')).toBe(true)
    expect(absenceNoticeTransitions.canTransition('active', 'withdrawn')).toBe(true)
    expect(absenceNoticeTransitions.canTransition('ended', 'active')).toBe(false)
    expect(absenceNoticeTransitions.isTerminal('withdrawn')).toBe(true)
  })

  it('records who reported and the declarations’ source', () => {
    expect(reportedAsFor('self')).toBe('self')
    expect(reportedAsFor('guardian')).toBe('guardian')
    expect(reportedAsFor('coach')).toBe('staff')
    expect(reportedAsFor('club_admin')).toBe('staff')
    expect(noticeSource('staff')).toBe('staff')
    expect(noticeSource('guardian')).toBe('notice')
    expect(noticeSource('self')).toBe('notice')
  })

  it('is open while active and not past its end', () => {
    expect(isOpenNotice({ status: 'active', endsOn: null }, today)).toBe(true)
    expect(isOpenNotice({ status: 'active', endsOn: today }, today)).toBe(true)
    expect(isOpenNotice({ status: 'active', endsOn: '2026-12-09' }, today)).toBe(false)
    expect(isOpenNotice({ status: 'ended', endsOn: null }, today)).toBe(false)
  })
})

describe('noteReadReference (#1873)', () => {
  const none = { readOccurrenceId: null, noticeOccurrenceId: null, grantGroupId: null, groupIds: [] }

  it('logs the session the read came from, then the notice session', () => {
    expect(noteReadReference({ ...none, readOccurrenceId: 'o-read', noticeOccurrenceId: 'o-notice' })).toEqual({
      occurrenceId: 'o-read',
      groupId: null,
    })
    expect(noteReadReference({ ...none, noticeOccurrenceId: 'o-notice', grantGroupId: 'g-1' })).toEqual({
      occurrenceId: 'o-notice',
      groupId: null,
    })
  })

  it('logs the granting group, then the first group, for a notice without a session', () => {
    expect(noteReadReference({ ...none, grantGroupId: 'g-2', groupIds: ['g-1', 'g-2'] })).toEqual({
      occurrenceId: null,
      groupId: 'g-2',
    })
    expect(noteReadReference({ ...none, groupIds: ['g-1', 'g-2'] })).toEqual({ occurrenceId: null, groupId: 'g-1' })
  })

  it('has no reference without a session or a group, and never names the notice', () => {
    expect(noteReadReference(none)).toBeNull()
  })
})
