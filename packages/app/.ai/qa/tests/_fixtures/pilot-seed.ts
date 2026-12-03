// Pilot club seed fixtures (pilot club seed spec *Integration Coverage*, TEST-PL01…TEST-PL07; #968): a club made with
// `club_core create-club`, the example profile of `docs/ops/pilot-club.example.json` with test e-mails of the run, the
// `seed-pilot` command with its exit code and JSON line, and the row counts of every table the seed writes.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { deleteOrganizationIfExists, deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT } from './club'

export type CliRun = { exitCode: number | null; output: Record<string, unknown> | null; stderr: string }

/** `yarn mercato club_core <command> …` with `env` added: the exit code and the last JSON line on stdout. */
export function clubCoreCli(command: string, args: string[], env: Record<string, string | undefined> = {}): CliRun {
  const run = spawnSync('yarn', ['mercato', 'club_core', command, ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, OM_LOG_DESTINATION: 'stderr', ...env },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const line = run.stdout
    .split(/\r?\n/)
    .reverse()
    .find((entry) => entry.trim().startsWith('{'))
  return {
    exitCode: run.status,
    output: line ? (JSON.parse(line) as Record<string, unknown>) : null,
    stderr: run.stderr,
  }
}

export type PilotClub = {
  slug: string
  tenantId: string
  organizationId: string
  adminUserId: string
  adminEmail: string
}

/** A fresh club made by `create-club`, as the operator makes a pilot's club. */
export function createPilotClub(slug: string): PilotClub {
  const adminEmail = `${slug}-admin@example.org`
  const run = clubCoreCli('create-club', [
    '--slug',
    slug,
    '--name',
    `Pilot ${slug}`,
    '--admin-email',
    adminEmail,
    '--admin-first-name',
    'Ada',
    '--admin-last-name',
    'Admin',
  ])
  expect(run.exitCode, JSON.stringify(run.output) + run.stderr.slice(-2000)).toBe(0)
  const output = run.output as Record<string, string>
  return {
    slug,
    tenantId: output.tenantId,
    organizationId: output.organizationId,
    adminUserId: output.adminUserId,
    adminEmail,
  }
}

/** Deletes the clubs' organizations and administrators (the seeded users go with the organization's tenant data). */
export async function deletePilotClubs(request: APIRequestContext, superToken: string, clubs: PilotClub[]) {
  for (const club of clubs) {
    await deleteUserIfExists(request, superToken, club.adminUserId)
    await deleteOrganizationIfExists(request, superToken, club.organizationId)
  }
}

export const EXAMPLE_PROFILE_PATH = path.resolve(APP_ROOT, '../../docs/ops/pilot-club.example.json')

/** The example profile with the run's own test e-mails, written to the test's output folder; returns its path. */
export function writeProfile(
  suffix: string,
  change?: (profile: Record<string, unknown>) => void,
): {
  path: string
  coachEmail: string
  parentEmail: string
} {
  const profile = JSON.parse(fs.readFileSync(EXAMPLE_PROFILE_PATH, 'utf8')) as Record<string, unknown>
  const coachEmail = `pilot-coach-${suffix}@example.org`
  const parentEmail = `pilot-parent-${suffix}@example.org`
  profile.accounts = { coachFirstName: 'Marek', coachEmail, parentEmail }
  change?.(profile)
  const file = test.info().outputPath(`pilot-profile-${suffix}.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(profile))
  return { path: file, coachEmail, parentEmail }
}

/** `seed-pilot` for `slug` with the profile at `profilePath`. */
export function seedPilot(
  slug: string,
  profilePath: string,
  options: { dryRun?: boolean; env?: Record<string, string | undefined> } = {},
): CliRun {
  return clubCoreCli(
    'seed-pilot',
    ['--slug', slug, '--profile', profilePath, ...(options.dryRun ? ['--dry-run'] : [])],
    // The integration runner sets no deployed-host variable and sets `OM_INTEGRATION_TEST`, the local marker the seed
    // needs (#1050); a test passes other values to check the allow-list.
    { VEREINO_ENVIRONMENT: undefined, RAILWAY_ENVIRONMENT_NAME: undefined, ...options.env },
  )
}

/** The tables `seed-pilot` writes (phases 1–3), each keyed by `organization_id`. */
export const SEEDED_TABLES = [
  'club_core_pilot_seed_items',
  'club_core_places',
  'club_core_sections',
  'groups_seasons',
  'groups_groups',
  'groups_external_teams',
  'groups_memberships',
  'people_persons',
  'people_guardianships',
  'people_role_assignments',
  'people_consent_events',
  'users',
  'activities_activities',
  'activities_occurrences',
  'activities_attendances',
  'training_outlines',
  'payments_fees',
  'payments_charge_generations',
  'payments_charges',
  'payments_payments',
  'communication_threads',
  'communication_thread_messages',
  'communication_thread_participants',
  'communication_thread_reads',
] as const

/** Append-only tables: no `deleted_at`, every row counts. */
const APPEND_ONLY_TABLES: readonly string[] = [
  'people_consent_events',
  'communication_thread_messages',
  'communication_thread_participants',
]

/** Live rows per seeded table of one organization. */
export async function seededCounts(organizationId: string): Promise<Record<string, number>> {
  return withClient(async (client) => {
    const counts: Record<string, number> = {}
    for (const table of SEEDED_TABLES) {
      const live = APPEND_ONLY_TABLES.includes(table) ? '' : ' and deleted_at is null'
      const { rows } = await client.query<{ count: string }>(
        `select count(*)::text as count from ${table} where organization_id = $1${live}`,
        [organizationId],
      )
      counts[table] = Number(rows[0]?.count ?? 0)
    }
    return counts
  })
}
