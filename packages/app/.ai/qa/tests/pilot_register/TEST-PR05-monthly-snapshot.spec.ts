import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, uniqueSuffix } from '../_fixtures/club'
import {
  clearTiers,
  createCliClub,
  createTier,
  dailyJobRow,
  historyOf,
  markCounted,
  operatorSession,
  pilotDetail,
  pilotOf,
  removeCliClub,
  runDailyJob,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-PR05 (pilot register spec REQ-PR06, REQ-PR07, J-PR03, PR-AC-06; DD-PR05, DD-PR06, Q-PR06; #994): the daily job
// of a counted club stores one snapshot of the previous calendar month with the count of active players and the tier
// the thresholds give. The club's groups hold: one child in two groups (counts once), one adult, one coach (does not
// count), one membership that ended during the previous month (counts), one that ended before it, one that starts in
// the current month, one deleted membership and one participant of a deleted group (none of these count) — 3 active
// players. A rerun adds nothing; a changed threshold rewrites no stored snapshot. A club created by `create-club` gets
// the job's state from the register's subscriber.
test.describe.configure({ timeout: 900_000 })

type Ymd = { year: number; month: number; day: number }

/** Today in Europe/Warsaw (the club's zone) as numbers. */
function warsawToday(): Ymd {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: value('year'), month: value('month'), day: value('day') }
}

/** `YYYY-MM-DD` of a day relative to the first day of `month` (1-based) of `year`; `offset` days added. */
function day(year: number, month: number, dayOfMonth: number, offset = 0): string {
  return new Date(Date.UTC(year, month - 1, dayOfMonth + offset)).toISOString().slice(0, 10)
}

test('TEST-PR05 the daily job stores one monthly snapshot with its tier', async ({ request }) => {
  const { token: operator } = await operatorSession(request)
  let club: CliClub | null = null
  try {
    club = createCliClub('pr05')
    // The register's `club_core.club.created` subscriber gave the club its daily job.
    expect(await dailyJobRow(club), 'pilot_register:daily job state').not.toBeNull()
    const row = await markCounted(request, operator, await pilotOf(request, operator, club.slug))

    await clearTiers(request, operator)
    const suffix = uniqueSuffix()
    await createTier(request, operator, `S-${suffix}`, 0)
    const medium = await createTier(request, operator, `M-${suffix}`, 3)

    const today = warsawToday()
    const prevFirst = day(today.year, today.month - 1, 1)
    const beforePrev = day(today.year, today.month - 1, 1, -1)
    const thisFirst = day(today.year, today.month, 1)
    const midPrev = day(today.year, today.month - 1, 15)
    const scope = [club.tenantId, club.organizationId]
    const [groupA, groupB, deletedGroup] = [randomUUID(), randomUUID(), randomUUID()]
    const [child, adult, coach, leftInPrev, leftBefore, startsNow, deletedMember, inDeletedGroup] = Array.from(
      { length: 8 },
      () => randomUUID(),
    )
    await withClient(async (client) => {
      for (const [id, deleted] of [
        [groupA, false],
        [groupB, false],
        [deletedGroup, true],
      ] as const) {
        await client.query(
          `insert into groups_groups (id, tenant_id, organization_id, section_id, name, kind, created_at, updated_at, deleted_at)
             values ($1, $2, $3, $4, $5, 'team', now(), now(), ${deleted ? 'now()' : 'null'})`,
          [id, ...scope, randomUUID(), `PR05 ${id.slice(0, 8)}`],
        )
      }
      const memberships: Array<[string, string, string, string, string | null, boolean]> = [
        [groupA, child, 'participant', beforePrev, null, false],
        [groupB, child, 'participant', midPrev, null, false],
        [groupA, adult, 'participant', prevFirst, null, false],
        [groupA, coach, 'coach', beforePrev, null, false],
        [groupB, leftInPrev, 'participant', beforePrev, midPrev, false],
        [groupB, leftBefore, 'participant', day(today.year, today.month - 3, 1), beforePrev, false],
        [groupA, startsNow, 'participant', thisFirst, null, false],
        [groupA, deletedMember, 'participant', beforePrev, null, true],
        [deletedGroup, inDeletedGroup, 'participant', beforePrev, null, false],
      ]
      for (const [groupId, personId, role, validFrom, validTo, deleted] of memberships) {
        await client.query(
          `insert into groups_memberships
             (tenant_id, organization_id, group_id, person_id, role, valid_from, valid_to, created_at, updated_at, deleted_at)
             values ($1, $2, $3, $4, $5, $6, $7, now(), now(), ${deleted ? 'now()' : 'null'})`,
          [...scope, groupId, personId, role, validFrom, validTo],
        )
      }
    })

    expect(await runDailyJob(club), 'first run error').toBeNull()
    const first = await pilotDetail(request, operator, row.id)
    expect(first.snapshots).toHaveLength(1)
    expect(first.snapshots[0]).toMatchObject({ month: prevFirst, activePlayers: 3, tierLabel: `M-${suffix}` })
    expect(first).toMatchObject({ latestCount: 3, latestTier: `M-${suffix}` })
    expect(await pilotOf(request, operator, club.slug)).toMatchObject({ latestCount: 3, latestTier: `M-${suffix}` })
    const history = await historyOf(request, operator, row.id)
    expect(history.filter((entry) => entry.action === 'snapshot')).toHaveLength(1)

    // A higher threshold for M: the stored snapshot keeps its tier, and a rerun adds nothing.
    const raised = await call(request, 'PUT', '/api/pilot_register/tiers', operator, {
      data: { id: medium.id, updatedAt: medium.updatedAt, minActivePlayers: 4 },
    })
    expect(raised.status, JSON.stringify(raised.body)).toBe(200)
    expect(await runDailyJob(club), 'second run error').toBeNull()
    const second = await pilotDetail(request, operator, row.id)
    expect(second.snapshots).toEqual(first.snapshots)
    expect((await historyOf(request, operator, row.id)).filter((entry) => entry.action === 'snapshot')).toHaveLength(1)
  } finally {
    if (club) {
      const scope = [club.tenantId, club.organizationId]
      await withClient(async (client) => {
        await client.query('delete from groups_memberships where tenant_id = $1 and organization_id = $2', scope)
        await client.query('delete from groups_groups where tenant_id = $1 and organization_id = $2', scope)
      })
      await removeCliClub(request, club)
    }
    await clearTiers(request, operator)
  }
})
