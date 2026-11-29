import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { publish } from '../_fixtures/publication'

// TEST-H01 (VPS spec phase 1, REQ-H02, BR-H1, DD-H04, DD-H05, A-H05, A-H12; E33-S02 #944): the TLS gate Caddy asks before
// it obtains a certificate on demand. A second app process on the same build and database runs with
// `VEREINO_CLUB_DOMAIN=clubs.test` and a `VEREINO_TLS_ASK_SECRET`; its `APP_URL` host is `127.0.0.1`. With the secret
// header, the instance host, the bare domain, `www.` and each live club's host answer 200; an unknown slug, the labels
// `www2` and `api`, a foreign domain, a host with a port and a deleted club answer 404. Without the header or with a
// wrong one every host answers 404. The eleventh new host within the hour answers 429 with `Retry-After`; a host approved
// before still answers 200. The process opts in to the test limiter (`OM_TEST_MODE`), whose counters are its own.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const SECRET = `h01-${uniqueSuffix()}-secret`
const DOMAIN = 'clubs.test'

let app: ClubDomainApp
let clubA: Club
let clubGone: Club
const slugs = { a: '', b: '', gone: '' }

const cleanups: Array<() => Promise<void>> = []

async function ask(domain: string, secret: string | null = SECRET): Promise<Response> {
  const headers: Record<string, string> = { 'x-om-test-rate-limit': 'on' }
  if (secret !== null) headers['X-Vereino-Tls-Ask'] = secret
  return fetch(`${app.appUrl}/api/club_core/tls-ask?domain=${encodeURIComponent(domain)}`, { headers })
}

async function status(domain: string, secret: string | null = SECRET): Promise<number> {
  return (await ask(domain, secret)).status
}

async function clubWithSlug(request: APIRequestContext, label: string): Promise<{ club: Club; slug: string }> {
  const club = await createClub(request, label)
  cleanups.push(() => club.cleanup())
  const slug = `qa-${label}-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
  return { club, slug }
}

// The describe's `timeout` covers the tests, not the hooks: a hook keeps the config's 20 s (#701).
test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({
    VEREINO_CLUB_DOMAIN: DOMAIN,
    VEREINO_TLS_ASK_SECRET: SECRET,
    OM_TEST_MODE: '1',
    OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in',
  })
  cleanups.push(() => app.stop())
  ;({ club: clubA, slug: slugs.a } = await clubWithSlug(request, 'h01a'))
  ;({ slug: slugs.b } = await clubWithSlug(request, 'h01b'))
  ;({ club: clubGone, slug: slugs.gone } = await clubWithSlug(request, 'h01c'))
  // What `delete-club` leaves behind: the settings row as the slug's tombstone (BR-M4). Undone before the tenant cleanup.
  await withClient((client) =>
    client.query(`update club_core_club_settings set deleted_at = now() where tenant_id = $1`, [
      clubGone.tenant.tenantId,
    ]),
  )
  cleanups.push(async () => {
    await withClient((client) =>
      client.query(`update club_core_club_settings set deleted_at = null where tenant_id = $1`, [
        clubGone.tenant.tenantId,
      ]),
    )
  })
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('TEST-H01 the TLS gate approves the instance and club hosts only, behind its secret, within its limit', async ({
  request,
}) => {
  const known = ['127.0.0.1', DOMAIN, `www.${DOMAIN}`, `${slugs.a}.${DOMAIN}`, `${slugs.b}.${DOMAIN}`]
  const refused = [
    `qa-unknown-${uniqueSuffix()}.${DOMAIN}`,
    `www2.${DOMAIN}`,
    `api.${DOMAIN}`,
    'example.org',
    `${slugs.a}.${DOMAIN}.example.org`,
    `${slugs.a}.${DOMAIN}:443`,
    `${DOMAIN}:8443`,
    `${slugs.gone}.${DOMAIN}`,
    '',
  ]

  // Without the header, with a wrong one, or with a case-changed one: every host is 404 and nothing is counted.
  for (const host of [...known, ...refused]) {
    expect(await status(host, null), `no secret: ${host}`).toBe(404)
    expect(await status(host, `${SECRET}x`), `wrong secret: ${host}`).toBe(404)
    expect(await status(host, SECRET.toUpperCase()), `case-changed secret: ${host}`).toBe(404)
  }

  for (const host of refused) expect(await status(host), `refused: ${host}`).toBe(404)

  // BR-H1: five new hosts approved; each answer is empty and never cached.
  for (const host of known) {
    const response = await ask(host)
    expect(response.status, `known: ${host}`).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.text()).toBe('')
  }

  // Five more new hosts: club A's address moves to a new slug each time (the old one then names no club).
  let current = slugs.a
  for (let index = 0; index < 5; index += 1) {
    const next = `qa-h01a${String(index)}-${uniqueSuffix()}`
    await publish(request, clubA.adminToken, next, [])
    expect(await status(`${current}.${DOMAIN}`), `former slug ${current}`).toBe(404)
    expect(await status(`${next}.${DOMAIN}`), `new slug ${next}`).toBe(200)
    current = next
  }

  // The eleventh new host within the hour is refused with `Retry-After`; approved hosts still answer 200.
  const eleventh = `qa-h01a-last-${uniqueSuffix()}`
  await publish(request, clubA.adminToken, eleventh, [])
  const limited = await ask(`${eleventh}.${DOMAIN}`)
  expect(limited.status).toBe(429)
  const retryAfter = Number(limited.headers.get('retry-after'))
  expect(retryAfter).toBeGreaterThanOrEqual(1)
  expect(retryAfter).toBeLessThanOrEqual(3_600)
  expect(await status(`${slugs.b}.${DOMAIN}`)).toBe(200)
  expect(await status(`www.${DOMAIN}`)).toBe(200)
  // Club A now lives at the refused eleventh slug; its previous slug names no club any more.
  expect(await status(`${current}.${DOMAIN}`)).toBe(404)
  expect(await status('127.0.0.1')).toBe(200)
  // Refusals stay refusals over the limit, too.
  expect(await status(`${slugs.gone}.${DOMAIN}`)).toBe(404)
  expect(await status(`${slugs.b}.${DOMAIN}`, null)).toBe(404)
})
