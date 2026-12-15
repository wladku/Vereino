import { describe, expect, it } from '@jest/globals'
import {
  ACTIVE_COVER_STATUSES,
  COVER_ACCEPT_ERROR_CODES,
  COVER_CONFIRMATION_RULES,
  COVER_REQUEST_STATUSES,
  COVER_STILL_OPEN_HOURS,
  canAskForCover,
  coverAcceptProblem,
  coverConfirmationRule,
  coverDeadline,
  coverDecisionAllowed,
  coverJobHorizon,
  coverOpenProblem,
  coverSettlement,
  coverStillOpenDue,
  coverViewerRole,
  freeCoverCandidates,
  isActiveCoverStatus,
  pastCoverDeadline,
} from '../cover-requests'

// #1581 (coach substitutions spec phase 1, BR-CS1…BR-CS5): the cover request rules. Instants are fixed ISO strings.
const START = new Date('2026-12-15T16:00:00Z')
const at = (iso: string) => new Date(iso)

describe('cover request statuses and the club rule', () => {
  it('lists the seven statuses and the two that hold the session', () => {
    expect(COVER_REQUEST_STATUSES).toEqual([
      'open',
      'accepted',
      'confirmed',
      'withdrawn',
      'declined',
      'expired',
      'superseded',
    ])
    expect(ACTIVE_COVER_STATUSES).toEqual(['open', 'accepted'])
    expect(isActiveCoverStatus('open')).toBe(true)
    expect(isActiveCoverStatus('accepted')).toBe(true)
    expect(isActiveCoverStatus('confirmed')).toBe(false)
  })

  it('reads the setting leniently, coordinator by default', () => {
    expect(COVER_CONFIRMATION_RULES).toEqual(['coordinator', 'automatic'])
    expect(coverConfirmationRule('automatic')).toBe('automatic')
    expect(coverConfirmationRule('coordinator')).toBe('coordinator')
    expect(coverConfirmationRule(undefined)).toBe('coordinator')
    expect(coverConfirmationRule('other')).toBe('coordinator')
  })
})

describe('deadline (BR-CS4)', () => {
  it('is two hours before the start', () => {
    expect(coverDeadline(START).toISOString()).toBe('2026-12-15T14:00:00.000Z')
    expect(pastCoverDeadline(START, at('2026-12-15T13:59:59Z'))).toBe(false)
    expect(pastCoverDeadline(START, at('2026-12-15T14:00:00Z'))).toBe(true)
  })

  it('looks 24 hours ahead in a job run', () => {
    expect(COVER_STILL_OPEN_HOURS).toBe(24)
    expect(coverJobHorizon(at('2026-12-14T16:00:00Z')).toISOString()).toBe('2026-12-15T16:00:00.000Z')
  })
})

describe('asking for cover (BR-CS1)', () => {
  const session = { status: 'planned', startAt: START, coachPersonId: 'marek' }
  const now = at('2026-12-14T10:00:00Z')

  it('lets only the coach ask, for a planned session, until the deadline two hours before the start', () => {
    expect(coverOpenProblem(session, 'marek', now)).toBeNull()
    expect(coverOpenProblem(session, 'bartek', now)).toBe('not_coach')
    expect(coverOpenProblem(session, null, now)).toBe('not_coach')
    expect(coverOpenProblem({ ...session, status: 'cancelled' }, 'marek', now)).toBe('not_planned')
    expect(coverOpenProblem(session, 'marek', START)).toBe('started')
    // #1592: two hours and one minute before the start asking is open; one minute later the deadline has passed.
    expect(coverOpenProblem(session, 'marek', at('2026-12-15T13:59:00Z'))).toBeNull()
    expect(coverOpenProblem(session, 'marek', at('2026-12-15T14:00:00Z'))).toBe('past_deadline')
    expect(coverOpenProblem(session, 'marek', at('2026-12-15T15:59:00Z'))).toBe('past_deadline')
  })

  it('shows the button only when asking is possible and no request holds the session', () => {
    const shown = { status: 'planned', coachPersonId: 'marek', startAt: START.toISOString() }
    expect(canAskForCover(shown, 'marek', false, now)).toBe(true)
    expect(canAskForCover(shown, 'marek', true, now)).toBe(false)
    expect(canAskForCover(shown, 'bartek', false, now)).toBe(false)
    expect(canAskForCover({ ...shown, startAt: 'not a date' }, 'marek', false, now)).toBe(false)
    expect(canAskForCover(shown, 'marek', false, at('2026-12-15T14:01:00Z'))).toBe(false)
  })
})

describe('accepting (BR-CS2) and deciding', () => {
  it('takes only an open request before the deadline', () => {
    expect(coverAcceptProblem({ status: 'open' }, START, at('2026-12-15T10:00:00Z'))).toBeNull()
    expect(coverAcceptProblem({ status: 'accepted' }, START, at('2026-12-15T10:00:00Z'))).toBe('taken')
    expect(coverAcceptProblem({ status: 'open' }, START, at('2026-12-15T14:30:00Z'))).toBe('past_deadline')
  })

  it('names the real reason of a request that ended without a taker (#1605)', () => {
    const now = at('2026-12-15T10:00:00Z')
    expect(coverAcceptProblem({ status: 'confirmed' }, START, now)).toBe('taken')
    expect(coverAcceptProblem({ status: 'declined' }, START, now)).toBe('taken')
    expect(coverAcceptProblem({ status: 'withdrawn' }, START, now)).toBe('withdrawn')
    expect(coverAcceptProblem({ status: 'expired' }, START, now)).toBe('expired')
    expect(coverAcceptProblem({ status: 'superseded' }, START, now)).toBe('superseded')
    expect(coverAcceptProblem({ status: 'toString' }, START, now)).toBe('taken')
    expect(COVER_ACCEPT_ERROR_CODES).toEqual({
      taken: 'cover_request_taken',
      withdrawn: 'cover_request_withdrawn',
      expired: 'cover_request_expired',
      superseded: 'cover_request_superseded',
      past_deadline: 'cover_request_changed',
    })
  })

  it('confirms and declines accepted requests; withdraws open and accepted ones', () => {
    expect(coverDecisionAllowed('accepted', 'confirm')).toBe(true)
    expect(coverDecisionAllowed('open', 'confirm')).toBe(false)
    expect(coverDecisionAllowed('accepted', 'decline')).toBe(true)
    expect(coverDecisionAllowed('confirmed', 'decline')).toBe(false)
    expect(coverDecisionAllowed('open', 'withdraw')).toBe(true)
    expect(coverDecisionAllowed('accepted', 'withdraw')).toBe(true)
    expect(coverDecisionAllowed('confirmed', 'withdraw')).toBe(false)
  })
})

describe('the job (BR-CS4, BR-CS5)', () => {
  it('confirms an accepted request and expires an open one at the deadline', () => {
    const late = at('2026-12-15T14:05:00Z')
    expect(coverSettlement({ status: 'accepted' }, START, late)).toBe('confirm')
    expect(coverSettlement({ status: 'open' }, START, late)).toBe('expire')
    expect(coverSettlement({ status: 'withdrawn' }, START, late)).toBeNull()
    expect(coverSettlement({ status: 'open' }, START, at('2026-12-15T13:00:00Z'))).toBeNull()
  })

  it('tells the coordinators once about a request open 24 hours before the start', () => {
    const open = { status: 'open', coordinatorNotifiedAt: null }
    expect(coverStillOpenDue(open, START, at('2026-12-14T15:59:00Z'))).toBe(false)
    expect(coverStillOpenDue(open, START, at('2026-12-14T16:00:00Z'))).toBe(true)
    expect(coverStillOpenDue({ status: 'open' }, START, at('2026-12-15T10:00:00Z'))).toBe(true)
    expect(coverStillOpenDue({ ...open, coordinatorNotifiedAt: START }, START, at('2026-12-15T10:00:00Z'))).toBe(false)
    expect(coverStillOpenDue({ status: 'accepted' }, START, at('2026-12-15T10:00:00Z'))).toBe(false)
    expect(coverStillOpenDue(open, START, at('2026-12-15T14:00:00Z'))).toBe(false)
  })
})

describe('candidates and readers (DD-CS06)', () => {
  it('offers the free candidates other than the requester, each once, sorted', () => {
    expect(freeCoverCandidates(['piotr', 'marek', 'bartek', 'piotr', 'ola'], ['ola'], 'marek')).toEqual([
      'bartek',
      'piotr',
    ])
  })

  it('lets the requester, the acceptor, a confirmer and a candidate of an open request read it', () => {
    const request = { status: 'open', requestedByPersonId: 'marek', acceptedByPersonId: null }
    const none = { personId: 'x', isCandidate: false, isConfirmer: false }
    expect(coverViewerRole(request, { ...none, personId: 'marek' })).toBe('requester')
    expect(coverViewerRole({ ...request, acceptedByPersonId: 'bartek' }, { ...none, personId: 'bartek' })).toBe(
      'acceptor',
    )
    expect(coverViewerRole(request, { ...none, isConfirmer: true })).toBe('confirmer')
    expect(coverViewerRole(request, { ...none, isCandidate: true })).toBe('candidate')
    expect(coverViewerRole(request, { ...none, isCandidate: true, isConfirmer: true })).toBe('candidate')
    expect(coverViewerRole({ ...request, status: 'accepted' }, { ...none, isCandidate: true })).toBeNull()
    expect(coverViewerRole(request, none)).toBeNull()
    expect(coverViewerRole(request, { personId: null, isCandidate: false, isConfirmer: false })).toBeNull()
  })
})
