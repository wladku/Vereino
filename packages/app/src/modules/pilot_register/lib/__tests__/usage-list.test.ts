import { describe, expect, it } from '@jest/globals'
import { compareUsage, filterUsageClubs, usageClubView, type UsageClubView, type UsagePilotFacts } from '../usage-list'
import type { UsageDayRow } from '../usage-periods'

const TODAY = '2027-03-16'

function pilot(overrides: Partial<UsagePilotFacts> = {}): UsagePilotFacts {
  return {
    id: 'p1',
    clubName: 'UKS Orlik',
    clubSlug: 'orlik',
    status: 'pilot',
    counted: true,
    stagingPilot: false,
    ...overrides,
  }
}

const ROWS: UsageDayRow[] = [
  { day: '2027-03-15', metric: 'signins_7d.any', value: 23 },
  { day: '2027-03-08', metric: 'signins_7d.any', value: 20 },
  { day: '2027-03-15', metric: 'staff_days_since_signin', value: 1 },
  { day: '2027-03-15', metric: 'sessions.held', value: 4 },
  { day: '2027-03-10', metric: 'sessions.held', value: 5 },
  { day: '2027-03-01', metric: 'sessions.held', value: 9 },
  { day: '2027-03-10', metric: 'sessions.attendance_recorded', value: 4 },
]

function view(overrides: Partial<UsageClubView>): UsageClubView {
  return { ...usageClubView(pilot(), [], TODAY), ...overrides }
}

describe('usage list (#1400)', () => {
  it('builds a club view from its rows', () => {
    expect(usageClubView(pilot(), ROWS, TODAY)).toEqual({
      pilotId: 'p1',
      clubName: 'UKS Orlik',
      clubSlug: 'orlik',
      status: 'pilot',
      counted: true,
      stagingPilot: false,
      group: 'pilot',
      latestDay: '2027-03-15',
      lastStaffSignInDay: '2027-03-14',
      active7d: 23,
      active7dTrend: { direction: 'up', percent: 15 },
      sessionsHeld7d: 9,
      sessionsAttendance7d: 4,
    })
  })

  it('shows absent values as null', () => {
    const empty = usageClubView(pilot({ counted: false, stagingPilot: true }), [], TODAY)
    expect(empty).toMatchObject({
      group: 'staging_pilot',
      latestDay: null,
      lastStaffSignInDay: null,
      active7d: null,
      active7dTrend: null,
      sessionsHeld7d: null,
    })
  })

  it('filters watched rows, groups and the search; pages and names the latest day', () => {
    const views = [
      view({ pilotId: 'a', clubName: 'Alpha', group: 'pilot', latestDay: '2027-03-14' }),
      view({ pilotId: 'b', clubName: 'Beta', clubSlug: 'beta-club', group: 'paid', latestDay: '2027-03-15' }),
      view({ pilotId: 's', clubName: 'Staging', counted: false, stagingPilot: true, group: 'staging_pilot' }),
      view({ pilotId: 'n', clubName: 'Victoria', counted: false, stagingPilot: false, group: null }),
    ]
    const base = { counted: 'watched' as const, sort: 'club' as const, page: 1, pageSize: 2 }
    const first = filterUsageClubs(views, base)
    expect(first.items.map((item) => item.pilotId)).toEqual(['a', 'b'])
    expect(first).toMatchObject({ total: 3, totalPages: 2, dataUpTo: '2027-03-15' })
    expect(filterUsageClubs(views, { ...base, page: 2 }).items.map((item) => item.pilotId)).toEqual(['s'])
    expect(filterUsageClubs(views, { ...base, group: 'staging_pilot' }).total).toBe(1)
    expect(filterUsageClubs(views, { ...base, q: 'BETA-' }).items.map((item) => item.pilotId)).toEqual(['b'])
    const notCounted = filterUsageClubs(views, { ...base, counted: 'not_counted' })
    expect(notCounted.items.map((item) => item.pilotId)).toEqual(['n'])
    expect(notCounted.dataUpTo).toBeNull()
    expect(filterUsageClubs([], base).totalPages).toBe(1)
  })

  it('sorts by activity and by trend with nulls last', () => {
    const views = [
      view({ clubName: 'A', active7d: null, active7dTrend: null }),
      view({ clubName: 'B', active7d: 5, active7dTrend: { direction: 'up', percent: null } }),
      view({ clubName: 'C', active7d: 9, active7dTrend: { direction: 'down', percent: -40 } }),
      view({ clubName: 'D', active7d: 5, active7dTrend: { direction: 'flat', percent: 2 } }),
    ]
    const names = (sort: 'club' | 'active' | 'trend') => [...views].sort(compareUsage(sort)).map((v) => v.clubName)
    expect(names('active')).toEqual(['C', 'B', 'D', 'A'])
    expect(names('trend')).toEqual(['C', 'D', 'B', 'A'])
    expect(names('club')).toEqual(['A', 'B', 'C', 'D'])
    expect([views[0], views[0]].sort(compareUsage('active'))).toHaveLength(2)
    expect(compareUsage('active')(views[1], views[0])).toBeLessThan(0)
    expect(compareUsage('active')(views[0], views[1])).toBeGreaterThan(0)
  })

  it('searches a club without a slug by its name only', () => {
    const views = [view({ pilotId: 'x', clubName: 'Bez Adresu', clubSlug: null })]
    const base = { counted: 'watched' as const, sort: 'club' as const, page: 1, pageSize: 10 }
    expect(filterUsageClubs(views, { ...base, q: 'adresu' }).total).toBe(1)
    expect(filterUsageClubs(views, { ...base, q: 'orlik' }).total).toBe(0)
  })
})
