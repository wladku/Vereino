import { describe, expect, it } from '@jest/globals'
import {
  base64UrlToBytes,
  deviceLocale,
  deviceSupport,
  isSignOutFormAction,
  LOGOUT_PATH,
  OFFER_SNOOZE_MS,
  isAppleMobile,
  mayConfirmOnPanel,
  mayOfferForAccount,
  mayOfferOnDevice,
  offerSnoozed,
  PUSH_STATE_TEXT,
  pushStateText,
  pushViewState,
  sameServerKey,
} from '../client-state'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'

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

describe('Today card (REQ-WP01; #1124)', () => {
  const now = new Date('2026-12-03T18:00:00Z')
  const recent = new Date(now.getTime() - OFFER_SNOOZE_MS + 60_000).toISOString()
  const old = new Date(now.getTime() - OFFER_SNOOZE_MS).toISOString()

  it('treats "Not now" as hiding the card for 30 days', () => {
    expect(offerSnoozed(null, now)).toBe(false)
    expect(offerSnoozed(undefined, now)).toBe(false)
    expect(offerSnoozed('not a date', now)).toBe(false)
    expect(offerSnoozed(recent, now)).toBe(true)
    expect(offerSnoozed(old, now)).toBe(false)
  })

  it('offers only in the installed app, on a device with push, before the browser was asked', () => {
    const device = {
      support: 'supported' as const,
      standalone: true,
      permission: 'default' as const,
      localDismissedAt: null,
      now,
    }
    expect(mayOfferOnDevice(device)).toBe(true)
    expect(mayOfferOnDevice({ ...device, standalone: false })).toBe(false)
    expect(mayOfferOnDevice({ ...device, support: 'unsupported' })).toBe(false)
    expect(mayOfferOnDevice({ ...device, permission: 'granted' })).toBe(false)
    expect(mayOfferOnDevice({ ...device, permission: 'denied' })).toBe(false)
    expect(mayOfferOnDevice({ ...device, localDismissedAt: recent })).toBe(false)
  })

  it('offers only while push is available, the browser has no subscription and no other device said "Not now"', () => {
    const account = { available: true, subscribed: false, serverDismissedAt: null, now }
    expect(mayOfferForAccount(account)).toBe(true)
    expect(mayOfferForAccount({ ...account, available: false })).toBe(false)
    expect(mayOfferForAccount({ ...account, subscribed: true })).toBe(false)
    expect(mayOfferForAccount({ ...account, serverDismissedAt: recent })).toBe(false)
    expect(mayOfferForAccount({ ...account, serverDismissedAt: old })).toBe(true)
  })

  it('confirms on a panel page only a subscription this browser stored for the signed-in user (#1166)', () => {
    expect(mayConfirmOnPanel('sub-a', ['sub-a', 'sub-b'])).toBe(true)
    expect(mayConfirmOnPanel('sub-a', ['sub-b'])).toBe(false)
    expect(mayConfirmOnPanel('sub-a', [])).toBe(false)
    expect(mayConfirmOnPanel('sub-a', null)).toBe(false)
    expect(mayConfirmOnPanel(null, ['sub-a'])).toBe(false)
  })
})

describe('panel sign-out form (#1170)', () => {
  const origin = 'https://club.example'
  it("matches only this origin's logout route", () => {
    expect(isSignOutFormAction(`${origin}${LOGOUT_PATH}`, origin)).toBe(true)
    expect(isSignOutFormAction(`${origin}${LOGOUT_PATH}/`, origin)).toBe(true)
    expect(isSignOutFormAction(LOGOUT_PATH, origin)).toBe(true)
    expect(isSignOutFormAction(`https://other.example${LOGOUT_PATH}`, origin)).toBe(false)
    expect(isSignOutFormAction(`${origin}/api/auth/locale`, origin)).toBe(false)
    expect(isSignOutFormAction('', origin)).toBe(false)
    expect(isSignOutFormAction(null, origin)).toBe(false)
    expect(isSignOutFormAction('/x', 'not a url')).toBe(false)
  })
})

describe('push state text (#1300)', () => {
  it('names the app settings for a blocked permission inside the store app only', () => {
    expect(pushStateText('denied', true)).toBe('web_push.profile.state.deniedStoreApp')
    expect(pushStateText('denied', false)).toBe('web_push.profile.state.denied')
    expect(pushStateText('unsupported', true)).toBe(PUSH_STATE_TEXT.unsupported)
    expect(pushStateText('unavailable', false)).toBe('web_push.profile.state.unavailable')
  })

  it('has every state text in the en and pl catalogs', () => {
    const keys = [...Object.values(PUSH_STATE_TEXT), pushStateText('denied', true)]
    for (const catalog of [en, pl] as Array<Record<string, string>>) {
      for (const key of keys) expect(typeof catalog[key]).toBe('string')
    }
  })
})
