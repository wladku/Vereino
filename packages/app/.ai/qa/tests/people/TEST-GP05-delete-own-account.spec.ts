import { randomUUID } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { readNotifications } from '../_fixtures/activities'
import { familyFor, type Member } from '../_fixtures/attendance'
import { capturedSubjects, getAuthToken, postLogin } from '../_fixtures/auth'
import { call, createClub, uniqueSuffix, type Club } from '../_fixtures/club'
import { uiText } from '../_fixtures/ui-text'
import { newDevice, startPushStub, subscribe, subscriptionExists } from '../_fixtures/web-push'

// Google Play spec phase 2 (E40-S03, #1192; REQ-GP06, GP-AC-06, GP-AC-07, DD-GP06): TEST-GP05 — "Delete account". The
// 16-year-old ward with an own login deletes it (the erasure tick is ignored for a minor) and the guardian is told.
// The guardian, who holds an active guardianship, a Google link and a push subscription, deletes her login with the
// erasure tick: 200, the cookies cleared, the old token refused (401) and the password sign-in refused, the identity
// link and the push subscription gone, the person and the guardianships kept, a departure request with erasure filed
// (`requester_kind = self`), the administrators notified, an audit entry and the confirmation e-mail. The club's only
// administrator is refused with 422 `last_club_admin` and files no departure request. A wrong phrase answers 400.
test.describe.configure({ timeout: 480_000 })

type DeletionState = {
  canDelete: boolean
  blockers: string[]
  isMinor: boolean
  canRequestErasure: boolean
  hasSocialLinks: boolean
}

type RequestRow = { subjectPersonId: string; status: string; requesterKind: string; erasureRequested: boolean }

/** A fresh password for the member and a token signed in with it (the password is kept for the refused sign-in). */
async function withKnownPassword(request: APIRequestContext, club: Club, member: Member) {
  const password = `Vereino-${uniqueSuffix()}-Aa1!`
  const set = await call(request, 'PUT', '/api/auth/users', club.superToken, { data: { id: member.userId, password } })
  expect(set.status, `PUT /api/auth/users ${JSON.stringify(set.body)}`).toBe(200)
  return { password, token: await getAuthToken(request, member.email, password) }
}

async function seedGoogleLink(club: Club, userId: string): Promise<void> {
  await withClient((client) =>
    client.query(
      `insert into vereino_identity_links (id, tenant_id, organization_id, user_id, provider, subject, created_at, updated_at)
       values ($1, $2, $3, $4, 'google', $5, now(), now())`,
      [randomUUID(), club.tenant.tenantId, club.tenant.organizationId, userId, `gp05-${uniqueSuffix()}`],
    ),
  )
}

async function identityLinkCount(userId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: number }>(
      'select count(*)::int as count from vereino_identity_links where user_id = $1',
      [userId],
    )
    return result.rows[0]?.count ?? 0
  })
}

/** The action-log rows the user wrote about the person (the self-deletion is the only one in this test). */
async function ownAuditRows(userId: string, personId: string): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: number }>(
      `select count(*)::int as count from action_logs
        where actor_user_id = $1 and resource_id = $2 and resource_kind = 'people.person'`,
      [userId, personId],
    )
    return result.rows[0]?.count ?? 0
  })
}

async function personFacts(personId: string) {
  return withClient(async (client) => {
    const person = await client.query<{ user_id: string | null; deleted_at: Date | null }>(
      'select user_id, deleted_at from people_persons where id = $1',
      [personId],
    )
    const guardianships = await client.query<{ count: number }>(
      `select count(*)::int as count from people_guardianships
        where (guardian_person_id = $1 or ward_person_id = $1) and deleted_at is null and valid_to is null`,
      [personId],
    )
    return {
      exists: person.rows.length === 1 && person.rows[0].deleted_at === null,
      userId: person.rows[0]?.user_id ?? null,
      guardianships: guardianships.rows[0]?.count ?? 0,
    }
  })
}

async function departureRequestsOf(request: APIRequestContext, club: Club, personId: string): Promise<RequestRow[]> {
  const result = await call<{ items?: RequestRow[] }>(
    request,
    'GET',
    `/api/people/departure-requests?subjectPersonId=${personId}`,
    club.adminToken,
  )
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body?.items ?? []
}

function deleteAccount(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<{ code?: string; deleted?: boolean }>(request, 'DELETE', '/api/people/me/account', token, { data })
}

test('TEST-GP05 a guardian, a minor and the sole administrator delete their own account', async ({ request }) => {
  const club = await createClub(request, 'test-gp05')
  const stub = await startPushStub()
  try {
    const family = await familyFor(request, club)
    const anna = await withKnownPassword(request, club, family.guardian)
    const kuba = family.elder

    // The minor with an own login deletes it; the tick is ignored for a minor, and the guardian is told.
    const kubaState = await call<DeletionState>(request, 'GET', '/api/people/me/account', kuba.token)
    expect(kubaState.status, JSON.stringify(kubaState.body)).toBe(200)
    expect(kubaState.body).toMatchObject({ canDelete: true, blockers: [], isMinor: true, canRequestErasure: false })
    const kubaDeleted = await deleteAccount(request, kuba.token, { confirm: 'DELETE', requestErasure: true })
    expect(kubaDeleted.status, JSON.stringify(kubaDeleted.body)).toBe(200)
    expect((await call(request, 'GET', '/api/people/me', kuba.token)).status).toBe(401)
    expect(await departureRequestsOf(request, club, kuba.personId)).toEqual([])
    expect((await personFacts(kuba.personId)).exists).toBe(true)
    await expect
      .poll(async () => (await readNotifications(request, anna.token)).map((item) => item.type), { timeout: 30_000 })
      .toContain('people.account_self_deleted')

    // The guardian: a Google link and a push subscription first.
    await seedGoogleLink(club, family.guardian.userId)
    const subscribed = await subscribe(request, anna.token, newDevice(stub, 'anna-phone'))
    expect(subscribed.status, JSON.stringify(subscribed.body)).toBe(201)
    const annaState = await call<DeletionState>(request, 'GET', '/api/people/me/account', anna.token)
    expect(annaState.body).toEqual({
      canDelete: true,
      blockers: [],
      isMinor: false,
      canRequestErasure: true,
      hasSocialLinks: true,
    })

    // A wrong phrase changes nothing.
    const wrong = await deleteAccount(request, anna.token, { confirm: 'usun', requestErasure: true })
    expect(wrong.status).toBe(400)
    expect(wrong.body?.code).toBe('account_delete_confirm')
    expect((await call(request, 'GET', '/api/people/me', anna.token)).status).toBe(200)

    const deleted = await deleteAccount(request, anna.token, { confirm: 'USUŃ', requestErasure: true })
    expect(deleted.status, JSON.stringify(deleted.body)).toBe(200)
    expect(deleted.body).toEqual({ deleted: true })
    const cookies = deleted.response.headersArray().filter((header) => header.name.toLowerCase() === 'set-cookie')
    expect(cookies.some((header) => /^auth_token=;/.test(header.value) && /Max-Age=0/i.test(header.value))).toBe(true)
    expect(cookies.some((header) => /^session_token=;/.test(header.value))).toBe(true)

    // The old token and the password are refused; the link and the push subscription are gone.
    expect((await call(request, 'GET', '/api/people/me', anna.token)).status).toBe(401)
    expect((await postLogin(request, family.guardian.email, anna.password)).status).not.toBe(200)
    await expect.poll(() => identityLinkCount(family.guardian.userId), { timeout: 30_000 }).toBe(0)
    await expect.poll(() => subscriptionExists(subscribed.id), { timeout: 30_000 }).toBe(false)

    // The club keeps the person and the guardianships; the erasure request waits for the club.
    expect(await personFacts(family.guardian.personId)).toEqual({ exists: true, userId: null, guardianships: 2 })
    expect(await departureRequestsOf(request, club, family.guardian.personId)).toEqual([
      expect.objectContaining({ status: 'open', requesterKind: 'self', erasureRequested: true }),
    ])

    // The administrators are told, the deletion is audited and the confirmation goes to the contact address.
    await expect
      .poll(async () => (await readNotifications(request, club.adminToken)).map((item) => item.type), {
        timeout: 30_000,
      })
      .toContain('people.account_self_deleted_admin')
    // The audit entry is the member's own (unencrypted columns only: the command id is encrypted at rest).
    expect(await ownAuditRows(family.guardian.userId, family.guardian.personId)).toBeGreaterThan(0)
    await expect
      .poll(
        () =>
          capturedSubjects(family.guardian.email).some((subject) =>
            uiText('people.email.accountSelfDeleted.subject').test(subject),
          ),
        {
          timeout: 30_000,
        },
      )
      .toBe(true)

    // The club's only administrator: 422, and no departure request is filed.
    const sole = await deleteAccount(request, club.adminToken, { confirm: 'USUŃ', requestErasure: true })
    expect(sole.status, JSON.stringify(sole.body)).toBe(422)
    expect(sole.body?.code).toBe('last_club_admin')
    expect(await departureRequestsOf(request, club, club.adminPersonId)).toEqual([])
    const adminState = await call<DeletionState>(request, 'GET', '/api/people/me/account', club.adminToken)
    expect(adminState.body).toMatchObject({ canDelete: false, blockers: ['last_club_admin'] })
    expect((await call(request, 'GET', '/api/people/me', club.adminToken)).status).toBe(200)
  } finally {
    await stub.close()
    await club.cleanup()
  }
})
