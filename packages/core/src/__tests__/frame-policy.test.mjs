// Per-route framing seam (#1895): the origin allow-list rules and the proxy's decision.
import assert from 'node:assert/strict'
import { afterEach, describe, test } from 'node:test'
import {
  EMBED_PATH_PREFIX,
  FRAME_ANCESTORS_TIMEOUT_MS,
  MAX_FRAME_ANCESTOR_ORIGINS,
  frameAncestorOrigin,
  frameAncestorOrigins,
  framePolicy,
  installFrameAncestorsResolver,
  isEmbedPath,
  requestFrameAncestors,
} from '../frame-policy.ts'

describe('isEmbedPath', () => {
  test('takes /embed and every path below it', () => {
    assert.equal(EMBED_PATH_PREFIX, '/embed')
    assert.equal(isEmbedPath('/embed'), true)
    assert.equal(isEmbedPath('/embed/'), true)
    assert.equal(isEmbedPath('/embed/towns/a'), true)
  })

  test('takes no other path', () => {
    for (const pathname of ['/', '/embedded', '/embed-x', '/p/club/embed', '/EMBED/x', '/api/embed']) {
      assert.equal(isEmbedPath(pathname), false, pathname)
    }
  })
})

describe('frameAncestorOrigin', () => {
  test('keeps an https origin, lower case, without a trailing slash', () => {
    assert.equal(frameAncestorOrigin('https://gmina.example.pl'), 'https://gmina.example.pl')
    assert.equal(frameAncestorOrigin(' HTTPS://Gmina.Example.PL/ '), 'https://gmina.example.pl')
    assert.equal(frameAncestorOrigin('https://gmina.example.pl:8443'), 'https://gmina.example.pl:8443')
    assert.equal(frameAncestorOrigin('https://xn--gmina-zca.pl'), 'https://xn--gmina-zca.pl')
    assert.equal(frameAncestorOrigin('https://10.0.0.1'), 'https://10.0.0.1')
    assert.equal(frameAncestorOrigin('https://[::1]:3000'), 'https://[::1]:3000')
  })

  test('keeps http only for a loopback host', () => {
    assert.equal(frameAncestorOrigin('http://localhost:3000'), 'http://localhost:3000')
    assert.equal(frameAncestorOrigin('http://a.localhost:3000'), 'http://a.localhost:3000')
    assert.equal(frameAncestorOrigin('http://127.0.0.1:4100'), 'http://127.0.0.1:4100')
    assert.equal(frameAncestorOrigin('http://[::1]'), 'http://[::1]')
    assert.equal(frameAncestorOrigin('http://gmina.example.pl'), null)
  })

  test('refuses anything that is not exactly one origin', () => {
    for (const value of [
      undefined,
      null,
      42,
      '',
      '*',
      "'self'",
      "'none'",
      'gmina.example.pl',
      'https://*.example.pl',
      'https://gmina.example.pl;',
      'https://gmina.example.pl/page',
      'https://gmina.example.pl?x=1',
      'https://gmina.example.pl#x',
      'https://user@gmina.example.pl',
      'https://gmina.example.pl:443',
      'https://a_b.example.pl',
      'https://-a.example.pl',
      'https://gmina.example.pl https://evil.example',
      'https://zażółć.pl',
      'ftp://gmina.example.pl',
      'data:text/html,x',
      'javascript:alert(1)',
      'https://',
    ]) {
      assert.equal(frameAncestorOrigin(value), null, String(value))
    }
  })
})

describe('frameAncestorOrigins', () => {
  test('keeps a valid list without duplicates', () => {
    assert.deepEqual(frameAncestorOrigins(['https://a.pl', 'https://B.pl/', 'https://a.pl']), [
      'https://a.pl',
      'https://b.pl',
    ])
    assert.deepEqual(frameAncestorOrigins([]), [])
  })

  test('refuses the whole list for one wrong entry, a non-array or too many entries', () => {
    assert.deepEqual(frameAncestorOrigins(['https://a.pl', '*']), [])
    assert.deepEqual(frameAncestorOrigins('https://a.pl'), [])
    assert.deepEqual(frameAncestorOrigins(null), [])
    const many = Array.from({ length: MAX_FRAME_ANCESTOR_ORIGINS + 1 }, (_, index) => `https://a${String(index)}.pl`)
    assert.deepEqual(frameAncestorOrigins(many), [])
    assert.equal(frameAncestorOrigins(many.slice(0, MAX_FRAME_ANCESTOR_ORIGINS)).length, MAX_FRAME_ANCESTOR_ORIGINS)
  })
})

describe('requestFrameAncestors', () => {
  afterEach(() => {
    installFrameAncestorsResolver(null)
  })

  const embed = { pathname: '/embed/towns/a', hostHeader: 'a.towns.example' }

  test('is empty without a resolver', async () => {
    installFrameAncestorsResolver(null)
    assert.deepEqual(await requestFrameAncestors(embed), [])
  })

  test('never asks the resolver outside /embed', async () => {
    let calls = 0
    installFrameAncestorsResolver(() => {
      calls += 1
      return ['https://a.pl']
    })
    assert.deepEqual(await requestFrameAncestors({ pathname: '/p/club', hostHeader: null }), [])
    assert.equal(calls, 0)
  })

  test('passes the request on and returns the valid answer, sync or async', async () => {
    const seen = []
    installFrameAncestorsResolver((request) => {
      seen.push(request)
      return ['https://a.pl']
    })
    assert.deepEqual(await requestFrameAncestors(embed), ['https://a.pl'])
    assert.deepEqual(seen, [embed])
    installFrameAncestorsResolver(() => Promise.resolve(['https://b.pl']))
    assert.deepEqual(await requestFrameAncestors(embed), ['https://b.pl'])
  })

  test('is empty for an invalid answer, a throw, a rejection and a timeout', async () => {
    installFrameAncestorsResolver(() => ['https://a.pl', 'https://*.pl'])
    assert.deepEqual(await requestFrameAncestors(embed), [])
    installFrameAncestorsResolver(() => {
      throw new Error('boom')
    })
    assert.deepEqual(await requestFrameAncestors(embed), [])
    installFrameAncestorsResolver(() => Promise.reject(new Error('boom')))
    assert.deepEqual(await requestFrameAncestors(embed), [])
    installFrameAncestorsResolver(() => new Promise(() => {}))
    assert.deepEqual(await requestFrameAncestors(embed, 10), [])
    assert.equal(FRAME_ANCESTORS_TIMEOUT_MS, 2_000)
  })
})

describe('framePolicy', () => {
  test('keeps SAMEORIGIN without granted origins', () => {
    assert.deepEqual(framePolicy({ granted: [], loopbackOrigins: null }), {
      frameAncestorOrigins: [],
      xFrameOptions: 'SAMEORIGIN',
    })
  })

  test('lists exactly the granted origins and drops X-Frame-Options', () => {
    assert.deepEqual(framePolicy({ granted: ['https://a.pl', 'https://b.pl'], loopbackOrigins: null }), {
      frameAncestorOrigins: ['https://a.pl', 'https://b.pl'],
      xFrameOptions: null,
    })
  })

  test('adds the loopback origins of the development server and never sends X-Frame-Options there', () => {
    const loopbackOrigins = ['http://localhost:*', 'http://127.0.0.1:*']
    assert.deepEqual(framePolicy({ granted: [], loopbackOrigins }), {
      frameAncestorOrigins: loopbackOrigins,
      xFrameOptions: null,
    })
    assert.deepEqual(framePolicy({ granted: ['https://a.pl', 'http://localhost:*'], loopbackOrigins }), {
      frameAncestorOrigins: [...loopbackOrigins, 'https://a.pl'],
      xFrameOptions: null,
    })
  })
})
