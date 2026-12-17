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
  // The lifts demo (#1686).
  'lifts_offers',
  'lifts_requests',
  'lifts_request_children',
  'lifts_notice_acknowledgements',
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

/** `seed-pilot --refresh` for `--slug <slug>` or `--slugs a,b` (pilot club refresh spec, #1608): every JSON line. */
export function refreshPilot(
  slugs: string[],
  options: { dryRun?: boolean; extra?: string[]; env?: Record<string, string | undefined> } = {},
): { exitCode: number | null; lines: Record<string, unknown>[]; stderr: string } {
  const run = spawnSync(
    'yarn',
    [
      'mercato',
      'club_core',
      'seed-pilot',
      '--refresh',
      ...(slugs.length === 1 ? ['--slug', slugs[0]] : ['--slugs', slugs.join(',')]),
      ...(options.dryRun ? ['--dry-run'] : []),
      ...(options.extra ?? []),
    ],
    {
      cwd: APP_ROOT,
      env: {
        ...process.env,
        OM_LOG_DESTINATION: 'stderr',
        VEREINO_ENVIRONMENT: undefined,
        RAILWAY_ENVIRONMENT_NAME: undefined,
        ...options.env,
      },
      encoding: 'utf8',
      shell: process.platform === 'win32',
      timeout: 300_000,
    },
  )
  const lines = run.stdout
    .split(/\r?\n/)
    .filter((entry) => entry.trim().startsWith('{'))
    .map((entry) => JSON.parse(entry) as Record<string, unknown>)
  return { exitCode: run.status, lines, stderr: run.stderr }
}

/** Today in Europe/Warsaw (the time zone `create-club` gives a club), `YYYY-MM-DD`. */
export function clubToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
}

const PROFILE_WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** The profile weekday of `today` plus `offset` days. */
export function weekdayAfter(today: string, offset: number): string {
  return PROFILE_WEEKDAYS[new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).getUTCDay()]
}

/**
 * The example profile with group 1 training two and four days after today (so never yesterday: the reminder count
 * after a refresh does not depend on the hour) and group 2 one and three days after (pilot club refresh spec TEST-PF01).
 */
export function writeRefreshProfile(suffix: string) {
  const today = clubToday()
  return writeProfile(suffix, (profile) => {
    const groups = profile.groups as Record<string, unknown>[]
    groups[0].weekdays = [weekdayAfter(today, 2), weekdayAfter(today, 4)]
    groups[1].weekdays = [weekdayAfter(today, 1), weekdayAfter(today, 3)]
  })
}

/** How far `moveClubBack` parks the session dates between its two steps (about 100 years). */
const PARK_DAYS = 36_500

/**
 * "Four weeks later" (pilot club refresh spec TEST-PF01): moves every dated row of the club's calendar back `days`
 * days — session dates, and their instants in the club's local time (DST-safe), the series' first, last and generated
 * days, the declaration instants, the threads and their messages, the ledger anchor — as if the seed had run `days`
 * days ago.
 */
export async function moveClubBack(organizationId: string, days: number, timeZone = 'Europe/Warsaw'): Promise<void> {
  await withClient(async (client) => {
    const shift = `interval '${String(days)} days'`
    // `activities_occurrences_slot_unique` (activity, date) is not deferrable, so Postgres checks it row by row: one
    // update moving every session `days` back collides when a weekly session lands on the date of a later one of the
    // same activity that has not moved yet. Park the dates far in the past first (no live date is there), then bring
    // them forward to their target; neither step can meet a date of the other set.
    const park = `interval '${String(PARK_DAYS)} days'`
    await client.query(
      `update activities_occurrences
          set occurrence_date = occurrence_date - ${shift} - ${park},
              start_at = ((start_at at time zone $2) - ${shift}) at time zone $2,
              end_at = ((end_at at time zone $2) - ${shift}) at time zone $2
        where organization_id = $1`,
      [organizationId, timeZone],
    )
    await client.query(
      `update activities_occurrences
          set occurrence_date = occurrence_date + ${park}
        where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update activities_activities
          set starts_on = starts_on - ${shift},
              ends_on = ends_on - ${shift},
              generated_until = generated_until - ${shift}
        where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update activities_attendances
          set declared_at = declared_at - ${shift},
              guardian_decided_at = guardian_decided_at - ${shift},
              pending_until = pending_until - ${shift}
        where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update lifts_offers set session_end_at = session_end_at - ${shift} where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update lifts_requests set session_end_at = session_end_at - ${shift} where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update communication_threads
          set created_at = created_at - ${shift}, updated_at = updated_at - ${shift},
              last_message_at = last_message_at - ${shift}
        where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update communication_thread_messages set created_at = created_at - ${shift} where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update communication_thread_reads set last_read_at = last_read_at - ${shift} where organization_id = $1`,
      [organizationId],
    )
    await client.query(
      `update club_core_pilot_seed_items
          set value = to_char(value::date - ${shift}, 'YYYY-MM-DD')
        where organization_id = $1 and item_key = 'anchor'`,
      [organizationId],
    )
  })
}

/** `YYYY-MM` of the month `offset` months after `period`. */
export function shiftMonth(period: string, offset: number): string {
  const index = Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1 + offset
  return `${String(Math.floor(index / 12))}-${String((index % 12) + 1).padStart(2, '0')}`
}

/**
 * "A month later" for the fees (pilot club refresh spec TEST-PF04): the seed's two months move one month back — the
 * previous month (paid except three) becomes the one before it, the current month (open) becomes the previous one —
 * with the generations, the charges' periods and due dates, the payments' days and their `KP` receipt numbers, and the
 * fees' first day; the current month is left without a generation.
 */
export async function moveFeesBackOneMonth(organizationId: string, currentPeriod: string): Promise<void> {
  await withClient(async (client) => {
    // Oldest month first, so a moved charge never meets one of the same fee, person and period still to move.
    for (const period of [shiftMonth(currentPeriod, -1), currentPeriod]) {
      const target = shiftMonth(period, -1)
      await client.query(
        `update payments_charge_generations set period = $3 where organization_id = $1 and period = $2`,
        [organizationId, period, target],
      )
      await client.query(
        `update payments_payments p
            set paid_on = p.paid_on - interval '1 month',
                receipt_number = case when p.receipt_number is null then null
                  else 'KP/' || to_char(p.paid_on - interval '1 month', 'YYYY/MM') || '/' || split_part(p.receipt_number, '/', 4)
                end
           from payments_charges c
          where c.id = p.charge_id and c.organization_id = $1 and c.period_label = $2`,
        [organizationId, period],
      )
      await client.query(
        `update payments_charges set period_label = $3, due_date = due_date - interval '1 month'
          where organization_id = $1 and period_label = $2`,
        [organizationId, period, target],
      )
    }
    await client.query(
      `update payments_fees set valid_from = valid_from - interval '1 month' where organization_id = $1`,
      [organizationId],
    )
  })
}

export type CalendarRow = {
  id: string
  group_id: string
  occurrence_date: string
  end_at: Date
  status: string
  type: string
  recurrence_rule: string | null
}

/** Every live session of the club with its activity's type and rule, oldest first. */
export async function clubSessions(organizationId: string): Promise<CalendarRow[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<CalendarRow>(
      `select o.id, o.group_id, to_char(o.occurrence_date, 'YYYY-MM-DD') as occurrence_date, o.end_at, o.status,
              a.type, a.recurrence_rule
         from activities_occurrences o join activities_activities a on a.id = o.activity_id
        where o.organization_id = $1 and o.deleted_at is null
        order by o.start_at, o.id`,
      [organizationId],
    )
    return rows
  })
}

/** The live attendance rows of a session (id, person, declaration, mark). */
export async function attendanceRows(occurrenceId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string
      person_id: string
      declared: string
      actual: string | null
      source: string
      updated_at: Date
    }>(
      `select id, person_id, declared, actual, source, updated_at from activities_attendances
        where occurrence_id = $1 and deleted_at is null order by person_id`,
      [occurrenceId],
    )
    return rows
  })
}
