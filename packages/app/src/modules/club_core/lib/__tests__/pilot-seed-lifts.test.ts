// The parent lifts demo of a pilot club (#1686): the near away match's date rule, the seed's plan and summary, the
// profile flag, and the refresh's lifts matches and demo.
import { describe, expect, it } from '@jest/globals'
import { addCalendarDays, weekdayOf, type CalendarDate } from '@vereino/core'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import type {
  PilotRefreshFacts,
  PilotRefreshGroup,
  PilotRefreshPlan,
  PilotRefreshSeries,
  PilotRefreshSession,
} from '@/modules/foundation'
import {
  PILOT_AWAY_VENUE,
  PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
  liftsMatchDay,
  liftsMatchName,
  liftsMatchTimes,
  pilotCalendarCounts,
  pilotCalendarKeys,
} from '../pilot-seed/calendar'
import {
  PILOT_LIFT_OFFER_PLACE,
  PILOT_LIFT_REQUEST_PLACE,
  PILOT_LIFT_SEATS,
  buildPilotLifts,
  buildPilotPlan,
  pilotLiftsKeys,
  pilotPlanCounts,
  pilotPlanKeys,
} from '../pilot-seed/plan'
import { parsePilotProfile, type PilotProfile } from '../pilot-seed/profile'
import {
  buildRefreshPlan,
  nextSessionOf,
  refreshNeedsOpponent,
  refreshPlanCounts,
  refreshPlanKeys,
  refreshSummary,
  testParentGroups,
} from '../pilot-seed/refresh'
import { pilotSummary } from '../pilot-seed/summary'

function profile(change?: (raw: Record<string, unknown>) => void): PilotProfile {
  const raw = structuredClone(exampleJson) as Record<string, unknown>
  change?.(raw)
  const parsed = parsePilotProfile(JSON.stringify(raw))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.profile
}

const SCOPE = { tenantId: 't', organizationId: 'o' }

describe('the near away match day (#1686)', () => {
  // 2026-12-14 is a Monday; the week runs to Sunday 2026-12-20.
  const expected: [CalendarDate, CalendarDate][] = [
    ['2026-12-14', '2026-12-18'], // Monday → Friday (no weekend day two to four days ahead)
    ['2026-12-15', '2026-12-19'], // Tuesday → Saturday
    ['2026-12-16', '2026-12-19'], // Wednesday → Saturday
    ['2026-12-17', '2026-12-19'], // Thursday → Saturday
    ['2026-12-18', '2026-12-20'], // Friday → Sunday
    ['2026-12-19', '2026-12-23'], // Saturday → Wednesday
    ['2026-12-20', '2026-12-24'], // Sunday → Thursday
  ]

  it.each(expected)('anchor %s → %s, two to four days ahead', (anchor, match) => {
    const day = liftsMatchDay(anchor)
    expect(day).toBe(match)
    expect(day >= addCalendarDays(anchor, 2) && day <= addCalendarDays(anchor, 4)).toBe(true)
  })

  it('prefers a weekend day of the window', () => {
    for (const [anchor] of expected) {
      const day = liftsMatchDay(anchor)
      const window = [2, 3, 4].map((offset) => addCalendarDays(anchor, offset))
      const weekend = window.filter((date) => ['SA', 'SU'].includes(weekdayOf(date)))
      expect(day).toBe(weekend[0] ?? window[2])
    }
  })

  it('starts at 11:00 on a weekend day, 16:30 on a weekday, 90 minutes later per further group', () => {
    expect(liftsMatchTimes('2026-12-19', 0)).toEqual({ start: '11:00', end: '12:30' })
    expect(liftsMatchTimes('2026-12-20', 1)).toEqual({ start: '12:30', end: '14:00' })
    expect(liftsMatchTimes('2026-12-18', 0)).toEqual({ start: '16:30', end: '18:00' })
    expect(liftsMatchTimes('2026-12-18', 3)).toEqual({ start: '16:30', end: '18:00' })
    expect(liftsMatchName('Żaki', 'Sokoły')).toBe('Mecz wyjazdowy: Żaki – Sokoły')
  })
})

describe('the seed plan of the lifts demo (#1686)', () => {
  const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-16')

  it('plans a near away match for each group of the test children, at the away venue, open for declarations', () => {
    const { liftsMatches } = plan.calendar
    expect(liftsMatches.map((match) => [match.key, match.groupKey, match.date, match.start])).toEqual([
      ['match:lifts:1', 'group:1', '2026-12-19', '11:00'],
      ['match:lifts:2', 'group:2', '2026-12-19', '12:30'],
    ])
    for (const match of liftsMatches) {
      expect(match).toMatchObject({
        sessionKey: `${match.key}:session`,
        venue: PILOT_AWAY_VENUE,
        score: null,
        attendance: [],
        confirmByMinutesBefore: PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
      })
      expect(match.name).toMatch(/^Mecz wyjazdowy: /)
    }
    expect(pilotCalendarKeys(plan.calendar)).toEqual(
      expect.arrayContaining(['match:lifts:1', 'match:lifts:1:session', 'match:lifts:2:session']),
    )
    expect(pilotCalendarCounts(plan.calendar).liftsMatches).toBe(2)
    // A final "yes" by the guardian for every child of the two groups but the test parent's.
    const { liftsDeclarations } = plan.calendar
    expect(liftsDeclarations).toHaveLength(16)
    expect(liftsDeclarations[0]).toEqual({
      key: 'lifts:yes:1:2',
      sessionKey: 'match:lifts:1:session',
      childKey: 'child:1:2',
      guardianKey: 'guardian:1:2',
    })
    expect(liftsDeclarations.some((entry) => entry.guardianKey === 'person:test_parent')).toBe(false)
    expect(pilotCalendarKeys(plan.calendar)).toContain('lifts:yes:2:9')
    expect(plan.calendar.upcomingMatches.every((match) => match.venue === null)).toBe(true)
    expect(plan.calendar.pastMatch.venue).toBeNull()
  })

  it('turns lifts on, lets two fictional families join, and seeds an offer and a request on group 1', () => {
    expect(plan.lifts).toEqual({
      switchKey: 'lifts:switch',
      consents: [
        { key: 'lifts:consent:guardian:1:2', personKey: 'guardian:1:2' },
        { key: 'lifts:consent:guardian:1:3', personKey: 'guardian:1:3' },
      ],
      noticeAcks: [
        { key: 'lifts:notice:guardian:1:2', personKey: 'guardian:1:2' },
        { key: 'lifts:notice:guardian:1:3', personKey: 'guardian:1:3' },
      ],
      offer: expect.objectContaining({
        key: 'lifts:offer:1',
        sessionKey: 'match:lifts:1:session',
        groupKey: 'group:1',
        driverKey: 'guardian:1:2',
        seats: PILOT_LIFT_SEATS,
        pickupPlace: PILOT_LIFT_OFFER_PLACE,
        pickupTime: '10:15',
      }),
      request: expect.objectContaining({
        key: 'lifts:request:1',
        sessionKey: 'match:lifts:1:session',
        requesterKey: 'guardian:1:3',
        passengerKeys: ['child:1:3'],
        pickupPlace: PILOT_LIFT_REQUEST_PLACE,
      }),
    })
    // Never the test parent: the consent has no source that marks it as seeded.
    expect(JSON.stringify(plan.lifts)).not.toContain('test_parent')
    const keys = pilotPlanKeys(plan)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toEqual(expect.arrayContaining(pilotLiftsKeys(plan.lifts)))
  })

  it('leaves lifts out when the profile turns them off, and seeds only the switch with too few children', () => {
    const off = buildPilotPlan(
      'orly-testowo',
      profile((raw) => (raw.lifts = false)),
      '2026-12-16',
    )
    expect(off.lifts).toBeNull()
    expect(off.calendar.liftsMatches).toHaveLength(2)
    expect(pilotLiftsKeys(off.lifts)).toEqual([])
    expect(pilotPlanCounts(off)).toMatchObject({ liftsSwitch: 0, liftsConsents: 0, liftsOffers: 0, liftsRequests: 0 })
    const small = buildPilotPlan(
      'orly-testowo',
      profile((raw) => (raw.childrenPerGroup = 2)),
      '2026-12-16',
    )
    expect(small.lifts).toEqual({ switchKey: 'lifts:switch', consents: [], noticeAcks: [], offer: null, request: null })
    expect(pilotLiftsKeys(small.lifts)).toEqual(['lifts:switch'])
    expect(pilotPlanCounts(small)).toMatchObject({ liftsSwitch: 1, liftsOffers: 0, liftsRequests: 0 })
    expect(buildPilotLifts({ ...plan.calendar, liftsMatches: [] }, plan.persons).offer).toBeNull()
  })

  it('accepts the lifts flag and refuses a value that is not a boolean', () => {
    expect(profile().lifts).toBe(true)
    const raw = structuredClone(exampleJson) as Record<string, unknown>
    raw.lifts = 'yes'
    const parsed = parsePilotProfile(JSON.stringify(raw))
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.problems.map((problem) => problem.path)).toEqual(['lifts'])
  })

  it('summarises the lifts match and the seeded offer and request', () => {
    const ids = new Map([
      ['match:lifts:1:session', 'occ-lifts'],
      ['lifts:offer:1', 'offer-1'],
      ['lifts:request:1', 'request-1'],
    ])
    const summary = pilotSummary(plan, SCOPE, (key) => ids.get(key) ?? null)
    expect(summary.liftsMatch).toEqual({
      group: 'Żaki',
      date: '2026-12-19',
      start: '11:00',
      end: '12:30',
      occurrenceId: 'occ-lifts',
      name: 'Mecz wyjazdowy: Żaki – Sokoły Przykładowo',
      venue: `${PILOT_AWAY_VENUE.name}, ${PILOT_AWAY_VENUE.address}`,
    })
    expect(summary.lifts).toEqual({ enabled: true, offerId: 'offer-1', requestId: 'request-1' })
    const off = pilotSummary(
      { ...plan, lifts: null, calendar: { ...plan.calendar, liftsMatches: [] } },
      SCOPE,
      () => null,
    )
    expect(off.liftsMatch).toBeNull()
    expect(off.lifts).toEqual({ enabled: false, offerId: null, requestId: null })
    const lifts = plan.lifts as NonNullable<typeof plan.lifts>
    const switchOnly = pilotSummary({ ...plan, lifts: { ...lifts, offer: null, request: null } }, SCOPE, () => 'x')
    expect(switchOnly.lifts).toEqual({ enabled: true, offerId: null, requestId: null })
  })
})

// The refresh: the anchor is a Monday (2026-12-14); group 1 trains on Mondays and Wednesdays, group 2 on Tuesdays and
// Thursdays. The test parent's wards are the first participants of both groups.
const ANCHOR = '2026-12-14' as CalendarDate
const day = (offset: number) => addCalendarDays(ANCHOR, offset)

function group(id: string, overrides: Partial<PilotRefreshGroup> = {}): PilotRefreshGroup {
  return {
    id,
    name: `Grupa ${id}`,
    kind: 'team',
    createdAt: '2026-01-01T00:00:00.000Z',
    participants: ['a', 'b', 'c', 'd'].map((letter) => ({
      personId: `${id}-${letter}`,
      validFrom: '2026-01-01',
      validTo: null,
    })),
    coachIds: [`${id}-coach`],
    ...overrides,
  }
}

function series(groupId: string, weekdays: string[]): PilotRefreshSeries {
  return {
    id: `series-${groupId}`,
    groupId,
    sectionId: 'section-1',
    placeId: 'place-1',
    coachPersonId: `${groupId}-series-coach`,
    weekdays,
    start: '17:00',
    end: '18:30',
  }
}

function awayMatch(groupId: string, offset: number, overrides: Partial<PilotRefreshSession> = {}): PilotRefreshSession {
  const date = day(offset)
  return {
    id: `away-${groupId}-${date}`,
    activityId: `away-activity-${groupId}-${date}`,
    groupId,
    type: 'match',
    series: false,
    date,
    startAt: `${date}T10:00:00.000Z`,
    endAt: `${date}T11:30:00.000Z`,
    start: '11:00',
    end: '12:30',
    status: 'planned',
    coachPersonId: 'test-coach',
    touched: false,
    attendancePersonIds: [],
    declaredNo: 0,
    hasOutline: false,
    away: true,
    ...overrides,
  }
}

function facts(change?: (entry: PilotRefreshFacts) => void): PilotRefreshFacts {
  const entry: PilotRefreshFacts = {
    anchorDate: ANCHOR,
    now: '2026-12-14T09:00:00.000Z',
    timeZone: 'Europe/Warsaw',
    groups: [group('g1'), group('g2', { createdAt: '2026-02-01T00:00:00.000Z' })],
    opponentId: 'opponent-1',
    opponentName: 'Sokoły',
    testCoachIds: ['test-coach'],
    guardianOf: {},
    testParentWardIds: ['g1-a', 'g2-a'],
    series: [series('g1', ['MO', 'WE']), series('g2', ['TU', 'TH'])],
    sessions: [],
    filled: 0,
    outlinedSeriesIds: [],
    guardiansOf: {},
    hasFees: false,
    generatedPeriods: [],
    previousMonth: null,
    lastThreadDateOf: {},
    liftsEnabled: true,
    liftsJoinedIds: [],
  }
  for (const id of ['g1', 'g2']) {
    for (const letter of ['a', 'b', 'c', 'd']) {
      const guardian = letter === 'a' ? 'test-parent' : `${id}-${letter}-parent`
      entry.guardianOf[`${id}-${letter}`] = guardian
      entry.guardiansOf[`${id}-${letter}`] = [guardian]
    }
  }
  entry.liftsJoinedIds = ['g1-b-parent', 'g1-c-parent', 'g1-d-parent', 'test-parent']
  change?.(entry)
  return entry
}

function plan(entry: PilotRefreshFacts): PilotRefreshPlan {
  const outcome = buildRefreshPlan(entry)
  if (!outcome.ok) throw new Error(outcome.reason)
  return outcome.plan
}

describe('the refresh of the lifts demo (#1686)', () => {
  it('adds a near away match for each team group of the test parent’s wards, at the away venue', () => {
    const result = plan(facts())
    expect(
      result.liftsMatches.map((entry) => [entry.key, entry.groupId, entry.date, entry.start, entry.placeId]),
    ).toEqual([
      [`refresh:${ANCHOR}:match:lifts:g1`, 'g1', day(4), '16:30', null],
      [`refresh:${ANCHOR}:match:lifts:g2`, 'g2', day(4), '18:00', null],
    ])
    expect(result.liftsMatches[0]).toMatchObject({
      type: 'match',
      venue: PILOT_AWAY_VENUE,
      name: 'Mecz wyjazdowy: Grupa g1 – Sokoły',
      confirmByMinutesBefore: PILOT_LIFTS_MATCH_CONFIRM_BY_MINUTES,
      coachPersonId: 'test-coach',
      past: null,
    })
    // The regular upcoming matches stay at the club's place.
    expect(result.matches.every((entry) => entry.venue === null)).toBe(true)
  })

  it('plans an offer and a request of two families who joined lifts, never the test parent', () => {
    const result = plan(facts())
    expect(result.liftsDemo).toEqual({
      matchKey: `refresh:${ANCHOR}:match:lifts:g1`,
      groupId: 'g1',
      sectionId: 'section-1',
      // 18:00 in Warsaw (CET) on day 4.
      sessionEndAt: `${day(4)}T17:00:00.000Z`,
      offer: expect.objectContaining({
        key: `refresh:${ANCHOR}:lifts:offer`,
        driverId: 'g1-b-parent',
        seats: PILOT_LIFT_SEATS,
        pickupTime: '15:45',
      }),
      request: expect.objectContaining({
        key: `refresh:${ANCHOR}:lifts:request`,
        requesterId: 'g1-c-parent',
        passengerIds: ['g1-c'],
      }),
      noticeAcks: [
        { key: `refresh:${ANCHOR}:lifts:notice:g1-b-parent`, personId: 'g1-b-parent' },
        { key: `refresh:${ANCHOR}:lifts:notice:g1-c-parent`, personId: 'g1-c-parent' },
      ],
    })
    const keys = refreshPlanKeys(result)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toEqual(
      expect.arrayContaining([`refresh:${ANCHOR}:lifts:offer`, `refresh:${ANCHOR}:lifts:notice:g1-c-parent`]),
    )
    expect(refreshPlanCounts(result, 0)).toMatchObject({
      liftsMatches: 2,
      liftsDeclarations: 6,
      liftsOffers: 1,
      liftsRequests: 1,
    })
    expect(result.liftsDeclarations[0]).toEqual({
      key: `refresh:${ANCHOR}:lifts:yes:g1:g1-b`,
      matchKey: `refresh:${ANCHOR}:match:lifts:g1`,
      personId: 'g1-b',
      guardianId: 'g1-b-parent',
    })
    // Never the test parent's wards, never a participant without a guardian.
    const noGuardian = plan(facts((entry) => delete entry.guardianOf['g1-d']))
    expect(noGuardian.liftsDeclarations.map((entry) => entry.personId)).toEqual([
      'g1-b',
      'g1-c',
      'g2-b',
      'g2-c',
      'g2-d',
    ])
  })

  it('plans no demo while lifts are off, and warns when fewer than two families joined', () => {
    expect(plan(facts((entry) => (entry.liftsEnabled = false))).liftsDemo).toBeNull()
    const few = plan(
      facts((entry) => {
        entry.liftsJoinedIds = ['g1-b-parent', 'test-parent']
        // A ward without a guardian is skipped; one guardian of two wards counts once.
        delete entry.guardiansOf['g1-d']
        entry.guardiansOf['g1-c'] = ['g1-b-parent']
        entry.guardiansOf['g1-a'] = ['test-parent', 'g1-a-parent-2']
        delete entry.guardiansOf['g2-a']
      }),
    )
    expect(few.liftsDemo).toBeNull()
    expect(few.warnings).toContain('no_lifts_families:g1')
    expect(few.liftsMatches).toHaveLength(2)
  })

  it('adds no lifts match while the group has a planned away match in the next four days, or is no team', () => {
    const result = plan(
      facts((entry) => {
        entry.groups = [group('g1'), group('g2', { kind: 'class_group', createdAt: '2026-02-01T00:00:00.000Z' })]
        entry.sessions = [awayMatch('g1', 2), awayMatch('g1', 6)]
      }),
    )
    expect(result.liftsMatches).toEqual([])
    expect(result.liftsDemo).toBeNull()
    // Today's, a cancelled one and one five days ahead do not count.
    const later = plan(
      facts((entry) => {
        entry.sessions = [awayMatch('g1', 0), awayMatch('g1', 3, { status: 'cancelled' }), awayMatch('g1', 5)]
      }),
    )
    expect(later.liftsMatches.map((entry) => entry.groupId)).toEqual(['g1', 'g2'])
  })

  it('keeps away matches out of the regular upcoming match and closes a past one with the club winning away', () => {
    const result = plan(
      facts((entry) => {
        entry.sessions = [awayMatch('g1', 3), awayMatch('g2', -5)]
      }),
    )
    expect(result.matches.map((entry) => entry.key)).toEqual(
      expect.arrayContaining([`refresh:${ANCHOR}:match:next:g1`, `refresh:${ANCHOR}:match:next:g2`]),
    )
    expect(result.close.find((entry) => entry.occurrenceId === `away-g2-${day(-5)}`)?.score).toEqual({
      home: 1,
      away: 3,
    })
  })

  it('needs the opponent for a lifts match alone', () => {
    const result = plan(
      facts((entry) => {
        entry.opponentId = null
        entry.groups = [group('g1', { kind: 'class_group' }), group('g2')]
        entry.sessions = [awayMatch('g2', 15, { away: false }), awayMatch('g2', -6, { away: false, status: 'done' })]
      }),
    )
    expect(result.matches).toEqual([])
    expect(result.liftsMatches.map((entry) => entry.groupId)).toEqual(['g2'])
    expect(refreshNeedsOpponent(result)).toBe(true)
  })

  it('never takes a near away match for the next session', () => {
    const away = awayMatch('g1', 1)
    const training = { ...awayMatch('g1', 2), id: 'training-g1', type: 'training', series: true, away: false }
    expect(nextSessionOf([away, training], 'g1', ANCHOR)?.id).toBe('training-g1')
  })

  it('finds the test parent’s team groups on the anchor day', () => {
    const groups = [
      { id: 'x', kind: 'team', participants: [{ personId: 'w', validFrom: '2026-01-01', validTo: '2026-01-31' }] },
      { id: 'y', kind: 'class_group', participants: [{ personId: 'w', validFrom: '2026-01-01', validTo: null }] },
      { id: 'z', kind: 'team', participants: [{ personId: 'w', validFrom: '2026-01-01', validTo: null }] },
    ]
    expect(testParentGroups(groups, ['w'], ANCHOR).map((entry) => entry.id)).toEqual(['z'])
  })

  it('summarises the planned lifts match, else the one ahead, else none', () => {
    const planned = facts()
    const result = plan(planned)
    expect(refreshSummary(planned, result, (key) => (key.endsWith(':session') ? 'new-id' : null)).liftsMatch).toEqual({
      group: 'Grupa g1',
      date: day(4),
      start: '16:30',
      end: '18:00',
      occurrenceId: 'new-id',
    })
    const ahead = facts((entry) => {
      entry.sessions = [awayMatch('g1', 3), awayMatch('g2', 2)]
    })
    const aheadSummary = refreshSummary(ahead, plan(ahead), () => null)
    expect(aheadSummary.liftsMatch).toMatchObject({
      group: 'Grupa g1',
      date: day(3),
      occurrenceId: `away-g1-${day(3)}`,
    })
    // An away match is no regular upcoming match.
    expect(aheadSummary.upcomingMatches.map((entry) => entry.occurrenceId)).toEqual([null, null])
    const none = facts((entry) => {
      entry.testParentWardIds = []
    })
    expect(refreshSummary(none, plan(none), () => null).liftsMatch).toBeNull()
  })
})
