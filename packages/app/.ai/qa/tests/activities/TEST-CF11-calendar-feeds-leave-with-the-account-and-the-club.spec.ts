import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { memberAccount } from '../_fixtures/attendance'
import { expectFeedRefused, feedEvents, feedRows, issueFeed, readFeed } from '../_fixtures/calendar-feeds'
import {
  APP_ROOT,
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createClub,
  createPerson,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'
import { personVersion } from '../_fixtures/medical'
import { publish } from '../_fixtures/publication'

// Calendar subscription feed spec TEST-CF11 (REQ-CF08; phase 1, #1827): a feed leaves with its holder and with its
// club. In club A, one member's account is closed — their feed rows are deleted (the `people.person.account_closed`
// subscriber) and the address answers 404 — and the person then leaves the club and is anonymised; another member's feed in the same club
// is untouched and still answers. Club B is offboarded and deleted (`club_core delete-club`): none of its feed rows is
// left, and club A's feed still answers.
test.describe.configure({ timeout: 600_000 })

type Cli = { exitCode: number | null; output: Record<string, unknown> | null }

function clubCli(args: string[]): Cli {
  const run = spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const output = run.stdout
    .split(/\r?\n/)
    .filter((entry) => entry.trim().startsWith('{'))
    .map((entry) => {
      try {
        return JSON.parse(entry) as Record<string, unknown>
      } catch {
        return null
      }
    })
    .find((entry) => entry !== null && 'status' in entry)
  return { exitCode: run.status, output: output ?? null }
}

async function memberWithFeed(
  request: Parameters<typeof createClub>[0],
  club: Club,
  firstName: string,
  lastName: string,
) {
  const personId = await createPerson(request, club.adminToken, {
    firstName,
    lastName,
    birthDate: birthDateTurning(33),
  })
  const member = await memberAccount(request, club, personId, `cf11-${firstName.toLowerCase()}`)
  const issued = await issueFeed(request, member.token, { perspectives: ['self'], locale: 'pl' })
  return { personId, member, issued }
}

test('TEST-CF11 a calendar feed leaves with its holder’s account and with its club; other feeds stay', async ({
  request,
}) => {
  const clubA = await createClub(request, 'test-cf11a')
  const clubB = await createClub(request, 'test-cf11b')
  let app: ClubDomainApp | null = null
  let deletedB = false
  try {
    const slugA = `cf11a-${uniqueSuffix()}`
    const slugB = `cf11b-${uniqueSuffix()}`
    await publish(request, clubA.adminToken, slugA, [])
    await publish(request, clubB.adminToken, slugB, [])
    const kept = await memberWithFeed(request, clubA, 'Zofia', 'Zostaje')
    const leaving = await memberWithFeed(request, clubA, 'Wiktor', 'Odchodzi')
    const inB = await memberWithFeed(request, clubB, 'Bogna', 'Beklubowa')
    app = await startClubDomainApp({ VEREINO_CALENDAR_FEEDS: 'on' })
    await feedEvents(app, slugA, leaving.issued.token)
    await feedEvents(app, slugB, inB.issued.token)

    // Club A: the leaving member's account is closed, then the person is anonymised.
    const closed = await call(request, 'DELETE', `/api/people/persons/${leaving.personId}/account`, clubA.adminToken)
    expect(closed.status, JSON.stringify(closed.body)).toBe(204)
    await expect
      .poll(async () => (await feedRows(clubA.tenant.tenantId, { userId: leaving.member.userId })).length, {
        timeout: 60_000,
      })
      .toBe(0)
    expectFeedRefused(await readFeed(app, slugA, leaving.issued.token), 'the closed account’s feed')
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(
      request,
      'POST',
      '/api/people/departures/preview',
      clubA.adminToken,
      { data: { personIds: [leaving.personId], lastDay } },
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', clubA.adminToken, {
      data: { personIds: [leaving.personId], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', clubA.adminToken, {
      data: { subjectPersonId: leaving.personId, requesterKind: 'self', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const anonymized = await call(
      request,
      'POST',
      `/api/people/persons/${leaving.personId}/anonymize`,
      clubA.adminToken,
      {
        data: { requestId: String(recorded.body?.id), confirmLastName: 'Odchodzi' },
        headers: { [OPTIMISTIC_LOCK_HEADER]: await personVersion(request, clubA.adminToken, leaving.personId) },
      },
    )
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    // The other member's feed in club A is untouched.
    expect(await feedRows(clubA.tenant.tenantId, { userId: kept.member.userId })).toEqual([
      expect.objectContaining({ id: kept.issued.feed.id, deleted_at: null }),
    ])
    await feedEvents(app, slugA, kept.issued.token)

    // Club B is offboarded and deleted: none of its feed rows is left.
    const offboarded = clubCli(['offboard-club', '--slug', slugB])
    expect(offboarded.exitCode, JSON.stringify(offboarded.output)).toBe(0)
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [clubB.tenant.tenantId],
      ),
    )
    const removed = clubCli(['delete-club', '--slug', slugB, '--confirm', slugB])
    expect(removed.exitCode, JSON.stringify(removed.output)).toBe(0)
    expect(removed.output).toMatchObject({ status: 'deleted' })
    deletedB = true
    expect(await feedRows(clubB.tenant.tenantId)).toEqual([])
    expectFeedRefused(await readFeed(app, slugB, inB.issued.token), 'the deleted club’s feed')
    await feedEvents(app, slugA, kept.issued.token)
  } finally {
    await app?.stop()
    await clubA.cleanup()
    if (!deletedB) await clubB.cleanup()
  }
})
