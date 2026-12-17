import { describe, expect, it } from '@jest/globals'
import {
  PILOT_REFRESH_STEPS,
  PILOT_SEED_STEPS,
  checkPilotSeedSteps,
  emptyPilotRefreshFacts,
  pilotSeedContributorToken,
  pilotSeedModules,
} from '../pilot-seed'

describe('pilot seed contributors (pilot club seed spec PL-D04, #968)', () => {
  it('names the token and the modules in first-step order', () => {
    expect(pilotSeedContributorToken('people')).toBe('club_core.pilotSeed.people')
    expect(pilotSeedModules()).toEqual([
      'club_core',
      'groups',
      'people',
      'activities',
      'lifts',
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

  it('checks refresh steps against the refresh list (pilot club refresh spec PF-D02, #1608)', () => {
    expect(() => {
      checkPilotSeedSteps('activities', ['activities.refresh_history'], PILOT_REFRESH_STEPS)
    }).not.toThrow()
    expect(() => {
      checkPilotSeedSteps('activities', ['activities.calendar'], PILOT_REFRESH_STEPS)
    }).toThrow('unknown step')
  })

  it('starts a refresh with empty facts', () => {
    expect(emptyPilotRefreshFacts('2026-12-14', '2026-12-14T09:00:00.000Z', 'Europe/Warsaw')).toEqual({
      anchorDate: '2026-12-14',
      now: '2026-12-14T09:00:00.000Z',
      timeZone: 'Europe/Warsaw',
      groups: [],
      opponentId: null,
      opponentName: null,
      testCoachIds: [],
      guardianOf: {},
      testParentWardIds: [],
      series: [],
      sessions: [],
      filled: 0,
      outlinedSeriesIds: [],
      guardiansOf: {},
      hasFees: false,
      generatedPeriods: [],
      previousMonth: null,
      lastThreadDateOf: {},
      liftsEnabled: false,
      liftsJoinedIds: [],
    })
  })
})
