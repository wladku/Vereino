import { describe, expect, it, jest } from '@jest/globals'
import { WEB_APP_CLUB_MAX_ENTRIES, WEB_APP_CLUB_TTL_MS, createSlugCache } from '../slug-cache'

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
  })
})
