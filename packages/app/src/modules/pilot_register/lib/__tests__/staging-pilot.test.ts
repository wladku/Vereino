import { describe, expect, it } from '@jest/globals'
import { isWatched, stagingPilotFields, stagingPilotRefusal, usageGroupOf } from '../staging-pilot'

describe('staging pilots (#1400)', () => {
  it('watches counted rows and staging pilots only', () => {
    expect(isWatched({ counted: true, stagingPilot: false })).toBe(true)
    expect(isWatched({ counted: false, stagingPilot: true })).toBe(true)
    expect(isWatched({ counted: false, stagingPilot: false })).toBe(false)
  })

  it('groups by status, staging pilots together, unmarked rows nowhere', () => {
    expect(usageGroupOf({ counted: true, stagingPilot: false, status: 'paid' })).toBe('paid')
    expect(usageGroupOf({ counted: false, stagingPilot: true, status: 'pilot' })).toBe('staging_pilot')
    expect(usageGroupOf({ counted: false, stagingPilot: false, status: 'pilot' })).toBeNull()
  })

  it('refuses a mark on production or on a counted row, never a removal', () => {
    expect(stagingPilotRefusal({ counted: false }, true, false)).toBeNull()
    expect(stagingPilotRefusal({ counted: false }, true, true)).toBe('staging_pilot_not_allowed')
    expect(stagingPilotRefusal({ counted: true }, true, false)).toBe('staging_pilot_not_allowed')
    expect(stagingPilotRefusal({ counted: true }, false, true)).toBeNull()
  })

  it('sets the marking day once and clears it with the mark', () => {
    expect(stagingPilotFields({ stagingPilot: false, stagingPilotSince: null }, true, '2027-03-15')).toEqual({
      stagingPilot: true,
      stagingPilotSince: '2027-03-15',
    })
    expect(stagingPilotFields({ stagingPilot: true, stagingPilotSince: '2027-01-02' }, true, '2027-03-15')).toEqual({
      stagingPilot: true,
      stagingPilotSince: '2027-01-02',
    })
    expect(stagingPilotFields({ stagingPilot: true, stagingPilotSince: null }, true, '2027-03-15').stagingPilotSince).toBe(
      '2027-03-15',
    )
    expect(stagingPilotFields({ stagingPilot: true, stagingPilotSince: '2027-01-02' }, false, '2027-03-15')).toEqual({
      stagingPilot: false,
      stagingPilotSince: null,
    })
  })
})
