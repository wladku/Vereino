import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { mercato } from '../_fixtures/club'
import {
  OPERATOR_EMAIL,
  clubCoreCli,
  createCliClub,
  historyOf,
  initOperator,
  operatorSession,
  pilotOf,
  removeCliClub,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-PR10 (pilot register spec REQ-PR01, REQ-PR04, PR-AC-01; *Rollout*; #993): `init-operator-scope` creates the
// operator tenant, its `operator` role and the operator's user once (a second run finds them); `backfill` adds one row per
// club that has none and a second run adds nothing; `status` counts the rows; `club_core delete-club` marks the deleted
// club's row ended with `clubDeletedAt` and keeps it in the register.
test.describe.configure({ timeout: 900_000 })

type Backfill = { status: string; clubs: number; created: number; existing: number }
type Status = { status: string; rows: number; counted: number; byStatus: Record<string, number>; warnings: string[] }

async function dropRow(organizationId: string): Promise<void> {
  await withClient((client) =>
    client.query(`delete from pilot_register_pilots where club_organization_id = $1`, [organizationId]),
  )
}

async function rowCount(organizationId: string): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from pilot_register_pilots where club_organization_id = $1`,
      [organizationId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

test('TEST-PR10 operator scope, backfill, status and a deleted club', async ({ request }) => {
  const { init, token: operator } = await operatorSession(request)
  // A second run finds the tenant, the role and the user.
  const again = initOperator()
  expect(again).toMatchObject({
    status: 'exists',
    tenantId: init.tenantId,
    organizationId: init.organizationId,
    configured: true,
    role: 'operator',
    user: { id: init.user?.id, created: false },
  })
  const operatorUsers = await withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from users u join user_roles ur on ur.user_id = u.id join roles r on r.id = ur.role_id
       where u.tenant_id = $1 and r.name = 'operator' and u.deleted_at is null and ur.deleted_at is null`,
      [init.tenantId],
    )
    return Number(rows[0]?.count ?? 0)
  })
  expect(operatorUsers).toBe(1)
  expect(OPERATOR_EMAIL).toContain('@')

  const clubs: CliClub[] = []
  try {
    // Two clubs "created before the register": their rows are removed again.
    const first = createCliClub('pr10a')
    clubs.push(first)
    const second = createCliClub('pr10b')
    clubs.push(second)
    for (const club of clubs) {
      await dropRow(club.organizationId)
      expect(await rowCount(club.organizationId)).toBe(0)
    }

    const backfill = mercato(['pilot_register', 'backfill']) as Backfill
    expect(backfill.status).toBe('done')
    expect(backfill.created).toBeGreaterThanOrEqual(2)
    for (const club of clubs) expect(await rowCount(club.organizationId)).toBe(1)
    const rerun = mercato(['pilot_register', 'backfill']) as Backfill
    expect(rerun).toMatchObject({ status: 'done', created: 0 })
    expect(rerun.existing).toBe(rerun.clubs)

    const restored = await pilotOf(request, operator, first.slug)
    expect(restored).toMatchObject({ status: 'awaiting_activation', lengthMonths: 3, clubName: first.name })

    const status = mercato(['pilot_register', 'status']) as Status
    expect(status.status).toBe('ok')
    expect(status.rows).toBeGreaterThanOrEqual(2)
    expect(status.byStatus.awaiting_activation).toBeGreaterThanOrEqual(2)
    expect(status.warnings).toEqual([])

    // The club leaves: notice, the notice period ends, deletion. Its row stays, ended.
    expect(clubCoreCli(['offboard-club', '--slug', first.slug]).output).toMatchObject({ status: 'offboarded' })
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [first.tenantId],
      ),
    )
    const deleted = clubCoreCli(['delete-club', '--slug', first.slug, '--confirm', first.slug])
    expect(deleted.exitCode, `${JSON.stringify(deleted.output)} ${deleted.stderr}`).toBe(0)
    expect(deleted.output).toMatchObject({ status: 'deleted' })
    const ended = await pilotOf(request, operator, first.slug)
    expect(ended.status).toBe('ended')
    expect(ended.clubDeletedAt).toBeTruthy()
    const history = await historyOf(request, operator, ended.id)
    expect(history[0]).toMatchObject({ action: 'club_deleted', reason: 'club deleted', actor: null })
    // The other club is untouched.
    expect((await pilotOf(request, operator, second.slug)).status).toBe('awaiting_activation')
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
