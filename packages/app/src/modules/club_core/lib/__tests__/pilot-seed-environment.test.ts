import { describe, expect, it } from '@jest/globals'
import { pilotSeedEnvironment } from '../pilot-seed/environment'

describe('pilotSeedEnvironment (pilot club seed spec PL-REQ-02, Q-PL01)', () => {
  it('allows a machine without a deployed-host variable', () => {
    expect(pilotSeedEnvironment({})).toEqual({ allowed: true })
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: '  ', RAILWAY_ENVIRONMENT_NAME: '' })).toEqual({ allowed: true })
  })

  it('allows staging, trimmed and case-insensitive, on either variable', () => {
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: ' Staging ' })).toEqual({ allowed: true })
    expect(pilotSeedEnvironment({ RAILWAY_ENVIRONMENT_NAME: 'staging' })).toEqual({ allowed: true })
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'staging', RAILWAY_ENVIRONMENT_NAME: 'STAGING' })).toEqual({
      allowed: true,
    })
  })

  it('refuses production and every other value, naming the variable and the value', () => {
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'production' })).toEqual({
      allowed: false,
      variable: 'VEREINO_ENVIRONMENT',
      value: 'production',
    })
    expect(pilotSeedEnvironment({ RAILWAY_ENVIRONMENT_NAME: ' preview ' })).toEqual({
      allowed: false,
      variable: 'RAILWAY_ENVIRONMENT_NAME',
      value: 'preview',
    })
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'staging', RAILWAY_ENVIRONMENT_NAME: 'production' })).toEqual({
      allowed: false,
      variable: 'RAILWAY_ENVIRONMENT_NAME',
      value: 'production',
    })
  })
})
