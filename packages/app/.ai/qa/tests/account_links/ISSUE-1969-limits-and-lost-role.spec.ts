import { expect, test } from '@playwright/test'
import {
  at,
  clubAtAddress,
  clubFamily,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { addDays } from '../_fixtures/activities'
import { calendarDate, testEmailFor, uniqueSuffix } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { hasFeatures } from '../_fixtures/members'
import { endGuardianship, guardianships } from '../_fixtures/people'

// ISSUE-1969 (guardian account spec REQ-GA01, REQ-GA02, REQ-GA05, BR-GA9, AC-GA04, AC-GA06; test coverage review
// #1960): two built guards no test proved.
// 1. A guardian G linked between clubs A and B whose guardianship in B ends (and with it the payer role) sees nothing
//    of B in "All clubs" that the guardianship or the role gave (`all/actions` and `all/calendar`), while A's items
//    stay: each club's part is re-checked with that club's user and grants (`account_links/services/all-clubs.ts`, the
//    contributors' feature and scope checks). G stays a member of B, so B's part may still hold G's own unread message.
// 2. The sessionless `link-requests` and `handoffs/redeem` answer 429 on the 11th call of a client within a minute (10
//    pass, whatever they answer), and one user's fourth merge request of the day answers 429 while another user of the
//    same club still starts one. The first two are counted by the opt-in test limiter (`x-om-test-rate-limit: on`,
//    fresh counters of this process); the merge limit is counted by the platform limiter of the request container,
//    which the runner switches off. Since Open Mercato 0.11.0 a production build ignores `OM_INTEGRATION_TEST` and
//    `OM_TEST_RATE_LIMIT_MODE` and reads `RATE_LIMIT_ENABLED`, which the runner sets to `false` (#1930), so the club
//    address process runs with `RATE_LIMIT_ENABLED=true` (and `OM_TEST_RATE_LIMIT_MODE=enabled` for a dev build).
//    The per-invitation and per-code layers (30 a minute) sit behind the per-client one and cannot be reached alone
//    from one client; their keys are covered by the unit tests of `foundation/lib/sessionless-limits.ts`.
test.describe.configure({ timeout: 600_000 })

let app: ClubDomainApp
let clubA: ClubAtAddress
let clubB: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  app = await startClubDomainApp({
    VEREINO_ACCOUNT_LINKS: '1',
    OM_TEST_RATE_LIMIT_MODE: 'enabled',
    RATE_LIMIT_ENABLED: 'true',
  })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'i1969a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'i1969b')
  cleanups.push(() => clubB.club.cleanup())
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

type Item = { kind: string; count: number }
type ActionsClub = { membershipId: string; state: string; items: Item[] }
type Calendar = { clubs: { membershipId: string; state: string }[]; items: { occurrenceId: string }[] }

const kinds = (club: ActionsClub | undefined) =>
  Object.fromEntries((club?.items ?? []).map((item) => [item.kind, item.count]))

test('ISSUE-1969 a guardian whose guardianship in club B ended sees nothing of B in All clubs; A stays', async ({
  request,
}) => {
  const email = testEmailFor('Hanna')
  const guardian = await memberWithPassword(request, clubA, email, 'Hanna')
  const invitation = await invitationFor(request, clubB, email, 'Hanna')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowA = rows.find((row) => row.user_id === guardian.userId)
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rowA && rowB).toBeTruthy()

  const wardA = await clubFamily(request, clubA, guardian.personId, {
    wardFirstName: 'Ola',
    groupName: 'Orliki',
    regulations: true,
  })
  const wardB = await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
  })

  const from = calendarDate()
  const query = `?from=${from}&to=${addDays(from, 13)}`
  const readActions = () =>
    at<{ clubs: ActionsClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, { token: gToken })
  const readCalendar = () =>
    at<Calendar>(request, 'GET', `${clubA.origin}/api/account_links/all/calendar${query}`, { token: gToken })
  const clubBOf = (clubs: ActionsClub[] | undefined) => clubs?.find((club) => club.membershipId === rowB?.id)
  const clubAOf = (clubs: ActionsClub[] | undefined) => clubs?.find((club) => club.membershipId === rowA?.id)

  // Before: B's own items are there (the ward's match to answer, the open charge, the announcement).
  await expect
    .poll(async () => kinds(clubBOf((await readActions()).body?.clubs)).messages_unread ?? 0, { timeout: 30_000 })
    .toBe(1)
  const before = await readActions()
  expect(before.status).toBe(200)
  expect(kinds(clubBOf(before.body?.clubs))).toEqual({ attendance_undeclared: 1, charges_open: 1, messages_unread: 1 })
  const beforeCalendar = await readCalendar()
  expect(beforeCalendar.status).toBe(200)
  expect(beforeCalendar.body?.items.map((item) => item.occurrenceId)).toContain(wardB.sessionId)

  // Club B ends G's guardianship of the ward (from yesterday): G keeps the B account and the link, not the role.
  const links = (await guardianships(request, clubB.club.adminToken, `guardianPersonId=${invitation.personId}`)).items
  const link = links.find((item) => item.wardPersonId === wardB.wardPersonId)
  if (!link) throw new Error(`[test] the guardianship in club B: ${JSON.stringify(links)}`)
  const ended = await endGuardianship(request, clubB.club.adminToken, link.id, link.updatedAt, calendarDate(-1))
  expect(ended.status, JSON.stringify(ended.body)).toBe(200)

  // The role sync (after the commit, on the worker) takes the payer role: G stays a member of B only.
  const bToken = (await tokenIn(request, email, guardian.password, clubB.tenantId)).token
  await expect.poll(() => hasFeatures(request, bToken, ['payments.view_own']), { timeout: 60_000 }).toBe(false)
  expect(await hasFeatures(request, bToken, ['communication.view'])).toBe(true)

  // After: B lists nothing the guardianship or the payer role gave (the ward's match, the open charge) and no session
  // of B; only G's own unread announcement stays, as B's own Messages tile shows it to a member. A's items stay.
  await expect
    .poll(async () => kinds(clubBOf((await readActions()).body?.clubs)), { timeout: 60_000 })
    .toEqual({ messages_unread: 1 })
  const after = await readActions()
  expect(after.status).toBe(200)
  expect(kinds(clubBOf(after.body?.clubs))).toEqual({ messages_unread: 1 })
  expect(kinds(clubAOf(after.body?.clubs))).toEqual({ attendance_undeclared: 1, charges_open: 1, messages_unread: 1 })
  for (const marker of [wardB.wardPersonId, wardB.sessionId, 'Kuba', clubB.tenantId, clubB.organizationId]) {
    expect(JSON.stringify(after.body)).not.toContain(marker)
  }
  const afterCalendar = await readCalendar()
  expect(afterCalendar.status).toBe(200)
  const occurrences = afterCalendar.body?.items.map((item) => item.occurrenceId) ?? []
  expect(occurrences).toContain(wardA.sessionId)
  expect(occurrences).not.toContain(wardB.sessionId)
  for (const marker of [wardB.wardPersonId, wardB.sessionId, 'Kuba', clubB.tenantId, clubB.organizationId]) {
    expect(JSON.stringify(afterCalendar.body)).not.toContain(marker)
  }
})

const limited = { 'x-om-test-rate-limit': 'on', 'Content-Type': 'application/json' }

/** A sessionless POST to a club address with the test limiter switched on for it. */
async function limitedPost(request: Parameters<typeof at>[0], url: string, data: unknown) {
  const response = await request.fetch(url, { method: 'POST', headers: limited, data, maxRedirects: 0 })
  return { status: response.status(), headers: response.headers(), text: await response.text() }
}

function expectTooMany(answer: { status: number; headers: Record<string, string>; text: string }, points: number) {
  expect(answer.status, answer.text).toBe(429)
  expect(Number(answer.headers['retry-after'])).toBeGreaterThan(0)
  expect(answer.headers['x-ratelimit-limit']).toBe(String(points))
}

test('ISSUE-1969 link requests and code redemptions hit their per-client limit; a fourth merge of a day is refused', async ({
  request,
}) => {
  // `link-requests`: 10 a minute per client. Ten unknown invitations pass the limiter (404), the eleventh is 429.
  const linkRequests = `${clubB.origin}/api/account_links/link-requests`
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const answer = await limitedPost(request, linkRequests, {
      invitationToken: `unknown-${uniqueSuffix()}-${String(attempt)}`,
      originSlug: clubA.slug,
    })
    expect(answer.status, `call ${String(attempt)}: ${answer.text}`).not.toBe(429)
    expect(answer.status, answer.text).toBe(404)
  }
  expectTooMany(
    await limitedPost(request, linkRequests, { invitationToken: `unknown-${uniqueSuffix()}`, originSlug: clubA.slug }),
    10,
  )

  // `handoffs/redeem`: 10 a minute per client, counted apart from the link requests.
  const redeem = `${clubB.origin}/api/account_links/handoffs/redeem`
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const answer = await limitedPost(request, redeem, { code: `unknown-${uniqueSuffix()}-${String(attempt)}` })
    expect(answer.status, `call ${String(attempt)}: ${answer.text}`).not.toBe(429)
    expect(answer.status, answer.text).toBe(404)
  }
  expectTooMany(await limitedPost(request, redeem, { code: `unknown-${uniqueSuffix()}` }), 10)

  // `merges`: three a day per user. One member of B starts three merges into A; the fourth is 429.
  const joining = await memberWithPassword(request, clubB, testEmailFor('Marek'), 'Marek')
  const joiningToken = (await tokenIn(request, joining.email, joining.password, clubB.tenantId)).token
  const merges = `${clubB.origin}/api/account_links/merges`
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const started = await at<{ targetAddress: string }>(request, 'POST', merges, {
      token: joiningToken,
      data: { receivingSlug: clubA.slug },
    })
    expect(started.status, `merge ${String(attempt)}: ${JSON.stringify(started.body)}`).toBe(201)
    expect(String(started.body?.targetAddress)).toContain(`${clubA.origin}/club/link/`)
  }
  const fourth = await at(request, 'POST', merges, { token: joiningToken, data: { receivingSlug: clubA.slug } })
  expect(fourth.status, JSON.stringify(fourth.body)).toBe(429)
  expect(Number(fourth.headers['retry-after'])).toBeGreaterThan(0)
  expect(fourth.headers['x-ratelimit-limit']).toBe('3')
  expect(fourth.headers['cache-control']).toContain('no-store')

  // The limit is the user's: another member of the same club still starts a merge.
  const other = await memberWithPassword(request, clubB, testEmailFor('Maja'), 'Maja')
  const otherToken = (await tokenIn(request, other.email, other.password, clubB.tenantId)).token
  const otherStarted = await at(request, 'POST', merges, { token: otherToken, data: { receivingSlug: clubA.slug } })
  expect(otherStarted.status, JSON.stringify(otherStarted.body)).toBe(201)
})
