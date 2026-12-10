import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { runPilotDaily, type CliClub } from '../_fixtures/pilot-register'
import { lastSignIn, recordsOfYesterday, storedUsage, usageClub, type UsageClub } from '../_fixtures/usage'

// TEST-US01 (operator usage statistics spec REQ-US01, REQ-US02, US-AC-01, US-AC-02, DD-US02, DD-US05; #1396): the
// daily job of a club stores one row per catalogue metric of yesterday, counted by the source modules in the club's
// scope. The club (the isolation seed's base) has an administrator, a coordinator, the coach of Żaki, a treasurer, a
// facility attendant, an adult member with an account and a guardian; a second child has two guardians, the guardian
// (now a guardian of two, counted once) and the coach (counted as coach and as guardian, once in `.any`). Sign-ins:
// administrator 4 days ago, coach 5, treasurer 10, guardian 40, the others now. Yesterday: 4 sessions (2 planned, 1
// done, 1 cancelled), the member's declaration, one club event, the administrator's message and two family messages,
// two charges, a transfer and a reversed transfer. A rerun writes nothing; the table holds no column but the key, the
// day, the metric and the integer.
test.describe.configure({ timeout: 900_000 })

function cliClubOf(usage: UsageClub): CliClub {
  return { ...usage.scope, slug: '', name: '', email: '', adminUserId: usage.club.adminUserId }
}

test('TEST-US01 the daily job stores the counts of yesterday once', async ({ request }) => {
  let usage: UsageClub | null = null
  try {
    usage = await usageClub(request, 'A', true)
    const { refs } = usage.seeded
    const yesterday = await recordsOfYesterday(request, usage)
    await lastSignIn(usage.club.adminUserId, 4)
    await lastSignIn(refs.coachUser, 5)
    await lastSignIn(refs.treasurerUser, 10)
    await lastSignIn(refs.guardianUser, 40)

    const run = runPilotDaily(cliClubOf(usage))
    expect(run.status).toBe('ok')
    expect(run.usage, JSON.stringify(run.usage)).toMatchObject({ done: true, failed: [], problem: null })
    expect(run.usage.days[0]).toBe(yesterday)

    const stored = await storedUsage(usage.pilotId, yesterday)
    expect(stored).toEqual({
      'accounts.any': 7,
      'accounts.club_admin': 1,
      'accounts.coach': 1,
      'accounts.guardian': 2,
      'accounts.participant': 1,
      'signins_7d.any': 5,
      'signins_7d.club_admin': 1,
      'signins_7d.coach': 1,
      'signins_7d.guardian': 1,
      'signins_7d.participant': 1,
      'signins_30d.any': 6,
      'signins_30d.club_admin': 1,
      'signins_30d.coach': 1,
      'signins_30d.guardian': 1,
      'signins_30d.participant': 1,
      staff_days_since_signin: 3,
      'sessions.held': 3,
      'sessions.attendance_recorded': 1,
      'sessions.cancelled': 1,
      'attendance.family_declarations': 1,
      'club_events.created': 1,
      'messages.staff': 1,
      'messages.family': 2,
      'charges.issued': 2,
      'payments.recorded': 1,
    })

    // A rerun of the same day writes nothing.
    const total = async () =>
      withClient(async (client) => {
        const result = await client.query<{ count: string }>(
          'select count(*) as count from pilot_register_usage_days where pilot_id = $1',
          [usage?.pilotId],
        )
        return Number(result.rows[0].count)
      })
    const before = await total()
    const rerun = runPilotDaily(cliClubOf(usage))
    expect(rerun.usage).toMatchObject({ written: 0, problem: null })
    expect(await total()).toBe(before)

    // Nothing but the key, the day, the metric and an integer is stored (no person, name, text or amount).
    const columns = await withClient(async (client) => {
      const result = await client.query<{ column_name: string; data_type: string }>(
        `select column_name, data_type from information_schema.columns
          where table_name = 'pilot_register_usage_days' order by column_name`,
      )
      return result.rows.map((row) => `${row.column_name}:${row.data_type}`)
    })
    expect(columns).toEqual([
      'created_at:timestamp with time zone',
      'day:date',
      'id:uuid',
      'metric:character varying',
      'organization_id:uuid',
      'pilot_id:uuid',
      'tenant_id:uuid',
      'value:integer',
    ])
  } finally {
    if (usage) await usage.club.cleanup()
  }
})
