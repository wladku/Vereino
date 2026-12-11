import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  clubFamily,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { addDays } from '../_fixtures/activities'
import { calendarDate, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// Absence notices spec TEST-AN12 (REQ-AN11, D-054, D-034, AC-AN10; #1421): the guardian G is linked between clubs A and
// B with a ward in each, each ward with a match in three days nobody has answered — "All clubs" asks to answer one
// session per club. G reports Ola's injury in A over her match: A no longer asks (the notice's "no" answers the
// session), B still does. Nothing of A's notice reaches B: B holds no notice, and neither "All clubs" answer names the
// notice, its category or its note.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'an12a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'an12b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

type Item = { kind: string; count: number }
type ActionsClub = { membershipId: string; state: string; items: Item[] }

const undeclared = (club: ActionsClub | undefined) =>
  club?.items.find((item) => item.kind === 'attendance_undeclared')?.count ?? 0

test('TEST-AN12 a notice in club A answers A’s session in "All clubs"; nothing of it reaches club B', async ({
  request,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const wardA = await clubFamily(request, clubA, guardian.personId, {
    wardFirstName: 'Ola',
    groupName: 'Orliki',
    regulations: true,
    announce: false,
  })
  await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
    announce: false,
  })

  const readActions = () =>
    at<{ clubs: ActionsClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, { token: gToken })
  const before = await readActions()
  expect(before.status, JSON.stringify(before.body)).toBe(200)
  expect((before.body?.clubs ?? []).map(undeclared)).toEqual([1, 1])

  const today = calendarDate()
  const notice = await at<{ id?: string; coveredSessions?: string[] }>(
    request,
    'POST',
    `${clubA.origin}/api/activities/absence-notices`,
    {
      token: gToken,
      data: {
        personId: wardA.wardPersonId,
        kind: 'range',
        startsOn: today,
        endsOn: addDays(today, 7),
        category: 'injury',
        note: 'Skręcona kostka',
      },
    },
  )
  expect(notice.status, JSON.stringify(notice.body)).toBe(201)
  expect(notice.body?.coveredSessions).toContain(wardA.sessionId)
  const noticeId = String(notice.body?.id)

  const after = await readActions()
  expect(after.status, JSON.stringify(after.body)).toBe(200)
  expect((after.body?.clubs ?? []).map((club) => club.state)).toEqual(['ok', 'ok'])
  expect((after.body?.clubs ?? []).map(undeclared)).toEqual([0, 1])
  const from = today
  const calendar = await at(
    request,
    'GET',
    `${clubA.origin}/api/account_links/all/calendar?from=${from}&to=${addDays(from, 13)}`,
    { token: gToken },
  )
  expect(calendar.status, JSON.stringify(calendar.body)).toBe(200)
  for (const body of [after.body, calendar.body]) {
    for (const marker of [noticeId, 'injury', 'kostka']) expect(JSON.stringify(body)).not.toContain(marker)
  }

  // Club B holds no notice, and A's notice is unknown there (404, like any unknown id).
  const inB = await at<{ total?: number }>(request, 'GET', `${clubB.origin}/api/activities/absence-notices`, {
    token: clubB.club.adminToken,
  })
  expect(inB.status, JSON.stringify(inB.body)).toBe(200)
  expect(inB.body?.total).toBe(0)
  const crossRead = await at(request, 'GET', `${clubB.origin}/api/activities/absence-notices/${noticeId}`, {
    token: clubB.club.adminToken,
  })
  expect(crossRead.status).toBe(404)
})
