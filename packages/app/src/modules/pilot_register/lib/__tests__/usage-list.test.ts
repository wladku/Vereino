import { describe, expect, it } from '@jest/globals'
import { compareUsageItems, filterUsageList, usageListItem, type UsageListItem, type UsageListRow } from '../usage-list'
import type { UsageRow } from '../usage-periods'

const base: UsageListRow = {
  id: 'p1',
  clubName: 'UKS Orlik',
  clubSlug: 'orlik',
  status: 'pilot',
  counted: true,
  stagingPilot: false,
  clubDeleted: false,
  quietSince: null,
}

const rows: UsageRow[] = [
  { day: '2027-03-16', metric: 'signins_7d.any', value: 23 },
  { day: '2027-03-09', metric: 'signins_7d.any', value: 20 },
  { day: '2027-03-16', metric: 'staff_days_since_signin', value: 1 },
  { day: '2027-03-16', metric: 'sessions.held', value: 2 },
  { day: '2027-03-10', metric: 'sessions.held', value: 7 },
  { day: '2027-03-09', metric: 'sessions.held', value: 100 },
  { day: '2027-03-16', metric: 'sessions.attendance_recorded', value: 1 },
  { day: '2027-03-12', metric: 'sessions.attendance_recorded', value: 7 },
]

describe('usageListItem', () => {
  it('reads the latest day, staff sign-in, 7-day active accounts with trend and 7-day sessions', () => {
    expect(usageListItem(base, rows)).toEqual({
      pilotId: 'p1',
      clubName: 'UKS Orlik',
      clubSlug: 'orlik',
      status: 'pilot',
      counted: true,
      stagingPilot: false,
      clubDeleted: false,
      quietSince: null,
      group: 'pilot',
      latestDay: '2027-03-16',
      lastStaffSignInDay: '2027-03-15',
      active7d: 23,
      active7dTrend: 'up',
      active7dTrendPercent: 15,
      sessionsHeld7d: 9,
      sessionsAttendance7d: 8,
    })
  })

  it('shows nothing before the first run', () => {
    expect(usageListItem({ ...base, counted: false, stagingPilot: true }, [])).toMatchObject({
      group: 'staging_pilot',
      latestDay: null,
      lastStaffSignInDay: null,
      active7d: null,
      active7dTrend: null,
      active7dTrendPercent: null,
      sessionsHeld7d: null,
      sessionsAttendance7d: null,
    })
  })
})

function item(overrides: Partial<UsageListItem>): UsageListItem {
  return { ...usageListItem(base, []), ...overrides }
}

describe('filterUsageList', () => {
  const items = [
    item({ pilotId: 'a', clubName: 'Beta', clubSlug: 'beta', group: 'paid', active7d: 5, latestDay: '2027-03-15' }),
    item({ pilotId: 'b', clubName: 'alpha', clubSlug: null, group: 'pilot', active7d: 9, latestDay: '2027-03-16' }),
    item({ pilotId: 'c', clubName: 'Gamma', counted: false, stagingPilot: true, group: 'staging_pilot' }),
    item({ pilotId: 'd', clubName: 'Victoria', clubSlug: 'victoria', counted: false, group: 'not_counted' }),
  ]
  const filter = { set: 'watched' as const, sort: 'club' as const, dir: 'asc' as const, page: 1, pageSize: 50 }

  it('lists watched rows by club name with the latest stored day', () => {
    const list = filterUsageList(items, filter)
    expect(list.items.map((entry) => entry.pilotId)).toEqual(['b', 'a', 'c'])
    expect(list).toMatchObject({ total: 3, page: 1, pageSize: 50, totalPages: 1, dataUpTo: '2027-03-16' })
  })

  it('keeps the not counted rows in their own set', () => {
    const list = filterUsageList(items, { ...filter, set: 'not_counted' })
    expect(list.items.map((entry) => entry.pilotId)).toEqual(['d'])
    expect(list.dataUpTo).toBeNull()
  })

  it('filters by group and searches by name or slug', () => {
    expect(filterUsageList(items, { ...filter, group: 'staging_pilot' }).items.map((e) => e.pilotId)).toEqual(['c'])
    expect(filterUsageList(items, { ...filter, q: ' BET ' }).items.map((e) => e.pilotId)).toEqual(['a'])
    expect(filterUsageList(items, { ...filter, q: 'alp' }).items.map((e) => e.pilotId)).toEqual(['b'])
  })

  it('filters by the quiet flag', () => {
    const quiet = [...items, item({ pilotId: 'e', clubName: 'Delfin', group: 'paid', quietSince: '2027-03-02' })]
    expect(filterUsageList(quiet, { ...filter, quiet: true }).items.map((e) => e.pilotId)).toEqual(['e'])
    expect(filterUsageList(quiet, { ...filter, quiet: false }).items.map((e) => e.pilotId)).toEqual(['b', 'a', 'c'])
  })

  it('pages', () => {
    const list = filterUsageList(items, { ...filter, page: 2, pageSize: 2 })
    expect(list.items.map((entry) => entry.pilotId)).toEqual(['c'])
    expect(list.totalPages).toBe(2)
  })
})

describe('compareUsageItems', () => {
  const a = item({ clubName: 'A', active7d: 3, active7dTrendPercent: 20, lastStaffSignInDay: '2027-03-01' })
  const b = item({ clubName: 'B', active7d: 7, active7dTrendPercent: -5, lastStaffSignInDay: '2027-03-10' })
  const none = item({ clubName: 'C' })

  it('sorts by a value in both directions with empty values last, then by name', () => {
    expect([none, b, a].sort(compareUsageItems('active7d', 'asc')).map((e) => e.clubName)).toEqual(['A', 'B', 'C'])
    expect([none, a, b].sort(compareUsageItems('active7d', 'desc')).map((e) => e.clubName)).toEqual(['B', 'A', 'C'])
    expect([a, none, b].sort(compareUsageItems('trend', 'asc')).map((e) => e.clubName)).toEqual(['B', 'A', 'C'])
    expect([b, a].sort(compareUsageItems('lastStaffSignIn', 'desc')).map((e) => e.clubName)).toEqual(['B', 'A'])
    expect(
      [b, item({ clubName: 'A', active7d: 7 })].sort(compareUsageItems('active7d', 'asc')).map((e) => e.clubName),
    ).toEqual(['A', 'B'])
  })

  it('sorts quiet rows first, the longest spell first, then by name', () => {
    const older = item({ clubName: 'Z', quietSince: '2027-02-01' })
    const newer = item({ clubName: 'Y', quietSince: '2027-03-01' })
    expect([none, a, newer, older].sort(compareUsageItems('quiet', 'asc')).map((e) => e.clubName)).toEqual([
      'Z',
      'Y',
      'A',
      'C',
    ])
  })
})
