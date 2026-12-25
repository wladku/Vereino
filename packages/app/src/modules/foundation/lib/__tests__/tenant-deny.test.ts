// Generic deny seams for optional packages (#1744): registries, prefix matching and the feature strip, with fixture
// entries only (no optional package is named here).
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import {
  backendPageGate,
  clearTenantDenies,
  deniedFeaturesIn,
  featureDenied,
  featureDenies,
  featureDenyFingerprint,
  matchingPrefixDenies,
  registerFeatureDeny,
  registerTenantPrefixDeny,
  stripDeniedFeatures,
  tenantPrefixDenied,
  tenantPrefixDenies,
  type FeatureDenyEntry,
  type TenantPrefixDenyCall,
  type TenantPrefixDenyEntry,
} from '../tenant-deny'

type Caller = { sub: string; tenantId: string | null } | null
type Container = { fixture: true }
const CONTAINER: Container = { fixture: true }
const container = jest.fn(() => Promise.resolve(CONTAINER))
const ALLOWED_TENANT = 'tenant-allowed'
const auth = (tenantId: string | null) => () => Promise.resolve<Caller>({ sub: 'user-1', tenantId })
const noCaller = () => Promise.resolve<Caller>(null)

function fixturePrefix(
  overrides: Partial<TenantPrefixDenyEntry<Caller, Container>> = {},
): TenantPrefixDenyEntry<Caller, Container> {
  return {
    id: 'fixture.routes',
    apiPrefixes: ['/api/fixture_mod'],
    pagePrefixes: ['/backend/fixture_mod/'],
    allows: ({ auth: caller }) => Promise.resolve(caller?.tenantId === ALLOWED_TENANT),
    ...overrides,
  }
}

function fixtureFeatures(overrides: Partial<FeatureDenyEntry<Container>> = {}): FeatureDenyEntry<Container> {
  return {
    id: 'fixture.features',
    features: ['fixture_mod.view', 'fixture_mod.manage'],
    appliesToTenant: (tenantId) => Promise.resolve(tenantId !== ALLOWED_TENANT),
    ...overrides,
  }
}

afterEach(() => {
  clearTenantDenies()
  container.mockClear()
})

describe('registerTenantPrefixDeny', () => {
  it('stores a normalized frozen entry and replaces it by id', () => {
    registerTenantPrefixDeny(fixturePrefix())
    expect(tenantPrefixDenies()).toHaveLength(1)
    const [entry] = tenantPrefixDenies()
    expect(entry.pagePrefixes).toEqual(['/backend/fixture_mod'])
    expect(Object.isFrozen(entry)).toBe(true)
    registerTenantPrefixDeny(fixturePrefix({ apiPrefixes: ['/api/other'] }))
    expect(tenantPrefixDenies().map((item) => item.apiPrefixes)).toEqual([['/api/other']])
  })

  it('lists entries by id', () => {
    registerTenantPrefixDeny(fixturePrefix({ id: 'fixture.b' }))
    registerTenantPrefixDeny(fixturePrefix({ id: 'fixture.a' }))
    expect(tenantPrefixDenies().map((item) => item.id)).toEqual(['fixture.a', 'fixture.b'])
  })

  it('accepts an entry with only page or only API prefixes', () => {
    registerTenantPrefixDeny(fixturePrefix({ id: 'fixture.pages', apiPrefixes: [] }))
    registerTenantPrefixDeny(fixturePrefix({ id: 'fixture.api', pagePrefixes: [] }))
    expect(tenantPrefixDenies()).toHaveLength(2)
  })

  it.each([
    ['invalid id', { id: 'Bad Id' }],
    ['invalid id', { id: undefined as unknown as string }],
    ['allows is not a function', { allows: 'yes' as unknown as TenantPrefixDenyEntry['allows'] }],
    ['must be arrays', { apiPrefixes: '/api/x' as unknown as string[] }],
    ['must be arrays', { pagePrefixes: undefined as unknown as string[] }],
    ['no prefix', { apiPrefixes: [], pagePrefixes: [] }],
    ['invalid api prefix /api', { apiPrefixes: ['/api'] }],
    ['invalid api prefix /api/', { apiPrefixes: ['/api/'] }],
    ['invalid api prefix /backend/x', { apiPrefixes: ['/backend/x'] }],
    ['invalid api prefix /api/a//b', { apiPrefixes: ['/api/a//b'] }],
    ['invalid api prefix /api/a/../b', { apiPrefixes: ['/api/a/../b'] }],
    ['invalid page prefix /backend', { pagePrefixes: ['/backend'] }],
    ['invalid page prefix /backend/*', { pagePrefixes: ['/backend/*'] }],
  ])('throws %s', (message, overrides) => {
    expect(() => {
      registerTenantPrefixDeny(fixturePrefix(overrides))
    }).toThrow(message)
  })

  it('throws on a missing entry', () => {
    expect(() => {
      registerTenantPrefixDeny(undefined as unknown as TenantPrefixDenyEntry)
    }).toThrow('invalid id')
  })
})

describe('matchingPrefixDenies', () => {
  it('matches nothing with no entry', () => {
    expect(matchingPrefixDenies('api', '/api/fixture_mod')).toEqual([])
  })

  it('matches a prefix at a segment boundary only, with or without a trailing slash', () => {
    registerTenantPrefixDeny(fixturePrefix())
    expect(matchingPrefixDenies('api', '/api/fixture_mod')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/fixture_mod/')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/fixture_mod/items/1')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/fixture_modx')).toHaveLength(0)
    expect(matchingPrefixDenies('api', '/backend/fixture_mod')).toHaveLength(0)
    expect(matchingPrefixDenies('page', '/backend/fixture_mod/settings')).toHaveLength(1)
    expect(matchingPrefixDenies('page', '/api/fixture_mod')).toHaveLength(0)
    expect(matchingPrefixDenies('page', '/')).toHaveLength(0)
  })

  // #1957: the platform route matcher compares segments ignoring case, so `/API/Fixture_Mod` reaches the route.
  it('matches a path whatever its letter case', () => {
    registerTenantPrefixDeny(fixturePrefix())
    expect(matchingPrefixDenies('api', '/API/Fixture_Mod')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/FIXTURE_MOD/Items/1')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/Api/fixture_mod/')).toHaveLength(1)
    expect(matchingPrefixDenies('page', '/Backend/Fixture_mod/Settings')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/API/Fixture_ModX')).toHaveLength(0)
    expect(matchingPrefixDenies('page', '/API/FIXTURE_MOD')).toHaveLength(0)
  })

  it('stores mixed-case prefixes in lower case and matches them in any case', () => {
    registerTenantPrefixDeny(
      fixturePrefix({ apiPrefixes: ['/API/Fixture_Mod/Private/'], pagePrefixes: ['/backend/Fixture_Mod'] }),
    )
    const [entry] = tenantPrefixDenies()
    expect(entry.apiPrefixes).toEqual(['/api/fixture_mod/private'])
    expect(entry.pagePrefixes).toEqual(['/backend/fixture_mod'])
    expect(matchingPrefixDenies('api', '/api/fixture_mod/private/1')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/Fixture_Mod/PRIVATE')).toHaveLength(1)
    expect(matchingPrefixDenies('api', '/api/fixture_mod/public')).toHaveLength(0)
    expect(matchingPrefixDenies('page', '/BACKEND/fixture_mod')).toHaveLength(1)
  })
})

describe('tenantPrefixDenied', () => {
  it('reads nothing and creates no container with no matching entry', async () => {
    const loadAuth = jest.fn(auth('t'))
    expect(await tenantPrefixDenied('api', '/api/fixture_mod', loadAuth, container)).toBe(false)
    registerTenantPrefixDeny(fixturePrefix())
    expect(await tenantPrefixDenied('api', '/api/other', loadAuth, container)).toBe(false)
    expect(loadAuth).not.toHaveBeenCalled()
    expect(container).not.toHaveBeenCalled()
  })

  it('refuses a denied caller and passes an allowed one, with the container handed to allows', async () => {
    const allows = jest.fn(({ auth: caller }: TenantPrefixDenyCall<Caller, Container>) =>
      Promise.resolve(caller?.tenantId === ALLOWED_TENANT),
    )
    registerTenantPrefixDeny(fixturePrefix({ allows }))
    expect(await tenantPrefixDenied('api', '/api/fixture_mod/x', auth('tenant-other'), container)).toBe(true)
    expect(await tenantPrefixDenied('api', '/api/fixture_mod/x', auth(ALLOWED_TENANT), container)).toBe(false)
    expect(await tenantPrefixDenied('api', '/API/Fixture_Mod/x', auth('tenant-other'), container)).toBe(true)
    expect(await tenantPrefixDenied('page', '/backend/fixture_mod', noCaller, container)).toBe(true)
    expect(allows).toHaveBeenLastCalledWith({ auth: null, container: CONTAINER })
  })

  it('composes entries: any refusal wins', async () => {
    registerTenantPrefixDeny(fixturePrefix({ id: 'fixture.a', allows: () => Promise.resolve(true) }))
    registerTenantPrefixDeny(
      fixturePrefix({
        id: 'fixture.b',
        apiPrefixes: ['/api/fixture_mod/private'],
        allows: () => Promise.resolve(false),
      }),
    )
    expect(await tenantPrefixDenied('api', '/api/fixture_mod/public', auth('t'), container)).toBe(false)
    expect(await tenantPrefixDenied('api', '/api/fixture_mod/private/1', auth('t'), container)).toBe(true)
  })

  it('fails closed when allows throws or answers a non-boolean', async () => {
    registerTenantPrefixDeny(
      fixturePrefix({
        allows: () => Promise.reject(new Error('down')),
      }),
    )
    expect(await tenantPrefixDenied('api', '/api/fixture_mod', auth(ALLOWED_TENANT), container)).toBe(true)
    registerTenantPrefixDeny(fixturePrefix({ allows: () => Promise.resolve('yes' as unknown as boolean) }))
    expect(await tenantPrefixDenied('api', '/api/fixture_mod', auth(ALLOWED_TENANT), container)).toBe(true)
  })
})

describe('registerFeatureDeny', () => {
  it('stores sorted unique features, replaces by id and lists by id', () => {
    registerFeatureDeny(
      fixtureFeatures({ id: 'fixture.b', features: ['fixture_mod.view', 'fixture_mod.a', 'fixture_mod.view'] }),
    )
    registerFeatureDeny(fixtureFeatures({ id: 'fixture.a', features: ['other_mod.*'] }))
    expect(featureDenies().map((entry) => [entry.id, entry.features])).toEqual([
      ['fixture.a', ['other_mod.*']],
      ['fixture.b', ['fixture_mod.a', 'fixture_mod.view']],
    ])
    registerFeatureDeny(fixtureFeatures({ id: 'fixture.a', features: ['x_mod.view'] }))
    expect(featureDenies()[0].features).toEqual(['x_mod.view'])
  })

  it.each([
    ['invalid id', { id: '1bad' }],
    ['appliesToTenant is not a function', { appliesToTenant: null as unknown as FeatureDenyEntry['appliesToTenant'] }],
    ['no feature', { features: [] }],
    ['no feature', { features: 'x.view' as unknown as string[] }],
    ['invalid feature *', { features: ['*'] }],
    ['invalid feature a.*.b', { features: ['a.*.b'] }],
    ['invalid feature 7', { features: [7 as unknown as string] }],
  ])('throws %s', (message, overrides) => {
    expect(() => {
      registerFeatureDeny(fixtureFeatures(overrides))
    }).toThrow(message)
  })

  it('throws on a missing entry', () => {
    expect(() => {
      registerFeatureDeny(undefined as unknown as FeatureDenyEntry)
    }).toThrow('invalid id')
  })
})

describe('featureDenied', () => {
  it.each([
    ['fixture_mod.view', 'fixture_mod.view', true],
    ['fixture_mod.manage', 'fixture_mod.view', false],
    ['*', 'fixture_mod.view', true],
    ['fixture_mod.view', 'fixture_mod.*', true],
    ['fixture_mod', 'fixture_mod.*', true],
    ['fixture_mod.sub.*', 'fixture_mod.*', true],
    ['fixture_modx.view', 'fixture_mod.*', false],
    ['fixture_mod.*', 'fixture_mod.view', true],
    ['fixture_mo.*', 'fixture_mod.view', false],
    ['other.*', 'fixture_mod.*', false],
  ])('%s against %s is %s', (granted, denied, expected) => {
    expect(featureDenied(granted, denied)).toBe(expected)
  })
})

describe('deniedFeaturesIn and stripDeniedFeatures', () => {
  const granted = ['people.view', 'fixture_mod.view', 7, 'fixture_mod.manage', 'payments.*']

  it('lists the removed features in order, none without a deny', () => {
    expect(deniedFeaturesIn(granted, ['fixture_mod.*'])).toEqual(['fixture_mod.view', 'fixture_mod.manage'])
    expect(deniedFeaturesIn(granted, [])).toEqual([])
  })

  it('strips them, keeping the rest, and answers null when nothing changes', () => {
    expect(stripDeniedFeatures(granted, ['fixture_mod.view'])).toEqual([
      'people.view',
      7,
      'fixture_mod.manage',
      'payments.*',
    ])
    expect(stripDeniedFeatures(granted, ['other.view'])).toBeNull()
    expect(stripDeniedFeatures(null, ['fixture_mod.view'])).toBeNull()
  })
})

describe('featureDenyFingerprint', () => {
  it('keeps ids and sorted features only, sorted by id', () => {
    expect(
      featureDenyFingerprint([
        fixtureFeatures({ id: 'fixture.b', features: ['b.y', 'b.x'] }),
        { id: 'fixture.a', features: ['a.x'] },
      ]),
    ).toEqual([
      { id: 'fixture.a', features: ['a.x'] },
      { id: 'fixture.b', features: ['b.x', 'b.y'] },
    ])
  })
})

describe('the shared store', () => {
  it('lives on globalThis, so a second copy of the module sees the same entries', async () => {
    registerTenantPrefixDeny(fixturePrefix())
    await jest.isolateModulesAsync(async () => {
      const copy = await import('../tenant-deny')
      expect(copy.tenantPrefixDenies().map((entry) => entry.id)).toEqual(['fixture.routes'])
    })
  })
})

describe('backendPageGate (#1822)', () => {
  const calls: string[] = []
  const gate = (options: { requireAuth: boolean; caller?: Caller; denied?: boolean; allowed?: boolean }) =>
    backendPageGate<NonNullable<Caller>>({
      requireAuth: options.requireAuth,
      signIn: () => {
        calls.push('signIn')
        return Promise.resolve(options.caller === undefined ? { sub: 'user-1', tenantId: 't' } : options.caller)
      },
      prefixDenied: () => {
        calls.push('prefixDenied')
        return Promise.resolve(options.denied ?? false)
      },
      accessAllowed: () => {
        calls.push('accessAllowed')
        return Promise.resolve(options.allowed ?? true)
      },
    })
  afterEach(() => {
    calls.length = 0
  })

  it('answers not found to a refused caller before the role and feature checks, which would deny access', async () => {
    await expect(gate({ requireAuth: true, denied: true, allowed: false })).resolves.toBe('not_found')
    expect(calls).toEqual(['signIn', 'prefixDenied'])
  })

  it('sends a caller without a session to sign in before any deny is read', async () => {
    await expect(gate({ requireAuth: true, caller: null, denied: true })).resolves.toBe('sign_in')
    expect(calls).toEqual(['signIn'])
  })

  it('runs the role and feature checks for an allowed caller', async () => {
    await expect(gate({ requireAuth: true, allowed: false })).resolves.toBe('access_denied')
    await expect(gate({ requireAuth: true })).resolves.toBe('allowed')
    expect(calls).toEqual(['signIn', 'prefixDenied', 'accessAllowed', 'signIn', 'prefixDenied', 'accessAllowed'])
  })

  it('runs only the prefix deny on a page without a session requirement', async () => {
    await expect(gate({ requireAuth: false, denied: true })).resolves.toBe('not_found')
    await expect(gate({ requireAuth: false })).resolves.toBe('allowed')
    expect(calls).toEqual(['prefixDenied', 'prefixDenied'])
  })
})
