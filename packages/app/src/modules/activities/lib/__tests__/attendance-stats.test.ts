import { describe, expect, it } from '@jest/globals'
import {
  ATTENDANCE_STATS_MAX_SEASON_DAYS,
  entriesByGroup,
  groupSummaries,
  overviewOf,
  pageOf,
  poolBlocks,
  sortGroupRows,
  unsettledCounts,
  calendarPeriods,
  countedEntries,
  defaultSeason,
  groupStats,
  heldDuring,
  isFading,
  listedChildren,
  missedSessions,
  percentOf,
  personGroupStats,
  readWindowStart,
  seasonOf,
  sortChildren,
  tally,
  unsettledSessions,
  upToToday,
  type CountedEntry,
  type PeriodBlock,
  type StatsMark,
  type StatsParticipantPeriod,
  type StatsSession,
} from '../attendance-stats'

const TZ = 'Europe/Warsaw'
const G1 = 'group-1'
const G2 = 'group-2'

function session(id: string, startAt: string, status: StatsSession['status'] = 'done', groupId = G1): StatsSession {
  const start = new Date(startAt)
  return { id, groupId, status, startAt: start, endAt: new Date(start.getTime() + 90 * 60_000) }
}

function mark(
  occurrenceId: string,
  personId: string,
  actual: StatsMark['actual'],
  extra: Partial<StatsMark> = {},
): StatsMark {
  return { occurrenceId, personId, actual, declared: 'unknown', declarationStatus: 'final', declaredAt: null, ...extra }
}

function member(
  personId: string,
  validFrom: string,
  validTo: string | null = null,
  groupId = G1,
): StatsParticipantPeriod {
  return { groupId, personId, validFrom, validTo }
}

function entry(date: string, attended: boolean, excused = false, personId = 'p1', id = date): CountedEntry {
  return {
    occurrenceId: id,
    groupId: G1,
    personId,
    date,
    startAt: new Date(`${date}T16:00:00Z`),
    attended,
    excused,
  }
}

describe('percentOf', () => {
  it('rounds half up to a whole percent and has no rate without a counted session', () => {
    expect(percentOf(0, 0)).toBeNull()
    expect(percentOf(1, 8)).toBe(13) // 12.5 → 13
    expect(percentOf(1, 3)).toBe(33)
    expect(percentOf(2, 3)).toBe(67)
    expect(percentOf(4, 4)).toBe(100)
    expect(percentOf(0, 5)).toBe(0)
  })
})

describe('periods and seasons', () => {
  it('gives this month to today, the whole last month and the 28 days ending today', () => {
    expect(calendarPeriods('2026-03-10')).toEqual({
      thisMonth: { from: '2026-03-01', to: '2026-03-10' },
      lastMonth: { from: '2026-02-01', to: '2026-02-28' },
      last4Weeks: { from: '2026-02-11', to: '2026-03-10' },
    })
    expect(calendarPeriods('2026-01-05').lastMonth).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  })

  it('defaults to the September–August season containing today', () => {
    expect(defaultSeason('2026-12-17')).toEqual({ from: '2026-09-01', to: '2027-08-31' })
    expect(defaultSeason('2026-09-01')).toEqual({ from: '2026-09-01', to: '2027-08-31' })
    expect(defaultSeason('2026-08-31')).toEqual({ from: '2025-09-01', to: '2026-08-31' })
  })

  it('takes a started season of at most 400 days, else the default', () => {
    expect(seasonOf('2026-12-17', { from: '2026-08-15', to: '2027-06-30' })).toEqual({
      from: '2026-08-15',
      to: '2027-06-30',
      source: 'season',
    })
    // A season that ended keeps its own range.
    expect(seasonOf('2026-12-17', { from: '2025-09-01', to: '2026-06-30' }).source).toBe('season')
    // Starts after today.
    expect(seasonOf('2026-12-17', { from: '2027-01-01', to: '2027-06-30' })).toEqual({
      from: '2026-09-01',
      to: '2027-08-31',
      source: 'default',
    })
    // Too long.
    expect(seasonOf('2026-12-17', { from: '2026-01-01', to: '2027-02-05' }).source).toBe('default')
    expect(ATTENDANCE_STATS_MAX_SEASON_DAYS).toBe(400)
    // Exactly 400 days is used.
    expect(seasonOf('2026-12-17', { from: '2026-01-01', to: '2027-02-04' }).source).toBe('season')
    // Inverted.
    expect(seasonOf('2026-12-17', { from: '2026-09-01', to: '2026-08-01' }).source).toBe('default')
    // None.
    expect(seasonOf('2026-12-17', null).source).toBe('default')
  })

  it('cuts a range at today', () => {
    expect(upToToday({ from: '2026-09-01', to: '2027-08-31' }, '2026-12-17')).toEqual({
      from: '2026-09-01',
      to: '2026-12-17',
    })
    expect(upToToday({ from: '2025-09-01', to: '2026-06-30' }, '2026-12-17')).toEqual({
      from: '2025-09-01',
      to: '2026-06-30',
    })
  })

  it('reads from the earliest season start, last month or the fading window', () => {
    expect(readWindowStart([{ from: '2026-09-01', to: '2027-08-31' }], '2026-12-17')).toBe('2026-09-01')
    expect(readWindowStart([], '2026-12-17')).toBe('2026-11-01')
    expect(readWindowStart([], '2026-03-01')).toBe('2026-02-01')
    expect(readWindowStart([{ from: '2026-12-10', to: '2027-06-30' }], '2026-12-26')).toBe('2026-11-01')
    expect(readWindowStart([], '2026-03-31')).toBe('2026-02-01')
    expect(readWindowStart([], '2026-03-30')).toBe('2026-02-01')
  })
})

describe('countedEntries', () => {
  const sessions = [
    session('s1', '2026-12-01T16:00:00Z'),
    session('s2', '2026-12-03T16:00:00Z'),
    session('planned', '2026-12-05T16:00:00Z', 'planned'),
    session('cancelled', '2026-12-06T16:00:00Z', 'cancelled'),
    // 23:30 on 31 Oct in Warsaw is already 1 Nov? No: 22:30Z on 31 Oct is 23:30 in Warsaw (CET), still 31 Oct.
    session('edge', '2026-10-31T22:30:00Z'),
    // 23:30Z on 31 Oct is 00:30 on 1 Nov in Warsaw.
    session('edge2', '2026-10-31T23:30:00Z'),
  ]

  it('keeps marks on settled sessions inside a participant period, late as attended, excused by isExcused', () => {
    const marks = [
      mark('s1', 'p1', 'present'),
      mark('s1', 'p2', 'late'),
      mark('s1', 'p3', 'absent', {
        declared: 'no',
        declarationStatus: 'final',
        declaredAt: new Date('2026-11-30T10:00:00Z'),
      }),
      mark('s1', 'guest', 'present'),
      mark('s2', 'p1', 'absent'),
      // Declared "no" after the start: not excused.
      mark('s2', 'p3', 'absent', { declared: 'no', declaredAt: new Date('2026-12-03T17:00:00Z') }),
      mark('planned', 'p1', 'present'),
      mark('cancelled', 'p1', 'present'),
      mark('unknown-session', 'p1', 'present'),
    ]
    const periods = [member('p1', '2026-09-01'), member('p2', '2026-09-01'), member('p3', '2026-09-01')]
    const entries = countedEntries(sessions, marks, periods, TZ)
    expect(entries.map((item) => [item.occurrenceId, item.personId, item.date, item.attended, item.excused])).toEqual([
      ['s1', 'p1', '2026-12-01', true, false],
      ['s1', 'p2', '2026-12-01', true, false],
      ['s1', 'p3', '2026-12-01', false, true],
      ['s2', 'p1', '2026-12-03', false, false],
      ['s2', 'p3', '2026-12-03', false, false],
    ])
  })

  it('compares the membership window with the club-zone day the session ran; two periods both count', () => {
    const marks = [
      mark('edge', 'joiner', 'present'),
      mark('edge2', 'joiner', 'present'),
      mark('s1', 'leaver', 'present'),
      mark('s2', 'leaver', 'present'),
      mark('s1', 'back', 'present'),
      mark('s2', 'back', 'present'),
      mark('s1', 'other-group', 'present'),
    ]
    const periods = [
      member('joiner', '2026-11-01'),
      member('leaver', '2026-09-01', '2026-12-02'),
      member('back', '2026-09-01', '2026-11-30'),
      member('back', '2026-12-03'),
      member('other-group', '2026-09-01', null, G2),
    ]
    const entries = countedEntries(sessions, marks, periods, TZ)
    expect(entries.map((item) => `${item.occurrenceId}:${item.personId}`)).toEqual([
      'edge2:joiner',
      's1:leaver',
      's2:back',
    ])
  })
})

describe('tally, fading and missed sessions', () => {
  const entries = [
    entry('2026-12-01', true),
    entry('2026-12-03', false, true),
    entry('2026-12-08', false),
    entry('2026-11-20', true),
  ]

  it('pools a range: counted, attended, excused and the rounded percentages', () => {
    expect(tally(entries, { from: '2026-12-01', to: '2026-12-17' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-17',
      counted: 3,
      attended: 1,
      excused: 1,
      ratePct: 33,
      excusedPct: 33,
    })
    expect(tally(entries, { from: '2026-10-01', to: '2026-10-31' })).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
      counted: 0,
      attended: 0,
      excused: 0,
      ratePct: null,
      excusedPct: null,
    })
  })

  it('flags below half with at least 3 sessions; exactly half or fewer sessions is not fading', () => {
    const block = (counted: number, attended: number): PeriodBlock => ({
      from: '2026-11-20',
      to: '2026-12-17',
      counted,
      attended,
      excused: 0,
      ratePct: percentOf(attended, counted),
      excusedPct: 0,
    })
    expect(isFading(block(3, 1))).toBe(true)
    expect(isFading(block(2, 0))).toBe(false)
    expect(isFading(block(4, 2))).toBe(false)
    expect(isFading(block(5, 2))).toBe(true)
    expect(isFading(block(0, 0))).toBe(false)
  })

  it('lists the missed sessions of a range by start, excused ones marked', () => {
    const same = [
      { ...entry('2026-12-08', false, false, 'p1', 'b'), startAt: new Date('2026-12-08T16:00:00Z') },
      { ...entry('2026-12-08', false, false, 'p1', 'a'), startAt: new Date('2026-12-08T16:00:00Z') },
    ]
    expect(missedSessions([...entries, ...same], { from: '2026-12-01', to: '2026-12-17' })).toEqual([
      { occurrenceId: '2026-12-03', startAt: '2026-12-03T16:00:00.000Z', excused: true },
      { occurrenceId: '2026-12-08', startAt: '2026-12-08T16:00:00.000Z', excused: false },
      { occurrenceId: 'a', startAt: '2026-12-08T16:00:00.000Z', excused: false },
      { occurrenceId: 'b', startAt: '2026-12-08T16:00:00.000Z', excused: false },
    ])
  })
})

describe('unsettledSessions', () => {
  it('lists planned sessions that ended, inside their season, by start', () => {
    const now = new Date('2026-12-17T12:00:00Z')
    const sessions = [
      session('later', '2026-12-10T16:00:00Z', 'planned'),
      session('b', '2026-12-05T16:00:00Z', 'planned'),
      session('a', '2026-12-05T16:00:00Z', 'planned'),
      session('running', '2026-12-17T11:00:00Z', 'planned'),
      session('future', '2026-12-20T16:00:00Z', 'planned'),
      session('done', '2026-12-04T16:00:00Z', 'done'),
      session('cancelled', '2026-12-04T16:00:00Z', 'cancelled'),
      session('before-season', '2026-08-20T16:00:00Z', 'planned'),
      session('no-season', '2026-12-04T16:00:00Z', 'planned', G2),
    ]
    const seasons = new Map([[G1, { from: '2026-09-01', to: '2026-12-17' }]])
    expect(unsettledSessions(sessions, seasons, now, TZ)).toEqual([
      { occurrenceId: 'a', groupId: G1, startAt: '2026-12-05T16:00:00.000Z' },
      { occurrenceId: 'b', groupId: G1, startAt: '2026-12-05T16:00:00.000Z' },
      { occurrenceId: 'later', groupId: G1, startAt: '2026-12-10T16:00:00.000Z' },
    ])
  })
})

describe('groupStats and the children list', () => {
  const today = '2026-12-17'
  const periods = [
    member('steady', '2026-09-01'),
    member('fading', '2026-09-01'),
    member('newcomer', '2026-12-10'),
    member('leaver', '2026-09-01', '2026-12-10'),
    member('future', '2026-12-20'),
    member('other', '2026-09-01', null, G2),
    member('steady', '2026-09-01'),
  ]

  it('lists children with a membership open today, once each', () => {
    expect(listedChildren(G1, periods, today)).toEqual(['steady', 'fading', 'newcomer'])
  })

  it('pools the group, gives each listed child their periods, fading and missed sessions', () => {
    const at = (personId: string, date: string, attended: boolean, groupId = G1): CountedEntry => ({
      ...entry(date, attended, false, personId, `${date}-${personId}`),
      groupId,
    })
    const entries = [
      at('steady', '2026-12-01', true),
      at('steady', '2026-12-08', true),
      at('steady', '2026-12-15', true),
      at('steady', '2026-11-10', true),
      at('fading', '2026-12-01', false),
      at('fading', '2026-12-08', false),
      at('fading', '2026-12-15', true),
      at('fading', '2026-10-10', true),
      at('newcomer', '2026-12-15', false),
      at('leaver', '2026-12-01', false),
      at('other', '2026-12-01', true, G2),
    ]
    const stats = groupStats(G1, entries, periods, { from: '2026-09-01', to: '2027-08-31' }, today)
    expect(stats.thisMonth).toMatchObject({ counted: 8, attended: 4, ratePct: 50 })
    expect(stats.lastMonth).toMatchObject({ from: '2026-11-01', to: '2026-11-30', counted: 1, attended: 1 })
    expect(stats.season).toMatchObject({ from: '2026-09-01', to: '2026-12-17', counted: 10, attended: 6 })
    expect(stats.children.map((child) => [child.personId, child.fading, child.season.ratePct])).toEqual([
      ['steady', false, 100],
      ['fading', true, 50],
      ['newcomer', false, 0],
    ])
    expect(stats.children[1].missedThisMonth.map((missed) => missed.occurrenceId)).toEqual([
      '2026-12-01-fading',
      '2026-12-08-fading',
    ])
    const lonely = groupStats(G1, [], [member('new', '2026-12-01')], { from: '2026-09-01', to: '2027-08-31' }, today)
    expect(lonely.children[0]).toMatchObject({ personId: 'new', fading: false, missedThisMonth: [] })
    expect(lonely.children[0].season.ratePct).toBeNull()
  })

  it('sorts from the lowest rate of the period, no rate last, ties by name then id', () => {
    const block = (ratePct: number | null): PeriodBlock => ({
      from: '2026-12-01',
      to: '2026-12-17',
      counted: ratePct === null ? 0 : 1,
      attended: 0,
      excused: 0,
      ratePct,
      excusedPct: null,
    })
    const child = (personId: string, displayName: string, season: number | null, thisMonth: number | null) => ({
      personId,
      displayName,
      season: block(season),
      thisMonth: block(thisMonth),
      lastMonth: block(null),
    })
    const children = [
      child('d', 'Dora', null, 10),
      child('c', 'Cleo', 90, null),
      child('b2', 'Ben', 40, 20),
      child('b1', 'Ben', 40, 20),
      child('a', 'Ada', 40, 30),
      child('e', 'Eve', null, null),
    ]
    expect(sortChildren(children, 'season').map((item) => item.personId)).toEqual(['a', 'b1', 'b2', 'c', 'd', 'e'])
    expect(sortChildren(children, 'thisMonth').map((item) => item.personId)).toEqual(['d', 'b1', 'b2', 'a', 'c', 'e'])
  })
})

describe('phase 2: pooling across groups, the Start card and the staff list', () => {
  const inGroup = (groupId: string, value: CountedEntry): CountedEntry => ({ ...value, groupId })
  const today = '2026-12-17'
  const entries = [
    inGroup(G1, entry('2026-12-02', true, false, 'p1', 'a')),
    inGroup(G1, entry('2026-12-02', false, true, 'p2', 'b')),
    inGroup(G1, entry('2026-10-01', true, false, 'p1', 'c')),
    inGroup(G2, entry('2026-12-03', false, false, 'p3', 'd')),
    // Before G2's season: never in its numbers.
    inGroup(G2, entry('2026-08-20', true, false, 'p3', 'e')),
  ]
  const seasons = new Map([
    [G1, { from: '2026-09-01', to: '2027-08-31' }],
    [G2, { from: '2026-11-01', to: '2027-06-30' }],
    ['group-empty', { from: '2026-09-01', to: '2027-08-31' }],
  ])

  it('pools blocks over the widest range and falls back without a block', () => {
    const one: PeriodBlock = tally([entries[0]], { from: '2026-12-01', to: '2026-12-17' })
    const two: PeriodBlock = tally([entries[3]], { from: '2026-11-01', to: '2026-12-20' })
    expect(poolBlocks([one, two], { from: 'x', to: 'y' })).toEqual({
      from: '2026-11-01',
      to: '2026-12-20',
      counted: 2,
      attended: 1,
      excused: 0,
      ratePct: 50,
      excusedPct: 0,
    })
    expect(poolBlocks([two, one], { from: 'x', to: 'y' })).toMatchObject({ from: '2026-11-01', to: '2026-12-20' })
    expect(poolBlocks([], { from: '2026-12-01', to: '2026-12-17' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-17',
      counted: 0,
      attended: 0,
      excused: 0,
      ratePct: null,
      excusedPct: null,
    })
  })

  it('groups entries by group', () => {
    const byGroup = entriesByGroup(entries)
    expect(byGroup.get(G1)?.map((value) => value.occurrenceId)).toEqual(['a', 'b', 'c'])
    expect(byGroup.get(G2)?.map((value) => value.occurrenceId)).toEqual(['d', 'e'])
  })

  it('summarises each group in its own season and pools them on the Start card', () => {
    const summaries = groupSummaries(entries, seasons, today)
    expect(summaries.get(G1)).toMatchObject({
      thisMonth: { counted: 2, attended: 1, excused: 1, ratePct: 50, excusedPct: 50 },
      season: { from: '2026-09-01', to: today, counted: 3, attended: 2, ratePct: 67 },
    })
    expect(summaries.get(G2)).toMatchObject({
      thisMonth: { counted: 1, attended: 0, ratePct: 0 },
      season: { from: '2026-11-01', to: today, counted: 1, attended: 0 },
    })
    expect(summaries.get('group-empty')).toMatchObject({ thisMonth: { counted: 0, ratePct: null } })
    const overview = overviewOf(summaries, today)
    expect(overview.thisMonth).toEqual({
      from: '2026-12-01',
      to: today,
      counted: 3,
      attended: 1,
      excused: 1,
      ratePct: 33,
      excusedPct: 33,
    })
    expect(overview.season).toMatchObject({ from: '2026-09-01', to: today, counted: 4, attended: 2, ratePct: 50 })
  })

  it('gives a coach without groups an empty card over the default season', () => {
    const overview = overviewOf(new Map(), today)
    expect(overview.thisMonth).toMatchObject({ from: '2026-12-01', to: today, counted: 0, ratePct: null })
    expect(overview.season).toMatchObject({ from: '2026-09-01', to: today, counted: 0, ratePct: null })
  })

  it('counts unsettled sessions per group', () => {
    const counts = unsettledCounts([
      { occurrenceId: '1', groupId: G1, startAt: 'a' },
      { occurrenceId: '2', groupId: G1, startAt: 'b' },
      { occurrenceId: '3', groupId: G2, startAt: 'c' },
    ])
    expect([...counts]).toEqual([
      [G1, 2],
      [G2, 1],
    ])
  })

  it('sorts the staff list by section, group and id', () => {
    const rows = [
      { groupId: '2', groupName: 'U10', sectionName: 'Pool' },
      { groupId: '3', groupName: 'U12', sectionName: 'Academy' },
      { groupId: '1', groupName: 'U10', sectionName: 'Pool' },
      { groupId: '4', groupName: 'U08', sectionName: 'Academy' },
    ]
    expect(sortGroupRows(rows).map((row) => row.groupId)).toEqual(['4', '3', '1', '2'])
  })

  it('pages a list (S6.4)', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    expect(pageOf(items, 1, 2)).toEqual({ items: ['a', 'b'], total: 5, page: 1, pageSize: 2, totalPages: 3 })
    expect(pageOf(items, 3, 2).items).toEqual(['e'])
    expect(pageOf(items, 4, 2).items).toEqual([])
    expect(pageOf([], 1, 50)).toEqual({ items: [], total: 0, page: 1, pageSize: 50, totalPages: 0 })
  })
})

describe('the person view (phase 3, #1707)', () => {
  const today = '2026-12-17'
  const season = { from: '2026-09-01', to: '2027-08-31' }

  it('finds the groups whose participant period overlaps the range, open or closed', () => {
    const periods = [member('p1', '2026-09-01', '2026-10-31'), member('p1', '2026-11-01', null, G2)]
    expect(heldDuring(periods, G1, 'p1', { from: '2026-09-01', to: today })).toBe(true)
    expect(heldDuring(periods, G2, 'p1', { from: '2026-09-01', to: today })).toBe(true)
    expect(heldDuring(periods, G1, 'p1', { from: '2026-11-01', to: today })).toBe(false)
    expect(heldDuring(periods, G2, 'p1', { from: '2026-09-01', to: '2026-10-31' })).toBe(false)
    expect(heldDuring(periods, G1, 'p2', { from: '2026-09-01', to: today })).toBe(false)
  })

  it('counts only the person’s own entries in the group: periods and missed sessions, nothing else', () => {
    const at = (personId: string, date: string, attended: boolean, excused = false, groupId = G1): CountedEntry => ({
      ...entry(date, attended, excused, personId, `${date}-${personId}`),
      groupId,
    })
    const entries = [
      at('p1', '2026-12-01', false, true),
      at('p1', '2026-12-08', true),
      at('p1', '2026-12-15', false),
      at('p1', '2026-11-10', true),
      at('p1', '2026-10-10', true),
      at('p2', '2026-12-01', false),
      at('p1', '2026-12-02', false, false, G2),
    ]
    const stats = personGroupStats(G1, 'p1', entries, season, today)
    expect(Object.keys(stats).sort()).toEqual(['lastMonth', 'missedThisMonth', 'season', 'thisMonth'])
    expect(stats.thisMonth).toMatchObject({ counted: 3, attended: 1, excused: 1, ratePct: 33, excusedPct: 33 })
    expect(stats.lastMonth).toMatchObject({ counted: 1, attended: 1, ratePct: 100 })
    expect(stats.season).toMatchObject({ from: '2026-09-01', to: today, counted: 5, attended: 3, ratePct: 60 })
    expect(stats.missedThisMonth).toEqual([
      { occurrenceId: '2026-12-01-p1', startAt: '2026-12-01T16:00:00.000Z', excused: true },
      { occurrenceId: '2026-12-15-p1', startAt: '2026-12-15T16:00:00.000Z', excused: false },
    ])
    expect(personGroupStats(G2, 'p2', entries, season, today).season).toMatchObject({ counted: 0, ratePct: null })
  })
})
