import { describe, expect, it } from '@jest/globals'
import { PILOT_REGISTER_CLUB_TABLES } from '../club-tables'

describe('pilot_register club tables', () => {
  it('lists the register table for the offboarding catalogue', () => {
    expect(PILOT_REGISTER_CLUB_TABLES).toEqual(['pilot_register_pilots'])
  })
})
