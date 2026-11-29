// VPS spec phase 1 (DD-H04, DD-H05, BR-H1, A-H05, A-H12; E33-S02 #944): which hosts the TLS gate approves, its secret
// header and its issuance limit.
import { describe, expect, it } from '@jest/globals'
import { CLUB_DOMAIN_ENV } from '@vereino/core'
import {
  TLS_APPROVED_HOST,
  TLS_HOUR_WINDOW,
  TLS_LIMITED_SIGNAL,
  TLS_NEW_HOSTS_PER_HOUR,
  TLS_NEW_HOSTS_PER_WEEK,
  TLS_WEEK_DAYS,
  issuanceDayWindows,
  issuanceDecision,
  tlsAskSecretMatches,
  tlsAskTarget,
} from '../tls-ask'

const ENV = { [CLUB_DOMAIN_ENV]: 'clubs.test', APP_URL: 'https://app.vereino.test' }

/** An environment whose TLS gate secret is `value`. */
const secretEnv = (value: string) => ({ VEREINO_TLS_ASK_SECRET: value })

describe('tlsAskSecretMatches', () => {
  const env = secretEnv('s3cret-value')

  it('accepts the configured secret, surrounding blanks trimmed', () => {
    expect(tlsAskSecretMatches('s3cret-value', env)).toBe(true)
    expect(tlsAskSecretMatches(' s3cret-value ', secretEnv(' s3cret-value\n'))).toBe(true)
  })

  it('refuses a missing, empty, wrong or differently long header', () => {
    expect(tlsAskSecretMatches(null, env)).toBe(false)
    expect(tlsAskSecretMatches(undefined, env)).toBe(false)
    expect(tlsAskSecretMatches('', env)).toBe(false)
    expect(tlsAskSecretMatches('s3cret-valuf', env)).toBe(false)
    expect(tlsAskSecretMatches('s3cret', env)).toBe(false)
  })

  it('refuses every request while the secret is unset or blank (fail closed)', () => {
    expect(tlsAskSecretMatches('anything', {})).toBe(false)
    expect(tlsAskSecretMatches('', secretEnv(''))).toBe(false)
    expect(tlsAskSecretMatches(' ', secretEnv('  '))).toBe(false)
  })
})

describe('tlsAskTarget', () => {
  it('approves the instance hosts: APP_URL, the bare club domain and www.', () => {
    expect(tlsAskTarget('app.vereino.test', ENV)).toEqual({ kind: 'instance' })
    expect(tlsAskTarget('clubs.test', ENV)).toEqual({ kind: 'instance' })
    expect(tlsAskTarget('WWW.clubs.test', ENV)).toEqual({ kind: 'instance' })
  })

  it("matches APP_URL's host without its port", () => {
    expect(tlsAskTarget('127.0.0.1', { ...ENV, APP_URL: 'http://127.0.0.1:3123' })).toEqual({ kind: 'instance' })
  })

  it('names the slug of a club address', () => {
    expect(tlsAskTarget(' Orlik.clubs.test ', ENV)).toEqual({ kind: 'club', slug: 'orlik' })
    expect(tlsAskTarget('www2.clubs.test', ENV)).toEqual({ kind: 'club', slug: 'www2' })
  })

  it('refuses reserved labels, nested labels, foreign domains and malformed hosts', () => {
    for (const host of [
      'api.clubs.test',
      'a.b.clubs.test',
      'clubs.test.evil.example',
      'evil.example',
      'orlik.clubs.test:443',
      'clubs.test:8443',
      'orlik.clubs.test.',
      'orlik.clubs.test/path',
      '-orlik.clubs.test',
      `${'a'.repeat(64)}.clubs.test`,
      `${'a.'.repeat(130)}clubs.test`,
      '',
      '   ',
      null,
      undefined,
    ]) {
      expect(tlsAskTarget(host, ENV)).toEqual({ kind: 'refused' })
    }
  })

  it('without a club domain only the host of APP_URL is ours', () => {
    const env = { APP_URL: 'https://app.vereino.test' }
    expect(tlsAskTarget('app.vereino.test', env)).toEqual({ kind: 'instance' })
    expect(tlsAskTarget('orlik.clubs.test', env)).toEqual({ kind: 'refused' })
  })

  it('refuses everything but nothing breaks with a missing or malformed APP_URL', () => {
    expect(tlsAskTarget('orlik.clubs.test', { [CLUB_DOMAIN_ENV]: 'clubs.test' })).toEqual({
      kind: 'club',
      slug: 'orlik',
    })
    expect(tlsAskTarget('app.vereino.test', { [CLUB_DOMAIN_ENV]: 'clubs.test', APP_URL: 'not a url' })).toEqual({
      kind: 'refused',
    })
  })

  it('refuses club hosts while the club domain carries a port (Caddy never asks for one)', () => {
    const env = { [CLUB_DOMAIN_ENV]: 'localhost:3123', APP_URL: 'http://127.0.0.1:3123' }
    expect(tlsAskTarget('orlik.localhost', env)).toEqual({ kind: 'refused' })
    expect(tlsAskTarget('127.0.0.1', env)).toEqual({ kind: 'instance' })
  })
})

describe('issuance limit', () => {
  const now = new Date('2026-11-29T15:30:00.000Z')

  it('keeps an approved host for the whole week and counts per hour and per day', () => {
    expect(TLS_APPROVED_HOST).toEqual({
      points: 1,
      duration: TLS_WEEK_DAYS * 86_400,
      keyPrefix: 'vereino_tls_ask_host',
    })
    expect(TLS_HOUR_WINDOW).toEqual({
      key: 'instance',
      config: { points: 10, duration: 3_600, keyPrefix: 'vereino_tls_ask_hour' },
    })
    expect(TLS_NEW_HOSTS_PER_HOUR).toBe(10)
    expect(TLS_NEW_HOSTS_PER_WEEK).toBe(40)
    expect(TLS_LIMITED_SIGNAL).toBe('vereino.ops.tls.limited')
  })

  it('names today and the seven days before it, UTC', () => {
    const windows = issuanceDayWindows(now)
    expect(windows.map((window) => window.key)).toEqual([
      'day:2026-11-29',
      'day:2026-11-28',
      'day:2026-11-27',
      'day:2026-11-26',
      'day:2026-11-25',
      'day:2026-11-24',
      'day:2026-11-23',
      'day:2026-11-22',
    ])
    expect(windows[0].config).toEqual({ points: 40, duration: 8 * 86_400, keyPrefix: 'vereino_tls_ask_day' })
  })

  it('allows a new host below both limits', () => {
    expect(issuanceDecision({ hourCount: 9, hourMsBeforeNext: 1_000, dayCounts: [9, 30], now })).toEqual({
      allowed: true,
    })
  })

  it('refuses the eleventh new host in the hour until the hour window ends', () => {
    expect(issuanceDecision({ hourCount: 10, hourMsBeforeNext: 120_500, dayCounts: [10], now })).toEqual({
      allowed: false,
      retryAfter: 121,
      window: 'hour',
    })
    expect(issuanceDecision({ hourCount: 10, hourMsBeforeNext: 0, dayCounts: [], now })).toMatchObject({
      retryAfter: 1,
    })
  })

  it('refuses the forty-first new host of the week until the next UTC midnight', () => {
    expect(
      issuanceDecision({ hourCount: 0, hourMsBeforeNext: 0, dayCounts: [5, 0, 10, 0, 10, 0, 10, 5], now }),
    ).toEqual({ allowed: false, retryAfter: 8.5 * 3_600, window: 'week' })
    expect(
      issuanceDecision({
        hourCount: 0,
        hourMsBeforeNext: 0,
        dayCounts: [40],
        now: new Date('2026-11-29T23:59:59.999Z'),
      }),
    ).toMatchObject({ retryAfter: 1 })
  })
})
