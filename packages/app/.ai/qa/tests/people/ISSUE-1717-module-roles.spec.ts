import { expect, test, type APIRequestContext } from '@playwright/test'
import { createRoleFixture } from '@open-mercato/core/helpers/integration/authFixtures'
import {
  assignRole,
  birthDateTurning,
  call,
  calendarDate,
  createClub,
  createStaff,
  expectRoles,
  mercato,
  uniqueSuffix,
  type Club,
} from '../_fixtures/club'

// Issue #1717: the role sync keeps the roles optional modules declare (`people.moduleRoles.<module>`) and adds no
// `vereino_member` for an account a declaring module owns. The public build declares none, so both sync paths — the
// `people:sync-auth-roles` subscriber after an assignment and the nightly `people:sync-role-expiry` job — behave as
// before: a `vereino_*` role no module declares is removed, a role outside `vereino_*` is kept and every account keeps
// `vereino_member`. The declared and module-owned cases are covered by the unit tests of `desiredRoles` and
// `lib/module-roles.ts`; a module that declares roles adds its own integration test.
type JobResult = { counts?: { processed: number; updated: number; unchanged: number; failed: number; skipped: number } }

function runJob(club: Club): JobResult {
  const args = ['people', 'sync-role-expiry', '--tenant', club.tenant.tenantId, '--org', club.tenant.organizationId]
  return mercato(args) ?? {}
}

async function grantRoles(request: APIRequestContext, club: Club, userId: string, roles: string[]) {
  const granted = await call(request, 'PUT', '/api/auth/users', club.superToken, { data: { id: userId, roles } })
  expect(granted.status, JSON.stringify(granted.body)).toBe(200)
}

test('ISSUE-1717 without a module declaration the subscriber and the nightly job keep the default role set', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1717-module-roles')
  try {
    const undeclared = `vereino_qa_${uniqueSuffix()}`
    const platformRole = `platform-${uniqueSuffix()}`
    for (const name of [undeclared, platformRole]) {
      await createRoleFixture(request, club.superToken, { name, tenantId: club.tenant.tenantId })
    }
    const staff = await createStaff(request, club, {
      firstName: 'Rafał',
      lastName: 'Sędzia',
      birthDate: birthDateTurning(30),
    })
    await expectRoles(request, club, staff.userId, ['vereino_member'])

    // Subscriber path: an assignment change syncs the person; the undeclared `vereino_*` role goes.
    await grantRoles(request, club, staff.userId, [undeclared, platformRole, 'vereino_member'])
    await expectRoles(request, club, staff.userId, [platformRole, undeclared, 'vereino_member'])
    await assignRole(request, club.adminToken, { personId: staff.personId, role: 'coach', validFrom: calendarDate() })
    await expectRoles(request, club, staff.userId, [platformRole, 'vereino_coach', 'vereino_member'])

    // Nightly job path: granted again without `vereino_member`, the job removes it again and restores the member role.
    await grantRoles(request, club, staff.userId, [undeclared, platformRole, 'vereino_coach'])
    const run = runJob(club)
    expect(run.counts?.failed).toBe(0)
    expect(run.counts?.updated).toBeGreaterThanOrEqual(1)
    await expectRoles(request, club, staff.userId, [platformRole, 'vereino_coach', 'vereino_member'])
    const repeat = runJob(club)
    expect(repeat.counts?.failed).toBe(0)
    expect(repeat.counts?.updated).toBe(0)
  } finally {
    await club.cleanup()
  }
})
