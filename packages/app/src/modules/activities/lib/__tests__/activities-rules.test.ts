import { describe, expect, it } from '@jest/globals'
import { Recurrence, type Recurrence as RecurrenceRule } from '@vereino/core'
import { errorCodes } from '../error-codes'
import {
  ACTIVITY_TYPES,
  EVENT_TYPES,
  acceptsOpponent,
  fallbackEventType,
  isActivityType,
  offeredTypes,
  offeredTypesOfDisciplines,
  eventTypesForGroupKind,
  HORIZON_WEEKS,
  OCCURRENCE_STATUSES,
  TEAM_ONLY_TYPES,
  CANCEL_REASON_LIMITS,
  cancelReasonProblem,
  cancellationNotifiedCount,
  cancellationPersonIds,
  cancellationRecipients,
  needsCoach,
  permittedCancelRole,
  cancelledAfterEnd,
  generationWindow,
  horizonEnd,
  isPinnedSession,
  lastSessionDay,
  seriesDatesAfterGenerated,
  localDateTime,
  ruleYieldsSessions,
  sessionConflicts,
  sessionTransitions,
  takesOpponent,
  typeAllowedForGroup,
  typeLabelKey,
  typesForGroupKind,
  wallTimeInZone,
} from '../activities-rules'

function rule(text: string): RecurrenceRule {
  const parsed = Recurrence.parse(text)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.error))
  return parsed.value
}

const at = (iso: string) => new Date(iso)

describe('activity types', () => {
  it('declares the types and keeps match and sparring for teams', () => {
    expect(ACTIVITY_TYPES).toEqual(['training', 'match', 'sparring', 'tournament', 'competition', 'camp', 'other'])
    expect(TEAM_ONLY_TYPES).toEqual(['match', 'sparring'])
    expect(EVENT_TYPES).toEqual(['sparring', 'match', 'tournament', 'competition', 'other'])
    expect(eventTypesForGroupKind('team')).toEqual(['sparring', 'match', 'tournament', 'competition', 'other'])
    expect(eventTypesForGroupKind('class_group')).toEqual(['tournament', 'competition', 'other'])
    expect(typeAllowedForGroup('competition', 'class_group')).toBe(true)
    expect(typeAllowedForGroup('sparring', 'team')).toBe(true)
    expect(typeAllowedForGroup('sparring', 'class_group')).toBe(false)
    expect(typeAllowedForGroup('match', 'class_group')).toBe(false)
    expect(typeAllowedForGroup('tournament', 'class_group')).toBe(true)
  })

  it('offers the types that fit the group kind (B-14)', () => {
    expect(typesForGroupKind('team')).toEqual([
      'training',
      'match',
      'sparring',
      'tournament',
      'competition',
      'camp',
      'other',
    ])
    expect(typesForGroupKind('class_group')).toEqual(['training', 'tournament', 'competition', 'camp', 'other'])
  })

  it('offers the types of the section discipline, football exactly as before (REQ-AD07, DD-AD06)', () => {
    expect(offeredTypes(ACTIVITY_TYPES, 'team', 'football')).toEqual([
      'training',
      'match',
      'sparring',
      'tournament',
      'camp',
      'other',
    ])
    expect(offeredTypes(EVENT_TYPES, 'team', 'football')).toEqual(['sparring', 'match', 'tournament', 'other'])
    expect(offeredTypes(EVENT_TYPES, 'class_group', null)).toEqual(['tournament', 'other'])
    expect(offeredTypes(ACTIVITY_TYPES, 'class_group', 'swimming')).toEqual([
      'training',
      'competition',
      'camp',
      'other',
    ])
    expect(offeredTypes(EVENT_TYPES, null, 'swimming')).toEqual(['competition', 'other'])
    expect(offeredTypes(EVENT_TYPES, 'team', 'other')).toEqual(['match', 'tournament', 'competition', 'other'])
    expect(offeredTypesOfDisciplines(EVENT_TYPES, null, [])).toEqual(['sparring', 'match', 'tournament', 'other'])
    expect(offeredTypesOfDisciplines(EVENT_TYPES, 'class_group', ['football', 'swimming'])).toEqual([
      'tournament',
      'competition',
      'other',
    ])
  })

  it('falls back to a tournament, else the first offered type, else other', () => {
    expect(fallbackEventType(['sparring', 'tournament', 'other'])).toBe('tournament')
    expect(fallbackEventType(['competition', 'other'])).toBe('competition')
    expect(fallbackEventType([])).toBe('other')
  })

  it('knows the activity types and refuses an opponent only on a competition', () => {
    expect(isActivityType('competition')).toBe(true)
    expect(isActivityType('race')).toBe(false)
    expect(isActivityType(3)).toBe(false)
    expect(acceptsOpponent('competition')).toBe(false)
    expect(acceptsOpponent('tournament')).toBe(true)
    expect(takesOpponent('competition')).toBe(false)
  })

  it('asks for an opponent for a match and a sparring only', () => {
    expect(takesOpponent('match')).toBe(true)
    expect(takesOpponent('sparring')).toBe(true)
    expect(takesOpponent('tournament')).toBe(false)
    expect(takesOpponent(null)).toBe(false)
    expect(takesOpponent(undefined)).toBe(false)
  })

  it('labels a class group training as classes', () => {
    expect(typeLabelKey('training', 'class_group')).toBe('activities.types.classes')
    expect(typeLabelKey('training', 'team')).toBe('activities.types.training')
    expect(typeLabelKey('training')).toBe('activities.types.training')
    expect(typeLabelKey('camp', 'class_group')).toBe('activities.types.camp')
  })
})

describe('session statuses', () => {
  it('moves forward from planned and reopens for the administrator', () => {
    expect(OCCURRENCE_STATUSES).toEqual(['planned', 'done', 'cancelled'])
    expect(sessionTransitions.canTransition('planned', 'cancelled')).toBe(true)
    expect(sessionTransitions.canTransition('done', 'cancelled')).toBe(false)
    expect(sessionTransitions.canTransition('cancelled', 'cancelled')).toBe(false)
    expect(sessionTransitions.isEntry('planned')).toBe(true)
  })
})

describe('the generation horizon', () => {
  it('spans 16 weeks from today, never the past, clipped to the series', () => {
    expect(HORIZON_WEEKS).toBe(16)
    expect(horizonEnd('2026-10-29')).toBe('2027-02-18')
    expect(generationWindow('2026-10-29', '2026-09-01', null)).toEqual({ from: '2026-10-29', to: '2027-02-18' })
    expect(generationWindow('2026-10-29', '2026-11-03', '2026-12-31')).toEqual({
      from: '2026-11-03',
      to: '2026-12-31',
    })
    expect(generationWindow('2026-10-29', '2026-09-01', '2027-06-30')).toEqual({
      from: '2026-10-29',
      to: '2027-02-18',
    })
    expect(generationWindow('2026-10-29', '2026-09-01', '2026-10-01')).toBeNull()
  })

  it('knows whether a rule yields a session before its end', () => {
    expect(ruleYieldsSessions(rule('FREQ=WEEKLY;BYDAY=TU'), '2026-11-04', '2026-11-09')).toBe(false)
    expect(ruleYieldsSessions(rule('FREQ=WEEKLY;BYDAY=TU'), '2026-11-04', '2026-11-10')).toBe(true)
    expect(ruleYieldsSessions(rule('FREQ=WEEKLY;BYDAY=TU;COUNT=1\nEXDATE:20261110'), '2026-11-04', null)).toBe(false)
    expect(ruleYieldsSessions(rule('FREQ=WEEKLY;BYDAY=TU'), '2026-11-04', null)).toBe(true)
  })
})

describe('lastSessionDay', () => {
  it('takes the earlier of the rule end and the series end, the day of a one-off, or null when open', () => {
    expect(lastSessionDay(null, '2026-11-07', null)).toBe('2026-11-07')
    expect(lastSessionDay(rule('FREQ=WEEKLY;BYDAY=TU'), '2026-11-03', null)).toBeNull()
    expect(lastSessionDay(rule('FREQ=WEEKLY;BYDAY=TU;UNTIL=20270630'), '2026-11-03', null)).toBe('2027-06-30')
    expect(lastSessionDay(rule('FREQ=WEEKLY;BYDAY=TU;UNTIL=20270630'), '2026-11-03', '2027-05-31')).toBe('2027-05-31')
    expect(lastSessionDay(rule('FREQ=WEEKLY;BYDAY=TU;COUNT=4'), '2026-11-03', '2026-12-31')).toBe('2026-12-31')
  })
})

describe('seriesDatesAfterGenerated', () => {
  // Tuesdays from 2027-02-16; the generator stored sessions up to 2027-03-02.
  const tuesdays = rule('FREQ=WEEKLY;BYDAY=TU')
  const term = { from: '2027-02-15', to: '2027-03-23' }

  it('lists the rule dates after the stored ones, inside the window', () => {
    expect(
      seriesDatesAfterGenerated(tuesdays, { startsOn: '2027-02-16', endsOn: null, generatedFrom: '2027-03-03' }, term),
    ).toEqual(['2027-03-09', '2027-03-16', '2027-03-23'])
  })

  it('starts at the series start when nothing was generated, and stops at the series end', () => {
    expect(
      seriesDatesAfterGenerated(tuesdays, { startsOn: '2027-02-16', endsOn: '2027-03-02', generatedFrom: null }, term),
    ).toEqual(['2027-02-16', '2027-02-23', '2027-03-02'])
  })

  it('is empty when everything in the window is generated', () => {
    expect(
      seriesDatesAfterGenerated(
        tuesdays,
        { startsOn: '2027-02-16', endsOn: '2027-12-31', generatedFrom: '2027-04-01' },
        term,
      ),
    ).toEqual([])
  })
})

describe('wall time of an instant', () => {
  it('reads the club zone', () => {
    expect(wallTimeInZone(at('2026-11-07T08:30:00Z'), 'Europe/Warsaw')).toBe('09:30:00')
    expect(wallTimeInZone(at('2026-11-07T23:15:05Z'), 'Europe/Warsaw')).toBe('00:15:05')
    expect(localDateTime(at('2026-11-07T23:15:00Z'), 'Europe/Warsaw')).toEqual({
      date: '2026-11-08',
      time: '00:15:00',
    })
  })
})

describe('sessionConflicts', () => {
  const candidates = [
    { key: '2026-11-10', startAt: at('2026-11-10T16:00:00Z'), endAt: at('2026-11-10T17:30:00Z') },
    { key: '2026-11-17', startAt: at('2026-11-17T16:00:00Z'), endAt: at('2026-11-17T17:30:00Z') },
  ]
  const existing = [
    // On the complex the pitch belongs to: blocks the pitch.
    {
      id: 'complex',
      placeId: 'orlik',
      coachPersonId: null,
      startAt: at('2026-11-10T17:00:00Z'),
      endAt: at('2026-11-10T18:00:00Z'),
    },
    // On another place: ignored for the place, but the same coach.
    {
      id: 'hall',
      placeId: 'hall',
      coachPersonId: 'marek',
      startAt: at('2026-11-17T17:00:00Z'),
      endAt: at('2026-11-17T18:00:00Z'),
    },
    // Touching the candidate: no conflict.
    {
      id: 'after',
      placeId: 'pitch',
      coachPersonId: 'marek',
      startAt: at('2026-11-17T17:30:00Z'),
      endAt: at('2026-11-17T18:30:00Z'),
    },
  ]

  it('projects the place tree onto the candidate place and adds the coach', () => {
    expect(
      sessionConflicts({
        candidates,
        placeId: 'pitch',
        capacity: 1,
        relatedPlaceIds: ['orlik'],
        coachPersonId: 'marek',
        existing,
      }),
    ).toEqual([
      { key: '2026-11-10', kind: 'place', conflictingIds: ['complex'] },
      { key: '2026-11-17', kind: 'coach', conflictingIds: ['hall'] },
    ])
  })

  it('checks only the coach at a typed venue, and a typed-venue session blocks no place (#270)', () => {
    expect(
      sessionConflicts({
        candidates,
        placeId: null,
        capacity: 1,
        relatedPlaceIds: [],
        coachPersonId: 'marek',
        existing: [...existing, { ...existing[0], id: 'away', placeId: null }],
      }),
    ).toEqual([{ key: '2026-11-17', kind: 'coach', conflictingIds: ['hall'] }])
  })

  it('respects the capacity, skips the coach check without a coach and adds external blocks', () => {
    expect(
      sessionConflicts({
        candidates,
        placeId: 'pitch',
        capacity: 2,
        relatedPlaceIds: ['orlik'],
        coachPersonId: null,
        existing,
        external: [
          { id: 'closure', placeId: 'pitch', start: at('2026-11-10T15:00:00Z'), end: at('2026-11-10T17:15:00Z') },
          { id: 'elsewhere', placeId: 'hall', start: at('2026-11-17T15:00:00Z'), end: at('2026-11-17T20:00:00Z') },
        ],
      }),
    ).toEqual([{ key: '2026-11-10', kind: 'place', conflictingIds: ['closure', 'complex'] }])
  })

  it('lets a session that keeps its slot ignore external blocks, never other sessions (#122)', () => {
    const kept = candidates.map((candidate) => ({ ...candidate, keepsSlot: true }))
    const input = {
      placeId: 'pitch',
      capacity: 1,
      relatedPlaceIds: ['orlik'],
      coachPersonId: null,
      existing,
      external: [
        { id: 'rental', placeId: 'pitch', start: at('2026-11-17T16:30:00Z'), end: at('2026-11-17T18:00:00Z') },
      ],
    }
    expect(sessionConflicts({ ...input, candidates: kept })).toEqual([
      { key: '2026-11-10', kind: 'place', conflictingIds: ['complex'] },
    ])
    expect(sessionConflicts({ ...input, candidates: [kept[0], candidates[1]] })).toEqual([
      { key: '2026-11-17', kind: 'place', conflictingIds: ['rental'] },
      { key: '2026-11-10', kind: 'place', conflictingIds: ['complex'] },
    ])
  })
})

describe('the cancellation audience', () => {
  const audience = {
    roster: [
      { personId: 'jas', role: 'participant' as const },
      { personId: 'ola', role: 'participant' as const },
      { personId: 'adult', role: 'participant' as const },
      { personId: 'unknown-age', role: 'participant' as const },
      { personId: 'assistant', role: 'assistant' as const },
    ],
    coachPersonId: 'marek',
    birthDates: new Map<string, string | null>([
      ['jas', '2017-05-01'],
      ['ola', '2012-05-01'],
      ['adult', '2000-01-01'],
      ['unknown-age', null],
    ]),
    guardiansByWard: new Map<string, string[]>([
      ['jas', ['kasia']],
      ['ola', ['kasia', 'piotr']],
      ['adult', ['parent-of-adult']],
    ]),
    onDate: '2026-11-10',
  }

  it('names participants, the guardians of minors and the coaches', () => {
    expect(cancellationPersonIds(audience)).toEqual([
      'adult',
      'assistant',
      'jas',
      'kasia',
      'marek',
      'ola',
      'piotr',
      'unknown-age',
    ])
    expect(cancellationPersonIds({ ...audience, coachPersonId: null, roster: [] })).toEqual([])
  })

  it('adds the section coordinators of a coach cancellation, once each (#139)', () => {
    const withCoordinators = { ...audience, coordinatorIds: ['rafal', 'marek'] }
    expect(cancellationPersonIds(withCoordinators)).toEqual([
      'adult',
      'assistant',
      'jas',
      'kasia',
      'marek',
      'ola',
      'piotr',
      'rafal',
      'unknown-age',
    ])
    expect(cancellationNotifiedCount(withCoordinators, 'marek')).toBe(8)
  })

  it('notifies only accounts and never the user who cancelled', () => {
    const userIds = new Map([
      ['kasia', 'user-kasia'],
      ['ola', 'user-ola'],
      ['marek', 'user-marek'],
      ['adult', 'user-adult'],
      ['coordinator', 'user-coordinator'],
    ])
    expect(cancellationRecipients({ ...audience, userIds, actorUserId: 'user-marek' })).toEqual([
      'user-adult',
      'user-kasia',
      'user-ola',
    ])
    expect(cancellationRecipients({ ...audience, userIds, actorUserId: null })).toContain('user-marek')
  })

  it('counts the people told of it, without the person who cancelled', () => {
    expect(cancellationNotifiedCount(audience, 'marek')).toBe(7)
    expect(cancellationNotifiedCount(audience, 'outsider')).toBe(8)
    expect(cancellationNotifiedCount(audience, null)).toBe(8)
  })
})

describe('the cancellation reason on the phone', () => {
  it('takes 3–200 characters after trimming', () => {
    expect(cancelReasonProblem('  ab ')).toBe('too_short')
    expect(cancelReasonProblem('abc')).toBeNull()
    expect(cancelReasonProblem('Pitch closed')).toBeNull()
    expect(cancelReasonProblem('x'.repeat(200))).toBeNull()
    expect(cancelReasonProblem('x'.repeat(201))).toBe('too_long')
    expect(CANCEL_REASON_LIMITS).toEqual({ min: 3, max: 200 })
  })
})

describe('cancelling under coach_may_cancel (#199)', () => {
  it('keeps the acting role while coaches may cancel', () => {
    expect(permittedCancelRole(true, 'coach', null)).toBe('coach')
  })

  it('refuses a coach without a planning grant when coaches may not cancel', () => {
    expect(permittedCancelRole(false, 'coach', null)).toBeNull()
  })

  it('lets a coach who also coordinates cancel as the coordinator', () => {
    expect(permittedCancelRole(false, 'coach', 'coordinator')).toBe('coordinator')
  })

  it('leaves coordinators and the administrator unaffected', () => {
    expect(permittedCancelRole(false, 'coordinator', null)).toBe('coordinator')
    expect(permittedCancelRole(false, 'club_admin', null)).toBe('club_admin')
  })
})

describe('cancelledAfterEnd (#1948)', () => {
  const endAt = new Date('2026-12-20T18:00:00Z')

  it('settles a session as not held once its end has passed', () => {
    expect(cancelledAfterEnd(endAt, new Date('2026-12-20T18:00:01Z'))).toBe(true)
  })

  it('counts the very end as ended', () => {
    expect(cancelledAfterEnd(endAt.toISOString(), new Date('2026-12-20T18:00:00Z'))).toBe(true)
  })

  it('keeps a session that has not ended as a cancellation in advance', () => {
    expect(cancelledAfterEnd(endAt, new Date('2026-12-20T17:59:59Z'))).toBe(false)
  })
})

describe('a session needing a coach', () => {
  it('is a planned session with no coach assigned', () => {
    expect(needsCoach({ status: 'planned', coachPersonId: null })).toBe(true)
    expect(needsCoach({ status: 'planned', coachPersonId: 'marek' })).toBe(false)
    expect(needsCoach({ status: 'cancelled', coachPersonId: null })).toBe(false)
  })
})

describe('activities error codes', () => {
  it('declares unique codes with message keys of the module', () => {
    const codes = errorCodes.map((entry) => entry.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes).toContain('occurrence_place_conflict')
    for (const entry of errorCodes) expect(entry.messageKey).toBe(`activities.errors.${entry.code}`)
  })
})

describe('isPinnedSession', () => {
  it('pins a session the club acted on: cancelled, done or with checked-off attendance (#33)', () => {
    expect(isPinnedSession('planned', false)).toBe(false)
    expect(isPinnedSession('planned', true)).toBe(true)
    expect(isPinnedSession('done', false)).toBe(true)
    expect(isPinnedSession('cancelled', false)).toBe(true)
  })
})
