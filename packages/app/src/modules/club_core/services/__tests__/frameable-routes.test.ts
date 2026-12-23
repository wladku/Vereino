// The registration seam of an embeddable route (#1895) on a real Awilix container: a module registers its declaration
// from its `di.ts`; the resolver reads only the valid declarations and answers nothing when none covers the path.
import { asValue, createContainer } from 'awilix'
import { describe, expect, it } from '@jest/globals'
import { frameableRouteToken, type FrameableRouteDeclaration } from '../../lib/frameable-routes'
import { frameAncestorsOfRequest, registerFrameableRoute, registeredFrameableRoutes } from '../frameable-routes'

const CATALOGUE: FrameableRouteDeclaration = {
  id: 'some_module.catalogue',
  pathPrefix: '/embed/catalogue',
  frameAncestors: ({ hostHeader }) => (hostHeader === 'a.towns.example' ? ['https://gmina-a.example.pl'] : []),
}

describe('frameable route registration (#1895)', () => {
  it('reads nothing when no module declares a route', () => {
    expect(registeredFrameableRoutes(createContainer())).toEqual([])
  })

  it('reads a registered declaration', () => {
    const container = createContainer()
    registerFrameableRoute(container, CATALOGUE)
    expect(registeredFrameableRoutes(container)).toEqual([CATALOGUE])
  })

  it('fails the boot on an invalid declaration', () => {
    expect(() => {
      registerFrameableRoute(createContainer(), { ...CATALOGUE, pathPrefix: '/p/catalogue' })
    }).toThrow('[internal] frameable route some_module.catalogue: pathPrefix')
  })

  it('skips an invalid value or one registered under another id', () => {
    const container = createContainer()
    container.register({
      [frameableRouteToken('bad.value')]: asValue({ id: 'bad.value' }),
      [frameableRouteToken('other.id')]: asValue(CATALOGUE),
    })
    expect(registeredFrameableRoutes(container)).toEqual([])
  })
})

describe('frameAncestorsOfRequest (#1895)', () => {
  const containerWith = (...routes: FrameableRouteDeclaration[]) => {
    const container = createContainer()
    for (const route of routes) registerFrameableRoute(container, route)
    return () => Promise.resolve(container)
  }

  it('answers nothing without a covering declaration', async () => {
    await expect(
      frameAncestorsOfRequest({ pathname: '/embed/catalogue', hostHeader: 'a.towns.example' }, containerWith()),
    ).resolves.toEqual([])
    await expect(
      frameAncestorsOfRequest({ pathname: '/embed/other', hostHeader: 'a.towns.example' }, containerWith(CATALOGUE)),
    ).resolves.toEqual([])
  })

  it('passes the request and the container to the covering declaration and returns its answer', async () => {
    const seen: unknown[] = []
    const factory = containerWith({
      ...CATALOGUE,
      frameAncestors: (request) => {
        seen.push(request)
        return CATALOGUE.frameAncestors(request)
      },
    })
    const container = await factory()
    await expect(
      frameAncestorsOfRequest({ pathname: '/embed/catalogue/2027', hostHeader: 'a.towns.example' }, factory),
    ).resolves.toEqual(['https://gmina-a.example.pl'])
    expect(seen).toEqual([{ pathname: '/embed/catalogue/2027', hostHeader: 'a.towns.example', container }])
    await expect(frameAncestorsOfRequest({ pathname: '/embed/catalogue', hostHeader: null }, factory)).resolves.toEqual(
      [],
    )
  })
})
