// Many clubs spec phase 3 (DD-M02, REQ-M03; #631): the club address origin from `VEREINO_CLUB_DOMAIN` and the club's
// name as the display name of the instance's sender.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  CLUB_DOMAIN_ENV,
  clubAddressBase,
  clubDomain,
  clubOrigin,
  clubPageAddress,
  clubPathAddress,
  senderAddress,
  senderWithDisplayName,
} from '../club-url.ts'

describe('clubDomain', () => {
  test('normalizes the configured domain to host[:port]', () => {
    assert.equal(clubDomain({ [CLUB_DOMAIN_ENV]: ' HTTPS://Vereino.pl/ ' }), 'vereino.pl')
    assert.equal(clubDomain({ [CLUB_DOMAIN_ENV]: 'localhost:3123' }), 'localhost:3123')
  })

  test('is null when unset or blank', () => {
    assert.equal(clubDomain({}), null)
    assert.equal(clubDomain({ [CLUB_DOMAIN_ENV]: '  ' }), null)
  })
})

describe('clubOrigin', () => {
  test('builds the origin from the slug and the domain, with the scheme of APP_URL', () => {
    assert.equal(
      clubOrigin('orlik', { [CLUB_DOMAIN_ENV]: 'vereino.pl', APP_URL: 'https://app.vereino.pl' }),
      'https://orlik.vereino.pl',
    )
    assert.equal(
      clubOrigin('orlik', { [CLUB_DOMAIN_ENV]: 'localhost:3123', APP_URL: 'http://127.0.0.1:3123' }),
      'http://orlik.localhost:3123',
    )
  })

  test('prefers a scheme written in the domain and defaults to https', () => {
    assert.equal(
      clubOrigin('orlik', { [CLUB_DOMAIN_ENV]: 'HTTP://vereino.test', APP_URL: 'https://x' }),
      'http://orlik.vereino.test',
    )
    assert.equal(clubOrigin('orlik', { [CLUB_DOMAIN_ENV]: 'vereino.pl' }), 'https://orlik.vereino.pl')
    assert.equal(
      clubOrigin('orlik', { [CLUB_DOMAIN_ENV]: 'vereino.pl', APP_URL: 'not a url' }),
      'https://orlik.vereino.pl',
    )
  })

  test('is null without a domain or without a slug', () => {
    assert.equal(clubOrigin('orlik', { APP_URL: 'https://app.vereino.pl' }), null)
    assert.equal(clubOrigin(null, { [CLUB_DOMAIN_ENV]: 'vereino.pl' }), null)
    assert.equal(clubOrigin(undefined, { [CLUB_DOMAIN_ENV]: 'vereino.pl' }), null)
    assert.equal(clubOrigin('', { [CLUB_DOMAIN_ENV]: 'vereino.pl' }), null)
  })
})

describe('senderAddress', () => {
  test('takes the address inside angle brackets, or the whole value', () => {
    assert.equal(senderAddress('Vereino QA <no-reply@vereino.test>'), 'no-reply@vereino.test')
    assert.equal(senderAddress(' no-reply@vereino.test '), 'no-reply@vereino.test')
  })

  test('is null for a missing or empty value', () => {
    assert.equal(senderAddress(undefined), null)
    assert.equal(senderAddress(null), null)
    assert.equal(senderAddress('  '), null)
    assert.equal(senderAddress('Name < >'), null)
  })
})

describe('senderWithDisplayName', () => {
  test('puts the quoted display name in front of the configured address', () => {
    assert.equal(
      senderWithDisplayName('KS Orlik via Vereino', 'Vereino <no-reply@vereino.test>'),
      '"KS Orlik via Vereino" <no-reply@vereino.test>',
    )
  })

  test('escapes quotes and backslashes and removes line breaks', () => {
    assert.equal(
      senderWithDisplayName('KS "Orlik"\\\r\nBcc: x@y', 'no-reply@vereino.test'),
      '"KS \\"Orlik\\"\\\\ Bcc: x@y" <no-reply@vereino.test>',
    )
  })

  test('keeps the bare address for an empty name and is null without an address', () => {
    assert.equal(senderWithDisplayName(' \n ', 'no-reply@vereino.test'), 'no-reply@vereino.test')
    assert.equal(senderWithDisplayName('KS Orlik', undefined), null)
  })
})

// #1403: the full public addresses the admin panel shows, links and copies.
describe('clubAddressBase', () => {
  test('keeps the club domain as written and APP_URL without a trailing slash', () => {
    assert.deepEqual(
      clubAddressBase({ [CLUB_DOMAIN_ENV]: ' http://vereino.test:3000 ', APP_URL: 'https://app.vereino.pl//' }),
      {
        clubDomain: 'http://vereino.test:3000',
        appUrl: 'https://app.vereino.pl',
      },
    )
  })

  test('is null for unset or blank values', () => {
    assert.deepEqual(clubAddressBase({}), { clubDomain: null, appUrl: null })
    assert.deepEqual(clubAddressBase({ [CLUB_DOMAIN_ENV]: ' ', APP_URL: ' / ' }), { clubDomain: null, appUrl: null })
  })
})

describe('clubPageAddress', () => {
  const subdomains = { clubDomain: 'staging.vereino.org', appUrl: 'https://app.vereino.org' }
  const oneClub = { clubDomain: null, appUrl: 'https://vereino.example/' }
  const none = { clubDomain: null, appUrl: null }

  test("is on the club's own address when a club domain is configured", () => {
    assert.equal(clubPageAddress(subdomains, 'gwiazda'), 'https://gwiazda.staging.vereino.org/p/gwiazda')
    assert.equal(
      clubPageAddress(subdomains, ' gwiazda ', '/sections/pilka', 'http://ignored'),
      'https://gwiazda.staging.vereino.org/p/gwiazda/sections/pilka',
    )
  })

  test('is on APP_URL without a club domain, else on the fallback origin', () => {
    assert.equal(clubPageAddress(oneClub, 'orlik', '/places/hala'), 'https://vereino.example/p/orlik/places/hala')
    assert.equal(clubPageAddress(none, 'orlik', '', 'http://localhost:3000/'), 'http://localhost:3000/p/orlik')
  })

  test('is null without a slug or any origin', () => {
    assert.equal(clubPageAddress(subdomains, null), null)
    assert.equal(clubPageAddress(subdomains, undefined), null)
    assert.equal(clubPageAddress(subdomains, '  '), null)
    assert.equal(clubPageAddress(none, 'orlik'), null)
    assert.equal(clubPageAddress(none, 'orlik', '', ''), null)
  })
})

describe('clubPathAddress', () => {
  const base = { clubDomain: 'vereino.pl', appUrl: 'https://app.vereino.pl' }

  test('puts a public club page path on its club address', () => {
    assert.equal(clubPathAddress(base, '/p/orlik/events/turniej'), 'https://orlik.vereino.pl/p/orlik/events/turniej')
    assert.equal(clubPathAddress(base, '/p/orlik'), 'https://orlik.vereino.pl/p/orlik')
    assert.equal(
      clubPathAddress({ clubDomain: null, appUrl: null }, '/p/orlik?x=1', 'http://localhost:3000'),
      'http://localhost:3000/p/orlik?x=1',
    )
  })

  test('is null for no path or another path', () => {
    assert.equal(clubPathAddress(base, null), null)
    assert.equal(clubPathAddress(base, undefined), null)
    assert.equal(clubPathAddress(base, '/club/orders/1'), null)
    assert.equal(clubPathAddress(base, '/p/'), null)
  })
})
