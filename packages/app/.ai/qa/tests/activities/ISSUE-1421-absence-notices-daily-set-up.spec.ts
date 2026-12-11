import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createClub, mercato } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'

// Issue #1421 (PR #1431, manual QA 2026-12-11): the daily `activities:absence-notices-daily` job never ran, because no
// club got its job-state row or its per-club schedule. A club created before the job existed — here a club created
// through the API, which runs no `seedDefaults` — gets both from `activities set-up-club` (the same setup a new club's
// `seedDefaults` runs): one `foundation_club_jobs` row (due 08:00–08:20, the club's spread) and one schedule at 08:00
// club time, so `foundation club-jobs status` counts the club; a second run registers nothing twice, another club is
// untouched, and a time zone change moves the schedule into the new zone.
test.describe.configure({ timeout: 300_000 })

const JOB = 'activities:absence-notices-daily'

async function schedulesOf(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ schedule_value: string; timezone: string | null; is_enabled: boolean }>(
      `select schedule_value, timezone, is_enabled from scheduled_jobs
        where organization_id = $1 and name = $2 and deleted_at is null`,
      [organizationId, JOB],
    )
    return rows
  })
}

async function jobRowsOf(organizationId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{ next_due_at: Date | null }>(
      'select next_due_at from foundation_club_jobs where organization_id = $1 and job_key = $2',
      [organizationId, JOB],
    )
    return rows
  })
}

/** The hour and minute of an instant in a time zone, e.g. "08:00". */
function localTime(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at)
}

test('ISSUE-1421 every club gets the absence notices daily job from its activities setup', async ({ request }) => {
  const club = await createClub(request, 'issue-1421-daily')
  const other = await createClub(request, 'issue-1421-other')
  try {
    const orgId = club.tenant.organizationId
    const scope = ['--tenant', club.tenant.tenantId, '--org', orgId]
    // A club set up without the job: neither job state nor schedule.
    expect(await schedulesOf(orgId)).toEqual([])
    expect(await jobRowsOf(orgId)).toEqual([])
    const otherBefore = await schedulesOf(other.tenant.organizationId)

    for (let run = 0; run < 2; run += 1) {
      expect(mercato(['activities', 'set-up-club', ...scope])).toMatchObject({
        schedules: { absenceNoticesDaily: true },
      })
    }
    expect(await schedulesOf(orgId)).toEqual([
      { schedule_value: '0 8 * * *', timezone: 'Europe/Warsaw', is_enabled: true },
    ])
    const rows = await jobRowsOf(orgId)
    expect(rows).toHaveLength(1)
    expect(rows[0].next_due_at).not.toBeNull()
    // 08:00 club time plus the club's stable spread of 0–20 minutes (`DAILY_SPREAD_MS`, DD-M05).
    expect(localTime(new Date(rows[0].next_due_at as Date), 'Europe/Warsaw')).toMatch(/^08:([01]\d|20)$/)
    expect(await schedulesOf(other.tenant.organizationId)).toEqual(otherBefore)

    const status = mercato(['foundation', 'club-jobs', 'status', '--job', JOB]) as {
      jobs: Array<{ job: string; perClubSchedules: number; clubs: number }>
    }
    const job = status.jobs.find((row) => row.job === JOB)
    expect(job?.perClubSchedules).toBeGreaterThanOrEqual(1)
    expect(job?.clubs).toBeGreaterThanOrEqual(1)

    // A time zone change re-registers the schedule in the new zone.
    const moved = await updateClubSettings(request, club.adminToken, { timezone: 'Europe/Lisbon' })
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)
    await expect
      .poll(async () => (await schedulesOf(orgId)).map((row) => [row.schedule_value, row.timezone]), {
        timeout: 60_000,
      })
      .toEqual([['0 8 * * *', 'Europe/Lisbon']])
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
