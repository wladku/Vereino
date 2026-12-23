import { describe, expect, it } from '@jest/globals'
import {
  UPCOMING_SESSIONS,
  groupSeriesPlaceIds,
  publicScheduleBlock,
  publicSession,
  seriesDailySpan,
  seriesWeekdays,
  shortTime,
  type PublicSeriesRow,
  type PublicSessionRow,
} from '../public-schedule'

const ZONE = 'Europe/Warsaw'
const places = new Map([['pool', 'Pływalnia miejska']])

const series = (overrides: Partial<PublicSeriesRow>): PublicSeriesRow => ({
  id: 'a1',
  groupId: 'g1',
  recurrenceRule: 'FREQ=WEEKLY;BYDAY=TH,TU',
  startsOn: '2026-09-01',
  endsOn: null,
  defaultStartTime: '17:00:00',
  defaultEndTime: '18:00:00',
  defaultPlaceId: 'pool',
  ...overrides,
})

// 17:00–18:00 in Warsaw (CET, UTC+1) in November.
const session = (date: string, overrides: Partial<PublicSessionRow> = {}): PublicSessionRow => ({
  activityId: 'a1',
  groupId: 'g1',
  startAt: new Date(`${date}T16:00:00Z`),
  endAt: new Date(`${date}T17:00:00Z`),
  placeId: 'pool',
  status: 'planned',
  ...overrides,
})

describe('shortTime and seriesWeekdays', () => {
  it('shortens a stored time to hours and minutes', () => {
    expect(shortTime('17:00:00')).toBe('17:00')
  })

  it('reads the weekdays of a rule in week order', () => {
    expect(seriesWeekdays('FREQ=WEEKLY;BYDAY=TH,TU\nEXDATE:20261110')).toEqual(['TU', 'TH'])
  })

  it('has no weekdays for a one-off activity or an unreadable rule', () => {
    expect(seriesWeekdays(null)).toEqual([])
    expect(seriesWeekdays('FREQ=DAILY')).toEqual([])
  })

  it('has every weekday for a daily rule (DD-AD10)', () => {
    expect(seriesWeekdays('FREQ=DAILY;UNTIL=20270709')).toEqual(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])
  })
})

describe('seriesDailySpan', () => {
  it('spans a daily series from its first day to the earlier of its rule end and its last day', () => {
    expect(seriesDailySpan('FREQ=DAILY;UNTIL=20270709', '2027-07-05', null)).toEqual({
      from: '2027-07-05',
      to: '2027-07-09',
    })
    expect(seriesDailySpan('FREQ=DAILY;COUNT=5', '2027-07-05', '2027-07-30')).toEqual({
      from: '2027-07-05',
      to: '2027-07-09',
    })
    expect(seriesDailySpan('FREQ=DAILY;UNTIL=20270709', '2027-07-05', '2027-07-07')).toEqual({
      from: '2027-07-05',
      to: '2027-07-07',
    })
  })

  it('is null for a one-off activity, a weekly rule and an unreadable rule', () => {
    expect(seriesDailySpan(null, '2027-07-05', null)).toBeNull()
    expect(seriesDailySpan('FREQ=WEEKLY;BYDAY=MO', '2027-07-05', null)).toBeNull()
    expect(seriesDailySpan('FREQ=DAILY', '2027-07-05', null)).toBeNull()
  })
})

describe('publicSession', () => {
  it('shows the club-zone date, times and place and marks a cancelled session', () => {
    expect(publicSession(session('2026-11-10', { status: 'cancelled' }), places, ZONE)).toEqual({
      date: '2026-11-10',
      startTime: '17:00',
      endTime: '18:00',
      place: 'Pływalnia miejska',
      cancelled: true,
    })
    expect(publicSession(session('2026-11-12', { placeId: 'gone' }), places, ZONE)).toMatchObject({
      place: null,
      cancelled: false,
    })
  })

  it('names the typed venue of a session without a club place (#270)', () => {
    const venue = { name: 'Stadion Wisły Brzezie', address: 'ul. Sportowa 1, Zielony Las' }
    expect(publicSession(session('2026-11-12', { placeId: null, venue }), places, ZONE)).toMatchObject({
      place: 'Stadion Wisły Brzezie',
    })
    expect(publicSession(session('2026-11-12', { placeId: null, venue: null }), places, ZONE)).toMatchObject({
      place: null,
    })
  })
})

describe('publicScheduleBlock', () => {
  it('shows the days, times and place of each series and the next three sessions with a cancellation', () => {
    const sessions = ['2026-11-10', '2026-11-12', '2026-11-17', '2026-11-19'].map((date, index) =>
      session(date, { status: index === 1 ? 'cancelled' : 'planned' }),
    )
    const block = publicScheduleBlock(
      ['g1'],
      [
        series({}),
        series({ id: 'a2', recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO', defaultPlaceId: 'gone' }),
        series({ id: 'a3', recurrenceRule: 'FREQ=WEEKLY;BYDAY=FR', defaultPlaceId: null }),
      ],
      sessions,
      places,
      ZONE,
    )
    expect(block?.groups).toHaveLength(1)
    expect(block?.groups[0].series).toEqual([
      { weekdays: ['MO'], startTime: '17:00', endTime: '18:00', place: null },
      { weekdays: ['TU', 'TH'], startTime: '17:00', endTime: '18:00', place: 'Pływalnia miejska' },
      { weekdays: ['FR'], startTime: '17:00', endTime: '18:00', place: null },
    ])
    expect(block?.groups[0].upcoming.map((item) => [item.date, item.cancelled])).toEqual([
      ['2026-11-10', false],
      ['2026-11-12', true],
      ['2026-11-17', false],
    ])
    expect(block?.groups[0].upcoming).toHaveLength(UPCOMING_SESSIONS)
  })

  it('shows a daily series with its first and last day', () => {
    const block = publicScheduleBlock(
      ['g1'],
      [series({ recurrenceRule: 'FREQ=DAILY;UNTIL=20270709', startsOn: '2027-07-05', defaultStartTime: '09:00:00' })],
      [],
      places,
      ZONE,
    )
    expect(block?.groups[0].series[0]).toMatchObject({
      daily: { from: '2027-07-05', to: '2027-07-09' },
      startTime: '09:00',
    })
  })

  it('orders two series on the same first day by their start time', () => {
    const block = publicScheduleBlock(
      ['g1'],
      [series({ defaultStartTime: '18:00:00' }), series({ id: 'a2', recurrenceRule: 'FREQ=WEEKLY;BYDAY=TU' })],
      [],
      places,
      ZONE,
    )
    expect(block?.groups[0].series.map((item) => item.startTime)).toEqual(['17:00', '18:00'])
  })

  it('leaves out a group with neither series nor sessions, and the block without any group', () => {
    const block = publicScheduleBlock(
      ['g1', 'g2'],
      [series({ recurrenceRule: null })],
      [session('2026-11-10')],
      places,
      ZONE,
    )
    expect(block?.groups.map((item) => item.groupId)).toEqual(['g1'])
    expect(block?.groups[0].series).toEqual([])
    expect(publicScheduleBlock(['g2'], [series({})], [], places, ZONE)).toBeNull()
  })
})

describe('groupSeriesPlaceIds (#1891)', () => {
  it("lists each group's series places once, in page order, leaving out groups without a place", () => {
    const rows = [
      series({ id: 'a1', groupId: 'g2', defaultPlaceId: 'hall' }),
      series({ id: 'a2', groupId: 'g1', defaultPlaceId: 'pool' }),
      series({ id: 'a3', groupId: 'g1', defaultPlaceId: 'hall' }),
      series({ id: 'a4', groupId: 'g1', defaultPlaceId: 'pool' }),
      series({ id: 'a5', groupId: 'g3', defaultPlaceId: null }),
    ]
    expect(groupSeriesPlaceIds(['g1', 'g2', 'g3', 'g4'], rows)).toEqual([
      { groupId: 'g1', placeIds: ['pool', 'hall'] },
      { groupId: 'g2', placeIds: ['hall'] },
    ])
  })

  it('skips a series the schedule block does not list (no weekdays)', () => {
    const rows = [
      series({ id: 'a1', recurrenceRule: null, defaultPlaceId: 'pool' }),
      series({ id: 'a2', recurrenceRule: 'not a rule', defaultPlaceId: 'hall' }),
    ]
    expect(groupSeriesPlaceIds(['g1'], rows)).toEqual([])
  })
})
