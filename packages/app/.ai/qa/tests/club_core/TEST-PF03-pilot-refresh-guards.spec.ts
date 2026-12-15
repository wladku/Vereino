import { expect, test } from '@playwright/test'
import { getAuthToken } from '../_fixtures/auth'
import { uniqueSuffix } from '../_fixtures/club'
import {
  createPilotClub,
  deletePilotClubs,
  moveClubBack,
  refreshPilot,
  seedPilot,
  seededCounts,
  writeRefreshProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PF03 (pilot club refresh spec phase 1, PF-REQ-01, PF-REQ-11, PF-AC-01; #1608): the guards of a refresh. Outside
// the staging allow-list it refuses before reading anything; `--profile` with `--refresh` and a missing slug are
// invalid; with `--slugs` an unknown club and a club without groups are refused each on its own line while the pilot
// club in between is still refreshed, and the run exits 1; the other clubs' rows are untouched.
test.describe.configure({ timeout: 900_000 })

test('TEST-PF03 seed-pilot --refresh guards and per-club outcomes', async ({ request }) => {
  test.setTimeout(900_000)
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const pilot = createPilotClub(`pf03a-${suffix}`)
    clubs.push(pilot)
    const empty = createPilotClub(`pf03b-${suffix}`)
    clubs.push(empty)
    const profile = writeRefreshProfile(suffix)
    const seeded = seedPilot(pilot.slug, profile.path)
    expect(seeded.exitCode, JSON.stringify(seeded.output) + seeded.stderr.slice(-3000)).toBe(0)
    await moveClubBack(pilot.organizationId, 28)
    const pilotBefore = await seededCounts(pilot.organizationId)
    const emptyBefore = await seededCounts(empty.organizationId)

    const production = refreshPilot([pilot.slug], { env: { VEREINO_ENVIRONMENT: 'production' } })
    expect(production.exitCode).not.toBe(0)
    expect(production.lines).toEqual([expect.objectContaining({ status: 'refused', reason: 'environment_refused' })])

    const withProfile = refreshPilot([pilot.slug], { extra: ['--profile', profile.path] })
    expect(withProfile.exitCode).not.toBe(0)
    expect(withProfile.lines[0]).toMatchObject({
      status: 'invalid',
      problems: [{ option: 'profile', problem: 'not_with_refresh' }],
    })
    expect(await seededCounts(pilot.organizationId)).toEqual(pilotBefore)

    const unknown = `pf03-unknown-${suffix}`
    const run = refreshPilot([unknown, pilot.slug, empty.slug])
    expect(run.exitCode).not.toBe(0)
    expect(run.lines.map((line) => [line.slug, line.status, line.reason ?? null])).toEqual([
      [unknown, 'refused', 'club_not_found'],
      [pilot.slug, 'refreshed', null],
      [empty.slug, 'refused', 'no_groups'],
    ])
    expect(await seededCounts(empty.organizationId)).toEqual(emptyBefore)
    expect((await seededCounts(pilot.organizationId)).activities_attendances).toBeGreaterThan(
      pilotBefore.activities_attendances,
    )
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
