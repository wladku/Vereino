import { describe, expect, it } from '@jest/globals'
import { errorCodes } from '../error-codes'

describe('pilot_register error codes', () => {
  it('declares each code with its status and message key', () => {
    expect(errorCodes.map((entry) => [entry.code, entry.status])).toEqual([
      ['configuration_missing', 503],
      ['operator_only', 403],
      ['pilot_not_found', 404],
      ['pilot_invalid_transition', 409],
      ['version_conflict', 409],
      ['invalid_first_paid_month', 400],
      ['length_too_long', 400],
      ['start_date_required', 400],
      ['tier_duplicate', 409],
      ['tier_not_found', 404],
      ['club_read_only', 403],
      ['club_access_lapsed', 403],
      ['club_unavailable', 403],
      ['staging_pilot_not_allowed', 409],
      ['usage_range_too_long', 400],
    ])
    for (const entry of errorCodes) expect(entry.messageKey).toBe(`pilot_register.errors.${entry.code}`)
  })
})
