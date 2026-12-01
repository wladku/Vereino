import { describe, expect, it } from '@jest/globals'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import type { PilotPlanGroup } from '@/modules/foundation'
import {
  PILOT_MATCH_CONFIRM_BY_MINUTES,
  absentChildren,
  pilotCalendarCounts,
  attendanceOutcome,
  matchDay,
  minutesOf,
  pilotCalendarKeys,
  trainingDates,
  trainsOn,
  wallTime,
  weekdayCode,
} from '../pilot-seed/calendar'
import { buildPilotPlan } from '../pilot-seed/plan'
import { parsePilotProfile, type PilotProfile } from '../pilot-seed/profile'

function profile(change?: (raw: Record<string, unknown>) => void): PilotProfile {
  const raw = structuredClone(exampleJson) as Record<string, unknown>
  change?.(raw)
  const parsed = parsePilotProfile(JSON.stringify(raw))
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems))
  return parsed.profile
}

function group(index: number, weekdays: PilotPlanGroup['weekdays']): PilotPlanGroup {
  return {
    key: `group:${String(index)}`,
    index,
    name: `G${String(index)}`,
    kind: 'team',
    ageCategory: 'zak',
    birthYears: [2018],
    ageFrom: 8,
    ageTo: 8,
    weekdays,
    start: '17:00',
    end: '18:00',
    monthlyFee: 100,
  }
}

/** A generator answering the given draws in turn. */
function draws(...values: number[]) {
  let at = 0
  return () => values[at++ % values.length]
}

describe('calendar arithmetic', () => {
  it('maps weekdays and finds training dates', () => {
    expect(weekdayCode('sun')).toBe('SU')
    const g = group(1, ['mon', 'wed'])
    expect(trainsOn(g, '2026-11-30')).toBe(true)
    expect(trainsOn(g, '2026-12-01')).toBe(false)
    expect(trainingDates(g, '2026-11-30', '2026-12-06')).toEqual(['2026-11-30', '2026-12-02'])
  })

  it('reads and writes wall times', () => {
    expect(wallTime(10 * 60 + 5)).toBe('10:05')
    expect(minutesOf('17:30')).toBe(1050)
  })

  it('picks a match day no group trains on, else one the group itself does not train on', () => {
    const a = group(1, ['mon', 'tue', 'wed', 'thu'])
    const b = group(2, ['fri', 'sat', 'sun'])
    // 2026-12-14 is a Monday: every day of that week has some group training.
    expect(matchDay([a, b], a, '2026-12-14')).toBe('2026-12-18')
    expect(matchDay([a, b], b, '2026-12-14')).toBe('2026-12-14')
    expect(matchDay([a], a, '2026-12-14')).toBe('2026-12-18')
  })
})

describe('attendance and absences', () => {
  it('draws present, late, declared and undeclared absences', () => {
    expect(attendanceOutcome(draws(0.1), 'c', 'g')).toEqual({ childKey: 'c', actual: 'present', declaredByKey: null })
    expect(attendanceOutcome(draws(0.85), 'c', 'g')).toEqual({ childKey: 'c', actual: 'late', declaredByKey: null })
    expect(attendanceOutcome(draws(0.95, 0.2), 'c', 'g')).toEqual({
      childKey: 'c',
      actual: 'absent',
      declaredByKey: 'g',
    })
    expect(attendanceOutcome(draws(0.95, 0.7), 'c', 'g').declaredByKey).toBeNull()
  })

  it('prefers children outside the test parent care, takes any child when too few, and stops when none is left', () => {
    const kids = [
      { key: 'child:1:1', guardianKey: 'person:test_parent' },
      { key: 'child:1:2', guardianKey: 'guardian:1:2' },
      { key: 'child:1:3', guardianKey: 'guardian:1:3' },
    ]
    expect(absentChildren(draws(0), kids, 'person:test_parent', 2).map((kid) => kid.key)).toEqual([
      'child:1:2',
      'child:1:3',
    ])
    expect(absentChildren(draws(0.9, 0), kids.slice(0, 2), 'person:test_parent', 2).map((kid) => kid.key)).toEqual([
      'child:1:1',
      'child:1:2',
    ])
    expect(absentChildren(draws(0), kids.slice(1, 2), 'person:test_parent', 2)).toHaveLength(1)
  })
})

describe('buildPilotCalendar (pilot club seed spec PL-REQ-07, 08, 09)', () => {
  const plan = buildPilotPlan('orly-testowo', profile(), '2026-12-01')
  const { calendar } = plan

  it('plans the 28 days before the anchor day, closed with attendance except group 1 unsettled session', () => {
    expect(calendar.pastSessions[0]?.date).toBe('2026-11-03')
    expect(calendar.pastSessions.at(-1)?.date).toBe('2026-11-30')
    expect(calendar.pastSessions.every((session) => session.date < plan.anchorDate)).toBe(true)
    const unsettled = calendar.pastSessions.filter((session) => !session.settled)
    expect(unsettled.map((session) => session.key)).toEqual([calendar.unsettledKey])
    expect(unsettled[0]?.attendance).toEqual([])
    for (const session of calendar.pastSessions.filter((entry) => entry.settled)) {
      expect(session.attendance).toHaveLength(9)
    }
    const all = calendar.pastSessions.flatMap((session) => session.attendance)
    expect(all.filter((row) => row.actual === 'absent').length).toBeGreaterThan(0)
    expect(all.some((row) => row.declaredByKey !== null)).toBe(true)
    expect(all.filter((row) => row.actual !== 'absent').every((row) => row.declaredByKey === null)).toBe(true)
  })

  it('plans series from the first history day, a past match with a score, next sessions, a cancellation and matches', () => {
    expect(calendar.series.map((series) => [series.key, series.startsOn, series.weekdays])).toEqual([
      ['series:1', '2026-11-03', ['mon', 'wed']],
      ['series:2', '2026-11-03', ['tue', 'thu']],
    ])
    expect(calendar.pastMatch).toMatchObject({ date: '2026-11-28', score: { home: 3, away: 1 } })
    expect(calendar.pastMatch.attendance.filter((row) => row.actual === 'absent')).toHaveLength(1)
    expect(calendar.nextSessions.map((session) => session.absences.length)).toEqual([2, 2])
    for (const session of calendar.nextSessions) {
      expect(session.absences.every((absence) => absence.guardianKey !== 'person:test_parent')).toBe(true)
    }
    expect(calendar.cancelled.date).toBe('2026-12-09')
    expect(
      calendar.upcomingMatches.every((match) => match.confirmByMinutesBefore === PILOT_MATCH_CONFIRM_BY_MINUTES),
    ).toBe(true)
    expect(calendar.oneOff).toBeNull()
    expect(calendar.seriesOutline.durationMinutes).toBe(60)
    expect(calendar.sessionOutline?.durationMinutes).toBe(90)
  })

  it('moves the past match off a training day of group 1', () => {
    // Three days before a Thursday is a Monday, when group 1 trains: the match is on the Sunday before.
    expect(buildPilotPlan('orly-testowo', profile(), '2026-12-03').calendar.pastMatch.date).toBe('2026-11-29')
  })

  it('is the same for the same anchor and has unique keys', () => {
    expect(buildPilotPlan('orly-testowo', profile(), '2026-12-01').calendar).toEqual(calendar)
    const keys = pilotCalendarKeys(calendar)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('adds a one-off training tomorrow when nobody trains today or tomorrow, and bounds the outline length', () => {
    const solo = buildPilotPlan(
      'solo',
      profile((raw) => {
        const [first] = raw.groups as Record<string, unknown>[]
        raw.groups = [{ ...first, start: '06:00', end: '22:00' }]
        raw.childrenPerGroup = 1
      }),
      '2026-12-04',
    ).calendar
    expect(solo.oneOff).toMatchObject({
      key: 'oneoff:tomorrow',
      date: '2026-12-05',
      sessionKey: 'oneoff:tomorrow:session',
    })
    expect(pilotCalendarKeys(solo)).toEqual(expect.arrayContaining(['oneoff:tomorrow', 'oneoff:tomorrow:session']))
    expect(solo.sessionOutline).toBeNull()
    expect(pilotCalendarCounts(solo)).toMatchObject({ oneOffSessions: 1, outlines: 1, matches: 2 })
    expect(solo.seriesOutline.durationMinutes).toBe(240)
    // One child: it played the past match, and it is the only absence its guardian (the test parent) declared.
    expect(solo.pastMatch.attendance).toEqual([{ childKey: 'child:1:1', actual: 'present', declaredByKey: null }])
    expect(solo.nextSessions[0]?.absences.map((absence) => absence.childKey)).toEqual(['child:1:1'])
    const short = buildPilotPlan(
      'short',
      profile((raw) => {
        const [first] = raw.groups as Record<string, unknown>[]
        raw.groups = [{ ...first, start: '17:00', end: '17:05' }]
      }),
      '2026-12-01',
    ).calendar
    expect(short.seriesOutline.durationMinutes).toBe(10)
  })
})
