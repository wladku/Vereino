import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { capturedCount, getAuthToken } from '../_fixtures/auth'
import { addDays } from '../_fixtures/activities'
import { uniqueSuffix } from '../_fixtures/club'
import {
  clubSessions,
  clubToday,
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  refreshPilot,
  seedPilot,
  seededCounts,
  writeRefreshProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PF02 (pilot club refresh spec phase 1, PF-REQ-04, PF-AC-04; #1608): a pilot club of the older scripts, which
// left no seed ledger, is refreshed too: a seeded club whose ledger rows are deleted and whose calendar is moved back
// four weeks. The refresh finds its groups, test coach and opponent in the club itself; the gap is closed except one
// session of group 1 (the seed's past declarations, no longer in a ledger, are declarations, not a check-off, so their
// sessions close too); the next sessions and the matches lie ahead; a second refresh writes nothing.
test.describe.configure({ timeout: 900_000 })

test('TEST-PF02 seed-pilot --refresh refreshes a pilot club without a seed ledger', async ({ request }) => {
  test.setTimeout(900_000)
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pf02-${suffix}`)
    clubs.push(club)
    const profile = writeRefreshProfile(suffix)
    const seeded = seedPilot(club.slug, profile.path)
    expect(seeded.exitCode, JSON.stringify(seeded.output) + seeded.stderr.slice(-3000)).toBe(0)
    const [groupOneId, groupTwoId] = (seeded.output?.groups as { id: string }[]).map((group) => group.id)
    await moveClubBack(club.organizationId, 28)
    await withClient((client) =>
      client.query(`delete from club_core_pilot_seed_items where organization_id = $1`, [club.organizationId]),
    )
    const today = clubToday()

    const first = refreshPilot([club.slug])
    expect(first.exitCode, JSON.stringify(first.lines) + first.stderr.slice(-3000)).toBe(0)
    const refreshed = first.lines[0] as {
      status: string
      groups: { id: string }[]
      openSession: { occurrenceId: string } | null
      nextSessions: unknown[]
    }
    expect(refreshed.status).toBe('refreshed')
    expect(refreshed.groups.map((group) => group.id)).toEqual([groupOneId, groupTwoId])
    expect(refreshed.nextSessions).toHaveLength(2)

    const after = await clubSessions(club.organizationId)
    const cutoff = Date.now() - 24 * 3_600_000
    const reminders = after.filter((row) => row.status === 'planned' && row.end_at.getTime() <= cutoff)
    expect(reminders.map((row) => row.id)).toEqual([refreshed.openSession?.occurrenceId])
    for (const groupId of [groupOneId, groupTwoId]) {
      expect(
        after.some(
          (row) =>
            row.group_id === groupId &&
            row.type === 'match' &&
            row.status === 'planned' &&
            row.occurrence_date >= today &&
            row.occurrence_date <= addDays(today, 21),
        ),
      ).toBe(true)
    }
    expect(capturedCount(profile.coachEmail)).toBe(0)

    const counts = await seededCounts(club.organizationId)
    const second = refreshPilot([club.slug])
    expect(second.exitCode, JSON.stringify(second.lines) + second.stderr.slice(-2000)).toBe(0)
    expect(second.lines[0]).toMatchObject({ status: 'unchanged' })
    expect(await seededCounts(club.organizationId)).toEqual(counts)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
