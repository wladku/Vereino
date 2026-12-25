import { describe, expect, it } from '@jest/globals'
import { peopleMilestones, roleStart, signInMilestoneKeys, type PeopleMilestoneFacts } from '../milestones'

// The `people` milestones of a club's first steps (#1950): every key has its own case, and each case carries rows of a
// second club (B) that would win if the scope were not kept.
const A = { tenantId: 't-a', organizationId: 'o-a' }
const B = { tenantId: 't-b', organizationId: 'o-b' }
const TZ = 'Europe/Warsaw'

function facts(overrides: Partial<PeopleMilestoneFacts>): PeopleMilestoneFacts {
  return {
    timeZone: TZ,
    adminGrants: [],
    coachPeriods: [],
    persons: [],
    traces: [],
    invitationLinks: [],
    imports: [],
    guardianships: [],
    ...overrides,
  }
}

describe('roleStart', () => {
  it('is the later of the first day at midnight in the club zone and the recording', () => {
    expect(roleStart({ validFrom: '2026-03-10', createdAt: new Date('2026-03-01T09:00:00Z') }, TZ).toISOString()).toBe(
      '2026-03-09T23:00:00.000Z',
    )
    expect(roleStart({ validFrom: '2026-03-01', createdAt: '2026-03-05T09:00:00.000Z' }, TZ).toISOString()).toBe(
      '2026-03-05T09:00:00.000Z',
    )
  })
})

describe('first_admin_signin', () => {
  const grant = { ...A, personId: 'p-admin', validFrom: '2026-03-01', createdAt: new Date('2026-03-01T10:00:00Z') }
  const persons = [
    { ...A, personId: 'p-admin', userId: 'u-admin' },
    { ...B, personId: 'p-b', userId: 'u-b' },
  ]

  it('takes the earliest activity trace on or after the grant started; earlier traces never count', () => {
    const result = peopleMilestones(
      facts({
        adminGrants: [
          grant,
          { ...B, personId: 'p-b', validFrom: '2026-01-01', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
        persons,
        traces: [
          { ...A, userId: 'u-admin', kind: 'activity', at: new Date('2026-02-20T10:00:00Z') },
          { ...A, userId: 'u-admin', kind: 'activity', at: '2026-03-02T08:00:00.000Z' },
          { ...A, userId: 'u-admin', kind: 'activity', at: null },
          { ...A, userId: 'u-admin', kind: 'last_login', at: new Date('2026-03-01T11:00:00Z') },
          { ...B, userId: 'u-b', kind: 'activity', at: new Date('2026-01-02T00:00:00Z') },
          { ...B, userId: 'u-admin', kind: 'activity', at: new Date('2026-03-01T10:30:00Z') },
        ],
      }),
      A,
      ['first_admin_signin'],
    )
    expect(result).toEqual({ first_admin_signin: { at: '2026-03-02T08:00:00.000Z', precision: 'approximate' } })
  })

  it('falls back to the last sign-in on or after the start, else leaves the key out', () => {
    const withLogin = facts({
      adminGrants: [grant],
      persons,
      traces: [{ ...A, userId: 'u-admin', kind: 'last_login', at: new Date('2026-03-04T07:00:00Z') }],
    })
    expect(peopleMilestones(withLogin, A, ['first_admin_signin'])).toEqual({
      first_admin_signin: { at: '2026-03-04T07:00:00.000Z', precision: 'approximate' },
    })
    const beforeStart = facts({
      adminGrants: [grant],
      persons,
      traces: [{ ...A, userId: 'u-admin', kind: 'last_login', at: new Date('2026-02-04T07:00:00Z') }],
    })
    expect(peopleMilestones(beforeStart, A, ['first_admin_signin'])).toEqual({})
  })

  it('skips a grant of a person without an account (anonymised) or of another club', () => {
    const result = peopleMilestones(
      facts({
        adminGrants: [
          { ...grant, personId: 'p-anon' },
          { ...B, personId: 'p-b', validFrom: '2026-01-01', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
        persons: [{ ...A, personId: 'p-anon', userId: null }, ...persons],
        traces: [{ ...B, userId: 'u-b', kind: 'activity', at: new Date('2026-01-02T00:00:00Z') }],
      }),
      A,
      ['first_admin_signin'],
    )
    expect(result).toEqual({})
  })
})

describe('first_coach_invited', () => {
  it('takes the earliest coach period or staff invitation link of the club', () => {
    const result = peopleMilestones(
      facts({
        coachPeriods: [
          { ...A, personId: 'p-coach', validFrom: '2026-04-01', createdAt: new Date('2026-04-05T10:00:00Z') },
          { ...B, personId: 'p-b', validFrom: '2026-01-01', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
        invitationLinks: [
          { ...A, personId: 'p-coach', createdAt: new Date('2026-04-03T10:00:00Z') },
          { ...A, personId: 'p-parent', createdAt: new Date('2026-04-01T10:00:00Z') },
          { ...B, personId: 'p-b', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
      }),
      A,
      ['first_coach_invited'],
    )
    expect(result).toEqual({ first_coach_invited: { at: '2026-04-03T10:00:00.000Z', precision: 'exact' } })
  })

  it('leaves the key out when only another club has a coach', () => {
    const result = peopleMilestones(
      facts({
        coachPeriods: [
          { ...B, personId: 'p-coach', validFrom: '2026-01-01', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
        invitationLinks: [{ ...A, personId: 'p-coach', createdAt: new Date('2026-04-03T10:00:00Z') }],
      }),
      A,
      ['first_coach_invited'],
    )
    expect(result).toEqual({})
  })
})

describe('first_coach_signin', () => {
  it('takes the first trace on or after the later of the first day and the recording of a coach period', () => {
    const result = peopleMilestones(
      facts({
        coachPeriods: [
          { ...A, personId: 'p-coach', validFrom: '2026-04-10', createdAt: new Date('2026-04-05T10:00:00Z') },
          { ...B, personId: 'p-b', validFrom: '2026-01-01', createdAt: new Date('2026-01-01T00:00:00Z') },
        ],
        persons: [
          { ...A, personId: 'p-coach', userId: 'u-coach' },
          { ...B, personId: 'p-b', userId: 'u-b' },
        ],
        traces: [
          { ...A, userId: 'u-coach', kind: 'activity', at: new Date('2026-04-06T10:00:00Z') },
          { ...A, userId: 'u-coach', kind: 'activity', at: new Date('2026-04-12T18:00:00Z') },
          { ...B, userId: 'u-b', kind: 'activity', at: new Date('2026-01-03T00:00:00Z') },
        ],
      }),
      A,
      ['first_coach_signin'],
    )
    expect(result).toEqual({ first_coach_signin: { at: '2026-04-12T18:00:00.000Z', precision: 'approximate' } })
  })
})

describe('first_family', () => {
  it('takes the earliest committed import, guardianship or guardian invitation link of the club', () => {
    const base = {
      imports: [
        { ...A, committedAt: new Date('2026-05-10T10:00:00Z') },
        { ...B, committedAt: new Date('2026-01-01T00:00:00Z') },
      ],
      guardianships: [
        { ...A, guardianPersonId: 'p-parent', createdAt: new Date('2026-05-08T10:00:00Z') },
        { ...B, guardianPersonId: 'p-b', createdAt: new Date('2026-01-01T00:00:00Z') },
      ],
    }
    expect(peopleMilestones(facts(base), A, ['first_family'])).toEqual({
      first_family: { at: '2026-05-08T10:00:00.000Z', precision: 'exact' },
    })
    const withLink = facts({
      ...base,
      invitationLinks: [
        { ...A, personId: 'p-parent', createdAt: new Date('2026-05-07T10:00:00Z') },
        { ...A, personId: 'p-coach', createdAt: new Date('2026-05-01T10:00:00Z') },
        { ...B, personId: 'p-b', createdAt: new Date('2026-01-01T00:00:00Z') },
      ],
    })
    expect(peopleMilestones(withLink, A, ['first_family'])).toEqual({
      first_family: { at: '2026-05-07T10:00:00.000Z', precision: 'exact' },
    })
  })

  it('leaves the key out when only another club has families', () => {
    const result = peopleMilestones(
      facts({
        imports: [{ ...B, committedAt: new Date('2026-01-01T00:00:00Z') }],
        guardianships: [{ ...B, guardianPersonId: 'p-parent', createdAt: new Date('2026-01-01T00:00:00Z') }],
        invitationLinks: [{ ...A, personId: 'p-parent', createdAt: new Date('2026-05-07T10:00:00Z') }],
      }),
      A,
      ['first_family'],
    )
    expect(result).toEqual({})
  })
})

describe('signInMilestoneKeys', () => {
  it('names the sign-in milestones of the roles held today', () => {
    expect(signInMilestoneKeys({ clubAdmin: true, coach: true })).toEqual(['first_admin_signin', 'first_coach_signin'])
    expect(signInMilestoneKeys({ clubAdmin: false, coach: true })).toEqual(['first_coach_signin'])
    expect(signInMilestoneKeys({ clubAdmin: true, coach: false })).toEqual(['first_admin_signin'])
    expect(signInMilestoneKeys({ clubAdmin: false, coach: false })).toEqual([])
  })
})
