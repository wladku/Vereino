import { describe, expect, it } from '@jest/globals'
import { stagingPilotRefusal } from '../staging-pilot'

describe('stagingPilotRefusal', () => {
  it('allows a not counted row on a non-production instance only', () => {
    expect(stagingPilotRefusal({ counted: false }, false)).toBeNull()
    expect(stagingPilotRefusal({ counted: true }, false)).toBe('counted')
    expect(stagingPilotRefusal({ counted: false }, true)).toBe('production')
    expect(stagingPilotRefusal({ counted: true }, true)).toBe('production')
  })
})
