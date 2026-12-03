import { describe, expect, it } from '@jest/globals'
import { OPEN_EVENTS_CLUB_JOBS } from '../club-jobs'

describe('open_events club jobs (DD-OE13)', () => {
  it('declares the hourly unconfirmed sweep and the daily job', () => {
    expect(OPEN_EVENTS_CLUB_JOBS.map((job) => [job.key, job.schedule])).toEqual([
      ['open_events:expire-unconfirmed', { everyMinutes: 60 }],
      ['open_events:daily', { dailyAt: '06:40' }],
    ])
  })
})
