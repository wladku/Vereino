import { describe, expect, it } from '@jest/globals'
import { calendarDateInZone, type Scope } from '@vereino/core'
import {
  OVERVIEW_WEEKS,
  PLAN_DEFAULT_WEEKS,
  PLAN_MAX_WEEKS,
  addDays,
  canWritePlan,
  isCalendarDate,
  mondaysBetween,
  openingWeek,
  overviewGroupFilter,
  overviewMondays,
  planTarget,
  planWeekCreateSchema,
  planWeekDeleteSchema,
  planWeekUpdateSchema,
  planWindow,
  planWriterKinds,
  weekCoverage,
  type PlanSession,
} from '../plan'
import { weekStartOf } from '../coverage'

const CLUB = { tenantId: 't', organizationId: 'o' }
const GROUP = { id: 'g1', sectionId: 's1' }
const ID = '11111111-1111-4111-8111-111111111111'

describe('isCalendarDate (#2027)', () => {
  it('takes real days only', () => {
    expect(isCalendarDate('2026-12-28')).toBe(true)
    expect(isCalendarDate('2028-02-29')).toBe(true)
    expect(isCalendarDate('2027-02-29')).toBe(false)
    expect(isCalendarDate('2026-13-01')).toBe(false)
    expect(isCalendarDate('2026-1-01')).toBe(false)
    expect(isCalendarDate(20261228)).toBe(false)
  })
})

describe('plan week schemas (#2027)', () => {
  it('creates a week with defaults and trimmed texts', () => {
    expect(planWeekCreateSchema.parse({ groupId: ID, weekStart: '2026-12-30', theme: '  Rondo  ' })).toEqual({
      groupId: ID,
      weekStart: '2026-12-30',
      theme: 'Rondo',
      goal: '',
      note: '',
      outlineId: null,
    })
  })

  it('refuses a short or long theme, a long goal or note, an unknown field and a bad day', () => {
    const base = { groupId: ID, weekStart: '2026-12-28', theme: 'Rondo' }
    expect(planWeekCreateSchema.safeParse({ ...base, theme: 'ab' }).success).toBe(false)
    expect(planWeekCreateSchema.safeParse({ ...base, theme: 'a'.repeat(201) }).success).toBe(false)
    expect(planWeekCreateSchema.safeParse({ ...base, goal: 'a'.repeat(1001) }).success).toBe(false)
    expect(planWeekCreateSchema.safeParse({ ...base, note: 'a'.repeat(1001) }).success).toBe(false)
    expect(planWeekCreateSchema.safeParse({ ...base, seasonId: ID }).success).toBe(false)
    expect(planWeekCreateSchema.safeParse({ ...base, weekStart: '2026-02-30' }).success).toBe(false)
  })

  it('changes the texts and the outline only', () => {
    expect(planWeekUpdateSchema.parse({ id: ID, outlineId: null })).toEqual({ id: ID, outlineId: null })
    expect(planWeekUpdateSchema.safeParse({ id: ID, weekStart: '2026-12-28' }).success).toBe(false)
    expect(planWeekDeleteSchema.parse({ id: ID })).toEqual({ id: ID })
  })
})

describe('weeks (#2027)', () => {
  it('adds days across a month and a year', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  it('lists the Mondays of a range, none when it runs backwards', () => {
    expect(mondaysBetween('2026-12-30', '2027-01-11')).toEqual(['2026-12-28', '2027-01-04', '2027-01-11'])
    expect(mondaysBetween('2027-01-11', '2026-12-30')).toEqual([])
  })

  it('defaults to the current week and the next 11 without a season', () => {
    expect(planWindow({ today: '2026-12-31', season: null })).toEqual({ from: '2026-12-28', to: '2027-03-21' })
    expect(mondaysBetween('2026-12-28', '2027-03-21')).toHaveLength(PLAN_DEFAULT_WEEKS)
  })

  it('defaults to the season, widened to whole weeks', () => {
    expect(planWindow({ today: '2026-12-31', season: { startsOn: '2026-09-01', endsOn: '2027-06-30' } })).toEqual({
      from: '2026-08-31',
      to: '2027-07-04',
    })
  })

  it('takes an explicit range, either end missing', () => {
    const season = { startsOn: '2026-09-01', endsOn: '2027-06-30' }
    expect(planWindow({ from: '2027-01-06', to: '2027-01-20', today: '2026-12-31', season })).toEqual({
      from: '2027-01-04',
      to: '2027-01-24',
    })
    expect(planWindow({ from: '2027-01-06', today: '2026-12-31', season })).toEqual({
      from: '2027-01-04',
      to: '2027-03-28',
    })
    expect(planWindow({ to: '2027-01-06', today: '2026-12-31', season })).toEqual({
      from: '2026-12-28',
      to: '2027-01-10',
    })
  })

  it('refuses a backwards or too wide range', () => {
    expect(planWindow({ from: '2027-02-01', to: '2027-01-01', today: '2026-12-31', season: null })).toBeNull()
    const wide = addDays('2027-01-04', PLAN_MAX_WEEKS * 7)
    expect(planWindow({ from: '2027-01-04', to: wide, today: '2026-12-31', season: null })).toBeNull()
    const widest = addDays('2027-01-04', PLAN_MAX_WEEKS * 7 - 1)
    expect(planWindow({ from: '2027-01-04', to: widest, today: '2026-12-31', season: null })).not.toBeNull()
  })

  it('lists the five overview weeks from the current one', () => {
    const mondays = overviewMondays('2027-01-03')
    expect(mondays).toHaveLength(OVERVIEW_WEEKS)
    expect(mondays).toEqual(['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'])
  })
})

describe('who writes the plan (design choices 1 and 5; #2027)', () => {
  it('names the coaches or the coordinators, and the administrator under either', () => {
    expect(planWriterKinds('coach')).toEqual(['coach', 'club_admin'])
    expect(planWriterKinds('coordinator')).toEqual(['coordinator', 'club_admin'])
    expect(planTarget(GROUP, CLUB)).toEqual({ id: 'g1', ...CLUB, groupId: 'g1', sectionId: 's1' })
  })

  it('lets the coach write under `coach` and the coordinator under `coordinator`', () => {
    const coach: Scope = [{ kind: 'coach', ids: ['g1'] }]
    const coordinator: Scope = [{ kind: 'coordinator', ids: ['s1'] }]
    const admin: Scope = [{ kind: 'club_admin' }]
    expect(canWritePlan(coach, 'coach', GROUP, CLUB)).toBe(true)
    expect(canWritePlan(coach, 'coordinator', GROUP, CLUB)).toBe(false)
    expect(canWritePlan(coordinator, 'coordinator', GROUP, CLUB)).toBe(true)
    expect(canWritePlan(coordinator, 'coach', GROUP, CLUB)).toBe(false)
    expect(canWritePlan(admin, 'coach', GROUP, CLUB)).toBe(true)
    expect(canWritePlan(admin, 'coordinator', GROUP, CLUB)).toBe(true)
    expect(canWritePlan([{ kind: 'coach', ids: ['g2'] }], 'coach', GROUP, CLUB)).toBe(false)
  })
})

describe('overviewGroupFilter (#2027)', () => {
  it('reaches every group, or one section, for the administrator', () => {
    expect(overviewGroupFilter([{ kind: 'club_admin' }])).toBeNull()
    expect(overviewGroupFilter([{ kind: 'club_admin' }], 's9')).toEqual({ sectionIds: ['s9'], groupIds: [] })
  })

  it('reaches the coordinated sections, or the one asked for among them', () => {
    const scope: Scope = [
      { kind: 'coordinator', ids: ['s1', 's2'] },
      { kind: 'coordinator', ids: ['s1'] },
      { kind: 'coordinator' },
      { kind: 'coach', ids: ['g1'] },
    ]
    expect(overviewGroupFilter(scope)).toEqual({ sectionIds: ['s1', 's2'], groupIds: [] })
    expect(overviewGroupFilter(scope, 's2')).toEqual({ sectionIds: ['s2'], groupIds: [] })
    expect(overviewGroupFilter(scope, 's3')).toBeUndefined()
  })

  it('reaches nothing for a coach alone', () => {
    expect(overviewGroupFilter([{ kind: 'coach', ids: ['g1'] }])).toBeUndefined()
  })
})

describe('weekCoverage (#2027)', () => {
  const session = (id: string, day: string, status = 'planned', activityId = 'a1'): PlanSession => ({
    id,
    activityId,
    status,
    startAt: `${day}T16:00:00.000Z`,
    occurrenceDate: day,
  })

  it('counts each week: own copies, the series outline, cancelled apart, empty weeks at 0', () => {
    const sessions = [
      session('s1', '2027-01-04'),
      session('s2', '2027-01-06', 'planned', 'a2'),
      session('s3', '2027-01-08', 'planned', 'a3'),
      session('s4', '2027-01-12', 'cancelled'),
      session('s5', '2027-03-01'),
    ]
    const bySession = new Map([['s1', { id: 'o1', topic: 'Rondo' }]])
    const bySeries = new Map([['a2', { id: 'o2', topic: 'Seria' }]])
    const counts = weekCoverage(['2027-01-04', '2027-01-11', '2027-01-18'], sessions, bySession, bySeries)
    expect([...counts.keys()]).toEqual(['2027-01-04', '2027-01-11', '2027-01-18'])
    expect(counts.get('2027-01-04')).toEqual({ sessions: 3, covered: 2, missing: 1, cancelled: 0 })
    expect(counts.get('2027-01-11')).toEqual({ sessions: 0, covered: 0, missing: 0, cancelled: 1 })
    expect(counts.get('2027-01-18')).toEqual({ sessions: 0, covered: 0, missing: 0, cancelled: 0 })
  })
})

describe('openingWeek (#2035)', () => {
  const weeks = [{ weekStart: '2026-08-31' }, { weekStart: '2026-09-07' }, { weekStart: '2026-12-21' }]

  it('opens at the current week when the window holds it below the first card', () => {
    expect(openingWeek(weeks, '2026-12-21')).toBe('2026-12-21')
    expect(openingWeek(weeks, '2026-09-07')).toBe('2026-09-07')
  })

  it('stays at the top when the current week is first, outside the window or unknown', () => {
    expect(openingWeek(weeks, '2026-08-31')).toBeNull()
    expect(openingWeek(weeks, '2026-08-24')).toBeNull()
    expect(openingWeek(weeks, '2027-07-05')).toBeNull()
    expect(openingWeek(weeks, null)).toBeNull()
    expect(openingWeek(weeks, undefined)).toBeNull()
    expect(openingWeek([], '2026-12-21')).toBeNull()
  })

  it('takes the current week in the club’s time zone around midnight on Sunday', () => {
    const week = (iso: string, zone: string) => weekStartOf(calendarDateInZone(new Date(iso), zone))
    // Sunday 27 December 2026, 23:30 in Warsaw is still that week; 00:30 on Monday in Warsaw is the next one.
    expect(week('2026-12-27T22:30:00Z', 'Europe/Warsaw')).toBe('2026-12-21')
    expect(week('2026-12-27T23:30:00Z', 'Europe/Warsaw')).toBe('2026-12-28')
    // The same instant is still Sunday in UTC and in New York.
    expect(week('2026-12-27T23:30:00Z', 'UTC')).toBe('2026-12-21')
    expect(week('2026-12-28T04:30:00Z', 'America/New_York')).toBe('2026-12-21')
  })
})
