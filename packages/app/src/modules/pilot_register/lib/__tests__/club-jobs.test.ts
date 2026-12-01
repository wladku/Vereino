import { describe, expect, it } from '@jest/globals'
import { PILOT_REGISTER_CLUB_JOBS, PILOT_REGISTER_DAILY_JOB } from '../club-jobs'

describe('pilot_register club jobs (#995)', () => {
  it('declares one daily job at 02:30 club time', () => {
    expect(PILOT_REGISTER_DAILY_JOB).toBe('pilot_register:daily')
    expect(PILOT_REGISTER_CLUB_JOBS).toEqual([
      expect.objectContaining({ key: 'pilot_register:daily', schedule: { dailyAt: '02:30' } }),
    ])
  })
})
