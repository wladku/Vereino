import { describe, expect, it } from '@jest/globals'
import {
  PILOT_REFRESH_CRON,
  PILOT_REFRESH_QUEUE,
  PILOT_REFRESH_SCHEDULE_KEY,
  PILOT_REFRESH_SLUGS_VARIABLE,
  PILOT_REFRESH_TIMEZONE,
  PILOT_REFRESH_WORKER,
  pilotRefreshNightly,
} from '../pilot-seed/nightly'
import { REFRESH_MAX_SLUGS } from '../pilot-seed/refresh'

describe('pilotRefreshNightly (pilot club refresh spec phase 3, PF-REQ-12, Q-PF07; #1608)', () => {
  it('names the job, its schedule and its variable', () => {
    expect(PILOT_REFRESH_SLUGS_VARIABLE).toBe('VEREINO_PILOT_REFRESH_SLUGS')
    expect(PILOT_REFRESH_WORKER).toBe('club_core:pilot-refresh')
    expect(PILOT_REFRESH_QUEUE).toBe('club_core-pilot-refresh')
    expect(PILOT_REFRESH_CRON).toBe('0 4 * * *')
    expect(PILOT_REFRESH_TIMEZONE).toBe('Europe/Warsaw')
    expect(PILOT_REFRESH_SCHEDULE_KEY).toBe('club_core:pilot-refresh:system')
  })

  it('is off while the variable is unset, blank or lists only separators, whatever the environment', () => {
    expect(pilotRefreshNightly({})).toEqual({ status: 'off' })
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: '  ' })).toEqual({ status: 'off' })
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: ' , ,', VEREINO_ENVIRONMENT: 'production' })).toEqual({
      status: 'off',
    })
  })

  it('is refused outside the staging allow-list, naming the variable it saw', () => {
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: 'club-a', VEREINO_ENVIRONMENT: 'production' })).toEqual({
      status: 'refused',
      reason: 'environment_refused',
      variable: 'VEREINO_ENVIRONMENT',
      value: 'production',
    })
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: 'club-a' })).toEqual({
      status: 'refused',
      reason: 'environment_refused',
      variable: 'OM_INTEGRATION_TEST',
      value: '',
    })
  })

  it('is on for the listed slugs on staging, trimmed, lower-cased and without repeats', () => {
    expect(
      pilotRefreshNightly({
        VEREINO_PILOT_REFRESH_SLUGS: ' Club-A, club-b,,club-a ',
        RAILWAY_ENVIRONMENT_NAME: 'staging',
      }),
    ).toEqual({ status: 'on', slugs: ['club-a', 'club-b'] })
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: 'club-a', OM_INTEGRATION_TEST: 'true' })).toEqual({
      status: 'on',
      slugs: ['club-a'],
    })
  })

  it('is invalid with more slugs than one refresh takes, naming the variable', () => {
    const slugs = Array.from({ length: REFRESH_MAX_SLUGS + 1 }, (_, index) => `club-${String(index)}`).join(',')
    expect(pilotRefreshNightly({ VEREINO_PILOT_REFRESH_SLUGS: slugs, VEREINO_ENVIRONMENT: 'staging' })).toEqual({
      status: 'invalid',
      problems: [{ option: 'VEREINO_PILOT_REFRESH_SLUGS', problem: 'too_many' }],
    })
  })
})
