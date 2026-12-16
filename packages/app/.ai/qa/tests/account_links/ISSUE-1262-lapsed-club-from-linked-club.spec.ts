import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  at,
  clubAtAddress,
  clubFamily,
  codeOf,
  invitationFor,
  linkThroughApi,
  memberWithPassword,
  membershipsOf,
  tokenIn,
  type ClubAtAddress,
} from '../_fixtures/account-links'
import { addDays } from '../_fixtures/activities'
import { calendarDate, mercato, testEmailFor } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { initOperator, type OperatorInit } from '../_fixtures/pilot-register'

// ISSUE-1262 (owner decision of 2026-12-07 on #1262, option 1): a club made read-only by its lapsed pilot stays out of
// reach from a linked club. Clubs A and C are healthy, club B is restricted (its register row in the operator scope is
// counted and `read_only`, synced into B's club access state, which `club_core`'s guards read since #1529; the app runs
// with the lapse switch and linked accounts on). Guardian G, linked A↔B before
// the lapse with a ward in B, is refused at B itself (403 `club_access_lapsed`); from A, "All clubs" answers B as
// `unavailable` with no item and no session of B's ward, and an unlink of B's row answers 403 `club_read_only` and
// removes nothing. A new link into B (confirmed at C) and a merge into or out of B (started at C, or by B's
// administrator at B) answer 403 `club_read_only` before any code is spent. Once the lapse is cleared, B answers `ok`.
test.describe.configure({ mode: 'serial', timeout: 600_000 })

let app: ClubDomainApp
let operator: OperatorInit
let clubA: ClubAtAddress
let clubB: ClubAtAddress
let clubC: ClubAtAddress
const cleanups: Array<() => Promise<void>> = []

test.beforeAll(async ({ request }) => {
  test.setTimeout(300_000)
  operator = initOperator()
  expect(operator.configured, 'the runner configures VEREINO_OPERATOR_*').toBe(true)
  app = await startClubDomainApp({
    VEREINO_ACCOUNT_LINKS: '1',
    VEREINO_PILOT_LAPSE_RULE: 'on',
    VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1',
    VEREINO_OPERATOR_TENANT_ID: operator.tenantId,
    VEREINO_OPERATOR_ORGANIZATION_ID: operator.organizationId,
  })
  cleanups.push(() => app.stop())
  clubA = await clubAtAddress(request, app, 'i1262a')
  cleanups.push(() => clubA.club.cleanup())
  clubB = await clubAtAddress(request, app, 'i1262b')
  cleanups.push(() => clubB.club.cleanup())
  clubC = await clubAtAddress(request, app, 'i1262c')
  cleanups.push(() => clubC.club.cleanup())
  cleanups.push(() => setLapse(clubB, null, true))
})

test.afterAll(async () => {
  test.setTimeout(120_000)
  for (const cleanup of cleanups.reverse()) await cleanup()
})

/**
 * Gives `club` a counted register row at `stage` (inserted once in the operator scope), or deletes it (`remove`), and
 * syncs the club's access state from it (`pilot_register access-state sync`, as the daily job does; #1529).
 */
async function setLapse(club: ClubAtAddress, stage: 'read_only' | null, remove = false): Promise<void> {
  await writeLapse(club, stage, remove)
  const synced = mercato([
    'pilot_register',
    'access-state',
    'sync',
    '--tenant',
    club.tenantId,
    '--org',
    club.organizationId,
  ])
  expect(synced).toMatchObject({ status: 'done', clubs: 1, failed: [] })
}

async function writeLapse(club: ClubAtAddress, stage: 'read_only' | null, remove: boolean): Promise<void> {
  await withClient(async (client) => {
    if (remove) {
      await client.query(`delete from pilot_register_pilots where club_organization_id = $1`, [club.organizationId])
      return
    }
    await client.query(
      `insert into pilot_register_pilots
         (tenant_id, organization_id, created_at, updated_at, club_tenant_id, club_organization_id, club_name,
          club_slug, club_time_zone, club_locale, counted, status, lapse_stage, lapse_started_on)
       values ($1, $2, now(), now(), $3, $4, $5, $6, 'Europe/Warsaw', 'pl', true, 'no_decision', $7, current_date - 20)
       on conflict (club_organization_id) do update set lapse_stage = excluded.lapse_stage, updated_at = now()`,
      [operator.tenantId, operator.organizationId, club.tenantId, club.organizationId, club.slug, club.slug, stage],
    )
  })
}

type ActionsClub = { membershipId: string; current: boolean; state: string; items: { kind: string }[] }
type Calendar = { clubs: { membershipId: string; state: string }[]; items: { occurrenceId: string }[] }
type Me = { clubs: { membershipId: string; current: boolean; updatedAt: string }[] }

async function unlink(request: APIRequestContext, club: ClubAtAddress, token: string, id: string, updatedAt: string) {
  const response = await request.fetch(`${club.origin}/api/account_links/memberships/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    data: { updatedAt },
  })
  return { status: response.status(), body: (await response.json().catch(() => null)) as { code?: string } | null }
}

test('ISSUE-1262 a lapsed club is unavailable in All clubs and takes no link, merge or unlink from a linked club', async ({
  request,
}) => {
  // --- G is linked A↔B while B is healthy, with a ward in B ---
  const email = testEmailFor('Gosia')
  const guardian = await memberWithPassword(request, clubA, email, 'Gosia')
  const invitation = await invitationFor(request, clubB, email, 'Gosia')
  const gToken = (await tokenIn(request, email, guardian.password, clubA.tenantId)).token
  expect((await linkThroughApi(request, clubA, clubB, invitation, gToken)).status).toBe(200)
  const rows = await membershipsOf([guardian.userId, invitation.userId])
  const rowB = rows.find((row) => row.user_id === invitation.userId)
  expect(rows).toHaveLength(2)
  const wardB = await clubFamily(request, clubB, invitation.personId, {
    wardFirstName: 'Kuba',
    groupName: 'Balet',
    regulations: true,
  })
  const readActions = () =>
    at<{ clubs: ActionsClub[] }>(request, 'GET', `${clubA.origin}/api/account_links/all/actions`, { token: gToken })
  const clubBOf = (clubs: ActionsClub[] | undefined) => clubs?.find((club) => club.membershipId === rowB?.id)
  await expect
    .poll(async () => clubBOf((await readActions()).body?.clubs)?.items.length ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(0)
  const from = calendarDate()
  const query = `?from=${from}&to=${addDays(from, 13)}`
  const readCalendar = () =>
    at<Calendar>(request, 'GET', `${clubA.origin}/api/account_links/all/calendar${query}`, { token: gToken })
  expect((await readCalendar()).body?.items.map((item) => item.occurrenceId)).toContain(wardB.sessionId)

  // H of C, invited by B, and B's link request, before the lapse (B's staff cannot invite anybody once it is read-only).
  const hEmail = testEmailFor('Hania')
  const hania = await memberWithPassword(request, clubC, hEmail, 'Hania')
  const hInvitation = await invitationFor(request, clubB, hEmail, 'Hania')
  const hToken = (await tokenIn(request, hEmail, hania.password, clubC.tenantId)).token

  const requested = await at<{ targetAddress: string }>(
    request,
    'POST',
    `${clubB.origin}/api/account_links/link-requests`,
    { data: { invitationToken: hInvitation.token, originSlug: clubC.slug } },
  )
  expect(requested.status, JSON.stringify(requested.body)).toBe(201)

  // --- B lapses: read-only ---
  await setLapse(clubB, 'read_only')
  const gTokenB = (await tokenIn(request, email, guardian.password, clubB.tenantId)).token
  // A member route outside the data-subject rights (`/people/me` stays open during a lapse since #1233).
  const atB = await at(request, 'GET', `${clubB.origin}/api/groups/member-groups`, { token: gTokenB })
  expect([atB.status, atB.body?.code]).toEqual([403, 'club_access_lapsed'])

  // All clubs from A: B unavailable, nothing of it read; A still answers.
  const actions = await readActions()
  expect(actions.status, JSON.stringify(actions.body)).toBe(200)
  const lapsed = clubBOf(actions.body?.clubs)
  expect([lapsed?.state, lapsed?.items]).toEqual(['unavailable', []])
  expect(actions.body?.clubs.find((club) => club.current)?.state).toBe('ok')
  const calendar = await readCalendar()
  expect(calendar.status).toBe(200)
  expect(calendar.body?.clubs.find((club) => club.membershipId === rowB?.id)?.state).toBe('unavailable')
  expect(calendar.body?.items.map((item) => item.occurrenceId)).not.toContain(wardB.sessionId)
  expect(JSON.stringify(calendar.body)).not.toContain('Kuba')

  // Unlink of B's row from A: refused, nothing removed.
  const me = await at<Me>(request, 'GET', `${clubA.origin}/api/account_links/me`, { token: gToken })
  const meB = me.body?.clubs.find((club) => club.membershipId === rowB?.id)
  expect(meB).toBeTruthy()
  const unlinked = await unlink(request, clubA, gToken, String(meB?.membershipId), String(meB?.updatedAt))
  expect([unlinked.status, unlinked.body?.code]).toEqual([403, 'club_read_only'])
  expect(await membershipsOf([guardian.userId, invitation.userId])).toHaveLength(2)

  // The link into B (H of C): the confirmation at C is refused; nothing linked.
  const confirmed = await at(request, 'POST', `${clubC.origin}/api/account_links/link-confirmations`, {
    token: hToken,
    data: { code: codeOf(String(requested.body?.targetAddress)) },
  })
  expect([confirmed.status, confirmed.body?.code]).toEqual([403, 'club_read_only'])
  expect(await membershipsOf([hania.userId, hInvitation.userId])).toEqual([])

  // A merge into B (started at C) and out of B (started by B's administrator at B): refused before any code.
  const intoB = await at(request, 'POST', `${clubC.origin}/api/account_links/merges`, {
    token: hToken,
    data: { receivingSlug: clubB.slug },
  })
  expect([intoB.status, intoB.body?.code]).toEqual([403, 'club_read_only'])
  const outOfB = await at(request, 'POST', `${clubB.origin}/api/account_links/merges`, {
    token: clubB.club.adminToken,
    data: { receivingSlug: clubC.slug },
  })
  expect([outOfB.status, outOfB.body?.code]).toEqual([403, 'club_read_only'])

  // --- The lapse is cleared: B answers again ---
  await setLapse(clubB, null)
  await expect.poll(async () => clubBOf((await readActions()).body?.clubs)?.state, { timeout: 30_000 }).toBe('ok')
})
