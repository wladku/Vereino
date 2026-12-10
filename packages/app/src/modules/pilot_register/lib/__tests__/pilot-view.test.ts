import { describe, expect, it } from '@jest/globals'
import { clubToday, comparePilots, filterPilots, pilotView, snapshotChanges, type PilotRowData } from '../pilot-view'

const NOW = new Date('2027-03-25T10:00:00Z')

function row(overrides: Partial<PilotRowData> = {}): PilotRowData {
  return {
    id: 'p1',
    clubOrganizationId: 'o1',
    clubName: 'UKS Orlik',
    clubSlug: 'orlik',
    clubTimeZone: 'Europe/Warsaw',
    clubLocale: 'pl',
    counted: true,
    status: 'pilot',
    startDate: '2027-01-15',
    lengthMonths: 3,
    endDate: '2027-04-14',
    firstPaidMonth: null,
    firstPaidMonthOverridden: false,
    agreedTierLabel: null,
    decidedAt: null,
    clubDeletedAt: null,
    createdAt: new Date('2027-01-01T00:00:00Z'),
    updatedAt: new Date('2027-01-02T00:00:00Z'),
    ...overrides,
  }
}

describe('pilotView', () => {
  it('computes days left, the first paid month and the guarantee', () => {
    const view = pilotView(row(), NOW)
    expect(view.daysLeft).toBe(20)
    expect(view.firstPaidMonth).toBe('2027-05-01')
    expect(view.priceGuaranteedUntil).toBe('2028-04-30')
    expect(view.decidedAt).toBeNull()
    expect(view.latestCount).toBeNull()
    expect(view.updatedAt).toBe('2027-01-02T00:00:00.000Z')
  })

  it('shows the staging pilot mark (#1400), unmarked by default', () => {
    expect(pilotView(row(), NOW)).toMatchObject({ stagingPilot: false, stagingPilotSince: null })
    expect(pilotView(row({ stagingPilot: true, stagingPilotSince: '2027-03-01' }), NOW)).toMatchObject({
      stagingPilot: true,
      stagingPilotSince: '2027-03-01',
    })
  })

  it('shows the latest snapshot count and tier', () => {
    expect(pilotView(row(), NOW, { count: 47, tier: 'M' })).toMatchObject({ latestCount: 47, latestTier: 'M' })
    expect(pilotView(row(), NOW, { count: 3, tier: null })).toMatchObject({ latestCount: 3, latestTier: null })
  })

  it('shows decisions and deletions, and nothing to compute without a start', () => {
    const decided = pilotView(
      row({ decidedAt: new Date('2027-03-01T00:00:00Z'), clubDeletedAt: new Date('2027-03-02T00:00:00Z') }),
      NOW,
    )
    expect(decided.decidedAt).toBe('2027-03-01T00:00:00.000Z')
    expect(decided.clubDeletedAt).toBe('2027-03-02T00:00:00.000Z')
    const waiting = pilotView(row({ startDate: null, endDate: null, status: 'awaiting_activation' }), NOW)
    expect(waiting.daysLeft).toBeNull()
    expect(waiting.firstPaidMonth).toBeNull()
    expect(waiting.priceGuaranteedUntil).toBeNull()
  })

  it("uses the club's today and falls back on an unknown zone", () => {
    expect(clubToday(new Date('2027-03-25T23:30:00Z'), 'Europe/Warsaw')).toBe('2027-03-26')
    expect(clubToday(new Date('2027-03-25T23:30:00Z'), 'Not/AZone')).toBe('2027-03-26')
  })
})

describe('filterPilots', () => {
  const views = [
    pilotView(row({ id: 'a', clubName: 'Beta', clubSlug: null, endDate: '2027-04-14' }), NOW),
    pilotView(row({ id: 'b', clubName: 'Alpha', endDate: '2027-04-14', status: 'deciding' }), NOW),
    pilotView(row({ id: 'c', clubName: 'Gamma', endDate: null, startDate: null, status: 'awaiting_activation' }), NOW),
    pilotView(row({ id: 'd', clubName: 'Delta', endDate: '2027-09-14' }), NOW),
    pilotView(row({ id: 'e', clubName: 'Staging', counted: false, endDate: '2027-03-01' }), NOW),
  ]
  const base = { counted: 'true' as const, page: 1, pageSize: 50 }

  it('lists counted rows by nearest end, then by name', () => {
    expect(filterPilots(views, base).items.map((view) => view.id)).toEqual(['b', 'a', 'd', 'c'])
  })

  it('filters by counted, status, ending window and query', () => {
    expect(filterPilots(views, { ...base, counted: 'false' }).items.map((view) => view.id)).toEqual(['e'])
    expect(filterPilots(views, { ...base, counted: 'all' }).total).toBe(5)
    expect(filterPilots(views, { ...base, status: 'deciding' }).items.map((view) => view.id)).toEqual(['b'])
    expect(filterPilots(views, { ...base, endingWithinDays: 30 }).items.map((view) => view.id)).toEqual(['b', 'a'])
    expect(filterPilots(views, { ...base, counted: 'all', endingWithinDays: 30 }).items.map((view) => view.id)).toEqual(
      ['b', 'a'],
    )
    expect(filterPilots(views, { ...base, q: 'ORLIK' }).items.map((view) => view.id)).toEqual(['b', 'd', 'c'])
    expect(filterPilots(views, { ...base, q: 'gam' }).items.map((view) => view.id)).toEqual(['c'])
    expect(filterPilots(views, { ...base, q: '   ' }).total).toBe(4)
  })

  it('pages', () => {
    const page = filterPilots(views, { ...base, page: 2, pageSize: 3 })
    expect(page).toMatchObject({ total: 4, page: 2, pageSize: 3, totalPages: 2 })
    expect(page.items.map((view) => view.id)).toEqual(['c'])
    expect(filterPilots([], base).totalPages).toBe(1)
  })

  it('orders rows without an end last', () => {
    const [b, , c] = views
    expect(comparePilots(c, b)).toBe(1)
    expect(comparePilots(b, c)).toBe(-1)
    expect(comparePilots(views[3], views[0])).toBe(1)
  })
})

describe('snapshotChanges', () => {
  it('lists the changed fields and hides the note text', () => {
    expect(
      snapshotChanges(
        { status: 'pilot', lengthMonths: 3, note: 'a', endDate: '2027-04-14' },
        { status: 'pilot', lengthMonths: 6, note: 'b', endDate: '2027-07-14', clubDeletedAt: undefined },
      ),
    ).toEqual([
      { field: 'lengthMonths', before: 3, after: 6 },
      { field: 'endDate', before: '2027-04-14', after: '2027-07-14' },
      { field: 'note', before: null, after: null },
    ])
  })

  it('treats a missing snapshot as empty', () => {
    expect(snapshotChanges(null, { status: 'awaiting_activation' })).toEqual([
      { field: 'status', before: null, after: 'awaiting_activation' },
    ])
    expect(snapshotChanges({ counted: true }, 'x')).toEqual([{ field: 'counted', before: true, after: null }])
  })
})

describe('the lapse in the operator list (#1027)', () => {
  const lapsed = row({ status: 'no_decision', lapseStage: 'due_for_deletion', lapseStartedOn: '2027-01-01' })

  it('shows the stage and its dates', () => {
    expect(pilotView(lapsed, NOW)).toMatchObject({
      lapseStage: 'due_for_deletion',
      lapseStartedOn: '2027-01-01',
      readOnlyFrom: '2027-01-15',
      deletionDate: '2027-04-15',
    })
    expect(pilotView(row(), NOW)).toMatchObject({ lapseStage: null, readOnlyFrom: null, deletionDate: null })
    // A stage without its start date shows no lapse.
    expect(pilotView(row({ lapseStage: 'grace', lapseStartedOn: null }), NOW).lapseStage).toBeNull()
  })

  it('filters "Do usunięcia"', () => {
    const views = [pilotView(lapsed, NOW), pilotView(row({ id: 'p2' }), NOW)]
    const due = filterPilots(views, { counted: 'true', lapseStage: 'due_for_deletion', page: 1, pageSize: 50 })
    expect(due.items.map((item) => item.id)).toEqual(['p1'])
  })

  it('lists lapse changes in the history', () => {
    expect(snapshotChanges({ lapseStage: null }, { lapseStage: 'grace', lapseStartedOn: '2027-01-01' })).toEqual([
      { field: 'lapseStage', before: null, after: 'grace' },
      { field: 'lapseStartedOn', before: null, after: '2027-01-01' },
    ])
  })
})
