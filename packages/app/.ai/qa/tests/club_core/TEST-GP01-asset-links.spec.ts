import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub, mercato, uniqueSuffix, type Club } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { getWithHost } from '../_fixtures/host-request'
import { publish, putSettings } from '../_fixtures/publication'

// TEST-GP01 (Google Play spec phase 1, REQ-GP04, DD-GP03, BR-GP3, GP-AC-04; E40-S02 #1191): the Digital Asset Links
// statement of the store app. A second app process on the same build and database runs with a club domain and the
// package and two certificate fingerprints configured. `/.well-known/assetlinks.json` answers the same JSON statement
// (`application/json`, cached for an hour) on the host of `APP_URL`, the bare club domain, `www.` and the address of
// each live club — published or not —, and 404 on a foreign host, an unknown label and a deleted club's address. The
// shared app runs without the variables and answers 404 (unset). `club_core list-origins --json` prints the origins of
// the live clubs only (DD-GP04).
test.describe.configure({ mode: 'serial', timeout: 600_000 })

const PACKAGE = 'org.vereino.app'
const PLAY = Array.from({ length: 32 }, (_, index) => (index + 16).toString(16).toUpperCase()).join(':')
const UPLOAD = Array.from({ length: 32 }, () => 'C3').join(':')

let app: ClubDomainApp
let clubGone: Club
const slugs = { a: '', b: '', gone: '' }
const cleanups: Array<() => Promise<void>> = []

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
    VEREINO_ANDROID_PACKAGE: PACKAGE,
    VEREINO_ANDROID_CERT_SHA256: `${PLAY.toLowerCase()},${UPLOAD}`,
  })
  cleanups.push(() => app.stop())
  ;({ slug: slugs.a } = await clubWithSlug(request, 'gp01a'))
  const b = await clubWithSlug(request, 'gp01b')
  slugs.b = b.slug
  // Club B keeps its address but no longer publishes its page: still a live club.
  expect((await putSettings(request, b.club.adminToken, { publication: { enabled: false } })).status).toBe(200)
  ;({ club: clubGone, slug: slugs.gone } = await clubWithSlug(request, 'gp01c'))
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

test('TEST-GP01 the asset links statement answers on every known host and 404 elsewhere or when unset', async ({
  request,
}) => {
  const expected = [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [PLAY, UPLOAD] },
    },
  ]
  const known = [
    `127.0.0.1:${String(app.port)}`,
    app.domain,
    `www.${app.domain}`,
    `${slugs.a}.${app.domain}`,
    `${slugs.b}.${app.domain}`,
  ]
  for (const host of known) {
    const response = await getWithHost(app.port, host, '/.well-known/assetlinks.json')
    expect(response.status, `known: ${host}`).toBe(200)
    expect(response.headers['content-type']).toContain('application/json')
    expect(response.headers['cache-control']).toBe('public, max-age=3600')
    expect(JSON.parse(response.body)).toEqual(expected)
  }

  const unknown = [
    'example.org',
    `qa-unknown-${uniqueSuffix()}.${app.domain}`,
    `api.${app.domain}`,
    `${slugs.gone}.${app.domain}`,
  ]
  for (const host of unknown) {
    const response = await getWithHost(app.port, host, '/.well-known/assetlinks.json')
    expect(response.status, `unknown: ${host}`).toBe(404)
    expect(response.body).toBe('')
  }

  // The shared app has no package configured: 404 (fail closed).
  const unset = await request.get('/.well-known/assetlinks.json')
  expect(unset.status()).toBe(404)

  // DD-GP04: the operator's list holds the live clubs (published or not), never a deleted one, and no tenant id.
  const env = { VEREINO_CLUB_DOMAIN: 'clubs.test', APP_URL: 'https://app.clubs.test' }
  const { origins } = mercato(['club_core', 'list-origins', '--json'], env) as { origins: string[] }
  expect(origins).toEqual(expect.arrayContaining([`https://${slugs.a}.clubs.test`, `https://${slugs.b}.clubs.test`]))
  expect(origins).not.toContain(`https://${slugs.gone}.clubs.test`)
  expect(origins.every((origin) => /^https:\/\/[a-z0-9-]+\.clubs\.test$/.test(origin))).toBe(true)
  expect([...origins].sort()).toEqual(origins)
})
