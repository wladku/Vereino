import { describe, expect, it, jest } from '@jest/globals'
import {
  WEB_APP_CLUB_LOOKUP_LIMIT,
  WEB_APP_CLUB_MAX_ENTRIES,
  WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES,
  WEB_APP_CLUB_TTL_MS,
  createSlugCache,
  processSlugCache,
} from '../slug-cache'

describe('createSlugCache (#1060)', () => {
  it('looks a slug up once per window, however many requests name it', async () => {
    const cache = createSlugCache<string>({ ttlMs: 1000, maxEntries: 10 })
    const load = jest.fn(() => Promise.resolve('club'))
    for (let i = 0; i < 100; i += 1) expect(await cache.read('ks-orzel', load, 5000 + i)).toBe('club')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('looks the slug up again once the window is over', async () => {
    const cache = createSlugCache<string>({ ttlMs: 1000, maxEntries: 10 })
    expect(await cache.read('ks-orzel', () => Promise.resolve('old'), 0)).toBe('old')
    expect(await cache.read('ks-orzel', () => Promise.resolve('new'), 999)).toBe('old')
    expect(await cache.read('ks-orzel', () => Promise.resolve('new'), 1000)).toBe('new')
    expect(cache.size()).toBe(1)
  })

  it('keeps each slug apart, including a slug that names no club', async () => {
    const cache = createSlugCache<string | null>({ ttlMs: 1000, maxEntries: 10 })
    await cache.read('a', () => Promise.resolve('A'), 0)
    await cache.read('b', () => Promise.resolve(null), 0)
    const load = jest.fn(() => Promise.resolve('other'))
    expect(await cache.read('a', load, 1)).toBe('A')
    expect(await cache.read('b', load, 1)).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('shares one load between concurrent misses of a slug', async () => {
    const cache = createSlugCache<string>({ ttlMs: 1000, maxEntries: 10 })
    let finish: (value: string) => void = () => {}
    const load = jest.fn(() => new Promise<string>((resolve) => (finish = resolve)))
    const first = cache.read('a', load, 0)
    const second = cache.read('a', load, 1)
    finish('A')
    expect(await Promise.all([first, second])).toEqual(['A', 'A'])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keeps no failed load, so the next request tries again', async () => {
    const cache = createSlugCache<string>({ ttlMs: 1000, maxEntries: 10 })
    await expect(cache.read('a', () => Promise.reject(new Error('down')), 0)).rejects.toThrow('down')
    expect(cache.size()).toBe(0)
    expect(await cache.read('a', () => Promise.resolve('A'), 1)).toBe('A')
  })

  it('a failed load replaced by a newer one does not drop the newer one', async () => {
    const cache = createSlugCache<string>({ ttlMs: 10, maxEntries: 10 })
    let fail: (error: Error) => void = () => {}
    const failing = cache.read('a', () => new Promise<string>((_resolve, reject) => (fail = reject)), 0)
    const fresh = cache.read('a', () => Promise.resolve('A'), 10)
    fail(new Error('late'))
    await expect(failing).rejects.toThrow('late')
    expect(await fresh).toBe('A')
    expect(await cache.read('a', () => Promise.resolve('other'), 11)).toBe('A')
  })

  it('drops the oldest slug when full and forgets everything on clear', async () => {
    const cache = createSlugCache<string>({ ttlMs: 1000, maxEntries: 2 })
    await cache.read('a', () => Promise.resolve('A'), 0)
    await cache.read('b', () => Promise.resolve('B'), 0)
    await cache.read('c', () => Promise.resolve('C'), 0)
    expect(cache.size()).toBe(2)
    const load = jest.fn(() => Promise.resolve('A2'))
    expect(await cache.read('a', load, 1)).toBe('A2')
    expect(load).toHaveBeenCalledTimes(1)
    expect(await cache.read('c', () => Promise.resolve('other'), 1)).toBe('C')
    cache.clear()
    expect(cache.size()).toBe(0)
  })

  it('uses the clock when the caller passes none', async () => {
    const cache = createSlugCache<string>({ ttlMs: 60_000, maxEntries: 10 })
    await cache.read('a', () => Promise.resolve('A'))
    expect(await cache.read('a', () => Promise.resolve('other'))).toBe('A')
  })

  it('keeps the web app identity a short time and a bounded number of slugs', () => {
    expect(WEB_APP_CLUB_TTL_MS).toBe(15_000)
    expect(WEB_APP_CLUB_MAX_ENTRIES).toBe(500)
    expect(WEB_APP_CLUB_MAX_UNKNOWN_ENTRIES).toBe(100)
  })

  it('counts at most 60 slug lookups per minute and client (#1235)', () => {
    expect(WEB_APP_CLUB_LOOKUP_LIMIT).toEqual({ points: 60, duration: 60, keyPrefix: 'club_core_slug_lookup' })
  })
})

describe('createSlugCache under a flood of distinct slugs (#1235)', () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve))

  it('never lets slugs that name no club push a real club out', async () => {
    const cache = createSlugCache<string | null>({ ttlMs: 1000, maxEntries: 2, maxUnknownEntries: 3 })
    await cache.read('ks-orzel', () => Promise.resolve('Orzel'), 0)
    await cache.read('uks-sokol', () => Promise.resolve('Sokol'), 0)
    await settle()
    for (let i = 0; i < 50; i += 1) await cache.read(`nope-${String(i)}`, () => Promise.resolve(null), 1)
    await settle()
    expect(cache.knownSize()).toBe(2)
    expect(cache.size()).toBe(5)
    const load = jest.fn(() => Promise.resolve('other'))
    expect(await cache.read('ks-orzel', load, 2)).toBe('Orzel')
    expect(await cache.read('uks-sokol', load, 2)).toBe('Sokol')
    expect(await cache.read('nope-49', load, 2)).toBeNull()
    expect(load).not.toHaveBeenCalled()
    expect(await cache.read('nope-0', load, 2)).toBe('other')
  })

  it('peeks at a fresh slug without loading, and at nothing else', async () => {
    const cache = createSlugCache<string | null>({ ttlMs: 1000, maxEntries: 2, maxUnknownEntries: 2 })
    expect(cache.peek('a', 0)).toBeUndefined()
    await cache.read('a', () => Promise.resolve('A'), 0)
    await cache.read('b', () => Promise.resolve(null), 0)
    await settle()
    expect(await cache.peek('a', 999)).toBe('A')
    expect(await cache.peek('b', 999)).toBeNull()
    expect(cache.peek('a', 1000)).toBeUndefined()
    await cache.read('c', () => Promise.resolve('C'))
    expect(await cache.peek('c')).toBe('C')
  })

  it('a known slug pushed out of the unknown bucket while loading still joins the known bucket', async () => {
    const cache = createSlugCache<string | null>({ ttlMs: 1000, maxEntries: 2, maxUnknownEntries: 1 })
    let finish: (value: string) => void = () => {}
    const pending = cache.read('a', () => new Promise<string>((resolve) => (finish = resolve)), 0)
    await cache.read('nope', () => Promise.resolve(null), 0)
    finish('A')
    expect(await pending).toBe('A')
    await settle()
    expect(cache.knownSize()).toBe(1)
    expect(await cache.read('a', () => Promise.resolve('other'), 1)).toBe('A')
  })

  it('an old load never replaces a newer one of the same slug', async () => {
    const cache = createSlugCache<string | null>({ ttlMs: 10, maxEntries: 2, maxUnknownEntries: 2 })
    let finish: (value: string) => void = () => {}
    const old = cache.read('a', () => new Promise<string>((resolve) => (finish = resolve)), 0)
    await cache.read('a', () => Promise.resolve(null), 10)
    finish('A')
    expect(await old).toBe('A')
    await settle()
    expect(cache.knownSize()).toBe(0)
    expect(await cache.read('a', () => Promise.resolve('other'), 11)).toBeNull()
  })

  it('takes a custom rule for a known value', async () => {
    const cache = createSlugCache<string>({
      ttlMs: 1000,
      maxEntries: 1,
      maxUnknownEntries: 1,
      isKnown: (v) => v !== '',
    })
    await cache.read('a', () => Promise.resolve('A'), 0)
    await cache.read('b', () => Promise.resolve(''), 0)
    await settle()
    expect(cache.knownSize()).toBe(1)
    expect(cache.size()).toBe(2)
  })
})

describe('processSlugCache (#1297)', () => {
  const options = { ttlMs: 1000, maxEntries: 2 }

  it('creates one cache per key and holder and hands the same one out again', async () => {
    const holder = {}
    const key = Symbol('a')
    const first = processSlugCache<string>(key, options, holder)
    await first.read('a', () => Promise.resolve('A'), 0)
    const again = processSlugCache<string>(key, { ttlMs: 1, maxEntries: 1 }, holder)
    expect(again).toBe(first)
    expect(processSlugCache<string>(Symbol('b'), options, holder)).not.toBe(first)
    expect(processSlugCache<string>(key, options, {})).not.toBe(first)
  })

  it('keeps the cache on globalThis by default', () => {
    const key = Symbol.for('vereino.club_core.slugCacheTest')
    const cache = processSlugCache<string>(key, options)
    expect(Reflect.get(globalThis, key)).toBe(cache)
    expect(processSlugCache<string>(key, options)).toBe(cache)
    Reflect.deleteProperty(globalThis, key)
  })
})
