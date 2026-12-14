import { describe, expect, it } from '@jest/globals'
import {
  BACKEND_GROUP_STAFF_ROW_SPOT,
  CLUB_GROUP_STAFF_ROW_SPOT,
  STAFF_ROLES,
  isStaffRole,
  staffRowSpotContext,
} from '../staff-row-spots'

describe('staff-row spots (#1599)', () => {
  it('names one spot per page family', () => {
    expect(CLUB_GROUP_STAFF_ROW_SPOT).toBe('vereino:club:group:staff-row')
    expect(BACKEND_GROUP_STAFF_ROW_SPOT).toBe('vereino:backend:group:staff-row')
    expect(STAFF_ROLES).toEqual(['coach', 'assistant'])
  })

  it('treats coaches and assistants as staff, participants, unknown and missing roles not', () => {
    expect(isStaffRole('coach')).toBe(true)
    expect(isStaffRole('assistant')).toBe(true)
    expect(isStaffRole('participant')).toBe(false)
    expect(isStaffRole('')).toBe(false)
    expect(isStaffRole(null)).toBe(false)
  })

  it('gives a staff row the group, person and role', () => {
    expect(staffRowSpotContext('g-1', { personId: 'p-1', role: 'coach' })).toEqual({
      groupId: 'g-1',
      personId: 'p-1',
      role: 'coach',
    })
    expect(staffRowSpotContext('g-1', { personId: 'p-2', role: 'assistant' })).toEqual({
      groupId: 'g-1',
      personId: 'p-2',
      role: 'assistant',
    })
  })

  it('gives a participant and a row without a person no spot', () => {
    expect(staffRowSpotContext('g-1', { personId: 'p-3', role: 'participant' })).toBeNull()
    expect(staffRowSpotContext('g-1', { personId: null, role: 'coach' })).toBeNull()
    expect(staffRowSpotContext('g-1', { personId: 'p-4', role: null })).toBeNull()
  })
})
