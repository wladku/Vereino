import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { uniqueSuffix } from '../_fixtures/club'
import {
  clubCoreCli,
  createPilotClub,
  deletePilotClubs,
  seedPilot,
  seededCounts,
  writeProfile,
  type PilotClub,
} from '../_fixtures/pilot-seed'

// TEST-PL02 (pilot club seed spec phase 1, PL-REQ-01, PL-REQ-02, PL-AC-01, PL-AC-02, PL-AC-04; #968): every guard of
// `club_core seed-pilot` refuses before anything is written, exit 1 — an environment outside the allow-list (also
// before the profile is read), an invalid profile with every problem listed, an unknown slug, a deleted club, a live
// lease of another run and a club that is not fresh. No seeded table of either club gains a row.
test.describe.configure({ timeout: 900_000 })

test('TEST-PL02 seed-pilot refuses outside staging, on a bad profile, a wrong slug, a deleted, busy or used club', async ({
  request,
}) => {
  const superToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  const clubs: PilotClub[] = []
  try {
    const club = createPilotClub(`pl02-a-${suffix}`)
    clubs.push(club)
    const other = createPilotClub(`pl02-b-${suffix}`)
    clubs.push(other)
    const profile = writeProfile(suffix)
    const before = { a: await seededCounts(club.organizationId), b: await seededCounts(other.organizationId) }

    // Environment allow-list: production and an unknown Railway environment are refused, even with no profile file.
    const production = seedPilot(club.slug, '/nonexistent/profile.json', { env: { VEREINO_ENVIRONMENT: 'production' } })
    expect(production.exitCode).toBe(1)
    expect(production.output).toEqual({
      status: 'refused',
      reason: 'environment_refused',
      variable: 'VEREINO_ENVIRONMENT',
      value: 'production',
    })
    const preview = seedPilot(club.slug, profile.path, { env: { RAILWAY_ENVIRONMENT_NAME: 'preview' } })
    expect(preview.exitCode).toBe(1)
    expect(preview.output).toMatchObject({ reason: 'environment_refused', variable: 'RAILWAY_ENVIRONMENT_NAME' })
    // A shell without any marker (no deployed-host variable, no `OM_INTEGRATION_TEST`) is refused too (#1050).
    const unmarked = seedPilot(club.slug, profile.path, { env: { OM_INTEGRATION_TEST: undefined } })
    expect(unmarked.exitCode).toBe(1)
    expect(unmarked.output).toEqual({
      status: 'refused',
      reason: 'environment_refused',
      variable: 'OM_INTEGRATION_TEST',
      value: '',
    })

    // Options and profile: every problem in one answer.
    const missing = clubCoreCli('seed-pilot', [], {
      VEREINO_ENVIRONMENT: undefined,
      RAILWAY_ENVIRONMENT_NAME: undefined,
    })
    expect(missing.exitCode).toBe(1)
    expect(missing.output).toEqual({
      status: 'invalid',
      problems: [
        { option: 'slug', problem: 'required' },
        { option: 'profile', problem: 'required' },
      ],
    })
    const bad = writeProfile(`${suffix}-bad`, (raw) => {
      raw.opponentName = ''
      raw.unknown = true
    })
    const invalid = seedPilot(club.slug, bad.path)
    expect(invalid.exitCode).toBe(1)
    expect(invalid.output?.status).toBe('invalid')
    expect((invalid.output?.problems as { path: string }[]).map((problem) => problem.path)).toEqual(
      expect.arrayContaining(['', 'opponentName']),
    )

    // An unknown slug.
    const unknown = seedPilot(`pl02-none-${suffix}`, profile.path)
    expect(unknown.exitCode).toBe(1)
    expect(unknown.output).toEqual({ status: 'refused', reason: 'club_not_found', slug: `pl02-none-${suffix}` })

    // A live lease of another run.
    await withClient((client) =>
      client.query(
        `insert into club_core_pilot_seed_items (tenant_id, organization_id, item_key, module, entity, value, created_at, updated_at)
         values ($1, $2, 'lease', 'club_core', 'PilotSeedItem', $3, now(), now())`,
        [club.tenantId, club.organizationId, new Date(Date.now() + 10 * 60_000).toISOString()],
      ),
    )
    const busy = seedPilot(club.slug, profile.path)
    expect(busy.exitCode).toBe(1)
    expect(busy.output).toEqual({ status: 'refused', reason: 'seed_running', slug: club.slug })
    await withClient((client) =>
      client.query(`delete from club_core_pilot_seed_items where organization_id = $1`, [club.organizationId]),
    )

    // A club that already has a section is not fresh.
    await withClient((client) =>
      client.query(
        `insert into club_core_sections (id, tenant_id, organization_id, name, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, 'Istniejąca sekcja', now(), now())`,
        [club.tenantId, club.organizationId],
      ),
    )
    const used = seedPilot(club.slug, profile.path)
    expect(used.exitCode).toBe(1)
    expect(used.output).toEqual({
      status: 'refused',
      reason: 'club_not_fresh',
      slug: club.slug,
      tables: ['club_core_sections'],
    })
    await withClient((client) =>
      client.query(`delete from club_core_sections where organization_id = $1`, [club.organizationId]),
    )

    // A deleted club (its tombstone keeps the slug).
    await withClient((client) =>
      client.query(`update club_core_club_settings set deleted_at = now() where organization_id = $1`, [
        other.organizationId,
      ]),
    )
    const deleted = seedPilot(other.slug, profile.path)
    expect(deleted.exitCode).toBe(1)
    expect(deleted.output).toEqual({ status: 'refused', reason: 'club_deleted', slug: other.slug })

    // Nothing was written into either club (the lease row and the section were removed above).
    expect(await seededCounts(club.organizationId)).toEqual(before.a)
    expect(await seededCounts(other.organizationId)).toEqual(before.b)
  } finally {
    await deletePilotClubs(request, superToken, clubs)
  }
})
