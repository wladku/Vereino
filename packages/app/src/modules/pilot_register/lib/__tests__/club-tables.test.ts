import { describe, expect, it } from '@jest/globals'
import { PILOT_REGISTER_CLUB_TABLES, pilotRegisterClubTables } from '../club-tables'

describe('pilot_register club tables', () => {
  it('lists the register tables for the offboarding catalogue', () => {
    expect(PILOT_REGISTER_CLUB_TABLES).toEqual([
      'pilot_register_pilots',
      'pilot_register_snapshots',
      'pilot_register_tiers',
    ])
  })

  it('covers the usage table the migration still creates when no usage_statistics module is registered', () => {
    expect(pilotRegisterClubTables(['foundation', 'pilot_register'])).toEqual([
      'pilot_register_pilots',
      'pilot_register_snapshots',
      'pilot_register_tiers',
      'pilot_register_usage_days',
    ])
  })

  it('leaves the usage table to the usage_statistics module when it is registered', () => {
    expect(pilotRegisterClubTables(['pilot_register', 'usage_statistics'])).toEqual(PILOT_REGISTER_CLUB_TABLES)
  })
})
