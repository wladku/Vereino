import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { createPublicIntakeGuard, lapsedPageRedirect } from '../lapse'

// The lapse guards' service side (#1233, security report M-1 and M-2; the review of #1255): where a page request of a
// user of a restricted club goes (`lapsedPageRedirect`), and the refusal of a sessionless public intake
// (`createPublicIntakeGuard`). The register's row, the operator scope and the club grants are stubbed; the allow-lists
// themselves are covered in `lib/__tests__/lapse.test.ts`.

type Grant = { kind: string }
const operatorScopeOf = jest.fn<() => Promise<{ tenantId: string; organizationId: string } | null>>()
const resolveGrants = jest.fn<() => Promise<Grant[]>>()
const throwError = jest.fn<(code: string) => Promise<never>>()

jest.mock('../register', () => ({ operatorScopeOf: () => operatorScopeOf() }))
jest.mock('../../data/entities', () => ({ PilotRecord: 'PilotRecord' }))
jest.mock('../../data/queries', () => ({ clubSettingsIdOf: jest.fn() }))
jest.mock('../../api/errors', () => ({
  pilotRegisterErrors: { throw: (code: string) => throwError(code), create: jest.fn() },
}))
jest.mock('@/modules/foundation', () => ({
  jobCommandContext: jest.fn(),
  scopeContract: { resolve: () => resolveGrants() },
}))

const ON = { VEREINO_PILOT_LAPSE_RULE: 'on', VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: 'true' }
const OFF = { VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: 'true' }
const OPERATOR = { tenantId: 'op-t', organizationId: 'op-o' }
const CLUB = { clubTenantId: 'club-t', clubOrganizationId: 'club-o' }

/** A container whose register holds `row` (a restricted club's row) or nothing. */
function containerWith(row: typeof CLUB | null) {
  const findOne = jest.fn<(...args: unknown[]) => Promise<typeof row>>(() => Promise.resolve(row))
  const container = {
    resolve: (name: string) => {
      if (name !== 'em') throw new Error(`[test] unexpected resolve(${name})`)
      return { fork: () => ({ findOne }) }
    },
  }
  return { container: container as never, findOne }
}

const member = { sub: 'u-1', tenantId: 'club-t', orgId: 'club-o' } as unknown as AuthContext

beforeEach(() => {
  operatorScopeOf.mockReset().mockResolvedValue(OPERATOR)
  resolveGrants.mockReset().mockResolvedValue([])
  throwError.mockReset().mockImplementation((code) => Promise.reject(new Error(code)))
})

describe('lapsedPageRedirect', () => {
  it('with the switch off sends the message page to /club and lets every other page render', async () => {
    const { container, findOne } = containerWith(CLUB)
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club/lapsed', container }, OFF)).toBe('/club')
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club', container }, OFF)).toBeNull()
    expect(findOne).not.toHaveBeenCalled()
  })

  it('sends a user of a restricted club without club_admin to the message page, except the rights pages', async () => {
    const { container } = containerWith(CLUB)
    const go = (pathname: string) => lapsedPageRedirect({ auth: member, pathname, container }, ON)
    expect(await go('/club')).toBe('/club/lapsed')
    expect(await go('/club/profile/password')).toBe('/club/lapsed')
    expect(await go('/club/lapsed')).toBeNull()
    expect(await go('/club/profile')).toBeNull()
    expect(await go('/club/profile/leave')).toBeNull()
    expect(await go('/club/wards/p-1')).toBeNull()
  })

  it('lets the club administrator and a user of an open club everywhere and sends them off the message page', async () => {
    resolveGrants.mockResolvedValue([{ kind: 'club_admin' }])
    const restricted = containerWith(CLUB).container
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club', container: restricted }, ON)).toBeNull()
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club/lapsed', container: restricted }, ON)).toBe(
      '/club',
    )
    resolveGrants.mockResolvedValue([])
    const open = containerWith(null).container
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club', container: open }, ON)).toBeNull()
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club/wards/p-1', container: open }, ON)).toBeNull()
    expect(await lapsedPageRedirect({ auth: member, pathname: '/club/lapsed', container: open }, ON)).toBe('/club')
  })

  it('treats a request without a session as not lapsed', async () => {
    const { container, findOne } = containerWith(CLUB)
    expect(await lapsedPageRedirect({ auth: null, pathname: '/club', container }, ON)).toBeNull()
    expect(await lapsedPageRedirect({ auth: null, pathname: '/club/lapsed', container }, ON)).toBe('/club')
    expect(findOne).not.toHaveBeenCalled()
  })
})

describe('createPublicIntakeGuard', () => {
  it('refuses a restricted club with club_unavailable, reading only that tenant’s row in the operator scope', async () => {
    const { container, findOne } = containerWith(CLUB)
    await expect(
      createPublicIntakeGuard(container).assertOpen({ tenantId: 'club-t', organizationId: 'club-o' }),
    ).rejects.toThrow('club_unavailable')
    expect(throwError).toHaveBeenCalledWith('club_unavailable')
    expect(findOne).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ...OPERATOR,
        clubTenantId: 'club-t',
        lapseStage: { $in: ['read_only', 'due_for_deletion'] },
        counted: true,
      }),
      expect.anything(),
    )
  })

  it('lets an open club, another organization of the tenant and an instance without an operator scope through', async () => {
    await expect(
      createPublicIntakeGuard(containerWith(null).container).assertOpen({
        tenantId: 'club-t',
        organizationId: 'club-o',
      }),
    ).resolves.toBeUndefined()
    await expect(
      createPublicIntakeGuard(containerWith(CLUB).container).assertOpen({
        tenantId: 'club-t',
        organizationId: 'other-o',
      }),
    ).resolves.toBeUndefined()
    operatorScopeOf.mockResolvedValue(null)
    await expect(
      createPublicIntakeGuard(containerWith(CLUB).container).assertOpen({
        tenantId: 'club-t',
        organizationId: 'club-o',
      }),
    ).resolves.toBeUndefined()
    expect(throwError).not.toHaveBeenCalled()
  })

  it('fails closed when the register cannot be read', async () => {
    const container = {
      resolve: () => ({
        fork: () => ({
          findOne: () => Promise.reject(new Error('db down')),
        }),
      }),
    } as never
    await expect(
      createPublicIntakeGuard(container).assertOpen({ tenantId: 'club-t', organizationId: 'club-o' }),
    ).rejects.toThrow('db down')
  })
})
