import { describe, expect, it } from '@jest/globals'
import {
  datesFrom,
  datesToCreate,
  isoWeekday,
  isoWeekdayOf,
  refusedDates,
  rfcWeekday,
  ruleInterval,
  ruleWeekdays,
  seriesDates,
  seriesStart,
  seriesStatus,
  seriesTimeValid,
  seriesTotals,
  withExdates,
  type SeriesPattern,
} from '../rental-series'

const ZONE = 'Europe/Warsaw'

// Tuesdays from 2027-09-07 to 2028-06-27 (the J-SR01 season).
const SEASON: SeriesPattern = { weekdays: [2], interval: 1, startsOn: '2027-09-07', endsOn: '2028-06-27', exdates: [] }

describe('weekdays', () => {
  it('maps ISO weekdays to RFC weekdays and back', () => {
    expect(rfcWeekday(1)).toBe('MO')
    expect(rfcWeekday(7)).toBe('SU')
    expect(rfcWeekday(0)).toBeNull()
    expect(rfcWeekday(8)).toBeNull()
    expect(rfcWeekday(1.5)).toBeNull()
    expect(isoWeekday('TU')).toBe(2)
    expect(isoWeekdayOf('2027-09-07')).toBe(2)
  })
})

describe('seriesDates', () => {
  it('lists every Tuesday of the season', () => {
    const result = seriesDates(SEASON)
    if (!result.ok) throw new Error('expected dates')
    expect(result.dates).toHaveLength(43)
    expect(result.dates[0]).toBe('2027-09-07')
    expect(result.dates.at(-1)).toBe('2028-06-27')
    expect(result.rule).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      byDay: ['TU'],
      until: '2028-06-27',
      count: null,
      exdates: [],
    })
  })

  it('leaves out the exceptions, sorted once, and follows the interval and several weekdays', () => {
    const result = seriesDates({
      weekdays: [4, 2, 2],
      interval: 2,
      startsOn: '2027-09-07',
      endsOn: '2027-09-30',
      exdates: ['2027-09-23', '2027-09-09', '2027-09-23'],
    })
    if (!result.ok) throw new Error('expected dates')
    expect(result.rule.byDay).toEqual(['TU', 'TH'])
    expect(result.rule.exdates).toEqual(['2027-09-09', '2027-09-23'])
    expect(result.dates).toEqual(['2027-09-07', '2027-09-21'])
  })

  it.each([
    ['no weekday', { weekdays: [] }],
    ['an unknown weekday', { weekdays: [9] }],
    ['interval 0', { interval: 0 }],
    ['interval 5', { interval: 5 }],
    ['a fractional interval', { interval: 1.5 }],
    ['an unreal date', { endsOn: '2027-02-30' }],
    ['an unreal exception', { exdates: ['2027-13-01'] }],
    ['an end before the start', { endsOn: '2027-09-01' }],
  ])('refuses %s as an invalid pattern', (_label, change) => {
    expect(seriesDates({ ...SEASON, ...change })).toEqual({ ok: false, code: 'rental_series_pattern_invalid' })
  })

  it('refuses more than 300 days and more than 150 dates', () => {
    expect(seriesDates({ ...SEASON, endsOn: '2028-07-04' })).toEqual({ ok: false, code: 'rental_series_too_long' })
    expect(seriesDates({ ...SEASON, weekdays: [1, 2, 3, 4, 5] })).toEqual({
      ok: false,
      code: 'rental_series_too_long',
    })
  })

  it('refuses a pattern whose exceptions leave no date', () => {
    expect(
      seriesDates({
        weekdays: [2],
        interval: 1,
        startsOn: '2027-09-07',
        endsOn: '2027-09-07',
        exdates: ['2027-09-07'],
      }),
    ).toEqual({ ok: false, code: 'rental_series_empty' })
  })
})

describe('withExdates', () => {
  it('adds the skipped dates sorted and once', () => {
    const result = seriesDates({ ...SEASON, exdates: ['2027-10-12'] })
    if (!result.ok) throw new Error('expected dates')
    expect(withExdates(result.rule, ['2027-12-28', '2027-10-12', '2027-09-14']).exdates).toEqual([
      '2027-09-14',
      '2027-10-12',
      '2027-12-28',
    ])
  })
})

describe('seriesStart and seriesTimeValid', () => {
  it('reads the wall time in the club zone, summer and winter', () => {
    expect(seriesStart('2027-09-07', '19:00', ZONE).toISOString()).toBe('2027-09-07T17:00:00.000Z')
    expect(seriesStart('2027-12-07', '19:00', ZONE).toISOString()).toBe('2027-12-07T18:00:00.000Z')
  })

  it('accepts only HH:MM wall times', () => {
    expect(seriesTimeValid('19:00')).toBe(true)
    expect(seriesTimeValid('19:00:00')).toBe(false)
    expect(seriesTimeValid('25:00')).toBe(false)
    expect(seriesTimeValid('7:00')).toBe(false)
  })
})

describe('refusedDates and datesToCreate', () => {
  const dates = [
    { date: '2027-09-07', issues: [] },
    { date: '2027-09-14', issues: [{ code: 'rental_conflict' }] },
    { date: '2027-09-21', issues: [{ code: 'place_closed' }] },
    { date: '2027-09-28', issues: [] },
  ]

  it('refuses every date with an issue that was not skipped', () => {
    expect(refusedDates(dates, new Set(['2027-09-14'])).map((date) => date.date)).toEqual(['2027-09-21'])
    expect(refusedDates(dates, new Set(['2027-09-14', '2027-09-21']))).toEqual([])
  })

  it('creates the free dates that were not skipped', () => {
    expect(datesToCreate(dates, new Set(['2027-09-28'])).map((date) => date.date)).toEqual(['2027-09-07'])
  })
})

describe('seriesStatus', () => {
  const now = new Date('2028-02-10T12:00:00.000Z')
  const past = new Date('2028-02-01T18:00:00.000Z')
  const ahead = new Date('2028-02-15T18:00:00.000Z')

  it('is active while a date ahead holds its slot', () => {
    expect(seriesStatus(null, [{ status: 'confirmed', startsAt: ahead }], now)).toBe('active')
    expect(seriesStatus(now, [{ status: 'requested', startsAt: ahead }], now)).toBe('active')
  })

  it('is cancelled after cancel-from left nothing, ended otherwise', () => {
    const dates = [
      { status: 'done' as const, startsAt: past },
      { status: 'cancelled_free' as const, startsAt: ahead },
      { status: 'confirmed' as const, startsAt: past },
    ]
    expect(seriesStatus(now, dates, now)).toBe('cancelled')
    expect(seriesStatus(null, dates, now)).toBe('ended')
  })
})

describe('datesFrom', () => {
  it('takes the dates holding their slot on or after the club date', () => {
    const dates = [
      { id: 'a', status: 'confirmed' as const, startsAt: new Date('2028-02-08T18:00:00.000Z') },
      // 2028-02-15 00:30 in Warsaw is still 2028-02-14 23:30 UTC.
      { id: 'b', status: 'requested' as const, startsAt: new Date('2028-02-14T23:30:00.000Z') },
      { id: 'c', status: 'cancelled_free' as const, startsAt: new Date('2028-02-22T18:00:00.000Z') },
      { id: 'd', status: 'confirmed' as const, startsAt: new Date('2028-02-22T18:00:00.000Z') },
    ]
    expect(datesFrom(dates, '2028-02-15', ZONE).map((date) => date.id)).toEqual(['b', 'd'])
  })
})

describe('seriesTotals', () => {
  it('sums the owed dates and the part still open', () => {
    expect(
      seriesTotals([
        { status: 'requested', amount: 100, chargeState: 'open' },
        { status: 'confirmed', amount: 200, chargeState: 'paid' },
        { status: 'cancelled_late', amount: 300, chargeState: 'partially_paid' },
        { status: 'cancelled_free', amount: 400, chargeState: 'cancelled' },
        { status: 'requested', amount: 50, chargeState: 'none' },
        { status: 'confirmed', amount: 70, chargeState: 'none' },
        { status: 'no_show', amount: 10, chargeState: 'forfeited' },
      ]),
    ).toEqual({ total: 730, open: 450 })
  })
})

describe('stored rule reads', () => {
  it('reads the weekdays and the interval of a stored rule', () => {
    expect(ruleWeekdays('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20280627')).toEqual([2, 4])
    expect(ruleInterval('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20280627')).toBe(2)
  })

  it('falls back for an unreadable rule', () => {
    expect(ruleWeekdays('FREQ=DAILY')).toEqual([])
    expect(ruleInterval('FREQ=DAILY')).toBe(1)
    // REQ-AD11 (#1503): facilities never opt in to daily rules, so even a daily rule with an end is unreadable here.
    expect(ruleWeekdays('FREQ=DAILY;UNTIL=20270709')).toEqual([])
  })
})
