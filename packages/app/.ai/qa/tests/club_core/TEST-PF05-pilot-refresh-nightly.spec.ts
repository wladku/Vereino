import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { uniqueSuffix } from '../_fixtures/club'
import {
  clubCoreCli,
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  seedPilot,
  seededCounts,
  writeRefreshProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PF05 (pilot club refresh spec phase 3, PF-REQ-12, PF-AC-07, Q-PF07 approved by the owner on #1608, 2026-12-14):
// the nightly refresh. Without `VEREINO_PILOT_REFRESH_SLUGS` no schedule is registered; with it, the worker's start step
// registers one system-scope schedule at 04:00 Europe/Warsaw targeting the `club_core:pilot-refresh` worker's queue,
// and the job's run (`pilot-refresh-nightly run`, the handler's own function) refreshes the listed club, then writes
// nothing on a second run. Outside staging the job refuses; emptying the variable makes the next run remove the
// schedule.
test.describe.configure({ timeout: 900_000 })

type ScheduleRow = {
  scope_type: string
  schedule_type: string
  schedule_value: string
  timezone: string
  target_type: string
  target_queue: string
  source_module: string
  tenant_id: string | null
  organization_id: string | null
}

async function nightlySchedules(): Promise<ScheduleRow[]> {
  return withClient(async (client) => {
    const result = await client.query<ScheduleRow>(
      `select scope_type, schedule_type, schedule_value, timezone, target_type, target_queue, source_module, tenant_id,
              organization_id
         from scheduled_jobs where target_queue = 'club_core-pilot-refresh'`,
    )
    return result.rows
  })
}

/** The CLI's environment as a staging-less local run: only `OM_INTEGRATION_TEST` (from the runner) marks it. */
function nightly(action: 'schedule' | 'run', env: Record<string, string | undefined>) {
  return clubCoreCli('pilot-refresh-nightly', [action], {
    VEREINO_ENVIRONMENT: undefined,
    RAILWAY_ENVIRONMENT_NAME: undefined,
    VEREINO_PILOT_REFRESH_SLUGS: undefined,
    ...env,
  })
}

test('TEST-PF05 the nightly pilot refresh is scheduled only with the slug list and refreshes the listed club', async ({
  request,
}) => {
  test.setTimeout(900_000)
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const pilot = createPilotClub(`pf05-${suffix}`)
    clubs.push(pilot)
    const profile = writeRefreshProfile(suffix)
    const seeded = seedPilot(pilot.slug, profile.path)
    expect(seeded.exitCode, JSON.stringify(seeded.output) + seeded.stderr.slice(-3000)).toBe(0)
    await moveClubBack(pilot.organizationId, 28)

    const unset = nightly('schedule', {})
    expect(unset.exitCode, unset.stderr.slice(-3000)).toBe(0)
    expect(unset.output).toMatchObject({ status: 'off', removed: false })
    expect(await nightlySchedules()).toEqual([])

    const listed = { VEREINO_PILOT_REFRESH_SLUGS: ` ${pilot.slug.toUpperCase()} ` }
    const scheduled = nightly('schedule', listed)
    expect(scheduled.exitCode, scheduled.stderr.slice(-3000)).toBe(0)
    expect(scheduled.output).toMatchObject({
      status: 'scheduled',
      cron: '0 4 * * *',
      timezone: 'Europe/Warsaw',
      slugs: [pilot.slug],
    })
    expect(nightly('schedule', listed).exitCode).toBe(0)
    expect(await nightlySchedules()).toEqual([
      {
        scope_type: 'system',
        schedule_type: 'cron',
        schedule_value: '0 4 * * *',
        timezone: 'Europe/Warsaw',
        target_type: 'queue',
        target_queue: 'club_core-pilot-refresh',
        source_module: 'club_core',
        tenant_id: null,
        organization_id: null,
      },
    ])

    const production = nightly('run', { ...listed, VEREINO_ENVIRONMENT: 'production' })
    expect(production.exitCode).not.toBe(0)
    expect(production.output).toMatchObject({
      status: 'refused',
      reason: 'environment_refused',
      variable: 'VEREINO_ENVIRONMENT',
      removed: true,
    })
    expect(await nightlySchedules()).toEqual([])
    expect(nightly('schedule', listed).output).toMatchObject({ status: 'scheduled' })

    const before = await seededCounts(pilot.organizationId)
    const first = nightly('run', listed)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    expect(first.output).toMatchObject({ status: 'ran', outcomes: [{ status: 'refreshed', slug: pilot.slug }] })
    const after = await seededCounts(pilot.organizationId)
    expect(after.activities_attendances).toBeGreaterThan(before.activities_attendances)

    const second = nightly('run', listed)
    expect(second.exitCode, second.stderr.slice(-3000)).toBe(0)
    expect(second.output).toMatchObject({ status: 'ran', outcomes: [{ status: 'unchanged', slug: pilot.slug }] })
    expect(await seededCounts(pilot.organizationId)).toEqual(after)

    const emptied = nightly('run', { VEREINO_PILOT_REFRESH_SLUGS: '' })
    expect(emptied.exitCode, emptied.stderr.slice(-3000)).toBe(0)
    expect(emptied.output).toEqual({ status: 'off', removed: true })
    expect(await nightlySchedules()).toEqual([])
    expect(await seededCounts(pilot.organizationId)).toEqual(after)
  } finally {
    nightly('schedule', {})
    await deletePilotClubs(request, superToken, clubs)
  }
})
