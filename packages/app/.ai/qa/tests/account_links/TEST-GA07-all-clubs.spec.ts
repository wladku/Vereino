import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  clubFamily,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  runAllClubsProbe,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { addDays } from '../_fixtures/activities'
import { birthDateTurning, calendarDate, createPerson, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// TEST-GA07 (guardian account spec J-GA04, REQ-GA04, REQ-GA06, BR-GA9, AC-GA04, AC-GA06; #1141): the guardian G is
// linked between clubs A and B and has a ward in each (A's without the club regulations consent); B has a second
// family in the same group, and A an unlinked guardian. As G, `all/actions` lists per club the sessions to answer, the
// open charge, the unread announcement and (in A only) the missing consent, each with its page in its club; and
// `all/calendar` lists both wards' matches with their clubs — never the other family's child, never B's ids. The
// unlinked guardian gets empty lists. With B's contributor made to throw, B alone answers `unavailable`.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({ VEREINO_ACCOUNT_LINKS: '1' })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'ga07a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'ga07b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

type Item = { kind: string; count: number; detail: string | null; dueDate: string | null; path: string }
type ActionsClub = { membershipId: string; current: boolean; state: string; shortName: string; items: Item[] }
type CalendarItem = {
  membershipId: string
  clubShortName: string
  occurrenceId: string
  title: string
  personFirstName: string | null
  path: string
}
type Calendar = { clubs: { membershipId: string; state: string }[]; items: CalendarItem[] }

const kinds = (club: ActionsClub | undefined) =>
  Object.fromEntries((club?.items ?? []).map((item) => [item.kind, item.count]))

test('TEST-GA07 a linked guardian sees both clubs’ own items; another family and an unlinked guardian see none; a failing club degrades alone', async ({
  request,
}) => {
  const email = testEmailFor('Anna')
  const guardian = await memberWithPassword(request, clubA, email, 'Anna')
  const invitation = await invitationFor(request, clubB, email, 'Anna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowA = rows.find((row) => row.user_id === guardian.userId)
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rowA && rowB).toBeTruthy()

  const wardA = await clubFamily(request, clubA, guardian.personId, {
    wardFirstName: 'Ola',
    groupName: 'Orliki',
    regulations: false,
  })
  const wardB = await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
  })
  // Another family of B's group: a child without consent whose guardian is not G.
  const otherParent = await createPerson(request, clubB.club.adminToken, {
    firstName: 'Zofia',
    lastName: 'Obca',
    birthDate: birthDateTurning(40),
  })
  const otherFamily = await clubFamily(request, clubB, otherParent, {
    wardFirstName: 'Zenek',
    groupName: 'Balet',
    regulations: false,
    groupId: wardB.groupId,
    announce: false,
  })
  // An unlinked guardian of A with a ward in A's group.
  const unlinked = await memberWithPassword(request, clubA, testEmailFor('Olek'), 'Olek')
  await clubFamily(request, clubA, unlinked.personId, {
    wardFirstName: 'Iga',
    groupName: 'Orliki',
    regulations: false,
    groupId: wardA.groupId,
    announce: false,
  })
  const unlinkedToken = (await tokenIn(request, unlinked.email, unlinked.password, clubA.tenantId)).token

  const markers = [
    clubB.tenantId,
    clubB.organizationId,
    invitation.userId,
    String(rowB?.account_id),
    otherFamily.wardPersonId,
    'Zenek',
  ]

  // --- What needs action: both clubs, A first, each with its own items ---
  const readActions = () =>
    at<{ clubs: ActionsClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, { token: gToken })
  await expect
    .poll(async () => kinds((await readActions()).body?.clubs[1]).messages_unread ?? 0, { timeout: 30_000 })
    .toBe(1)
  const actions = await readActions()
  expect(actions.status).toBe(200)
  const [a, b] = actions.body?.clubs ?? []
  expect([a?.membershipId, a?.current, a?.state]).toEqual([rowA?.id, true, 'ok'])
  expect([b?.membershipId, b?.current, b?.state]).toEqual([rowB?.id, false, 'ok'])
  expect(kinds(a)).toEqual({ consents_missing: 1, attendance_undeclared: 1, charges_open: 1, messages_unread: 1 })
  expect(kinds(b)).toEqual({ attendance_undeclared: 1, charges_open: 1, messages_unread: 1 })
  expect(a?.items.find((item) => item.kind === 'consents_missing')?.path).toBe(`/club/wards/${wardA.wardPersonId}`)
  const chargeB = b?.items.find((item) => item.kind === 'charges_open')
  expect(chargeB?.path).toBe('/club/payments')
  expect(chargeB?.detail).toContain('120')
  expect(b?.items.find((item) => item.kind === 'attendance_undeclared')?.path).toBe('/club/calendar')
  for (const marker of markers) expect(JSON.stringify(actions.body)).not.toContain(marker)

  // --- The agenda: both wards' matches with their clubs, never the other family ---
  const from = calendarDate()
  const query = `?from=${from}&to=${addDays(from, 13)}`
  const calendar = await at<Calendar>(request, 'GET', `${clubA.origin}/api/account_links/all/calendar${query}`, {
    token: gToken,
  })
  expect(calendar.status).toBe(200)
  const items = calendar.body?.items ?? []
  const sessionA = items.find((item) => item.occurrenceId === wardA.sessionId)
  const sessionB = items.find((item) => item.occurrenceId === wardB.sessionId)
  expect(sessionA).toMatchObject({
    membershipId: rowA?.id,
    title: wardA.activityName,
    personFirstName: 'Ola',
    path: `/club/occurrences/${wardA.sessionId}`,
  })
  expect(sessionB).toMatchObject({
    membershipId: rowB?.id,
    title: wardB.activityName,
    personFirstName: 'Kuba',
    path: `/club/occurrences/${wardB.sessionId}`,
  })
  expect(calendar.body?.clubs.map((club) => club.state)).toEqual(['ok', 'ok'])
  for (const marker of markers) expect(JSON.stringify(calendar.body)).not.toContain(marker)
  const tooLong = await at(
    request,
    'GET',
    `${clubA.origin}/api/account_links/all/calendar?from=${from}&to=${addDays(from, 40)}`,
    {
      token: gToken,
    },
  )
  expect([tooLong.status, tooLong.body?.code]).toEqual([400, 'range_invalid'])

  // A row of B opens in B: the switch accepts the item's page as its return path.
  const opened = await at(request, 'POST', `${clubA.origin}/api/account_links/handoffs`, {
    token: gToken,
    data: { targetMembershipId: rowB?.id, returnPath: sessionB?.path },
  })
  expect(opened.status, JSON.stringify(opened.body)).toBe(201)

  // --- An unlinked guardian of A gets empty lists ---
  const unlinkedActions = await at(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, {
    token: unlinkedToken,
  })
  expect([unlinkedActions.status, unlinkedActions.body]).toEqual([200, { clubs: [] }])
  const unlinkedCalendar = await at(request, 'GET', `${clubA.origin}/api/account_links/all/calendar${query}`, {
    token: unlinkedToken,
  })
  expect(unlinkedCalendar.status).toBe(200)
  expect(unlinkedCalendar.body).toMatchObject({ clubs: [], items: [] })

  // --- B's contributor fails: B alone is unavailable, A still answers ---
  const probe = runAllClubsProbe(app, {
    token: gToken,
    host: new URL(clubA.origin).host,
    module: 'activities',
    failTenantId: clubB.tenantId,
    calendarQuery: query,
  })
  expect(probe.calls).toBeGreaterThan(0)
  expect(probe.actions.status).toBe(200)
  const probed = (probe.actions.body as { clubs: ActionsClub[] }).clubs
  expect(probed.map((club) => [club.membershipId, club.state])).toEqual([
    [rowA?.id, 'ok'],
    [rowB?.id, 'unavailable'],
  ])
  expect(probed[1]?.items).toEqual([])
  expect(kinds(probed[0]).attendance_undeclared).toBe(1)
  expect(probe.calendar.status).toBe(200)
  const probedCalendar = probe.calendar.body as Calendar
  expect(probedCalendar.clubs.map((club) => club.state)).toEqual(['ok', 'unavailable'])
  expect(probedCalendar.items.map((item) => item.occurrenceId)).toContain(wardA.sessionId)
  expect(probedCalendar.items.map((item) => item.occurrenceId)).not.toContain(wardB.sessionId)
})
