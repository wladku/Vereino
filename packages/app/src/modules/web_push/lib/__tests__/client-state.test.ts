import { describe, expect, it } from '@jest/globals'
import {
  base64UrlToBytes,
  deviceLocale,
  deviceSupport,
  isAppleMobile,
  pushViewState,
  sameServerKey,
} from '../client-state'

const facts = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  userAgent: 'Android',
  standalone: false,
}

describe('push client state (REQ-WP02)', () => {
  it('knows which devices can get push', () => {
    expect(deviceSupport(facts)).toBe('supported')
    expect(deviceSupport({ ...facts, hasPushManager: false })).toBe('unsupported')
    expect(deviceSupport({ ...facts, userAgent: 'iPhone' })).toBe('ios_not_installed')
    expect(deviceSupport({ ...facts, userAgent: 'iPhone', standalone: true })).toBe('supported')
    expect(isAppleMobile('Macintosh; Mobile/15E148')).toBe(true)
    expect(isAppleMobile('Macintosh; Intel')).toBe(false)
  })

  it('picks one state per situation', () => {
    const base = { available: true, support: 'supported' as const, permission: 'default' as const, subscribed: false }
    expect(pushViewState({ ...base, available: false })).toBe('unavailable')
    expect(pushViewState({ ...base, support: 'ios_not_installed' })).toBe('ios_not_installed')
    expect(pushViewState({ ...base, permission: 'denied' })).toBe('denied')
    expect(pushViewState(base)).toBe('off')
    expect(pushViewState({ ...base, subscribed: true })).toBe('off')
    expect(pushViewState({ ...base, subscribed: true, permission: 'granted' })).toBe('on')
  })

  it('converts and compares the server key', () => {
    const key = Buffer.from([4, 1, 2, 250]).toString('base64url')
    expect(Array.from(base64UrlToBytes(key))).toEqual([4, 1, 2, 250])
    expect(sameServerKey(new Uint8Array([4, 1, 2, 250]).buffer, key)).toBe(true)
    expect(sameServerKey(new Uint8Array([4, 1, 2, 251]).buffer, key)).toBe(false)
    expect(sameServerKey(new Uint8Array([4]).buffer, key)).toBe(false)
    expect(sameServerKey(null, key)).toBe(false)
  })

  it('reads the device language', () => {
    expect(deviceLocale('pl-PL')).toBe('pl')
    expect(deviceLocale('EN')).toBe('en')
    expect(deviceLocale('x')).toBeNull()
    expect(deviceLocale(undefined)).toBeNull()
  })
})
