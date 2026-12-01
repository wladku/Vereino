import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { uniqueSuffix } from '../_fixtures/club'
import {
  createPilotClub,
  deletePilotClubs,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL07 (pilot club seed spec phase 1, PL-REQ-03, PL-AC-03, *Crash-safe idempotency*; #968): persons, guardianships
// and test accounts are written by commands that commit on their own, so a run can stop between a record and its
// ledger row. Simulated by deleting the ledger rows of two persons, a guardianship and the test coach's account after a
// run: the next run adopts the existing records by their natural keys (the person's external id, the guardian and ward
// pair, the user with the test e-mail) — no duplicate person, no `email_taken` — and restores the ledger.
test.describe.configure({ timeout: 900_000 })

const LOST_KEYS = ['child:1:2', 'guardian:1:2', 'guardianship:1:2', 'account:test_coach']

test('TEST-PL07 a run that lost ledger rows adopts the records instead of creating them again', async ({ request }) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pl07-${suffix}`)
    clubs.push(club)
    const profile = writeProfile(suffix)
    const first = seedPilot(club.slug, profile.path)
    expect(first.exitCode, JSON.stringify(first.output) + first.stderr.slice(-3000)).toBe(0)
    expect(first.output?.status).toBe('seeded')
    const seeded = await seededCounts(club.organizationId)

    const lost = await withClient(async (client) => {
      const { rowCount } = await client.query(
        `delete from club_core_pilot_seed_items where organization_id = $1 and item_key = any($2)`,
        [club.organizationId, LOST_KEYS],
      )
      return rowCount
    })
    expect(lost).toBe(LOST_KEYS.length)

    const again = seedPilot(club.slug, profile.path)
    expect(again.exitCode, JSON.stringify(again.output) + again.stderr.slice(-3000)).toBe(0)
    expect(again.output?.status).toBe('unchanged')
    const counts = again.output?.counts as Record<string, { created: number; existing: number }>
    expect(counts.Person).toEqual({ created: 0, existing: 37 })
    expect(counts.Guardianship).toEqual({ created: 0, existing: 18 })
    expect(counts.User).toEqual({ created: 0, existing: 2 })
    // Every table, the ledger included, is back where the first run left it.
    expect(await seededCounts(club.organizationId)).toEqual(seeded)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
