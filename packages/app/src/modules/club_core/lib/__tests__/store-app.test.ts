// Google Play spec phase 1 (DD-GP02, DD-GP03, DD-GP07, REQ-GP02, REQ-GP04, REQ-GP11; E40-S02 #1191): the asset links
// statement, the club finder's label, target and `?next=` guard, the last club, the TWA flag and `list-origins`.
import { describe, expect, it } from '@jest/globals'
import { CLUB_DOMAIN_ENV } from '@vereino/core'
import {
  ASSET_LINKS_HOST_LOOKUP_LIMIT,
  ASSET_LINKS_HOST_MAX_ENTRIES,
  ASSET_LINKS_HOST_TTL_MS,
  CLUB_FINDER_PATH,
  TWA_QUERY_PARAM,
  assetLinksStatement,
  clubLabel,
  clubOrigins,
  configuredText,
  finderNextPath,
  finderTarget,
  isFinderHost,
  isTwaLaunchReferrer,
  lastClubLabel,
  webAppStartUrl,
  withoutTwaParam,
} from '../store-app'

const PLAY = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, '0').toUpperCase()).join(':')
const UPLOAD = Array.from({ length: 32 }, () => 'AB').join(':')

describe('clubLabel', () => {
  it('trims and lower-cases a well-formed label', () => {
    expect(clubLabel('  Orlik ')).toBe('orlik')
    expect(clubLabel('ks-orlik-2')).toBe('ks-orlik-2')
  })

  it('refuses empty, malformed, reserved and over-long labels', () => {
    expect(clubLabel(null)).toBeNull()
    expect(clubLabel(undefined)).toBeNull()
    expect(clubLabel('')).toBeNull()
    expect(clubLabel('orlik.vereino.org')).toBeNull()
    expect(clubLabel('-orlik')).toBeNull()
    expect(clubLabel('app')).toBeNull()
    expect(clubLabel('www')).toBeNull()
    expect(clubLabel('a'.repeat(64))).toBeNull()
  })
})

describe('isFinderHost and webAppStartUrl', () => {
  it('serves the finder and starts the app there on the instance host only', () => {
    expect(isFinderHost({ kind: 'instance' })).toBe(true)
    expect(webAppStartUrl({ kind: 'instance' }, '/club')).toBe(CLUB_FINDER_PATH)
    for (const host of [{ kind: 'club', slug: 'orlik' }, { kind: 'single' }, { kind: 'unknown' }] as const) {
      expect(isFinderHost(host)).toBe(false)
      expect(webAppStartUrl(host, '/club')).toBe('/club')
    }
  })
})

describe('finderNextPath', () => {
  it('keeps paths on the club origin under /club/ and /p/', () => {
    expect(finderNextPath('/club/profile/leave')).toBe('/club/profile/leave')
    expect(finderNextPath(' /p/{club}/privacy ')).toBe('/p/{club}/privacy')
  })

  it('drops anything that could leave the club origin or is not a single string', () => {
    for (const next of [
      'https://evil.example',
      '//evil.example/club/',
      '/club',
      '/backend',
      '/club/\\evil',
      '/club/\nx',
      '',
      `/club/${'x'.repeat(500)}`,
    ]) {
      expect(finderNextPath(next)).toBeNull()
    }
    expect(finderNextPath(['/club/a', '/club/b'])).toBeNull()
    expect(finderNextPath(null)).toBeNull()
    expect(finderNextPath(undefined)).toBeNull()
  })
})

describe('finderTarget', () => {
  const origin = 'https://orlik.vereino.org'

  it('opens the fallback on the club origin', () => {
    expect(finderTarget({ origin, label: 'orlik', next: null, fallback: '/login', twa: false })).toBe(
      'https://orlik.vereino.org/login',
    )
  })

  it('opens next with the club placeholder replaced, and carries the TWA flag once', () => {
    expect(finderTarget({ origin, label: 'orlik', next: '/p/{club}/privacy', fallback: '/login', twa: true })).toBe(
      `https://orlik.vereino.org/p/orlik/privacy?${TWA_QUERY_PARAM}=1`,
    )
  })

  it('stays on the club origin for a path that looks protocol-relative after its prefix', () => {
    expect(
      new URL(finderTarget({ origin, label: 'orlik', next: '/p//evil.example', fallback: '/login', twa: false }))
        .origin,
    ).toBe(origin)
  })
})

describe('lastClubLabel', () => {
  it('reads the label of a club origin on this domain', () => {
    expect(lastClubLabel('https://orlik.vereino.org', 'vereino.org')).toBe('orlik')
    expect(lastClubLabel('http://qa-a.localhost:4000', 'localhost:4000')).toBe('qa-a')
  })

  it('drops tampered, foreign or missing values', () => {
    expect(lastClubLabel(null, 'vereino.org')).toBeNull()
    expect(lastClubLabel('https://orlik.vereino.org', null)).toBeNull()
    expect(lastClubLabel('https://orlik.vereino.org/login', 'vereino.org')).toBeNull()
    expect(lastClubLabel('javascript:alert(1)', 'vereino.org')).toBeNull()
    expect(lastClubLabel('https://evil.example', 'vereino.org')).toBeNull()
    expect(lastClubLabel('https://app.vereino.org', 'vereino.org')).toBeNull()
  })
})

describe('TWA flag', () => {
  it('recognises the launch referrer of the app and its staging build only', () => {
    expect(isTwaLaunchReferrer('android-app://org.vereino.app')).toBe(true)
    expect(isTwaLaunchReferrer('android-app://org.vereino.app/')).toBe(true)
    expect(isTwaLaunchReferrer('android-app://org.vereino.app.staging/')).toBe(true)
    expect(isTwaLaunchReferrer('android-app://org.vereino.application')).toBe(false)
    expect(isTwaLaunchReferrer('https://app.vereino.org/find-club')).toBe(false)
    expect(isTwaLaunchReferrer('')).toBe(false)
    expect(isTwaLaunchReferrer(null)).toBe(false)
    expect(isTwaLaunchReferrer(undefined)).toBe(false)
  })

  it('removes the one-time parameter and keeps the rest of the address', () => {
    expect(withoutTwaParam('https://orlik.vereino.org/login?vereino_twa=1&tenant=t#x')).toBe(
      'https://orlik.vereino.org/login?tenant=t#x',
    )
    expect(withoutTwaParam('https://orlik.vereino.org/login?tenant=t')).toBeNull()
  })
})

describe('assetLinksStatement', () => {
  it('names the configured package and every distinct fingerprint, upper-cased', () => {
    expect(
      assetLinksStatement({
        VEREINO_ANDROID_PACKAGE: ' org.vereino.app ',
        VEREINO_ANDROID_CERT_SHA256: `${PLAY.toLowerCase()}, ${UPLOAD},${PLAY},`,
      }),
    ).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'org.vereino.app', sha256_cert_fingerprints: [PLAY, UPLOAD] },
      },
    ])
  })

  it('trusts only the Play app signing certificate in the production configuration (#1239)', () => {
    const statement = assetLinksStatement({
      VEREINO_ANDROID_PACKAGE: 'org.vereino.app',
      VEREINO_ANDROID_CERT_SHA256: PLAY,
    })
    expect(statement?.[0]?.target.sha256_cert_fingerprints).toEqual([PLAY])
  })

  it('is null while unset or malformed (fail closed)', () => {
    expect(assetLinksStatement({})).toBeNull()
    expect(assetLinksStatement({ VEREINO_ANDROID_PACKAGE: 'org.vereino.app' })).toBeNull()
    expect(assetLinksStatement({ VEREINO_ANDROID_PACKAGE: 'vereino', VEREINO_ANDROID_CERT_SHA256: PLAY })).toBeNull()
    expect(
      assetLinksStatement({ VEREINO_ANDROID_PACKAGE: 'org.vereino.app', VEREINO_ANDROID_CERT_SHA256: `${PLAY},AB:CD` }),
    ).toBeNull()
  })

  it('keeps the host check a short time and limits its lookups per client (#1261)', () => {
    expect(ASSET_LINKS_HOST_TTL_MS).toBe(15_000)
    expect(ASSET_LINKS_HOST_MAX_ENTRIES).toBe(500)
    expect(ASSET_LINKS_HOST_LOOKUP_LIMIT).toEqual({
      points: 60,
      duration: 60,
      keyPrefix: 'club_core_asset_links_lookup',
    })
  })
})

describe('clubOrigins', () => {
  it('lists the sorted, distinct origins of well-formed slugs on the club domain', () => {
    const env = { [CLUB_DOMAIN_ENV]: 'vereino.org' }
    expect(clubOrigins(['orlik', 'arka', 'orlik', 'app', 'Bad Slug'], env)).toEqual([
      'https://arka.vereino.org',
      'https://orlik.vereino.org',
    ])
  })

  it('is empty without a club domain', () => {
    expect(clubOrigins(['orlik'], {})).toEqual([])
  })
})

describe('configuredText', () => {
  it('answers a trimmed value or null', () => {
    expect(
      configuredText({ VEREINO_OPERATOR_CONTACT_EMAIL: ' ops@vereino.example ' }, 'VEREINO_OPERATOR_CONTACT_EMAIL'),
    ).toBe('ops@vereino.example')
    expect(configuredText({ VEREINO_STORE_PUBLISHER_NAME: '  ' }, 'VEREINO_STORE_PUBLISHER_NAME')).toBeNull()
    expect(configuredText({}, 'VEREINO_STORE_PUBLISHER_NAME')).toBeNull()
  })
})
