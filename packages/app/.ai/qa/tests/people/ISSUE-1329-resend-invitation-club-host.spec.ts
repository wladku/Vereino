import http from 'node:http'
import { expect, test, type APIRequestContext } from '@playwright/test'
import {
  birthDateTurning,
  createAccount,
  createClub,
  createPerson,
  testEmailFor,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { capturedEmails } from '../_fixtures/members'
import { publish } from '../_fixtures/publication'

// ISSUE-1329 (many clubs spec REQ-M03, DD-M02): "send the invitation again" on a club's own address answered 500,
// because the platform's origin check knows only the exact origins of `APP_URL` and `APP_ALLOWED_ORIGINS`. With
// `VEREINO_CLUB_DOMAIN` set (a second app process on the same build and database, as TEST-M03), the re-send from the
// club's address answers 200 and its link (the personal invitation link since #1872) opens on that address; the same re-send from `APP_URL` links there too;
// another club's address and a foreign host are refused with 403, never 500.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

type ClubAtAddress = { club: Club; slug: string; origin: string }

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress

async function publishedClub(request: APIRequestContext, label: string): Promise<ClubAtAddress> {
  const club = await createClub(request, label)
  const slug = `qa-${label}-${uniqueSuffix()}`
  await publish(request, club.adminToken, slug, [])
  return { club, slug, origin: app.clubUrl(slug) }
}

async function invitedPerson(request: APIRequestContext, club: Club, firstName: string) {
  const personId = await createPerson(request, club.adminToken, {
    firstName,
    lastName: 'Konto 1329',
    birthDate: birthDateTurning(30),
  })
  const email = testEmailFor(firstName)
  const created = await createAccount(request, club.adminToken, personId, email)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  club.extraUserIds.push(String(created.body?.userId))
  return { personId, email }
}

/**
 * `POST /api/people/persons/{id}/account/invitation` sent to the second app process with `host` in `Host` (Node does
 * not resolve `*.localhost` on every system). Returns the status and the JSON body.
 */
function resendOn(
  host: string,
  token: string,
  personId: string,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const sent = http.request(
      {
        host: '127.0.0.1',
        port: app.port,
        method: 'POST',
        path: `/api/people/persons/${personId}/account/invitation`,
        headers: { host, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      },
      (answer) => {
        let text = ''
        answer.setEncoding('utf8')
        answer.on('data', (chunk: string) => {
          text += chunk
        })
        answer.on('end', () => {
          let body: Record<string, unknown> = {}
          try {
            body = JSON.parse(text) as Record<string, unknown>
          } catch {
            body = { text }
          }
          resolve({ status: answer.statusCode ?? 0, body })
        })
      },
    )
    sent.on('error', reject)
    sent.end('{}')
  })
}

/** The links of the e-mails to `address`: the password-setup link of the first invitation, then the personal links. */
function resetLinks(address: string): string[] {
  return capturedEmails(address).flatMap((mail) =>
    mail.links.filter((link) => link.includes('/reset/') || link.includes('/club/i/')),
  )
}

const cleanups: Array<() => Promise<void>> = []

// The describe's `timeout` covers the tests, not the hooks: a hook keeps the config's 20 s (#701). Starting the second
// app waits up to 180 s and the two clubs come after it, so the hooks set their own budget (lesson
// `playwright-describe-timeout-skips-hooks`).
test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp()
  cleanups.push(() => app.stop())
  clubA = await publishedClub(request, 'i1329a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await publishedClub(request, 'i1329b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('ISSUE-1329 the invitation is sent again from the club address and links there', async ({ request }) => {
  const ola = await invitedPerson(request, clubA.club, 'Ola')
  const clubHost = new URL(clubA.origin).host

  // From the club's own address: 200 and a new link on that address.
  const before = resetLinks(ola.email).length
  const onClub = await resendOn(clubHost, clubA.club.adminToken, ola.personId)
  expect(onClub.status, JSON.stringify(onClub.body)).toBe(200)
  expect(onClub.body.warning).toBeUndefined()
  await expect.poll(() => resetLinks(ola.email).length, { timeout: 20_000 }).toBeGreaterThan(before)
  expect(resetLinks(ola.email).at(-1)).toMatch(new RegExp(`^${clubA.origin.replace(/[.]/g, '\\.')}/club/i/`))

  // From the instance's own address (`APP_URL`): 200, and the link still opens on the club's address.
  const middle = resetLinks(ola.email).length
  const onApp = await resendOn(new URL(app.appUrl).host, clubA.club.adminToken, ola.personId)
  expect(onApp.status, JSON.stringify(onApp.body)).toBe(200)
  await expect.poll(() => resetLinks(ola.email).length, { timeout: 20_000 }).toBeGreaterThan(middle)
  expect(resetLinks(ola.email).at(-1)).toMatch(new RegExp(`^${clubA.origin.replace(/[.]/g, '\\.')}/club/i/`))

  // From another club's address: refused with 403, no e-mail.
  const after = resetLinks(ola.email).length
  const onOtherClub = await resendOn(new URL(clubB.origin).host, clubA.club.adminToken, ola.personId)
  expect(onOtherClub.status, JSON.stringify(onOtherClub.body)).toBe(403)
  expect(resetLinks(ola.email).length).toBe(after)
})

test('ISSUE-1329 a foreign host is refused with 403 origin_rejected, never 500', async ({ request }) => {
  const ewa = await invitedPerson(request, clubA.club, 'Ewa')
  const before = resetLinks(ewa.email).length
  const foreign = await resendOn('evil.example', clubA.club.adminToken, ewa.personId)
  expect(foreign.status, JSON.stringify(foreign.body)).toBe(403)
  expect(foreign.body.code).toBe('origin_rejected')
  expect(resetLinks(ewa.email).length).toBe(before)
})
