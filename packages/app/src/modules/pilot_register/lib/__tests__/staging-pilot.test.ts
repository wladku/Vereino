import { describe, expect, it } from '@jest/globals'
import { STAGING_PILOT_GROUP, isWatched, stagingPilotRefusal, usageGroup } from '../staging-pilot'

describe('stagingPilotRefusal', () => {
  it('allows a not counted row on a non-production instance only', () => {
    expect(stagingPilotRefusal({ counted: false }, false)).toBeNull()
    expect(stagingPilotRefusal({ counted: true }, false)).toBe('counted')
    expect(stagingPilotRefusal({ counted: false }, true)).toBe('production')
    expect(stagingPilotRefusal({ counted: true }, true)).toBe('production')
  })
})

describe('isWatched and usageGroup', () => {
  it('watches counted rows and staging pilots; groups by status, staging pilot or not counted', () => {
    expect(isWatched({ counted: true, stagingPilot: false })).toBe(true)
    expect(isWatched({ counted: false, stagingPilot: true })).toBe(true)
    expect(isWatched({ counted: false, stagingPilot: false })).toBe(false)
    expect(usageGroup({ counted: true, stagingPilot: false, status: 'paid' })).toBe('paid')
    expect(usageGroup({ counted: false, stagingPilot: true, status: 'pilot' })).toBe(STAGING_PILOT_GROUP)
    expect(usageGroup({ counted: false, stagingPilot: false, status: 'pilot' })).toBe('not_counted')
  })
})
