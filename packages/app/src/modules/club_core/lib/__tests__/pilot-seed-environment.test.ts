import { describe, expect, it } from '@jest/globals'
import { pilotSeedEnvironment } from '../pilot-seed/environment'

describe('pilotSeedEnvironment (pilot club seed spec PL-REQ-02, Q-PL01; #1050)', () => {
  it('refuses a shell without any marker, blank values counting as unset', () => {
    expect(pilotSeedEnvironment({})).toEqual({ allowed: false, variable: 'OM_INTEGRATION_TEST', value: '' })
    expect(
      pilotSeedEnvironment({ VEREINO_ENVIRONMENT: '  ', RAILWAY_ENVIRONMENT_NAME: '', OM_INTEGRATION_TEST: ' ' }),
    ).toEqual({ allowed: false, variable: 'OM_INTEGRATION_TEST', value: '' })
  })

  it('refuses an integration marker that is not on, naming its value', () => {
    expect(pilotSeedEnvironment({ OM_INTEGRATION_TEST: ' false ' })).toEqual({
      allowed: false,
      variable: 'OM_INTEGRATION_TEST',
      value: 'false',
    })
  })

  it('allows the dev/integration marker when no deployed-host variable is set', () => {
    for (const value of ['true', ' TRUE ', '1', 'yes', 'on']) {
      expect(pilotSeedEnvironment({ OM_INTEGRATION_TEST: value })).toEqual({ allowed: true })
    }
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: '', OM_INTEGRATION_TEST: 'true' })).toEqual({ allowed: true })
  })

  it('allows staging, trimmed and case-insensitive, on either variable', () => {
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: ' Staging ' })).toEqual({ allowed: true })
    expect(pilotSeedEnvironment({ RAILWAY_ENVIRONMENT_NAME: 'staging' })).toEqual({ allowed: true })
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'staging', RAILWAY_ENVIRONMENT_NAME: 'STAGING' })).toEqual({
      allowed: true,
    })
  })

  it('refuses production and every other value, naming the variable and the value, whatever marker is set', () => {
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'production' })).toEqual({
      allowed: false,
      variable: 'VEREINO_ENVIRONMENT',
      value: 'production',
    })
    expect(pilotSeedEnvironment({ VEREINO_ENVIRONMENT: 'production', OM_INTEGRATION_TEST: 'true' })).toEqual({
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
