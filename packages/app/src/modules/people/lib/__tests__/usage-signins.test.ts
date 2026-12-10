import { describe, expect, it } from '@jest/globals'
import { signInCounts, type SignInInput } from '../usage-signins'

const RUN = new Date('2027-03-16T01:30:00Z')
const DAYS = (n: number) => new Date(RUN.getTime() - n * 86_400_000)

function input(overrides: Partial<SignInInput> = {}): SignInInput {
  return {
    holders: { club_admin: ['admin'], coach: ['coach', 'admin'], guardian: ['g1', 'g2'], participant: ['adult'] },
    persons: ['admin', 'coach', 'g1', 'g2', 'adult', 'invited', 'nouser'],
    userOf: new Map([
      ['admin', 'u-admin'],
      ['coach', 'u-coach'],
      ['g1', 'u-g1'],
      ['g2', 'u-g2'],
      ['adult', 'u-adult'],
      ['invited', 'u-invited'],
    ]),
    signIns: new Map<string, Date | null>([
      ['u-admin', DAYS(20)],
      ['u-coach', DAYS(2)],
      ['u-g1', DAYS(1)],
      ['u-g2', null],
      ['u-adult', DAYS(40)],
    ]),
    measuredAt: RUN,
    day: '2027-03-15',
    timeZone: 'Europe/Warsaw',
    ...overrides,
  }
}

describe('sign-in counts of the usage statistics (#1400)', () => {
  it('counts each role, a person in two roles in each, and everyone once in any', () => {
    expect(signInCounts(input())).toEqual({
      'accounts.club_admin': 1,
      'signins_7d.club_admin': 0,
      'signins_30d.club_admin': 1,
      'accounts.coach': 2,
      'signins_7d.coach': 1,
      'signins_30d.coach': 2,
      'accounts.guardian': 2,
      'signins_7d.guardian': 1,
      'signins_30d.guardian': 1,
      'accounts.participant': 1,
      'signins_7d.participant': 0,
      'signins_30d.participant': 0,
      'accounts.any': 5,
      'signins_7d.any': 2,
      'signins_30d.any': 3,
      staff_days_since_signin: 1,
    })
  })

  it('leaves a role out whose module is off, and the staff days out when no staff ever signed in', () => {
    const counts = signInCounts(
      input({
        holders: { club_admin: ['g2'], coach: null, guardian: [], participant: null },
      }),
    )
    expect(counts['accounts.coach']).toBeUndefined()
    expect(counts['signins_7d.participant']).toBeUndefined()
    expect(counts['accounts.club_admin']).toBe(1)
    expect(counts['accounts.guardian']).toBe(0)
    expect(counts.staff_days_since_signin).toBeUndefined()
  })

  it('takes the latest staff sign-in', () => {
    const counts = signInCounts(
      input({
        holders: { club_admin: ['admin', 'g2'], coach: ['coach'], guardian: null, participant: null },
        signIns: new Map<string, Date | null>([
          ['u-admin', DAYS(20)],
          ['u-coach', DAYS(5)],
          ['u-g2', null],
        ]),
      }),
    )
    expect(counts.staff_days_since_signin).toBe(4)
  })
})
