// The registration seam of a module's host pattern (#1893) on a real Awilix container: a module registers its
// declaration from its `di.ts`; the pages read only the valid declarations, and none when no module declares one.
import { asValue, createContainer } from 'awilix'
import { describe, expect, it } from '@jest/globals'
import { publicHostRouteToken, type PublicHostRouteDeclaration } from '../../lib/public-host-routes'
import { registerPublicHostRoute, registeredPublicHostRoutes } from '../public-host-routes'

const SITE: PublicHostRouteDeclaration = {
  id: 'some_module.site',
  domain: () => 'towns.vereino.pl',
  pathPrefix: '/towns',
  isValidSlug: () => true,
}

describe('public host route registration (#1893)', () => {
  it('reads nothing when no module declares a pattern', () => {
    expect(registeredPublicHostRoutes(createContainer())).toEqual([])
  })

  it('reads a registered declaration', () => {
    const container = createContainer()
    registerPublicHostRoute(container, SITE)
    expect(registeredPublicHostRoutes(container)).toEqual([SITE])
  })

  it('fails the boot on an invalid declaration', () => {
    expect(() => {
      registerPublicHostRoute(createContainer(), { ...SITE, pathPrefix: '/club' })
    }).toThrow('[internal] public host route some_module.site: pathPrefix')
  })

  it('skips an invalid value or one registered under another id', () => {
    const container = createContainer()
    container.register({
      [publicHostRouteToken('bad.value')]: asValue({ id: 'bad.value' }),
      [publicHostRouteToken('other.id')]: asValue(SITE),
    })
    expect(registeredPublicHostRoutes(container)).toEqual([])
  })
})
