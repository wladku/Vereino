import { describe, expect, it } from '@jest/globals'
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import type {
  PilotRefreshFacts,
  PilotRefreshGroup,
  PilotRefreshOneOff,
  PilotRefreshPlan,
  PilotRefreshSeries,
  PilotRefreshSession,
} from '@/modules/foundation'
import { PILOT_CANCEL_REASON } from '../pilot-seed/calendar'
import {
  PILOT_REFRESH_OPPONENT_NAME,
  REFRESH_MAX_SLUGS,
  buildRefreshPlan,
  foundGroups,
  nextRefreshSession,
  nextSessionOf,
  participantsOn,
  refreshAttendance,
  refreshHistoryWindow,
  refreshMatchDay,
  refreshNeedsOpponent,
  refreshPlanCounts,
  refreshPlanKeys,
  refreshSlugs,
  refreshSummary,
  seriesTrainsOn,
} from '../pilot-seed/refresh'

// The anchor is a Monday; group 1 trains on Mondays and Wednesdays, group 2 on Tuesdays and Thursdays.
const ANCHOR = '2026-12-14' as CalendarDate
const NOW = '2026-12-14T09:00:00.000Z'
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

function series(groupId: string, weekdays: string[], overrides: Partial<PilotRefreshSeries> = {}): PilotRefreshSeries {
  return {
    id: `series-${groupId}`,
    groupId,
    sectionId: 'section-1',
    placeId: 'place-1',
    coachPersonId: `${groupId}-series-coach`,
    weekdays,
    start: '17:00',
    end: '18:30',
    ...overrides,
  }
}

let sequence = 0
function session(groupId: string, offset: number, overrides: Partial<PilotRefreshSession> = {}): PilotRefreshSession {
  sequence += 1
  const date = day(offset)
  return {
    id: overrides.id ?? `${groupId}-${date}-${String(sequence)}`,
    activityId: `series-${groupId}`,
    groupId,
    type: 'training',
    series: true,
    date,
    startAt: `${date}T16:00:00.000Z`,
    endAt: `${date}T17:30:00.000Z`,
    start: '17:00',
    end: '18:30',
    status: 'planned',
    coachPersonId: `${groupId}-series-coach`,
    touched: false,
    attendancePersonIds: [],
    declaredNo: 0,
    hasOutline: false,
    away: false,
    ...overrides,
  }
}

function baseFacts(change?: (facts: PilotRefreshFacts) => void): PilotRefreshFacts {
  const facts: PilotRefreshFacts = {
    anchorDate: ANCHOR,
    now: NOW,
    timeZone: 'Europe/Warsaw',
    groups: [],
    opponentId: null,
    opponentName: null,
    testCoachIds: [],
    guardianOf: {},
    testParentWardIds: [],
    series: [],
    sessions: [],
    filled: 0,
    outlinedSeriesIds: [],
    guardiansOf: {},
    hasFees: false,
    generatedPeriods: [],
    previousMonth: null,
    lastThreadDateOf: {},
    liftsEnabled: false,
    liftsJoinedIds: [],
  }
  facts.groups = [group('g1'), group('g2', { createdAt: '2026-02-01T00:00:00.000Z' })]
  facts.series = [series('g1', ['MO', 'WE']), series('g2', ['TU', 'TH'])]
  facts.opponentId = 'opponent-1'
  facts.opponentName = 'Sokoły'
  facts.testCoachIds = ['test-coach']
  facts.guardianOf = Object.fromEntries(
    ['g1', 'g2'].flatMap((id) => ['a', 'b', 'c', 'd'].map((letter) => [`${id}-${letter}`, `${id}-${letter}-parent`])),
  )
  facts.testParentWardIds = ['g1-a', 'g2-a']
  change?.(facts)
  return facts
}

function plan(facts: PilotRefreshFacts): PilotRefreshPlan {
  const outcome = buildRefreshPlan(facts)
  if (!outcome.ok) throw new Error(outcome.reason)
  return outcome.plan
}

describe('pilot club refresh plan (pilot club refresh spec PF-REQ-03…07, #1608)', () => {
  it('refuses a club without a group with a weekly training series, and one without a coach', () => {
    expect(buildRefreshPlan(baseFacts((facts) => (facts.series = [])))).toEqual({ ok: false, reason: 'no_groups' })
    const noCoach = baseFacts((facts) => {
      facts.testCoachIds = []
      facts.series = [series('g1', ['MO'], { coachPersonId: null })]
      facts.groups = [group('g1', { coachIds: [] })]
    })
    expect(buildRefreshPlan(noCoach)).toEqual({ ok: false, reason: 'no_coach' })
  })

  it('finds the groups with a series, oldest first, and falls back from the test coach to the series coach', () => {
    const facts = baseFacts((entry) => {
      entry.groups = [group('g0'), ...entry.groups]
      entry.testCoachIds = []
      entry.sessions = [session('g0', -3)]
    })
    // A group without a series is no found group: its sessions are left alone.
    expect(plan(facts).close).toEqual([])
    expect(foundGroups(facts).map((entry) => [entry.id, entry.index])).toEqual([
      ['g1', 1],
      ['g2', 2],
    ])
    expect(plan(facts).testCoachId).toBe('g1-series-coach')
    const coachOnly = baseFacts((entry) => {
      entry.testCoachIds = []
      entry.series = [series('g1', ['MO', 'WE'], { coachPersonId: null }), series('g2', ['TU', 'TH'])]
    })
    expect(plan(coachOnly).testCoachId).toBe('g1-coach')
    expect(plan(baseFacts()).testCoachId).toBe('test-coach')
  })

  it('closes the untouched past sessions of any age, holds group 1 latest session two days back and yesterday', () => {
    const held = session('g1', -5) // a Wednesday
    const yesterday = session('g1', -1, { series: false, type: 'training' })
    const old = session('g1', -40)
    const touched = session('g1', -7, { touched: true })
    const done = session('g2', -6, { status: 'done' })
    const cancelled = session('g2', -4, { status: 'cancelled' })
    const pastMatch = session('g2', -2, { type: 'match', series: false, coachPersonId: null })
    const g2Yesterday = session('g2', -1, { id: 'g2-yesterday' })
    const today = session('g1', 0)
    const facts = baseFacts((entry) => {
      entry.sessions = [old, touched, held, done, cancelled, pastMatch, yesterday, g2Yesterday, today]
    })
    const result = plan(facts)
    expect(result.heldSessionId).toBe(held.id)
    expect(result.close.map((entry) => entry.occurrenceId).sort()).toEqual(
      [old.id, pastMatch.id, 'g2-yesterday'].sort(),
    )
    const match = result.close.find((entry) => entry.occurrenceId === pastMatch.id)
    expect(match?.score).toEqual({ home: 3, away: 1 })
    expect(match?.markedById).toBe('test-coach')
    const training = result.close.find((entry) => entry.occurrenceId === old.id)
    expect(training?.score).toBeNull()
    expect(training?.markedById).toBe('g1-series-coach')
    expect(training?.attendance.map((row) => row.personId)).toEqual(['g1-a', 'g1-b', 'g1-c', 'g1-d'])
    expect(training?.key).toBe(`refresh:${ANCHOR}:close:${old.id}`)
    // The same facts plan the same writes (seeded by the anchor and the session).
    expect(plan(facts).close).toEqual(result.close)
  })

  it('warns when group 1 has no session to hold', () => {
    expect(plan(baseFacts()).heldSessionId).toBeNull()
    expect(plan(baseFacts()).warnings).toContain('no_session_to_hold')
  })

  it('declares two absences on each next session, test wards last, minding what is there', () => {
    const g1Next = session('g1', 2, { attendancePersonIds: ['g1-b'], declaredNo: 1 })
    const g2Next = session('g2', 1, { declaredNo: 2 })
    const result = plan(baseFacts((entry) => (entry.sessions = [session('g1', 0), g1Next, session('g1', 4), g2Next])))
    expect(result.absences).toHaveLength(1)
    expect(result.absences[0]).toMatchObject({ occurrenceId: g1Next.id })
    expect(['g1-c', 'g1-d']).toContain(result.absences[0].personId)
    expect(result.absences[0].guardianId).toBe(`${result.absences[0].personId}-parent`)
    expect(result.absences[0].key).toBe(`refresh:${ANCHOR}:absence:${g1Next.id}:${result.absences[0].personId}`)
  })

  it('takes a test ward when the others are too few, and warns when the roster is too small', () => {
    const facts = baseFacts((entry) => {
      entry.groups = [
        group('g1', {
          participants: [
            { personId: 'g1-a', validFrom: '2026-01-01', validTo: null },
            { personId: 'g1-b', validFrom: '2026-01-01', validTo: null },
            { personId: 'g1-x', validFrom: '2026-01-01', validTo: null },
          ],
        }),
        group('g2', { participants: [{ personId: 'g2-b', validFrom: '2026-01-01', validTo: null }] }),
      ]
      entry.sessions = [session('g1', 2, { attendancePersonIds: ['g1-b'] }), session('g2', 1)]
    })
    const result = plan(facts)
    // g1-x has no guardian, g1-b already has a row: only the test parent's ward g1-a is left.
    expect(result.absences.map((entry) => entry.personId)).toEqual(['g1-a', 'g2-b'])
    expect(result.warnings).toEqual(expect.arrayContaining(['too_few_participants:g1', 'too_few_participants:g2']))
  })

  it('warns about a group without a next session', () => {
    // Class groups get no match and group 2's session today adds no one-off: nothing after the anchor.
    const facts = baseFacts((entry) => {
      entry.groups = [group('g1', { kind: 'class_group' }), group('g2', { kind: 'class_group' })]
      entry.sessions = [session('g2', 0)]
    })
    expect(plan(facts).warnings).toEqual(expect.arrayContaining(['no_next_session:g1', 'no_next_session:g2']))
  })

  it('declares the absences on a session the same plan adds when it is the next one, so a second run adds none (#1724)', () => {
    const later = session('g1', 2)
    const g2Next = session('g2', 3, { declaredNo: 2 })
    const first = plan(baseFacts((entry) => (entry.sessions = [later, g2Next])))
    // Groups 1 and 2 have no session today or tomorrow: the one-off of tomorrow is group 1's next session.
    expect(first.oneOff).toMatchObject({ key: `refresh:${ANCHOR}:oneoff`, date: day(1) })
    expect(first.absences).toHaveLength(2)
    for (const entry of first.absences) {
      expect(entry).toMatchObject({ occurrenceId: null, sessionKey: `refresh:${ANCHOR}:oneoff` })
      expect(entry.key).toBe(`refresh:${ANCHOR}:absence:oneoff:${entry.personId}`)
    }
    const firstFacts = baseFacts((entry) => (entry.sessions = [later, g2Next]))
    const summary = refreshSummary(firstFacts, first, (key) =>
      key === `refresh:${ANCHOR}:oneoff:session` ? 'oo' : null,
    )
    expect(summary.nextSessions.map((entry) => [entry.occurrenceId, entry.date, entry.declaredAbsences])).toEqual([
      ['oo', day(1), 2],
      [g2Next.id, day(3), 2],
    ])
    // The second refresh of the day finds the one-off with the two "no" it declared, and plans no further absence.
    const written = session('g1', 1, {
      id: 'oneoff-written',
      series: false,
      declaredNo: 2,
      attendancePersonIds: first.absences.map((entry) => entry.personId),
    })
    const second = plan(baseFacts((entry) => (entry.sessions = [later, written, g2Next])))
    expect(second.oneOff).toBeNull()
    expect(second.absences).toEqual([])
  })

  it('picks the next session among the sessions the plan adds', () => {
    const existing = session('g1', 5)
    const oneOffEntry = {
      ...(plan(baseFacts()).oneOff as PilotRefreshOneOff),
      groupId: 'g1',
      date: day(1),
      start: '17:00',
    }
    const tz = 'Europe/Warsaw'
    expect(nextRefreshSession([existing], [oneOffEntry], 'g1', ANCHOR, tz)).toEqual({
      kind: 'planned',
      entry: oneOffEntry,
    })
    expect(nextRefreshSession([], [], 'g1', ANCHOR, tz)).toBeNull()
    // An existing session at the same instant or earlier wins; past, away, other groups' and today's entries never count.
    const sameStart = session('g1', 1, { startAt: '2026-12-15T16:00:00.000Z' })
    expect(nextRefreshSession([sameStart], [oneOffEntry], 'g1', ANCHOR, tz)).toEqual({
      kind: 'existing',
      session: sameStart,
    })
    const skipped = [
      { ...oneOffEntry, past: { score: { home: 1, away: 0 }, attendance: [], markedById: 'c' } },
      { ...oneOffEntry, venue: { name: 'Away', address: 'Street 1' } },
      { ...oneOffEntry, groupId: 'g2' },
      { ...oneOffEntry, date: ANCHOR },
    ]
    expect(nextRefreshSession([existing], skipped, 'g1', ANCHOR, tz)).toEqual({ kind: 'existing', session: existing })
    const early = { ...oneOffEntry, key: 'early', start: '08:00' }
    expect(nextRefreshSession([], [oneOffEntry, early], 'g1', ANCHOR, tz)).toEqual({ kind: 'planned', entry: early })
  })

  it('cancels group 1 session of the second week unless one of the next 14 days is cancelled', () => {
    const second = session('g1', 9)
    const result = plan(baseFacts((entry) => (entry.sessions = [session('g1', 2), session('g1', 7), second])))
    expect(result.cancellation).toEqual({
      key: `refresh:${ANCHOR}:cancel`,
      occurrenceId: second.id,
      reason: PILOT_CANCEL_REASON,
    })
    const already = baseFacts((entry) => (entry.sessions = [second, session('g2', 3, { status: 'cancelled' })]))
    expect(plan(already).cancellation).toBeNull()
    const none = plan(baseFacts())
    expect(none.cancellation).toBeNull()
    expect(none.warnings).toContain('no_session_to_cancel')
  })

  it('adds an upcoming match per team group without one and a past match of the oldest team group', () => {
    const result = plan(baseFacts())
    const next = result.matches.filter((entry) => entry.past === null)
    expect(next.map((entry) => [entry.groupId, entry.date, entry.start, entry.end])).toEqual([
      ['g1', day(12), '10:00', '11:30'],
      ['g2', day(12), '12:00', '13:30'],
    ])
    expect(next[0]).toMatchObject({ type: 'match', confirmByMinutesBefore: 2880, name: 'Mecz: Grupa g1 – Sokoły' })
    const past = result.matches.find((entry) => entry.past !== null)
    // Three days back is a Friday, when group 1 does not train.
    expect(past).toMatchObject({ key: `refresh:${ANCHOR}:match:past`, groupId: 'g1', date: day(-3) })
    expect(past?.past?.score).toEqual({ home: 3, away: 1 })
    expect(past?.past?.attendance).toHaveLength(4)
    expect(refreshNeedsOpponent(result)).toBe(false)
  })

  it('skips matches a group already has, class groups and days it cannot place', () => {
    const facts = baseFacts((entry) => {
      entry.groups = [group('g1', { kind: 'class_group' }), group('g2')]
      // No test parent's ward, so no near away match of the lifts demo either.
      entry.testParentWardIds = []
      entry.opponentId = null
      entry.opponentName = null
      entry.sessions = [
        session('g2', 15, { type: 'match', series: false }),
        session('g2', -6, { type: 'match', series: false, status: 'done' }),
      ]
    })
    const result = plan(facts)
    expect(result.matches).toEqual([])
    expect(refreshNeedsOpponent(result)).toBe(false)
    const everyDay = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
    const busy = baseFacts((entry) => {
      entry.opponentId = null
      entry.opponentName = null
      entry.series = [series('g1', everyDay), series('g2', ['TU'])]
    })
    const busyPlan = plan(busy)
    expect(busyPlan.warnings).toEqual(expect.arrayContaining(['no_match_day:g1', 'no_past_match_day']))
    expect(busyPlan.matches.map((entry) => [entry.groupId, entry.name])).toEqual([
      ['g2', `Mecz: Grupa g2 – ${PILOT_REFRESH_OPPONENT_NAME}`],
    ])
    expect(refreshNeedsOpponent(busyPlan)).toBe(true)
  })

  it('picks a match day: free for every group, else free for the group, else none', () => {
    const all = [series('g1', ['MO']), series('g2', ['TU'])]
    expect(refreshMatchDay(all, all[0], ANCHOR)).toBe(day(2))
    const crowded = [series('g1', ['MO']), series('g2', ['TU', 'WE', 'TH', 'FR', 'SA', 'SU'])]
    expect(refreshMatchDay(crowded, crowded[0], ANCHOR)).toBe(day(1))
    const everyDay = series('g1', ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])
    expect(refreshMatchDay([everyDay], everyDay, ANCHOR)).toBeNull()
  })

  it('adds a one-off training tomorrow only when groups 1 and 2 have no session today or tomorrow', () => {
    const result = plan(baseFacts())
    expect(result.oneOff).toMatchObject({
      key: `refresh:${ANCHOR}:oneoff`,
      groupId: 'g1',
      date: day(1),
      start: '17:00',
      end: '18:30',
      type: 'training',
      coachPersonId: 'test-coach',
    })
    expect(plan(baseFacts((entry) => (entry.sessions = [session('g2', 1)]))).oneOff).toBeNull()
  })

  it('plans the session outline of group 2 next session and the copies of group 1 series outline', () => {
    const g2Next = session('g2', 1, { start: '16:00', end: '17:00' })
    const result = plan(
      baseFacts((entry) => {
        entry.sessions = [g2Next, session('g1', 2)]
        entry.outlinedSeriesIds = ['series-g1']
      }),
    )
    expect(result.sessionOutline).toMatchObject({ occurrenceId: g2Next.id, groupId: 'g2', sectionId: 'section-1' })
    expect(result.sessionOutline?.outline).toMatchObject({
      groupKey: 'g2',
      durationMinutes: 60,
      ageCategory: 'Grupa g2',
    })
    expect(result.outlineCopies).toEqual({ key: `refresh:${ANCHOR}:outline_copies`, seriesId: 'series-g1' })
    const covered = plan(
      baseFacts((entry) => {
        entry.sessions = [session('g2', 1, { hasOutline: true }), session('g1', 2, { hasOutline: true })]
        entry.outlinedSeriesIds = ['series-g1']
      }),
    )
    expect(covered.sessionOutline).toBeNull()
    expect(covered.outlineCopies).toBeNull()
    expect(plan(baseFacts()).outlineCopies).toBeNull()
    expect(plan(baseFacts()).sessionOutline).toBeNull()
    const single = plan(baseFacts((entry) => (entry.series = [series('g1', ['MO'])])))
    expect(single.sessionOutline).toBeNull()
  })

  it('lists unique keys and counts the planned writes', () => {
    const facts = baseFacts((entry) => {
      entry.sessions = [session('g1', -5), session('g1', -12), session('g1', 2), session('g2', 1), session('g1', 9)]
      entry.outlinedSeriesIds = ['series-g1']
      entry.opponentId = null
      entry.hasFees = true
      entry.previousMonth = {
        period: '2026-11',
        generationId: 'generation-11',
        charges: ['g1-b', 'g1-c', 'g1-d', 'g2-b', 'g2-c'].map((personId) => ({
          id: `charge-${personId}`,
          personId,
          paid: false,
        })),
      }
    })
    const result = plan(facts)
    const keys = refreshPlanKeys(result)
    expect(new Set(keys).size).toBe(keys.length)
    for (const key of keys) {
      expect(key.length).toBeLessThanOrEqual(200)
      expect(key).toMatch(/^refresh:\d{4}-\d{2}-\d{2}(:[a-z0-9_-]+)+$/)
    }
    expect(refreshPlanCounts(result, 3)).toEqual({
      filledSessions: 3,
      closedSessions: 1,
      declaredAbsences: 4,
      cancellations: 1,
      matches: 3,
      liftsMatches: 2,
      liftsDeclarations: 6,
      liftsOffers: 0,
      liftsRequests: 0,
      oneOffs: 0,
      sessionOutlines: 1,
      outlineCopies: 1,
      opponents: 1,
      chargeGenerations: 1,
      payments: 2,
      unpaidPersons: 3,
      threads: 2,
    })
    const single = baseFacts((entry) => {
      entry.series = [series('g1', ['MO'])]
      entry.lastThreadDateOf = { g1: ANCHOR }
    })
    expect(refreshPlanKeys(plan(single))).toEqual([
      // Group 1's next session is the one-off training of tomorrow the same plan adds (#1724).
      ...['g1-b', 'g1-c'].map((id) => `refresh:${ANCHOR}:absence:oneoff:${id}`),
      `refresh:${ANCHOR}:match:next:g1`,
      `refresh:${ANCHOR}:match:past`,
      `refresh:${ANCHOR}:match:lifts:g1`,
      ...['g1-b', 'g1-c', 'g1-d'].map((id) => `refresh:${ANCHOR}:lifts:yes:g1:${id}`),
      `refresh:${ANCHOR}:oneoff`,
    ])
    expect(refreshPlanCounts(plan(baseFacts()), 0)).toMatchObject({ cancellations: 0, oneOffs: 1, opponents: 0 })
  })

  it('summarises the dates the pilot guide refers to', () => {
    const held = session('g1', -5)
    const g1Next = session('g1', 2)
    const cancelled = session('g1', 9)
    const facts = baseFacts((entry) => {
      entry.sessions = [held, g1Next, session('g2', 1, { declaredNo: 2 }), cancelled]
    })
    const result = plan(facts)
    const summary = refreshSummary(facts, result, (key) => (key.endsWith(':session') ? 'written-id' : null))
    expect(summary.openSession).toMatchObject({ occurrenceId: held.id, group: 'Grupa g1', date: day(-5) })
    expect(summary.nextSessions.map((entry) => [entry.group, entry.declaredAbsences])).toEqual([
      ['Grupa g1', 2],
      ['Grupa g2', 2],
    ])
    expect(summary.cancelledSession).toMatchObject({ occurrenceId: cancelled.id, reason: PILOT_CANCEL_REASON })
    expect(
      summary.upcomingMatches.map((entry) => [entry.group, entry.confirmByHoursBefore, entry.occurrenceId]),
    ).toEqual([
      ['Grupa g1', 48, 'written-id'],
      ['Grupa g2', 48, 'written-id'],
    ])
    expect(summary.pastMatch).toMatchObject({ date: day(-3), occurrenceId: 'written-id' })
    expect(summary.todayOrTomorrow).toMatchObject({ group: 'Grupa g2', date: day(1) })
    expect(summary.testCoach).toEqual({ personId: 'test-coach' })
  })

  it('summarises what the club already had when the plan adds nothing', () => {
    const existingCancelled = session('g2', 5, { status: 'cancelled' })
    const nextMatch = session('g1', 13, { type: 'match', series: false })
    const g2Match = session('g2', 15, { type: 'match', series: false })
    const pastMatch = session('g1', -4, { type: 'match', series: false, status: 'done' })
    const g1Next = session('g1', 2, { declaredNo: 2 })
    const g2Next = session('g2', 3, { declaredNo: 2 })
    const facts = baseFacts((entry) => {
      entry.sessions = [pastMatch, existingCancelled, nextMatch, g2Match, session('g1', 0), g1Next, g2Next]
    })
    const result = plan(facts)
    const summary = refreshSummary(facts, result, () => null)
    expect(summary.openSession).toBeNull()
    expect(summary.cancelledSession).toMatchObject({ occurrenceId: existingCancelled.id, reason: null })
    expect(summary.upcomingMatches.map((entry) => [entry.occurrenceId, entry.confirmByHoursBefore])).toEqual([
      [nextMatch.id, null],
      [g2Match.id, null],
    ])
    expect(summary.pastMatch).toMatchObject({ occurrenceId: pastMatch.id })
    expect(summary.todayOrTomorrow).toMatchObject({ date: ANCHOR })
    expect(summary.nextSessions.map((entry) => [entry.group, entry.occurrenceId])).toEqual([
      ['Grupa g1', g1Next.id],
      ['Grupa g2', g2Next.id],
    ])

    const bare = baseFacts((entry) => {
      entry.groups = [group('g1', { kind: 'class_group' })]
      entry.series = [series('g1', ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])]
      entry.sessions = [session('g1', 0)]
    })
    const bareSummary = refreshSummary(bare, plan(bare), () => null)
    expect(bareSummary).toMatchObject({
      cancelledSession: null,
      upcomingMatches: [],
      pastMatch: null,
      nextSessions: [],
    })
    const quiet = baseFacts((entry) => {
      entry.series = [series('g1', ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])]
      entry.groups = [group('g1', { kind: 'class_group' })]
    })
    expect(refreshSummary(quiet, plan(quiet), () => null).todayOrTomorrow).toMatchObject({ occurrenceId: null })
    const notToday = baseFacts((entry) => {
      entry.series = [series('g1', ['MO'])]
      entry.sessions = [session('g1', 0, { status: 'cancelled' })]
    })
    const notTodayPlan = plan(notToday)
    expect(refreshSummary(notToday, { ...notTodayPlan, oneOff: null }, () => null).todayOrTomorrow).toBeNull()
  })
})

describe('pilot club refresh helpers', () => {
  it('reads rosters, weekdays, the history window and the next session', () => {
    const roster = {
      participants: [
        { personId: 'a', validFrom: '2026-01-01', validTo: null },
        { personId: 'b', validFrom: '2026-12-20', validTo: null },
        { personId: 'c', validFrom: '2026-01-01', validTo: '2026-12-01' },
      ],
    }
    expect(participantsOn(roster, ANCHOR)).toEqual(['a'])
    expect(seriesTrainsOn({ weekdays: ['MO'] }, ANCHOR)).toBe(true)
    expect(seriesTrainsOn({ weekdays: ['TU'] }, ANCHOR)).toBe(false)
    expect(refreshHistoryWindow(ANCHOR)).toEqual({ from: day(-28), to: day(-1) })
    const later = session('g1', 3)
    const sooner = session('g1', 1)
    expect(nextSessionOf([later, sooner, session('g1', 0)], 'g1', ANCHOR)?.id).toBe(sooner.id)
    // Equal starts are ordered by id, so the choice does not depend on the read order.
    const twinA = session('g1', 2, { id: 'a-twin' })
    const twinB = session('g1', 2, { id: 'b-twin' })
    expect(nextSessionOf([twinB, twinA], 'g1', ANCHOR)?.id).toBe('a-twin')
    expect(nextSessionOf([], 'g1', ANCHOR)).toBeNull()
    // A one-off is never the next session: a previous refresh's training tomorrow would get two more absences (#1722).
    const oneOffTomorrow = session('g1', 1, { id: 'one-off', series: false, type: 'training' })
    const nearAway = session('g1', 1, { id: 'away', away: true })
    expect(nextSessionOf([oneOffTomorrow, nearAway, later], 'g1', ANCHOR)?.id).toBe(later.id)
    expect(nextSessionOf([oneOffTomorrow], 'g1', ANCHOR)).toBeNull()
  })

  it('declares the absences of a second refresh after the one-off tomorrow on the same series session (#1722)', () => {
    // An anchor on which groups 1 and 2 train neither today nor tomorrow: the first run adds the training tomorrow.
    const g1Next = session('g1', 3)
    const g2Next = session('g2', 2)
    const first = plan(baseFacts((entry) => (entry.sessions = [g1Next, g2Next])))
    expect(first.oneOff).toMatchObject({ groupId: 'g1', date: day(1) })
    expect(first.absences.map((entry) => entry.occurrenceId)).toEqual([g1Next.id, g1Next.id, g2Next.id, g2Next.id])
    const declared = (row: PilotRefreshSession) => {
      const ids = first.absences.filter((entry) => entry.occurrenceId === row.id).map((entry) => entry.personId)
      return { ...row, declaredNo: ids.length, attendancePersonIds: ids }
    }
    // The second run of the day sees the one-off tomorrow and declares nothing more.
    const oneOffTomorrow = session('g1', 1, { id: 'one-off-tomorrow', series: false })
    const again = plan(baseFacts((entry) => (entry.sessions = [oneOffTomorrow, declared(g1Next), declared(g2Next)])))
    expect(again.oneOff).toBeNull()
    expect(again.absences).toEqual([])
  })

  it('draws attendance: present, late, absent with or without a declaration', () => {
    const draws = (values: number[]) => {
      const queue = [...values]
      return () => queue.shift() as number
    }
    expect(refreshAttendance(draws([0.1]), 'p', 'g')).toEqual({ personId: 'p', actual: 'present', declaredById: null })
    expect(refreshAttendance(draws([0.85]), 'p', 'g')).toEqual({ personId: 'p', actual: 'late', declaredById: null })
    expect(refreshAttendance(draws([0.95, 0.1]), 'p', 'g')).toEqual({
      personId: 'p',
      actual: 'absent',
      declaredById: 'g',
    })
    expect(refreshAttendance(draws([0.95, 0.9]), 'p', 'g')).toEqual({
      personId: 'p',
      actual: 'absent',
      declaredById: null,
    })
    expect(refreshAttendance(draws([0.95]), 'p', null)).toEqual({ personId: 'p', actual: 'absent', declaredById: null })
  })

  it('parses the clubs of a refresh run', () => {
    expect(refreshSlugs({ slug: ' Orly-Testowo ' })).toEqual({ ok: true, slugs: ['orly-testowo'] })
    expect(refreshSlugs({ slugs: 'a, B ,,a' })).toEqual({ ok: true, slugs: ['a', 'b'] })
    expect(refreshSlugs({})).toEqual({ ok: false, problems: [{ option: 'slug', problem: 'required' }] })
    expect(refreshSlugs({ slug: 'a', slugs: 'b', profile: 'p.json' })).toEqual({
      ok: false,
      problems: [
        { option: 'profile', problem: 'not_with_refresh' },
        { option: 'slugs', problem: 'not_with_slug' },
      ],
    })
    const many = Array.from({ length: REFRESH_MAX_SLUGS + 1 }, (_, index) => `club-${String(index)}`).join(',')
    expect(refreshSlugs({ slugs: many })).toEqual({ ok: false, problems: [{ option: 'slugs', problem: 'too_many' }] })
    expect(refreshSlugs({ slug: 7, slugs: 7 })).toEqual({
      ok: false,
      problems: [{ option: 'slug', problem: 'required' }],
    })
  })
})
