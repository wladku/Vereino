// Per-route framing seam (#1895): a module's embeddable route lies under `/embed`, and the longest declared prefix
// covers a request.
import { describe, expect, it } from '@jest/globals'
import {
  FRAMEABLE_ROUTE_TOKEN_PREFIX,
  frameableRouteIds,
  frameableRouteProblem,
  frameableRouteToken,
  matchFrameableRoute,
  type FrameableRouteDeclaration,
} from '../frameable-routes'

const route = (id: string, pathPrefix: string): FrameableRouteDeclaration => ({
  id,
  pathPrefix,
  frameAncestors: () => [],
})

const CATALOGUE = route('some_module.catalogue', '/embed/catalogue')

describe('frameable route tokens (#1895)', () => {
  it('names a declaration under clubCore.frameableRoute.<id>', () => {
    expect(FRAMEABLE_ROUTE_TOKEN_PREFIX).toBe('clubCore.frameableRoute.')
    expect(frameableRouteToken('some_module.catalogue')).toBe('clubCore.frameableRoute.some_module.catalogue')
  })

  it('reads the ids among registration names', () => {
    expect(
      frameableRouteIds([
        'em',
        'clubCore.frameableRoute.a.b',
        'clubCore.publicHostRoute.c.d',
        'clubCore.frameableRoute.e.f',
      ]),
    ).toEqual(['a.b', 'e.f'])
  })
})

describe('frameableRouteProblem (#1895)', () => {
  it('accepts a declaration under /embed', () => {
    expect(frameableRouteProblem(CATALOGUE)).toBeNull()
    expect(frameableRouteProblem(route('m.x', '/embed/towns/catalogue-2'))).toBeNull()
  })

  it('names the wrong field', () => {
    expect(frameableRouteProblem(null)).toBe('declaration')
    expect(frameableRouteProblem([])).toBe('declaration')
    expect(frameableRouteProblem('x')).toBe('declaration')
    expect(frameableRouteProblem({ ...CATALOGUE, id: 'NoModule' })).toBe('id')
    expect(frameableRouteProblem({ ...CATALOGUE, id: 42 })).toBe('id')
    for (const pathPrefix of [
      '/embed',
      '/embed/',
      '/towns/embed',
      '/p/club',
      '/embed/Upper',
      '/embed/a/',
      '/embedx/a',
      7,
    ]) {
      expect(frameableRouteProblem({ ...CATALOGUE, pathPrefix })).toBe('pathPrefix')
    }
    expect(frameableRouteProblem({ ...CATALOGUE, frameAncestors: ['https://a.pl'] })).toBe('frameAncestors')
  })
})

describe('matchFrameableRoute (#1895)', () => {
  const towns = route('b_module.towns', '/embed/towns')
  const townsCatalogue = route('a_module.towns_catalogue', '/embed/towns/catalogue')
  const twin = route('a_module.twin', '/embed/towns')

  it('covers the prefix and every path below it, nothing else', () => {
    expect(matchFrameableRoute('/embed/catalogue', [CATALOGUE])).toBe(CATALOGUE)
    expect(matchFrameableRoute('/embed/catalogue/2027', [CATALOGUE])).toBe(CATALOGUE)
    expect(matchFrameableRoute('/embed/catalogue-x', [CATALOGUE])).toBeNull()
    expect(matchFrameableRoute('/embed', [CATALOGUE])).toBeNull()
    expect(matchFrameableRoute('/embed/catalogue', [])).toBeNull()
  })

  it('takes the longest prefix, then the first id', () => {
    expect(matchFrameableRoute('/embed/towns/catalogue/x', [towns, townsCatalogue])).toBe(townsCatalogue)
    expect(matchFrameableRoute('/embed/towns/other', [towns, townsCatalogue])).toBe(towns)
    expect(matchFrameableRoute('/embed/towns', [towns, twin])).toBe(twin)
  })
})
