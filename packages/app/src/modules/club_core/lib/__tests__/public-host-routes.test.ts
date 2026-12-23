// Host-to-path seam for a module's public pages (#1893): a declared `<slug>.<domain>` host maps to the module's prefix,
// a refused slug answers 404, and a one-club instance, club hosts, the instance's own address and unmatched hosts are
// left exactly as before.
import { describe, expect, it } from '@jest/globals'
import { CLUB_DOMAIN_ENV } from '@vereino/core'
import { requestHost } from '../club-host'
import {
  PUBLIC_HOST_ROUTE_TOKEN_PREFIX,
  matchPublicHostRoute,
  publicHostPath,
  publicHostRouteIds,
  publicHostRouteProblem,
  publicHostRouteToken,
  resolvePublicHostRoute,
  slugUnderDomain,
  type PublicHostRouteDeclaration,
} from '../public-host-routes'

const ENV = { [CLUB_DOMAIN_ENV]: 'vereino.pl', APP_URL: 'https://app.vereino.pl', SITE_DOMAIN: 'towns.vereino.pl' }

const SITE: PublicHostRouteDeclaration = {
  id: 'some_module.site',
  domain: (env) => env.SITE_DOMAIN ?? null,
  pathPrefix: '/towns',
  isValidSlug: (slug) => slug === 'krakow' || slug === 'gdansk',
}

/** What the seam makes of `path` on `hostHeader` with `routes` declared. */
function resolve(
  hostHeader: string | null,
  path: string,
  routes = [SITE],
  env: Record<string, string | undefined> = ENV,
) {
  return resolvePublicHostRoute({ hostHeader, host: requestHost(hostHeader, env), routes, pathname: path, env })
}

describe('public host route tokens', () => {
  it('names the token by id and finds ids among registrations', () => {
    expect(publicHostRouteToken('some_module.site')).toBe(`${PUBLIC_HOST_ROUTE_TOKEN_PREFIX}some_module.site`)
    expect(publicHostRouteIds(['em', 'clubCore.publicHostRoute.a.b', 'people.memberDestination.x.y'])).toEqual(['a.b'])
  })
})

describe('publicHostRouteProblem', () => {
  it('accepts a valid declaration', () => {
    expect(publicHostRouteProblem(SITE)).toBeNull()
    expect(publicHostRouteProblem({ ...SITE, pathPrefix: '/towns/site-2' })).toBeNull()
  })

  it('names the first invalid part', () => {
    expect(publicHostRouteProblem(null)).toBe('declaration')
    expect(publicHostRouteProblem([SITE])).toBe('declaration')
    expect(publicHostRouteProblem({ ...SITE, id: 'NoModule' })).toBe('id')
    expect(publicHostRouteProblem({ ...SITE, id: 7 })).toBe('id')
    expect(publicHostRouteProblem({ ...SITE, domain: 'towns.vereino.pl' })).toBe('domain')
    expect(publicHostRouteProblem({ ...SITE, pathPrefix: 'towns' })).toBe('pathPrefix')
    expect(publicHostRouteProblem({ ...SITE, pathPrefix: '/towns/' })).toBe('pathPrefix')
    expect(publicHostRouteProblem({ ...SITE, pathPrefix: '/' })).toBe('pathPrefix')
    expect(publicHostRouteProblem({ ...SITE, pathPrefix: undefined })).toBe('pathPrefix')
    expect(publicHostRouteProblem({ ...SITE, isValidSlug: true })).toBe('isValidSlug')
  })

  it('refuses a prefix under a reserved app path', () => {
    for (const prefix of ['/api', '/backend/x', '/club', '/p', '/login', '/reset', '/start', '/offline', '/app-icon']) {
      expect(publicHostRouteProblem({ ...SITE, pathPrefix: prefix })).toBe('pathPrefix')
    }
  })
})

describe('slugUnderDomain', () => {
  it('reads one label under the domain, on any port when the domain has none', () => {
    expect(slugUnderDomain('Krakow.Towns.Vereino.pl', 'towns.vereino.pl')).toBe('krakow')
    expect(slugUnderDomain('krakow.towns.vereino.pl:8443', 'towns.vereino.pl')).toBe('krakow')
  })

  it('matches the port when the domain names one', () => {
    expect(slugUnderDomain('krakow.towns.localhost:3123', 'towns.localhost:3123')).toBe('krakow')
    expect(slugUnderDomain('krakow.towns.localhost:4000', 'towns.localhost:3123')).toBeNull()
  })

  it('refuses another domain, the bare domain, a nested or malformed label', () => {
    expect(slugUnderDomain('krakow.vereino.pl', 'towns.vereino.pl')).toBeNull()
    expect(slugUnderDomain('towns.vereino.pl', 'towns.vereino.pl')).toBeNull()
    expect(slugUnderDomain('a.krakow.towns.vereino.pl', 'towns.vereino.pl')).toBeNull()
    expect(slugUnderDomain('-krakow.towns.vereino.pl', 'towns.vereino.pl')).toBeNull()
    expect(slugUnderDomain('kra_kow.towns.vereino.pl', 'towns.vereino.pl')).toBeNull()
  })
})

describe('publicHostPath', () => {
  it('puts the request path under the prefix and the slug', () => {
    expect(publicHostPath('/towns', 'krakow', '/')).toBe('/towns/krakow')
    expect(publicHostPath('/towns', 'krakow', '')).toBe('/towns/krakow')
    expect(publicHostPath('/towns', 'krakow', '/activities/football/')).toBe('/towns/krakow/activities/football')
    expect(publicHostPath('/towns', 'krakow', 'activities')).toBe('/towns/krakow/activities')
  })

  it("keeps another slug's path under this slug", () => {
    expect(publicHostPath('/towns', 'krakow', '/towns/gdansk')).toBe('/towns/krakow/towns/gdansk')
  })
})

describe('matchPublicHostRoute', () => {
  it('never matches a one-club instance, a club host or the instance address', () => {
    const single = { APP_URL: 'https://app.vereino.pl', SITE_DOMAIN: 'towns.vereino.pl' }
    const host = 'krakow.towns.vereino.pl'
    expect(
      matchPublicHostRoute({ hostHeader: host, host: requestHost(host, single), routes: [SITE], env: single }),
    ).toBeNull()
    for (const club of ['orlik.vereino.pl', 'vereino.pl', 'www.vereino.pl', 'app.vereino.pl']) {
      expect(
        matchPublicHostRoute({ hostHeader: club, host: requestHost(club, ENV), routes: [SITE], env: ENV }),
      ).toBeNull()
    }
  })

  it('needs a host header', () => {
    expect(matchPublicHostRoute({ hostHeader: null, host: { kind: 'unknown' }, routes: [SITE], env: ENV })).toBeNull()
  })

  it('skips a declaration whose domain is off, failing or the club domain', () => {
    const host = 'krakow.towns.vereino.pl'
    const off = { ...SITE, id: 'a.off', domain: () => null }
    const failing = {
      ...SITE,
      id: 'b.failing',
      domain: () => {
        throw new Error('boom')
      },
    }
    const club = { ...SITE, id: 'c.club', domain: () => 'https://Vereino.pl/' }
    const unknownLabel = 'www-reserved.vereino.pl'
    expect(
      matchPublicHostRoute({ hostHeader: unknownLabel, host: { kind: 'unknown' }, routes: [club], env: ENV }),
    ).toBeNull()
    expect(
      matchPublicHostRoute({ hostHeader: host, host: requestHost(host, ENV), routes: [off, failing, club], env: ENV }),
    ).toBeNull()
    expect(
      matchPublicHostRoute({ hostHeader: host, host: requestHost(host, ENV), routes: [failing, SITE], env: ENV }),
    ).toEqual({ route: SITE, slug: 'krakow' })
  })

  it('tries declarations in id order', () => {
    const host = 'krakow.towns.vereino.pl'
    const later = { ...SITE, id: 'z_module.site', pathPrefix: '/later' }
    const earlier = { ...SITE, id: 'a_module.site', domain: () => 'https://towns.vereino.pl/', pathPrefix: '/earlier' }
    const match = matchPublicHostRoute({
      hostHeader: host,
      host: requestHost(host, ENV),
      routes: [later, earlier],
      env: ENV,
    })
    expect(match?.route.pathPrefix).toBe('/earlier')
  })
})

describe('resolvePublicHostRoute', () => {
  it('maps a valid slug to the module path', async () => {
    await expect(resolve('krakow.towns.vereino.pl', '/')).resolves.toEqual({
      kind: 'path',
      pathname: '/towns/krakow',
      routeId: 'some_module.site',
    })
    await expect(resolve('gdansk.towns.vereino.pl', '/activities')).resolves.toEqual({
      kind: 'path',
      pathname: '/towns/gdansk/activities',
      routeId: 'some_module.site',
    })
  })

  it('answers not found for a refused slug, a failing or rejecting check and a non-true answer', async () => {
    await expect(resolve('lodz.towns.vereino.pl', '/')).resolves.toEqual({ kind: 'not_found' })
    const failing = {
      ...SITE,
      isValidSlug: () => {
        throw new Error('boom')
      },
    }
    await expect(resolve('krakow.towns.vereino.pl', '/', [failing])).resolves.toEqual({ kind: 'not_found' })
    const rejecting = { ...SITE, isValidSlug: () => Promise.reject(new Error('down')) }
    await expect(resolve('krakow.towns.vereino.pl', '/', [rejecting])).resolves.toEqual({ kind: 'not_found' })
    const truthy = { ...SITE, isValidSlug: () => 'yes' as unknown as boolean }
    await expect(resolve('krakow.towns.vereino.pl', '/', [truthy])).resolves.toEqual({ kind: 'not_found' })
    const asyncValid = { ...SITE, isValidSlug: () => Promise.resolve(true) }
    await expect(resolve('krakow.towns.vereino.pl', '/', [asyncValid])).resolves.toMatchObject({ kind: 'path' })
  })

  it('leaves club hosts, the instance, a one-club instance and unmatched hosts as they are', async () => {
    for (const host of ['orlik.vereino.pl', 'vereino.pl', 'app.vereino.pl', 'example.com', 'a.b.vereino.pl', null]) {
      await expect(resolve(host, '/')).resolves.toBeNull()
    }
    await expect(resolve('krakow.towns.vereino.pl', '/', [])).resolves.toBeNull()
    await expect(
      resolve('krakow.towns.vereino.pl', '/', [SITE], { SITE_DOMAIN: 'towns.vereino.pl' }),
    ).resolves.toBeNull()
  })
})
