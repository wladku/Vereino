import { describe, expect, it } from '@jest/globals'
import { activitiesStartAnswer } from '../start-steps'

// The `schedule` step (#2096): done once every active group has a planned series; never done without a group.
describe('activitiesStartAnswer', () => {
  it('is done when each active group has a planned series', () => {
    expect(
      activitiesStartAnswer({ activeGroupIds: ['g1', 'g2'], plannedSeriesGroupIds: ['g2', 'g1', 'g1', 'g-old'] }),
    ).toEqual({ schedule: { done: true } })
  })

  it('stays open while one active group has no planned series', () => {
    expect(activitiesStartAnswer({ activeGroupIds: ['g1', 'g2'], plannedSeriesGroupIds: ['g1'] })).toEqual({
      schedule: { done: false },
    })
  })

  it('stays open for a club without active groups, even with series of removed groups', () => {
    expect(activitiesStartAnswer({ activeGroupIds: [], plannedSeriesGroupIds: ['g-old'] })).toEqual({
      schedule: { done: false },
    })
  })
})
