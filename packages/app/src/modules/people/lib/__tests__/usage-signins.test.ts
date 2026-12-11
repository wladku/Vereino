// The rolling sign-in metrics of the operator usage statistics (#1396): roles → active users → windows, the `.any`
// count of every active user once, and the staff's days since the last sign-in.
import { describe, expect, it } from '@jest/globals'
import { foldSignInCounts, signedInWithin, staffDaysSinceSignIn } from '../usage-signins'

const runAt = new Date('2026-12-10T01:30:00Z')
const daysAgo = (days: number) => new Date(runAt.getTime() - days * 24 * 60 * 60 * 1000)

describe('signedInWithin', () => {
  it('counts a sign-in at or after the window start only', () => {
    expect(signedInWithin(null, runAt, 7)).toBe(false)
    expect(signedInWithin(undefined, runAt, 7)).toBe(false)
    expect(signedInWithin(daysAgo(7), runAt, 7)).toBe(true)
    expect(signedInWithin(new Date(daysAgo(7).getTime() - 1), runAt, 7)).toBe(false)
    expect(signedInWithin(daysAgo(1), runAt, 30)).toBe(true)
  })
})

describe('staffDaysSinceSignIn', () => {
  const active = new Map<string, Date | null>([
    ['u-old', new Date('2026-12-01T10:00:00Z')],
    ['u-new', new Date('2026-12-07T23:30:00Z')],
    ['u-never', null],
  ])

  it('takes the latest sign-in of the staff in the club zone', () => {
    // 2026-12-07 23:30 UTC is 2026-12-08 in Warsaw: one day before the club day 2026-12-09.
    expect(staffDaysSinceSignIn(['u-old', 'u-new', 'u-never'], active, '2026-12-09', 'Europe/Warsaw')).toBe(1)
    expect(staffDaysSinceSignIn(['u-new', 'u-old'], active, '2026-12-09', 'UTC')).toBe(2)
  })

  it('clamps a sign-in after the day at 0', () => {
    expect(staffDaysSinceSignIn(['u-new'], active, '2026-12-05', 'UTC')).toBe(0)
  })

  it('is null without a staff user who ever signed in', () => {
    expect(staffDaysSinceSignIn(['u-never', 'u-unknown'], active, '2026-12-09', 'UTC')).toBeNull()
    expect(staffDaysSinceSignIn([], active, '2026-12-09', 'UTC')).toBeNull()
  })
})

describe('foldSignInCounts', () => {
  const activeUsers = new Map<string, Date | null>([
    ['admin', daysAgo(2)],
    ['coach', daysAgo(20)],
    ['guardian', daysAgo(40)],
    ['player', null],
    ['both', daysAgo(1)],
  ])

  it('counts each role and every active user once in any', () => {
    const counts = foldSignInCounts({
      roleUsers: {
        club_admin: ['admin', 'both', 'both'],
        coach: ['coach', 'both', 'inactive'],
        guardian: ['guardian'],
        participant: ['player'],
      },
      activeUsers,
      runAt,
      day: '2026-12-09',
      timeZone: 'UTC',
    })
    expect(counts).toEqual({
      'accounts.club_admin': 2,
      'signins_7d.club_admin': 2,
      'signins_30d.club_admin': 2,
      'accounts.coach': 2,
      'signins_7d.coach': 1,
      'signins_30d.coach': 2,
      'accounts.guardian': 1,
      'signins_7d.guardian': 0,
      'signins_30d.guardian': 0,
      'accounts.participant': 1,
      'signins_7d.participant': 0,
      'signins_30d.participant': 0,
      'accounts.any': 5,
      'signins_7d.any': 2,
      'signins_30d.any': 3,
      staff_days_since_signin: 0,
    })
  })

  it('leaves out the keys of an unresolved role and the staff metric without a staff sign-in', () => {
    const counts = foldSignInCounts({
      roleUsers: { club_admin: [], guardian: ['guardian'] },
      activeUsers,
      runAt,
      day: '2026-12-09',
      timeZone: 'UTC',
    })
    expect(counts).toEqual({
      'accounts.club_admin': 0,
      'signins_7d.club_admin': 0,
      'signins_30d.club_admin': 0,
      'accounts.guardian': 1,
      'signins_7d.guardian': 0,
      'signins_30d.guardian': 0,
      'accounts.any': 5,
      'signins_7d.any': 2,
      'signins_30d.any': 3,
    })
  })
})
