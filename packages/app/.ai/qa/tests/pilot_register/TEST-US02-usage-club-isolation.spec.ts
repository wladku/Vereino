import { expect, test } from '@playwright/test'
import { runPilotDaily, type CliClub } from '../_fixtures/pilot-register'
import { recordsOfYesterday, storedUsage, usageClub, type UsageClub } from '../_fixtures/usage'

// TEST-US02 (operator usage statistics spec REQ-US01, REQ-US11, US-AC-11, D-034; #1396): two clubs with different
// records. Club A has yesterday's sessions, messages, charges and payments; club B has only its people. Each club's
// daily job stores only that club's counts: B's event metrics are 0 whatever A holds, and B's run changes none of A's
// rows. A module switched off (its contributor absent) leaves its metrics absent: the step asks only the registered
// contributors (`usageContributors`, `hasRegistration`), which the unit-tested plan (`usageRunDays`) and this run's
// complete row set rely on; the runner cannot switch a module off at run time.
test.describe.configure({ timeout: 900_000 })

function cliClubOf(usage: UsageClub): CliClub {
  return { ...usage.scope, slug: '', name: '', email: '', adminUserId: usage.club.adminUserId }
}

test('TEST-US02 each club job counts only its own club', async ({ request }) => {
  const clubs: UsageClub[] = []
  try {
    const a = await usageClub(request, 'A', true)
    clubs.push(a)
    const b = await usageClub(request, 'B', false)
    clubs.push(b)
    const yesterday = await recordsOfYesterday(request, a)

    expect(runPilotDaily(cliClubOf(a)).usage).toMatchObject({ done: true, problem: null })
    const aRows = await storedUsage(a.pilotId, yesterday)
    expect(runPilotDaily(cliClubOf(b)).usage).toMatchObject({ done: true, problem: null })
    const bRows = await storedUsage(b.pilotId, yesterday)

    expect(aRows).toMatchObject({
      'sessions.held': 3,
      'messages.staff': 1,
      'messages.family': 2,
      'charges.issued': 2,
      'payments.recorded': 1,
    })
    expect(bRows).toMatchObject({
      'sessions.held': 0,
      'sessions.attendance_recorded': 0,
      'sessions.cancelled': 0,
      'attendance.family_declarations': 0,
      'club_events.created': 0,
      'messages.staff': 0,
      'messages.family': 0,
      'charges.issued': 0,
      'payments.recorded': 0,
    })
    // Both clubs have their own people: 7 accounts each, never the other club's.
    expect(aRows['accounts.any']).toBe(7)
    expect(bRows['accounts.any']).toBe(7)
    expect(Object.keys(bRows).sort()).toEqual(Object.keys(aRows).sort())
    // B's run changed none of A's rows.
    expect(await storedUsage(a.pilotId, yesterday)).toEqual(aRows)
  } finally {
    for (const usage of clubs.reverse()) await usage.club.cleanup()
  }
})
