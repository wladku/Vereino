import { describe, expect, it } from '@jest/globals'
import { PILOT_REGISTER_CLUB_JOBS, PILOT_REGISTER_DAILY_JOB } from '../club-jobs'

describe('pilot_register club jobs', () => {
  it('declares the daily job at 02:30 club time', () => {
    expect(PILOT_REGISTER_DAILY_JOB).toBe('pilot_register:daily')
    expect(PILOT_REGISTER_CLUB_JOBS.map((job) => [job.key, job.schedule])).toEqual([
      ['pilot_register:daily', { dailyAt: '02:30' }],
    ])
  })
})
