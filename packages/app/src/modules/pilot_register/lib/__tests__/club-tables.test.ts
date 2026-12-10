import { describe, expect, it } from '@jest/globals'
import { PILOT_REGISTER_CLUB_TABLES } from '../club-tables'

describe('pilot_register club tables', () => {
  it('lists the register tables for the offboarding catalogue', () => {
    expect(PILOT_REGISTER_CLUB_TABLES).toEqual([
      'pilot_register_pilots',
      'pilot_register_snapshots',
      'pilot_register_tiers',
      'pilot_register_usage_days',
    ])
  })
})
