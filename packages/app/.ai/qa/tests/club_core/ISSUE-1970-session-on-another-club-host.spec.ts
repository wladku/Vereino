import { expect, test, type APIRequestContext } from '@playwright/test'
import { addDays, createEvent, safeDay, zoneInstant } from '../_fixtures/activities'
import { clubAtAddress, memberWithPassword, tokenIn, type ClubAtAddress } from '../_fixtures/account-links'
import { birthDateTurning, calendarDate, call, createPerson, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { create } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { persons } from '../_fixtures/people'

// ISSUE-1970 (many clubs spec REQ-M01, REQ-M02, the API half of TEST-M02; test coverage review #1960): club A's session
// sent to club B's address reaches the API with A's scope or is refused, never with B's. The host picks the club for
// pages (TEST-M03), while `/api` takes its scope from the session (`src/proxy.ts`). With club A's administrator session,
// as a bearer token and as the `auth_token` cookie, on club B's host: the lists of people, sessions and charges name
// nothing of club B, and a write is refused or lands in club A, never in club B. A member of club A gets nothing of
// club B from their profile and calendar there. Each club holds a person, a session and a charge with its own marker.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

type Seeded = {
  at: ClubAtAddress
  personId: string
  lastName: string
  occurrenceId: string
  sessionName: string
  chargeId: string
  chargeDescription: string
  member: { personId: string; token: string }
}

type Session = { kind: 'bearer' | 'cookie'; headers: Record<string, string> }

let app: ClubDomainApp
let clubA: Seeded
let clubB: Seeded
const cleanups: Array<() => Promise<void>> = []

/** One club with a group, a session of it, a participant who signs in, a person and a charge, all named by `label`. */
async function seedClub(request: APIRequestContext, label: string): Promise<Seeded> {
  const at = await clubAtAddress(request, app, label)
  cleanups.push(() => at.club.cleanup())
  const admin = at.club.adminToken
  const tag = `${label}${uniqueSuffix()}`

  const section = await create(request, admin, 'sections', { name: 'Akademia' })
  const place = await create(request, admin, 'places', { name: 'Boisko', kind: 'pitch', capacityGroups: 1 })
  const group = await createGroup(request, admin, { sectionId: section, name: 'Żaki', kind: 'team' })
  const day = safeDay()
  const sessionName = `Turniej ${tag}`
  const session = await createEvent(request, admin, {
    groupId: group,
    type: 'tournament',
    name: sessionName,
    placeId: place,
    startsAt: zoneInstant(day, '17:00'),
    endsAt: zoneInstant(day, '18:30'),
  })
  expect(session.status, JSON.stringify(session.body)).toBe(201)

  const lastName = `Nowak${tag}`
  const personId = await createPerson(request, admin, {
    firstName: 'Zofia',
    lastName,
    birthDate: birthDateTurning(10),
  })
  const chargeDescription = `Opłata ${tag}`
  const charge = await call<{ chargeId?: string }>(request, 'POST', '/api/payments/charges', admin, {
    data: { personId, description: chargeDescription, amount: 2000, dueDate: addDays(day, 7) },
  })
  expect(charge.status, JSON.stringify(charge.body)).toBe(201)

  const account = await memberWithPassword(request, at, testEmailFor('Marta'), 'Marta')
  await addMembership(request, admin, {
    groupId: group,
    personId: account.personId,
    role: 'participant',
    validFrom: calendarDate(0),
  })
  const signed = await tokenIn(request, account.email, account.password, at.tenantId)
  expect(signed.status).toBe(200)
  expect(signed.challenge, 'a member signs in without a second factor').toBe(false)

  return {
    at,
    personId,
    lastName,
    occurrenceId: String(session.body?.occurrenceId),
    sessionName,
    chargeId: String(charge.body?.chargeId),
    chargeDescription,
    member: { personId: account.personId, token: signed.token },
  }
}

/** What would show that an answer came from club B's scope. */
function markersOf(club: Seeded): string[] {
  return [
    club.at.tenantId,
    club.at.organizationId,
    club.personId,
    club.lastName,
    club.occurrenceId,
    club.sessionName,
    club.chargeId,
    club.chargeDescription,
    club.member.personId,
  ]
}

/** A session sent the two ways a client can send it; the cookie comes with B's own origin, as from a page there. */
function sessionsOf(token: string, origin: string): Session[] {
  return [
    { kind: 'bearer', headers: { Authorization: `Bearer ${token}` } },
    { kind: 'cookie', headers: { Cookie: `auth_token=${token}`, Origin: origin } },
  ]
}

async function send(
  request: APIRequestContext,
  method: 'GET' | 'POST',
  url: string,
  session: Session,
  data?: unknown,
): Promise<{ status: number; text: string }> {
  const response = await request.fetch(url, {
    method,
    headers: { ...session.headers, ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    data,
    maxRedirects: 0,
  })
  return { status: response.status(), text: await response.text() }
}

/** An answer of club B's host to club A's session: A's records (200) or a refusal, and no marker of club B. */
function expectNothingOfB(answer: { status: number; text: string }, what: string, ownMarker: string): void {
  expect([200, 401, 403, 404], `${what}: ${answer.text}`).toContain(answer.status)
  for (const marker of markersOf(clubB)) expect(answer.text, `${what} names ${marker}`).not.toContain(marker)
  if (answer.status === 200) expect(answer.text, `${what} answers in club A's scope`).toContain(ownMarker)
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(420_000)
  app = await startClubDomainApp()
  cleanups.push(() => app.stop())
  clubA = await seedClub(request, 'i1970a')
  clubB = await seedClub(request, 'i1970b')
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

test('ISSUE-1970 club A administrator on club B address: lists name nothing of B, a write never lands in B', async ({
  request,
}) => {
  const origin = clubB.at.origin
  for (const session of sessionsOf(clubA.at.club.adminToken, origin)) {
    expectNothingOfB(
      await send(request, 'GET', `${origin}/api/people/persons?pageSize=100`, session),
      `${session.kind} people`,
      clubA.personId,
    )
    expectNothingOfB(
      await send(request, 'GET', `${origin}/api/activities/occurrences?pageSize=100`, session),
      `${session.kind} sessions`,
      clubA.occurrenceId,
    )
    expectNothingOfB(
      await send(request, 'GET', `${origin}/api/payments/charges?pageSize=100`, session),
      `${session.kind} charges`,
      clubA.chargeId,
    )

    // A write on B's host: refused, or a person of club A; club B never gets it.
    const lastName = `Wpis${session.kind}${uniqueSuffix()}`
    const written = await send(request, 'POST', `${origin}/api/people/persons`, session, {
      firstName: 'Ola',
      lastName,
      birthDate: birthDateTurning(9),
    })
    expect([201, 401, 403, 404], `${session.kind} write: ${written.text}`).toContain(written.status)
    for (const marker of markersOf(clubB)) expect(written.text).not.toContain(marker)
    const inB = await persons(request, clubB.at.club.adminToken, `&search=${lastName}`)
    expect(inB.status).toBe(200)
    expect(inB.raw, `${session.kind} write reached club B`).not.toContain(lastName)
    if (written.status === 201) {
      const inA = await persons(request, clubA.at.club.adminToken, `&search=${lastName}`)
      expect(inA.raw, `${session.kind} write lands in club A`).toContain(lastName)
    }
  }
})

test('ISSUE-1970 club A member on club B address: the profile and the calendar name nothing of B', async ({
  request,
}) => {
  const origin = clubB.at.origin
  const from = calendarDate(0)
  const to = calendarDate(14)
  for (const session of sessionsOf(clubA.member.token, origin)) {
    expectNothingOfB(
      await send(request, 'GET', `${origin}/api/people/me`, session),
      `${session.kind} profile`,
      clubA.member.personId,
    )
    expectNothingOfB(
      await send(request, 'GET', `${origin}/api/activities/calendar?as=self&from=${from}&to=${to}`, session),
      `${session.kind} calendar`,
      clubA.occurrenceId,
    )
  }
})
