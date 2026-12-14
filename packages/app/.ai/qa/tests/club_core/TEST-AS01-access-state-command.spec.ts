import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { calendarDate, mercato } from '../_fixtures/club'
import {
  clubAccessStateOf,
  clubCoreCli,
  clubPilotOf,
  createCliClub,
  markCounted,
  operatorSession,
  pilotEnd,
  pilotOf,
  pilotWrite,
  removeCliClub,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'

// TEST-AS01 (club access state spec REQ-AS01, REQ-AS02, REQ-AS07, AS-AC-01; #1529): the club access state lives in the
// club's own scope and changes only through `club_core.access_state.set`, run by a writer's club job. The pilot
// register writes it right after an operator decision (no daily run in between) and from the shell
// (`pilot_register access-state sync`); each change leaves one audit entry in the club's tenant and an unchanged
// state none. The operator clears a club's state from the shell (`club_core access-state clear --slug`); a second
// clear changes nothing and an unknown slug is refused. Club B never reads club A's state.
test.describe.configure({ timeout: 300_000 })

const ZONE = 'Europe/Warsaw'

async function stateRows(club: CliClub): Promise<{ status: string; term_ends_on: string | null; source: string }[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ status: string; term_ends_on: string | null; source: string }>(
      `select status, to_char(term_ends_on, 'YYYY-MM-DD') as term_ends_on, source
         from club_core_access_states
        where tenant_id = $1 and organization_id = $2 and deleted_at is null`,
      [club.tenantId, club.organizationId],
    )
    return rows
  })
}

async function auditCount(club: CliClub): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ count: string }>(
      `select count(*)::text as count from action_logs where tenant_id = $1 and resource_kind = 'club_core.access_state'`,
      [club.tenantId],
    )
    return Number(rows[0]?.count ?? 0)
  })
}

test('TEST-AS01 the club access state is set by its writer, audited in the club and cleared from the shell', async ({
  request,
}) => {
  const { token: operator } = await operatorSession(request)
  const clubs: CliClub[] = []
  try {
    const club = createCliClub('as01')
    clubs.push(club)
    const other = createCliClub('as01b')
    clubs.push(other)
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    const otherAdmin = await signInWithNewPassword(request, other.adminUserId, other.email)

    // A club whose row is not counted has no state.
    expect(await stateRows(club)).toEqual([])
    expect(await clubAccessStateOf(request, admin.token)).toBeNull()

    // The operator's decisions are synced after their commit: counted, then a running pilot.
    const counted = await markCounted(request, operator, await pilotOf(request, operator, club.slug))
    expect(await stateRows(club)).toEqual([{ status: 'awaiting_start', term_ends_on: null, source: 'pilot_register' }])
    const today = calendarDate(0, ZONE)
    const started = await pilotWrite(request, operator, counted.id, '', {
      updatedAt: counted.updatedAt,
      startDate: today,
      lengthMonths: 3,
      reason: 'a running pilot for the test',
    })
    expect(started.status, JSON.stringify(started.body)).toBe(200)
    const end = pilotEnd(today, 3)
    expect(await stateRows(club)).toEqual([{ status: 'trial', term_ends_on: end, source: 'pilot_register' }])
    expect(await clubAccessStateOf(request, admin.token)).toMatchObject({
      status: 'trial',
      termEndsOn: end,
      banner: null,
      restrictionStage: null,
    })
    expect(await clubPilotOf(request, admin.token)).toMatchObject({ status: 'pilot', endDate: end, banner: null })
    const audited = await auditCount(club)
    expect(audited).toBe(2)

    // The shell sync writes the same state again: nothing changes, nothing is audited.
    const synced = mercato([
      'pilot_register',
      'access-state',
      'sync',
      '--tenant',
      club.tenantId,
      '--org',
      club.organizationId,
    ]) as { status: string; clubs: number; withState: number; failed: unknown[] }
    expect(synced).toEqual({ status: 'done', clubs: 1, withState: 1, failed: [] })
    expect(await auditCount(club)).toBe(audited)

    // Club B reads only its own (no) state.
    expect(await clubAccessStateOf(request, otherAdmin.token)).toBeNull()

    // The operator clears the state from the shell; a second clear changes nothing; an unknown slug is refused.
    const cleared = clubCoreCli(['access-state', 'clear', '--slug', club.slug])
    expect(cleared.exitCode, cleared.stderr).toBe(0)
    expect(cleared.output).toMatchObject({ status: 'cleared', slug: club.slug, organizationId: club.organizationId })
    expect(await stateRows(club)).toEqual([])
    expect(await clubAccessStateOf(request, admin.token)).toBeNull()
    expect(await auditCount(club)).toBe(audited + 1)
    expect(clubCoreCli(['access-state', 'clear', '--slug', club.slug]).output).toMatchObject({ status: 'unchanged' })
    const unknown = clubCoreCli(['access-state', 'clear', '--slug', `no-such-club-${club.slug}`])
    expect(unknown.exitCode).toBe(1)
    expect(unknown.output).toMatchObject({ status: 'refused', reason: 'club_not_found' })
  } finally {
    for (const club of clubs) await removeCliClub(request, club)
  }
})
