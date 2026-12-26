import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import {
  createAccountLinksClubAccess,
  createPublicIntakeGuard,
  readOnlyRefusal,
  restrictedApiRefusal,
  restrictedPageMiddleware,
  restrictedPageRedirect,
} from '../access-guards'

// The club access state's guards (club access state spec REQ-AS04, DD-AS11; #1529; moved from the pilot register's lapse
// guards, #1027, #1233, #1262). `clubCore.accessState` is stubbed: whether restrictions are active, which tenant is
// restricted and who holds `club_admin`; the allow-lists themselves are covered in `lib/__tests__/access-guards.test.ts`.

const createError = jest.fn<(code: string) => Promise<{ status: number; body: Record<string, unknown> }>>()
const throwError = jest.fn<(code: string) => Promise<never>>()

jest.mock('../../api/errors', () => ({
  clubCoreErrors: { create: (code: string) => createError(code), throw: (code: string) => throwError(code) },
}))
jest.mock('@/modules/foundation', () => ({}))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveTranslations: () => Promise.resolve({ translate: (key: string, fallback: string) => `${key}|${fallback}` }),
}))

const CLUB = { tenantId: 'club-t', organizationId: 'club-o' }
const PILOT_CLUB = { ...CLUB, cause: 'pilot_ended' as const }
const OVERDUE_CLUB = { ...CLUB, cause: 'payment_overdue' as const }

type Access = {
  active: boolean
  restricted: typeof PILOT_CLUB | typeof OVERDUE_CLUB | null
  admins: string[]
}

function containerWith(access: Access) {
  const restrictedClubOf = jest.fn((tenantId: string) =>
    Promise.resolve(access.active && access.restricted?.tenantId === tenantId ? access.restricted : null),
  )
  const holdsClubAdmin = jest.fn((_club: unknown, userId: string) => Promise.resolve(access.admins.includes(userId)))
  const service = { restrictionsActive: () => access.active, restrictedClubOf, holdsClubAdmin }
  const container = {
    resolve: (name: string) => {
      if (name !== 'clubCore.accessState') throw new Error(`[test] unexpected resolve(${name})`)
      return service
    },
  }
  return { container: container as never, restrictedClubOf, holdsClubAdmin }
}

const RESTRICTED: Access = { active: true, restricted: PILOT_CLUB, admins: [] }
const OVERDUE: Access = { ...RESTRICTED, restricted: OVERDUE_CLUB }
const OVERDUE_READ_ONLY = 'club_core.errors.club_read_only_payment_overdue|club_read_only'
const OVERDUE_LAPSED = 'club_core.errors.club_access_lapsed_payment_overdue|club_access_lapsed'
const member = { sub: 'u-1', tenantId: 'club-t', orgId: 'club-o' } as unknown as AuthContext

beforeEach(() => {
  createError.mockReset().mockImplementation((code) => Promise.resolve({ status: 403, body: { error: code, code } }))
  throwError.mockReset().mockImplementation((code) => Promise.reject(new Error(code)))
})

describe('readOnlyRefusal (command interceptor)', () => {
  it('refuses a write of a signed-in user of a restricted club with club_read_only', async () => {
    const { container } = containerWith(RESTRICTED)
    const refusal = await readOnlyRefusal({
      commandId: 'club_core.settings.update',
      input: {},
      auth: member,
      container,
    })
    expect(refusal).toEqual({ status: 403, body: { error: 'club_read_only', code: 'club_read_only' } })
  })

  it('treats an API key as no actor for the own profile update', async () => {
    const { container } = containerWith(RESTRICTED)
    const key = { ...member, isApiKey: true } as unknown as AuthContext
    const own = { commandId: 'auth.users.update', input: { id: 'u-1' }, container }
    expect(await readOnlyRefusal({ ...own, auth: key })).not.toBeNull()
    expect(await readOnlyRefusal({ ...own, auth: member })).toBeNull()
  })

  it('reads nothing while restrictions are off, and lets an open club through', async () => {
    const off = containerWith({ ...RESTRICTED, active: false })
    expect(await readOnlyRefusal({ commandId: 'x.y', input: {}, auth: member, container: off.container })).toBeNull()
    expect(off.restrictedClubOf).not.toHaveBeenCalled()
    const open = containerWith({ ...RESTRICTED, restricted: null })
    expect(await readOnlyRefusal({ commandId: 'x.y', input: {}, auth: member, container: open.container })).toBeNull()
  })

  // DD-AS11: the old allow-list rule `commandId.startsWith('pilot_register.')` is dropped. Its commands run either
  // without a user (a club job, the shell) or as an operator-tenant actor, whose tenant holds no club state: neither is
  // refused.
  it.each([
    'pilot_register.pilots.advance_lapse',
    'pilot_register.pilots.sync_access_state',
    'pilot_register.pilots.mark_paid',
    'pilot_register.usage.record_day',
  ])('never refuses the writer command %s (DD-AS11)', async (commandId) => {
    const { container } = containerWith(RESTRICTED)
    expect(await readOnlyRefusal({ commandId, input: {}, auth: null, container })).toBeNull()
    const operator = { sub: 'op-u', tenantId: 'op-t', orgId: 'op-o' } as unknown as AuthContext
    expect(await readOnlyRefusal({ commandId, input: {}, auth: operator, container })).toBeNull()
    const noTenant = { sub: 'u-1' } as unknown as AuthContext
    expect(await readOnlyRefusal({ commandId, input: {}, auth: noTenant, container })).toBeNull()
  })
})

describe('the refusal texts follow the restriction cause (#2019)', () => {
  const write = (container: never) => readOnlyRefusal({ commandId: 'x.y', input: {}, auth: member, container })
  const request = (container: never) => restrictedApiRefusal({ auth: member, pathname: '/groups/groups', container })

  it('names the overdue payment for payment_overdue, with the same code and status', async () => {
    expect(await write(containerWith(OVERDUE).container)).toEqual({
      status: 403,
      body: { error: OVERDUE_READ_ONLY, code: 'club_read_only' },
    })
    const refused = await request(containerWith(OVERDUE).container)
    expect(refused?.status).toBe(403)
    expect(await refused?.json()).toEqual({ error: OVERDUE_LAPSED, code: 'club_access_lapsed' })
    await expect(
      createAccountLinksClubAccess(containerWith(OVERDUE).container).assertWritable(CLUB),
    ).rejects.toMatchObject({ status: 403, body: { error: OVERDUE_READ_ONLY, code: 'club_read_only' } })
    expect(throwError).not.toHaveBeenCalled()
  })

  it('keeps the pilot text for pilot_ended (the cause a missing stored one reads as)', async () => {
    expect((await write(containerWith(RESTRICTED).container))?.body.error).toBe('club_read_only')
    expect(await (await request(containerWith(RESTRICTED).container))?.json()).toEqual({
      error: 'club_access_lapsed',
      code: 'club_access_lapsed',
    })
  })

  it('still refuses when the restriction read fails: the guards never let a request through on an error', async () => {
    const { container, restrictedClubOf } = containerWith(OVERDUE)
    restrictedClubOf.mockRejectedValue(new Error('db down'))
    await expect(write(container)).rejects.toThrow('db down')
    await expect(request(container)).rejects.toThrow('db down')
    await expect(createAccountLinksClubAccess(container).assertWritable(CLUB)).rejects.toThrow('db down')
  })
})

describe('restrictedApiRefusal (API request guard)', () => {
  it('refuses a user without club_admin with club_access_lapsed, but not on an allowed path', async () => {
    const { container } = containerWith(RESTRICTED)
    const refused = await restrictedApiRefusal({ auth: member, pathname: '/groups/groups', container })
    expect(refused?.status).toBe(403)
    expect(await refused?.json()).toEqual({ error: 'club_access_lapsed', code: 'club_access_lapsed' })
    expect(await restrictedApiRefusal({ auth: member, pathname: '/auth/session', container })).toBeNull()
  })

  it('lets the club administrator, an API key of an administrator and an open club through', async () => {
    const { container, holdsClubAdmin } = containerWith({ ...RESTRICTED, admins: ['u-1', 'u-key-owner'] })
    expect(await restrictedApiRefusal({ auth: member, pathname: '/groups/groups', container })).toBeNull()
    const key = { sub: 'key-1', tenantId: 'club-t', isApiKey: true, userId: 'u-key-owner' } as unknown as AuthContext
    expect(await restrictedApiRefusal({ auth: key, pathname: '/groups/groups', container })).toBeNull()
    expect(holdsClubAdmin).toHaveBeenLastCalledWith(PILOT_CLUB, 'u-key-owner')
    const open = containerWith({ ...RESTRICTED, restricted: null }).container
    expect(await restrictedApiRefusal({ auth: member, pathname: '/groups/groups', container: open })).toBeNull()
  })

  it('refuses an API key without a user, and reads nothing while restrictions are off', async () => {
    const { container } = containerWith(RESTRICTED)
    const key = { sub: 'key-1', tenantId: 'club-t', isApiKey: true } as unknown as AuthContext
    expect((await restrictedApiRefusal({ auth: key, pathname: '/groups/groups', container }))?.status).toBe(403)
    const off = containerWith({ ...RESTRICTED, active: false })
    expect(await restrictedApiRefusal({ auth: member, pathname: '/x', container: off.container })).toBeNull()
    expect(off.restrictedClubOf).not.toHaveBeenCalled()
  })
})

describe('restrictedPageRedirect', () => {
  it('while restrictions are off sends the message page to /club and lets every other page render', async () => {
    const { container, restrictedClubOf } = containerWith({ ...RESTRICTED, active: false })
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club/lapsed', container })).toBe('/club')
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club', container })).toBeNull()
    expect(restrictedClubOf).not.toHaveBeenCalled()
  })

  it('sends a user of a restricted club without club_admin to the message page, except the rights pages', async () => {
    const { container } = containerWith(RESTRICTED)
    const go = (pathname: string) => restrictedPageRedirect({ auth: member, pathname, container })
    expect(await go('/club')).toBe('/club/lapsed')
    expect(await go('/club/profile/password')).toBe('/club/lapsed')
    expect(await go('/club/lapsed')).toBeNull()
    expect(await go('/club/profile')).toBeNull()
    expect(await go('/club/profile/leave')).toBeNull()
    expect(await go('/club/wards/p-1')).toBeNull()
  })

  it('lets the club administrator and a user of an open club everywhere and sends them off the message page', async () => {
    const admin = containerWith({ ...RESTRICTED, admins: ['u-1'] }).container
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club', container: admin })).toBeNull()
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club/lapsed', container: admin })).toBe('/club')
    const open = containerWith({ ...RESTRICTED, restricted: null }).container
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club', container: open })).toBeNull()
    expect(await restrictedPageRedirect({ auth: member, pathname: '/club/lapsed', container: open })).toBe('/club')
  })

  it('treats a request without a session as not restricted', async () => {
    const { container, restrictedClubOf } = containerWith(RESTRICTED)
    expect(await restrictedPageRedirect({ auth: null, pathname: '/club', container })).toBeNull()
    expect(await restrictedPageRedirect({ auth: null, pathname: '/club/lapsed', container })).toBe('/club')
    expect(restrictedClubOf).not.toHaveBeenCalled()
  })
})

describe('restrictedPageMiddleware', () => {
  it('redirects, continues on the target page itself and without a session', async () => {
    const { container } = containerWith(RESTRICTED)
    const load = () => Promise.resolve(container)
    expect(await restrictedPageMiddleware('/club', member, load)).toEqual({
      action: 'redirect',
      location: '/club/lapsed',
    })
    expect(await restrictedPageMiddleware('/club/lapsed', member, load)).toEqual({ action: 'continue' })
    expect(await restrictedPageMiddleware('/club', null, load)).toEqual({ action: 'continue' })
  })

  it('keeps the page when the check fails', async () => {
    const failing = () => Promise.reject(new Error('container down'))
    expect(await restrictedPageMiddleware('/club', member, failing)).toEqual({ action: 'continue' })
  })
})

describe('createPublicIntakeGuard', () => {
  it('refuses a restricted club with club_unavailable', async () => {
    const { container, restrictedClubOf } = containerWith(RESTRICTED)
    await expect(createPublicIntakeGuard(container).assertOpen(CLUB)).rejects.toThrow('club_unavailable')
    expect(restrictedClubOf).toHaveBeenCalledWith('club-t')
  })

  it('lets an open club and another organization of the tenant through', async () => {
    await expect(
      createPublicIntakeGuard(containerWith({ ...RESTRICTED, restricted: null }).container).assertOpen(CLUB),
    ).resolves.toBeUndefined()
    await expect(
      createPublicIntakeGuard(containerWith(RESTRICTED).container).assertOpen({ ...CLUB, organizationId: 'other-o' }),
    ).resolves.toBeUndefined()
    expect(throwError).not.toHaveBeenCalled()
  })
})

describe('createAccountLinksClubAccess', () => {
  it('refuses the read of a user without club_admin of a restricted club, and every write into it', async () => {
    const hook = createAccountLinksClubAccess(containerWith(RESTRICTED).container)
    expect(await hook.readRefused(CLUB, 'u-1')).toBe(true)
    await expect(hook.assertWritable(CLUB)).rejects.toMatchObject({ status: 403, body: { code: 'club_read_only' } })
  })

  it('lets the club administrator read, and an open club or restrictions off answer nothing', async () => {
    expect(
      await createAccountLinksClubAccess(containerWith({ ...RESTRICTED, admins: ['u-1'] }).container).readRefused(
        CLUB,
        'u-1',
      ),
    ).toBe(false)
    for (const access of [
      { ...RESTRICTED, restricted: null },
      { ...RESTRICTED, active: false },
    ]) {
      const hook = createAccountLinksClubAccess(containerWith(access).container)
      expect(await hook.readRefused(CLUB, 'u-1')).toBe(false)
      await expect(hook.assertWritable(CLUB)).resolves.toBeUndefined()
    }
  })
})
