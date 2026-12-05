import { describe, expect, it } from '@jest/globals'
import { ACCOUNT_LINKS_CLUB_TABLES } from '../club-tables'
import { ACCOUNT_LINKS_CLUB_JOBS } from '../club-jobs'
import { errorCodes } from '../error-codes'
import {
  HANDOFF_RETENTION_MS,
  HANDOFF_TTL_MS,
  LINK_REQUEST_TTL_MS,
  accountLinksEnabled,
  handoffAddress,
  handoffCleanupCutoff,
  handoffTtlMs,
  isPanelPath,
  orderClubs,
  planLink,
  returnPathOf,
  rowsToDelete,
  slugFromClubAddress,
  switchLanding,
  slugFromHost,
  raisesRule,
  strictestRule,
  type MembershipRow,
} from '../rules'

const DOMAIN = { VEREINO_CLUB_DOMAIN: 'vereino.pl' }
const PORTED = { VEREINO_CLUB_DOMAIN: 'localhost:3100' }

const A = { tenantId: 'ta', organizationId: 'oa' }
const B = { tenantId: 'tb', organizationId: 'ob' }
const C = { tenantId: 'tc', organizationId: 'oc' }
const row = (id: string, club: typeof A, accountId = 'acc'): MembershipRow => ({
  id,
  ...club,
  userId: `u-${id}`,
  accountId,
})

describe('accountLinksEnabled (the switch, off by default)', () => {
  it('needs a true token and a club domain', () => {
    expect(accountLinksEnabled({ VEREINO_ACCOUNT_LINKS: '1', ...DOMAIN })).toBe(true)
    expect(accountLinksEnabled({ VEREINO_ACCOUNT_LINKS: ' On ', ...DOMAIN })).toBe(true)
    expect(accountLinksEnabled({ VEREINO_ACCOUNT_LINKS: '1' })).toBe(false)
    expect(accountLinksEnabled({ VEREINO_ACCOUNT_LINKS: '0', ...DOMAIN })).toBe(false)
    expect(accountLinksEnabled({ ...DOMAIN })).toBe(false)
  })
})

describe('handoff lifetimes (BR-GA6)', () => {
  it('gives a link request and a merge 15 minutes and every other code 60 seconds', () => {
    expect(handoffTtlMs('link-request')).toBe(LINK_REQUEST_TTL_MS)
    expect(handoffTtlMs('merge')).toBe(LINK_REQUEST_TTL_MS)
    expect(LINK_REQUEST_TTL_MS).toBe(15 * 60_000)
    for (const purpose of ['link', 'switch'] as const) expect(handoffTtlMs(purpose)).toBe(HANDOFF_TTL_MS)
    expect(HANDOFF_TTL_MS).toBe(60_000)
  })

  it('deletes dead codes 24 hours later', () => {
    const now = new Date('2026-12-03T12:00:00Z')
    expect(handoffCleanupCutoff(now).toISOString()).toBe('2026-12-02T12:00:00.000Z')
    expect(HANDOFF_RETENTION_MS).toBe(86_400_000)
  })
})

describe('slugFromClubAddress (J-GA01 step 3)', () => {
  it('reads a slug, a host or a URL of the club domain', () => {
    expect(slugFromClubAddress('orlik', DOMAIN)).toBe('orlik')
    expect(slugFromClubAddress('  Orlik.Vereino.pl ', DOMAIN)).toBe('orlik')
    expect(slugFromClubAddress('https://orlik.vereino.pl/club?x=1', DOMAIN)).toBe('orlik')
    expect(slugFromClubAddress('orlik.vereino.pl.', DOMAIN)).toBe('orlik')
    expect(slugFromClubAddress('http://orlik.localhost:3100/login', PORTED)).toBe('orlik')
  })

  it('refuses anything else', () => {
    expect(slugFromClubAddress('orlik.example.com', DOMAIN)).toBeNull()
    expect(slugFromClubAddress('', DOMAIN)).toBeNull()
    expect(slugFromClubAddress('x'.repeat(301), DOMAIN)).toBeNull()
    expect(slugFromClubAddress(42, DOMAIN)).toBeNull()
    expect(slugFromClubAddress('orlik', {})).toBeNull()
    expect(slugFromClubAddress('-bad-', DOMAIN)).toBeNull()
  })
})

describe('slugFromHost', () => {
  it('names the label of a club address', () => {
    expect(slugFromHost('orlik.vereino.pl', DOMAIN)).toBe('orlik')
    expect(slugFromHost('ORLIK.vereino.pl:443', DOMAIN)).toBe('orlik')
    expect(slugFromHost('orlik.localhost:3100', PORTED)).toBe('orlik')
  })

  it('is null for the instance, another host, www, a wrong port or a one-club instance', () => {
    expect(slugFromHost('vereino.pl', DOMAIN)).toBeNull()
    expect(slugFromHost('www.vereino.pl', DOMAIN)).toBeNull()
    expect(slugFromHost('orlik.example.com', DOMAIN)).toBeNull()
    expect(slugFromHost('orlik.localhost:9999', PORTED)).toBeNull()
    expect(slugFromHost('a.b.vereino.pl', DOMAIN)).toBeNull()
    expect(slugFromHost(null, DOMAIN)).toBeNull()
    expect(slugFromHost('orlik.vereino.pl', {})).toBeNull()
  })
})

describe('returnPathOf', () => {
  it('keeps nothing or a /club path', () => {
    expect(returnPathOf(undefined)).toEqual({ ok: true, path: null })
    expect(returnPathOf(null)).toEqual({ ok: true, path: null })
    expect(returnPathOf('')).toEqual({ ok: true, path: null })
    expect(returnPathOf('/club')).toEqual({ ok: true, path: '/club' })
    expect(returnPathOf('/club/calendar?week=2026-W49')).toEqual({ ok: true, path: '/club/calendar?week=2026-W49' })
  })

  it('keeps a panel path (E39-S07, #1148)', () => {
    expect(returnPathOf('/backend')).toEqual({ ok: true, path: '/backend' })
    expect(returnPathOf('/backend/people')).toEqual({ ok: true, path: '/backend/people' })
  })

  it('refuses another site, another area, traversal or a non-string', () => {
    const refused = [
      '//evil.example',
      'https://evil.example/club',
      '/api/auth',
      '/backendx',
      '/club/../backend',
      '/clubx',
      7,
    ]
    for (const value of refused) {
      expect(returnPathOf(value)).toEqual({ ok: false })
    }
    expect(returnPathOf(`/club/${'a'.repeat(600)}`)).toEqual({ ok: false })
  })
})

describe('isPanelPath', () => {
  it('matches the panel and its pages only', () => {
    expect(isPanelPath('/backend')).toBe(true)
    expect(isPanelPath('/backend/')).toBe(true)
    expect(isPanelPath('/backend/people')).toBe(true)
    expect(isPanelPath('/backend?tab=1')).toBe(true)
    expect(isPanelPath('/backendx')).toBe(false)
    expect(isPanelPath('/club/backend')).toBe(false)
  })
})

describe('switchLanding (E39-S07, #1148)', () => {
  const STAFF = ['vereino_club_admin']
  const MEMBER = ['vereino_member']

  it('falls back without a return path', () => {
    expect(switchLanding(null, STAFF, '/club')).toBe('/club')
  })

  it('keeps a member path for anyone', () => {
    expect(switchLanding('/club/calendar', MEMBER, '/club')).toBe('/club/calendar')
  })

  it('keeps a panel path for a staff user of that club only', () => {
    expect(switchLanding('/backend', STAFF, '/club')).toBe('/backend')
    expect(switchLanding('/backend', MEMBER, '/club')).toBe('/club')
    expect(switchLanding('/backend/people', [], '/club')).toBe('/club')
  })
})

describe('handoffAddress', () => {
  it('builds the link page of a club address', () => {
    expect(handoffAddress('https://orlik.vereino.pl/', 'a b')).toBe('https://orlik.vereino.pl/club/link/a%20b')
  })
})

describe('planLink (BR-GA1, BR-GA2, BR-GA4)', () => {
  it('starts a new account with the origin row for a single-club person', () => {
    expect(
      planLink({ originAccount: [], invitedUserLinked: false, invitedTenantId: 'tb', newAccountId: 'new' }),
    ).toEqual({
      ok: true,
      accountId: 'new',
      createOrigin: true,
    })
  })

  it('joins the origin account when it exists', () => {
    expect(
      planLink({
        originAccount: [row('1', A), row('3', C)],
        invitedUserLinked: false,
        invitedTenantId: 'tb',
        newAccountId: 'new',
      }),
    ).toEqual({ ok: true, accountId: 'acc', createOrigin: false })
  })

  it('refuses an invited user already linked, or a club the account already has', () => {
    expect(planLink({ originAccount: [], invitedUserLinked: true, invitedTenantId: 'tb', newAccountId: 'n' })).toEqual({
      ok: false,
      code: 'already_linked',
    })
    expect(
      planLink({
        originAccount: [row('1', A), row('2', B)],
        invitedUserLinked: false,
        invitedTenantId: 'tb',
        newAccountId: 'n',
      }),
    ).toEqual({ ok: false, code: 'club_already_linked' })
  })
})

describe('rowsToDelete (BR-GA4)', () => {
  it('removes the last remaining row too', () => {
    expect(rowsToDelete([row('1', A), row('2', B)], ['2']).map((r) => r.id)).toEqual(['2', '1'])
  })

  it('keeps an account of two or more rows', () => {
    expect(rowsToDelete([row('1', A), row('2', B), row('3', C)], ['3']).map((r) => r.id)).toEqual(['3'])
    expect(rowsToDelete([row('1', A), row('2', B)], []).map((r) => r.id)).toEqual([])
  })
})

describe('strictestRule (BR-GA7)', () => {
  it('ORs the second factor and the staff roles of the linked clubs', () => {
    expect(strictestRule([])).toEqual({ secondFactorRequired: false, staff: false })
    expect(
      strictestRule([
        { secondFactorRequired: false, roles: ['vereino_member'] },
        { secondFactorRequired: true, roles: ['vereino_treasurer', 'vereino_member'] },
      ]),
    ).toEqual({ secondFactorRequired: true, staff: true })
    expect(strictestRule([{ secondFactorRequired: false, roles: ['vereino_member', 'vereino_payer'] }])).toEqual({
      secondFactorRequired: false,
      staff: false,
    })
  })
})

describe('raisesRule (BR-GA7 for a merge, #1183)', () => {
  const rule = (secondFactorRequired: boolean, staff: boolean) => ({ secondFactorRequired, staff })
  it('is true when the other side brings the second factor or a staff session the own side lacks', () => {
    expect(raisesRule(rule(false, false), rule(true, false))).toBe(true)
    expect(raisesRule(rule(false, false), rule(false, true))).toBe(true)
    expect(raisesRule(rule(true, false), rule(true, true))).toBe(true)
    expect(raisesRule(rule(false, true), rule(true, true))).toBe(true)
  })
  it('is false when the other side is not stricter', () => {
    expect(raisesRule(rule(false, false), rule(false, false))).toBe(false)
    expect(raisesRule(rule(true, true), rule(true, true))).toBe(false)
    expect(raisesRule(rule(true, true), rule(false, false))).toBe(false)
    expect(raisesRule(rule(true, false), rule(true, false))).toBe(false)
  })
})

describe('orderClubs', () => {
  it('puts the current club first, then by name', () => {
    const clubs = [
      { name: 'Zorza', current: false },
      { name: 'Arabeska', current: false },
      { name: 'Orlik', current: true },
    ]
    expect(orderClubs(clubs).map((club) => club.name)).toEqual(['Orlik', 'Arabeska', 'Zorza'])
  })
})

describe('module tables, jobs and error codes', () => {
  it('lists both tables, the cleanup job and unique codes', () => {
    expect(ACCOUNT_LINKS_CLUB_TABLES).toEqual([
      'account_links_memberships',
      'account_links_handoffs',
      'account_links_merge_requests',
    ])
    expect(ACCOUNT_LINKS_CLUB_JOBS.map((job) => job.key)).toEqual(['account_links:cleanup'])
    const codes = errorCodes.map((entry) => entry.code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(errorCodes.find((entry) => entry.code === 'email_mismatch')?.status).toBe(403)
  })
})
