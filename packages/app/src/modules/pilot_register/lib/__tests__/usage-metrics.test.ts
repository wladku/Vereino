import { describe, expect, it } from '@jest/globals'
import {
  USAGE_BACKFILL_DEFAULT_DAYS,
  USAGE_BACKFILL_MAX_DAYS,
  USAGE_CATCH_UP_DAYS,
  absentEventMetrics,
  clubDayBounds,
  parseBackfillDays,
  sanitizeUsageCounts,
  storedKey,
  usageBackfillDays,
  usageRunDays,
} from '../usage-metrics'

const ALL = ['people', 'activities', 'communication', 'payments'] as const

function storedDay(day: string, metrics: string[]): string[] {
  return metrics.map((metric) => storedKey(day, metric))
}

describe('usageRunDays', () => {
  it('asks every module yesterday and the event modules for 6 earlier days without rows', () => {
    expect(USAGE_CATCH_UP_DAYS).toBe(7)
    const days = usageRunDays('2027-03-10', ALL, new Set())
    expect(days[0]).toEqual({ day: '2027-03-09', rolling: true, modules: [...ALL] })
    expect(days.slice(1).map((entry) => entry.day)).toEqual([
      '2027-03-08',
      '2027-03-07',
      '2027-03-06',
      '2027-03-05',
      '2027-03-04',
      '2027-03-03',
    ])
    for (const entry of days.slice(1)) {
      expect(entry).toMatchObject({ rolling: false, modules: ['activities', 'communication', 'payments'] })
    }
  })

  it('asks a catch-up day only the modules with a missing event metric', () => {
    const complete = ['charges.issued', 'payments.recorded', 'messages.staff', 'messages.family']
    const activities = [
      'sessions.held',
      'sessions.attendance_recorded',
      'sessions.cancelled',
      'attendance.family_declarations',
      'club_events.created',
    ]
    const stored = new Set([
      ...storedDay('2027-03-08', [...complete, ...activities]),
      ...storedDay('2027-03-07', [...complete, 'sessions.held']),
      ...['2027-03-06', '2027-03-05', '2027-03-04', '2027-03-03'].flatMap((day) =>
        storedDay(day, [...complete, ...activities]),
      ),
    ])
    expect(usageRunDays('2027-03-10', ALL, stored)).toEqual([
      { day: '2027-03-09', rolling: true, modules: [...ALL] },
      { day: '2027-03-07', rolling: false, modules: ['activities'] },
    ])
  })

  it('asks nothing without a registered module', () => {
    expect(usageRunDays('2027-03-10', [], new Set())).toEqual([])
    expect(usageRunDays('2027-03-10', ['people'], new Set())).toEqual([
      { day: '2027-03-09', rolling: true, modules: ['people'] },
    ])
  })
})

describe('clubDayBounds', () => {
  it('runs from midnight to the next midnight in the club zone, across a DST change', () => {
    expect(clubDayBounds('2027-01-15', 'Europe/Warsaw')).toEqual({
      from: new Date('2027-01-14T23:00:00.000Z'),
      to: new Date('2027-01-15T23:00:00.000Z'),
    })
    const spring = clubDayBounds('2027-03-28', 'Europe/Warsaw')
    expect(spring.to.getTime() - spring.from.getTime()).toBe(23 * 3600 * 1000)
  })
})

describe('sanitizeUsageCounts', () => {
  it('keeps the module own keys with non-negative integers and names every other key', () => {
    expect(
      sanitizeUsageCounts(
        {
          'sessions.held': 3,
          'sessions.cancelled': 0,
          'payments.recorded': 1,
          'person.id': 4,
          'sessions.attendance_recorded': -1,
          'club_events.created': 1.5,
          'attendance.family_declarations': '2',
        },
        'activities',
        true,
      ),
    ).toEqual({
      values: [
        ['sessions.held', 3],
        ['sessions.cancelled', 0],
      ],
      dropped: [
        'payments.recorded',
        'person.id',
        'sessions.attendance_recorded',
        'club_events.created',
        'attendance.family_declarations',
      ],
    })
    expect(sanitizeUsageCounts({ 'charges.issued': Number.MAX_SAFE_INTEGER + 1 }, 'payments', true).dropped).toEqual([
      'charges.issued',
    ])
  })

  it('drops rolling keys on a catch-up day', () => {
    expect(sanitizeUsageCounts({ 'signins_7d.any': 2 }, 'people', false)).toEqual({
      values: [],
      dropped: ['signins_7d.any'],
    })
    expect(sanitizeUsageCounts({ 'signins_7d.any': 2 }, 'people', true).values).toEqual([['signins_7d.any', 2]])
  })

  it('reads nothing from a value that is not an object', () => {
    for (const raw of [null, undefined, 3, 'x', [['sessions.held', 1]]]) {
      expect(sanitizeUsageCounts(raw, 'activities', true)).toEqual({ values: [], dropped: [] })
    }
  })
})

describe('parseBackfillDays', () => {
  it('defaults to 90 and accepts whole numbers 1–365', () => {
    expect(USAGE_BACKFILL_DEFAULT_DAYS).toBe(90)
    expect(USAGE_BACKFILL_MAX_DAYS).toBe(365)
    expect(parseBackfillDays(undefined)).toBe(90)
    expect(parseBackfillDays('1')).toBe(1)
    expect(parseBackfillDays(' 365 ')).toBe(365)
  })

  it('refuses anything else', () => {
    for (const raw of ['0', '366', '-3', '2.5', 'ninety', '', '1e2']) expect(parseBackfillDays(raw)).toBeNull()
  })
})

describe('usageBackfillDays', () => {
  const EVENT_MODULES = ['activities', 'communication', 'payments']

  it('asks the event modules for every day before today, never a rolling metric', () => {
    const days = usageBackfillDays('2027-03-10', 3, ALL, new Set())
    expect(days).toEqual([
      { day: '2027-03-09', rolling: false, modules: EVENT_MODULES },
      { day: '2027-03-08', rolling: false, modules: EVENT_MODULES },
      { day: '2027-03-07', rolling: false, modules: EVENT_MODULES },
    ])
    expect(usageBackfillDays('2027-03-10', 90, ALL, new Set())).toHaveLength(90)
    expect(usageBackfillDays('2027-03-10', 90, ['people'], new Set())).toEqual([])
  })

  it('plans nothing for days whose event metrics are stored', () => {
    const events = [
      'sessions.held',
      'sessions.attendance_recorded',
      'sessions.cancelled',
      'attendance.family_declarations',
      'club_events.created',
      'messages.staff',
      'messages.family',
      'charges.issued',
      'payments.recorded',
    ]
    const stored = new Set([
      ...storedDay('2027-03-09', events),
      ...storedDay(
        '2027-03-08',
        events.filter((metric) => metric !== 'messages.family'),
      ),
    ])
    expect(usageBackfillDays('2027-03-10', 2, ALL, stored)).toEqual([
      { day: '2027-03-08', rolling: false, modules: ['communication'] },
    ])
    expect(usageBackfillDays('2027-03-10', 1, ALL, stored)).toEqual([])
  })
})

describe('absentEventMetrics', () => {
  it('names the event metrics of the modules that are not registered', () => {
    expect(absentEventMetrics(ALL)).toEqual([])
    expect(absentEventMetrics(['people', 'activities'])).toEqual([
      'messages.staff',
      'messages.family',
      'charges.issued',
      'payments.recorded',
    ])
  })
})
