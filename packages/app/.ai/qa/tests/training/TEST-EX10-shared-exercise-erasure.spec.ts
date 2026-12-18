import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { familyFor } from '../_fixtures/attendance'
import { OPTIMISTIC_LOCK_HEADER, calendarDate, call, createClub, mercato, uniqueSuffix } from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { closeSessionWith, ensureLibrary, ownOutline, publishOutline, uniqueTopic } from '../_fixtures/library'
import { personVersion } from '../_fixtures/medical'
import { getMe, putMe } from '../_fixtures/members'

// Exercise library spec TEST-EX10, library part (REQ-EX08, AC-EX08; DD-EX02, DD-EX11, BR-M4; E52-S04, #1690): club A's
// coach, with the name consent, shares an outline and a club exercise; the exercise is in their data export and the
// shared exercise credits them by name. Club B copies the outline, loads the shared exercise into the copy and closes
// a session with it: one completed session records a use of both subjects, and the coach rates both. No outline's
// `parts` carries the author's name. Withdrawing the consent strips the name from the shared exercise; anonymising
// club B's coach deletes their rating and use rows of both subjects and recomputes the counts; deleting club A
// withdraws its shared exercise and leaves no library row with its organization id.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

async function count(sql: string, params: unknown[]): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(sql, params)
    return Number(rows[0]?.count ?? 0)
  })
}

type SharedView = {
  authorName: string | null
  clubName: string
  ratingCount: number
  userCount: number
  code?: string
}

test('TEST-EX10 a shared exercise follows the name consent, the rater erasure and the club deletion', async ({
  request,
}) => {
  test.setTimeout(600_000)
  const library = ensureLibrary()
  const clubA = await createClub(request, 'test-ex10-a')
  const clubB = await createClub(request, 'test-ex10-b')
  let deleted = false
  try {
    const familyA = await familyFor(request, clubA)
    const familyB = await familyFor(request, clubB)
    const coach = familyA.coach.token
    const orgA = clubA.tenant.organizationId
    const orgB = clubB.tenant.organizationId

    // --- Club A's coach gives the name consent, shares an outline and an exercise ---
    const me = await getMe(request, coach)
    const person = me.body?.person as { firstName: string; lastName: string; updatedAt: string }
    expect((await putMe(request, coach, { publishNameConsent: true }, person.updatedAt)).status).toBe(200)
    const name = `${person.firstName.trim()} ${person.lastName.trim().charAt(0).toLocaleUpperCase()}.`
    const topic = uniqueTopic('Usunięcie')
    const outline = await ownOutline(request, coach, topic)
    const entry = await publishOutline(request, coach, outline.id, { visibility: 'clubs', acceptTerms: true })
    expect(entry.status, JSON.stringify(entry.body)).toBe(201)
    const entryId = String(entry.body?.entryId)
    const exerciseName = `Wymiana podań ${uniqueSuffix()}`
    const created = await call<{ id: string }>(request, 'POST', '/api/training/exercises', coach, {
      data: { name: exerciseName, minutes: 10, parts: ['warm_up'], visibility: 'own' },
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const exerciseId = String(created.body?.id)
    const shared = await call<{ sharedId?: string }>(
      request,
      'POST',
      `/api/training/exercises/${exerciseId}/publish`,
      coach,
      { data: { visibility: 'clubs' } },
    )
    expect(shared.status, JSON.stringify(shared.body)).toBe(201)
    const sharedId = String(shared.body?.sharedId)
    const readShared = (token: string) =>
      call<SharedView>(request, 'GET', `/api/training/library/exercises/${sharedId}`, token)
    expect((await readShared(familyB.coach.token)).body?.authorName).toBe(name)

    // The exercise is in the author's data export.
    const exported = documentOf(await exportPerson(request, clubA.adminToken, familyA.coach.personId))
    expect(section(exported, 'training_exercises').rows.map((row) => row.id)).toContain(exerciseId)

    // --- Club B copies the outline, loads the shared exercise into it and closes a session with it ---
    const copy = await call<{ id: string }>(
      request,
      'POST',
      `/api/training/library/${entryId}/copy`,
      familyB.coach.token,
    )
    expect(copy.status, JSON.stringify(copy.body)).toBe(201)
    const copyId = String(copy.body?.id)
    const copyRead = async () =>
      (
        await call<{ updatedAt: string; parts: Record<string, unknown[]> }>(
          request,
          'GET',
          `/api/training/outlines/${copyId}`,
          familyB.coach.token,
        )
      ).body
    const loaded = await call(request, 'POST', `/api/training/outlines/${copyId}/exercises`, familyB.coach.token, {
      data: {
        part: 'warm_up',
        source: { kind: 'shared', ref: sharedId },
        outlineUpdatedAt: (await copyRead())?.updatedAt,
      },
    })
    expect(loaded.status, JSON.stringify(loaded.body)).toBe(201)
    // No outline's parts carry the author's name: the origin names the club only.
    const parts = JSON.stringify((await copyRead())?.parts)
    expect(parts).toContain(sharedId)
    expect(parts).not.toContain(name)
    await closeSessionWith(request, clubB, familyB, copyId)
    const rate = (path: string) => call(request, 'PUT', path, familyB.coach.token, { data: { stars: 4 } })
    await expect
      .poll(async () => (await rate(`/api/training/library/exercises/${sharedId}/rating`)).status, { timeout: 60_000 })
      .toBe(200)
    expect((await rate(`/api/training/library/${entryId}/rating`)).status).toBe(200)
    const raterRows = (subject: string) =>
      count(
        `select (select count(*) from training_library_ratings where tenant_id = $1 and rater_organization_id = $2 and subject = $3)
              + (select count(*) from training_library_uses where tenant_id = $1 and rater_organization_id = $2 and subject = $3) as count`,
        [library.tenantId, orgB, subject],
      )
    expect(await raterRows('exercise')).toBe(2)
    expect(await raterRows('outline')).toBe(2)
    expect((await readShared(familyB.coach.token)).body).toMatchObject({ ratingCount: 1, userCount: 1 })

    // --- Withdrawing the consent strips the name from the shared exercise ---
    const current = await getMe(request, coach)
    expect((await putMe(request, coach, { publishNameConsent: false }, current.body?.person.updatedAt)).status).toBe(
      200,
    )
    await expect
      .poll(async () => (await readShared(familyB.coach.token)).body?.authorName, { timeout: 60_000 })
      .toBeNull()

    // --- Anonymising club B's coach deletes their rater rows of both subjects ---
    const raterId = familyB.coach.personId
    const lastName = (
      await call<{ lastName: string }>(request, 'GET', `/api/people/persons/${raterId}`, clubB.adminToken)
    ).body?.lastName
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(
      request,
      'POST',
      '/api/people/departures/preview',
      clubB.adminToken,
      { data: { personIds: [raterId], lastDay } },
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', clubB.adminToken, {
      data: {
        personIds: [raterId],
        lastDay,
        previewToken: preview.body?.previewToken,
        // The coach leads Żaki: its sessions stay without a coach.
        handOver: [{ groupId: familyB.zaki, toPersonId: null }],
      },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    // The erasure needs the account closed (`account_open`), which needs nothing active today: the ends the departure
    // wrote (today) move to yesterday, as TEST-VD08 does.
    await withClient(async (client) => {
      for (const table of ['groups_memberships', 'people_role_assignments']) {
        await client.query(
          `update ${table} set valid_to = current_date - 1 where person_id = $1 and valid_to is not null`,
          [raterId],
        )
      }
    })
    const closedAccount = await call(request, 'DELETE', `/api/people/persons/${raterId}/account`, clubB.adminToken)
    expect(closedAccount.status, JSON.stringify(closedAccount.body)).toBe(204)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', clubB.adminToken, {
      data: { subjectPersonId: raterId, requesterKind: 'self', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(request, 'POST', `/api/people/persons/${raterId}/anonymize`, clubB.adminToken, {
      data: { requestId: String(recorded.body?.id), confirmLastName: String(lastName) },
      headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, clubB.adminToken, raterId) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await raterRows('exercise')).toBe(0)
    expect(await raterRows('outline')).toBe(0)
    expect((await readShared(coach)).body).toMatchObject({ ratingCount: 0, userCount: 0 })

    // --- Deleting club A withdraws its shared exercise; no library row keeps its organization id ---
    const slug = `it-ex10-${uniqueSuffix()}`
    const settings = await call<{ updatedAt?: string | null }>(
      request,
      'GET',
      '/api/club_core/settings',
      clubA.adminToken,
    )
    const saved = await call(request, 'PUT', '/api/club_core/settings', clubA.adminToken, {
      data: { publicSlug: slug },
      headers: settings.body?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: settings.body.updatedAt } : {},
    })
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(mercato(['club_core', 'offboard-club', '--slug', slug])).toMatchObject({ status: 'offboarded' })
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [clubA.tenant.tenantId],
      ),
    )
    const operator = { VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' }
    const dry = mercato(['club_core', 'delete-club', '--slug', slug, '--confirm', slug, '--dry-run'], operator) as {
      tables?: { module: string; table: string; rows: number }[]
    }
    expect(dry.tables).toEqual(
      expect.arrayContaining([
        { module: 'training', table: 'training_library_exercises', rows: 1 },
        { module: 'training', table: 'training_library_entries', rows: 1 },
      ]),
    )
    expect(mercato(['club_core', 'delete-club', '--slug', slug, '--confirm', slug], operator)).toMatchObject({
      status: 'deleted',
    })
    deleted = true
    expect((await readShared(clubB.adminToken)).status).toBe(404)
    expect(
      await count(
        `select count(*)::text as count from training_library_exercises where tenant_id = $1 and source_organization_id = $2`,
        [library.tenantId, orgA],
      ),
    ).toBe(0)
  } finally {
    if (!deleted) await clubA.cleanup()
    else await clubA.cleanup().catch(() => undefined)
    await clubB.cleanup()
  }
})
