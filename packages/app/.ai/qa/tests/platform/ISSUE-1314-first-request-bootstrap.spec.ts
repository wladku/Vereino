import { expect, test } from '@playwright/test'
import { addDays, zoneInstant } from '../_fixtures/activities'
import {
  birthDateTurning,
  calendarDate,
  createAccount,
  createClub,
  createPerson,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'
import { clubEventId, examplePlaces, makePublic, partIds } from '../_fixtures/club-events'
import { create } from '../_fixtures/club-structure'
import { startClubDomainApp } from '../_fixtures/club-domain'
import { getWithHost } from '../_fixtures/host-request'
import { linkFor, tokenOf } from '../_fixtures/invitation-links'
import { publicGet, publish } from '../_fixtures/publication'

// ISSUE-1314: the first request after a fresh start to a sessionless page that builds a DI container in its server
// component (an invitation link, the public club page, a public club event page) answers like every later one. Each
// case starts a new app process (`club-domain.ts`; its readiness probe `GET /login` registers no DI registrars) and
// asks for the page on the club's address as the first page request, with no API warm-up: 200, the club's name in the
// HTML, and no "DI registrars not registered" in that process's server log. Before the fix the invitation link answered 500
// and the public club page logged "Route failed".
test.describe.configure({ mode: 'serial', timeout: 900_000 })

const UNREGISTERED = 'DI registrars not registered'

let club: Club
let slug = ''
let eventSlug = ''
let inviteToken = ''
let clubName = ''

// The describe's `timeout` covers the tests, not the hooks: a hook keeps the config's 20 s (#701).
test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  club = await createClub(request, 'issue-1314-first-request')
  const admin = club.adminToken
  slug = `qa-i1314-${uniqueSuffix()}`
  const section = await create(request, admin, 'sections', { name: 'Akademia' })
  const { hall } = await examplePlaces(request, club)
  const day = addDays(calendarDate(), 7)
  const cup = await clubEventId(request, admin, {
    name: 'PUCHAR PIERWSZEGO ŻĄDANIA',
    sectionId: section,
    placeId: hall,
  })
  await partIds(request, admin, cup, {
    title: 'Turniej',
    groupId: null,
    startsAt: zoneInstant(day, '09:00'),
    endsAt: zoneInstant(day, '12:00'),
  })
  eventSlug = await makePublic(request, admin, cup)
  await publish(request, admin, slug, ['events'])
  const page = await publicGet(request, `/api/club_core/public/${slug}`)
  expect(page.status).toBe(200)
  clubName = (page.body as { club?: { name?: string } }).club?.name ?? ''
  expect(clubName).not.toBe('')
  const personId = await createPerson(request, admin, {
    firstName: 'Pierwsza',
    lastName: 'Wizyta',
    birthDate: birthDateTurning(38),
  })
  const created = await createAccount(request, admin, personId, `qa-i1314-${uniqueSuffix()}@example.com`)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  club.extraUserIds.push(String(created.body?.userId))
  inviteToken = tokenOf(await linkFor(request, admin, personId))
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  await club.cleanup()
})

const CASES = [
  { name: 'invitation link', path: () => `/club/i/${encodeURIComponent(inviteToken)}` },
  { name: 'public club page', path: () => `/p/${slug}` },
  { name: 'public club event page', path: () => `/p/${slug}/events/${eventSlug}` },
] as const

for (const scenario of CASES) {
  test(`ISSUE-1314 the first request to the ${scenario.name} after a fresh start succeeds`, async () => {
    const app = await startClubDomainApp()
    try {
      const host = `${slug}.${app.domain}`
      const first = await getWithHost(app.port, host, scenario.path(), { Cookie: 'locale=pl' })
      expect(first.status, first.body.slice(0, 2000)).toBe(200)
      expect(first.body).toContain(clubName)
      // The page bootstrap ran first; the API dispatcher of the same process still bootstraps and answers
      // (lesson `app-route-handlers-use-the-api-bootstrap`).
      const api = await getWithHost(app.port, host, `/api/club_core/public/${slug}`)
      expect(api.status, api.body.slice(0, 2000)).toBe(200)
      // Server components log after the response has started; give the process a moment to flush its log.
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      expect(app.log()).not.toContain(UNREGISTERED)
      expect(app.log()).not.toContain('Duplicate command loader registration')
    } finally {
      await app.stop()
    }
  })
}
