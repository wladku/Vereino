import { describe, expect, it } from '@jest/globals'
import { PILOT_SEED_STEPS, checkPilotSeedSteps, pilotSeedContributorToken, pilotSeedModules } from '../pilot-seed'

describe('pilot seed contributors (pilot club seed spec PL-D04, #968)', () => {
  it('names the token and the modules in first-step order', () => {
    expect(pilotSeedContributorToken('people')).toBe('club_core.pilotSeed.people')
    expect(pilotSeedModules()).toEqual([
      'club_core',
      'groups',
      'people',
      'activities',
      'training',
      'payments',
      'communication',
    ])
    expect(PILOT_SEED_STEPS[0]).toBe('club_core.club')
  })

  it('accepts the steps of its own module', () => {
    expect(() => {
      checkPilotSeedSteps('groups', ['groups.structure', 'groups.memberships'])
    }).not.toThrow()
  })

  it('refuses an unknown step, a step of another module and a step listed twice', () => {
    expect(() => {
      checkPilotSeedSteps('groups', ['groups.unknown'])
    }).toThrow('unknown step')
    expect(() => {
      checkPilotSeedSteps('groups', ['people.persons'])
    }).toThrow('unknown step')
    expect(() => {
      checkPilotSeedSteps('groups', ['groups.structure', 'groups.structure'])
    }).toThrow('twice')
  })
})
