// Operator commands of `club_core` (`yarn mercato club_core <command>`).
import { readFile, stat } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { ClubCorePlacesService } from './services/places'
import { CLUB_CORE_PLACES_SERVICE } from './di'
import { parseCreateClubOptions } from './lib/club-onboarding'
import { createClub, CreateClubIncompleteError } from './services/club-onboarding'
import { runOffboardingCli, OFFBOARDING_COMMANDS } from './services/offboarding-cli'
import { runAccessStateCli } from './services/access-state-cli'
import { pilotSeedEnvironment } from './lib/pilot-seed/environment'
import { parsePilotProfile, PILOT_PROFILE_MAX_BYTES } from './lib/pilot-seed/profile'
import { refreshSlugs } from './lib/pilot-seed/refresh'
import { runPilotRefresh } from './services/pilot-refresh'
import { runNightlyPilotRefresh, syncPilotRefreshSchedule } from './services/pilot-refresh-nightly'
import { runPilotSeed } from './services/pilot-seed'
import { liveClubOrigins } from './services/store-app'

function readOptions(argv: string[], names: readonly string[]): Record<string, string | undefined> {
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const { values } = parseArgs({ args: argv, options, strict: false, allowPositionals: true })
  return Object.fromEntries(names.map((name) => [name, typeof values[name] === 'string' ? values[name] : undefined]))
}

/**
 * `club_core check-bookable-place --tenant <id> --org <id> --place <id>`: runs the leaf rule the session and booking
 * commands apply (`clubCorePlaces.assertBookableLeaf`) and prints `{ bookable, status?, code? }` — for operators
 * checking a place tree before sessions are planned, and for the integration tests until a consumer exists.
 */
const checkBookablePlace: ModuleCli = {
  command: 'check-bookable-place',
  async run(argv) {
    const { tenant, org, place } = readOptions(argv, ['tenant', 'org', 'place'])
    if (!tenant || !org || !place) {
      process.stderr.write(
        'Usage: mercato club_core check-bookable-place --tenant <tenantId> --org <organizationId> --place <placeId>\n',
      )
      throw new Error('[internal] club_core check-bookable-place: invalid options')
    }
    const container = await createRequestContainer()
    const places = container.resolve<ClubCorePlacesService>(CLUB_CORE_PLACES_SERVICE)
    try {
      await places.assertBookableLeaf({ tenantId: tenant, organizationId: org }, place)
      process.stdout.write(`${JSON.stringify({ bookable: true })}\n`)
    } catch (error: unknown) {
      if (!isCrudHttpError(error)) throw error
      const code = typeof error.body.code === 'string' ? error.body.code : null
      process.stdout.write(`${JSON.stringify({ bookable: false, status: error.status, code })}\n`)
    }
  },
}

const CREATE_CLUB_USAGE =
  'Usage: mercato club_core create-club --slug <slug> --name <club name> --admin-email <email> ' +
  '--admin-first-name <name> --admin-last-name <name> [--timezone Europe/Warsaw] [--locale pl] [--dry-run] ' +
  '[--tenant <tenantId> --org <organizationId>]\n'

/**
 * `club_core create-club` (many clubs spec phase 2, REQ-M05; #630): creates a club on the shared instance — its tenant
 * and organization, address, settings, roles, dictionaries, schedules and first administrator — and e-mails the
 * administrator an invitation (never a password on the command line). Prints one JSON line: `status` `created` with the
 * ids, roles, schedules and address; `exists` (exit 0, nothing changed) when a club holds the slug; `dry-run` with the
 * problems a real run would meet; `refused` or `invalid` (exit 1) before anything is written. A failure after the
 * tenant exists prints `incomplete` with the ids and the failed step (exit 1); the same command with `--tenant` and
 * `--org` then runs the remaining idempotent steps for that organization and prints `completed` (`docs/ops/clubs.md`).
 */
const createClubCommand: ModuleCli = {
  command: 'create-club',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: {
        slug: { type: 'string' },
        name: { type: 'string' },
        'admin-email': { type: 'string' },
        'admin-first-name': { type: 'string' },
        'admin-last-name': { type: 'string' },
        timezone: { type: 'string' },
        locale: { type: 'string' },
        'dry-run': { type: 'boolean' },
        tenant: { type: 'string' },
        org: { type: 'string' },
      },
      strict: false,
      allowPositionals: true,
    })
    const parsed = parseCreateClubOptions(
      Object.fromEntries(
        Object.entries(values).filter(([, value]) => typeof value === 'string' || typeof value === 'boolean'),
      ),
    )
    if (!parsed.ok) {
      process.stderr.write(CREATE_CLUB_USAGE)
      process.stdout.write(`${JSON.stringify({ status: 'invalid', problems: parsed.problems })}\n`)
      throw new Error('[internal] create-club: invalid options, nothing was written')
    }
    const container = await createRequestContainer()
    let outcome: Awaited<ReturnType<typeof createClub>>
    try {
      outcome = await createClub(container, parsed.options, process.env)
    } catch (error: unknown) {
      if (!(error instanceof CreateClubIncompleteError)) throw error
      process.stdout.write(`${JSON.stringify({ status: 'incomplete', step: error.step, ...error.scope })}\n`)
      throw new Error(`[internal] create-club: ${error.message}: ${String(error.failure)}`)
    }
    process.stdout.write(`${JSON.stringify(outcome)}\n`)
    // A thrown error makes the platform CLI print `Failed` and exit 1 (it passes on `process.exitCode` since 0.10, #927).
    if (outcome.status === 'refused') {
      throw new Error(`[internal] create-club refused, nothing was written: ${outcome.reason}`)
    }
    if (outcome.status === 'incomplete') {
      throw new Error(`[internal] create-club: the club stopped halfway; finish it with --tenant and --org`)
    }
  },
}

const SEED_PILOT_USAGE =
  'Usage: mercato club_core seed-pilot --slug <slug> --profile <profile.json> [--dry-run]\n' +
  '       mercato club_core seed-pilot --refresh (--slug <slug> | --slugs <slug>,<slug>,…) [--dry-run]\n'

/** Prints the JSON line and fails the command (the platform CLI exits 1 only on a thrown error). */
function failWith(output: Record<string, unknown> & { status: string }): never {
  process.stdout.write(`${JSON.stringify(output)}\n`)
  const reason = typeof output.reason === 'string' ? output.reason : output.status
  throw new Error(`[internal] seed-pilot: ${reason}`)
}

/** The profile file's text; `unreadable` or `too_large` (checked before reading) otherwise. */
async function readProfile(path: string): Promise<{ text: string } | { problem: 'unreadable' | 'too_large' }> {
  try {
    if ((await stat(path)).size > PILOT_PROFILE_MAX_BYTES) return { problem: 'too_large' }
    return { text: await readFile(path, 'utf8') }
  } catch {
    return { problem: 'unreadable' }
  }
}

/**
 * `seed-pilot --refresh (--slug <slug> | --slugs a,b) [--dry-run]` (pilot club refresh spec, #1608): rolls each club's
 * living history forward to today, one club after the other, one JSON line each (`refreshed`, `unchanged`, `dry-run`,
 * `refused`, `incomplete`); a club that fails does not stop the next one, and the command exits 1 when any failed.
 */
async function refreshPilots(values: Record<string, unknown>): Promise<void> {
  const parsed = refreshSlugs(values)
  if (!parsed.ok) {
    process.stderr.write(SEED_PILOT_USAGE)
    return failWith({ status: 'invalid', problems: parsed.problems })
  }
  const container = await createRequestContainer()
  const failed: string[] = []
  for (const slug of parsed.slugs) {
    const outcome = await runPilotRefresh(container, { slug, dryRun: values['dry-run'] === true })
    process.stdout.write(`${JSON.stringify(outcome)}\n`)
    if (outcome.status === 'refused' || outcome.status === 'incomplete') failed.push(slug)
  }
  if (failed.length > 0) throw new Error(`[internal] seed-pilot --refresh: not refreshed: ${failed.join(', ')}`)
}

/**
 * `club_core seed-pilot --slug <slug> --profile <path> [--dry-run]` (pilot club seed spec, #968): seeds a club that
 * `create-club` made with a fictional section, groups, children, guardians, coaches and two invited test accounts (no
 * e-mail is sent). Runs only on staging or with `OM_INTEGRATION_TEST` on (a developer machine, the integration runner;
 * #1050); refuses before reading the profile anywhere else, a shell without any marker included. Prints one JSON line: `seeded`, `unchanged` (a re-run, nothing written) or `dry-run` (the plan's
 * counts) exit 0; `invalid`, `refused` and `incomplete` (a step failed; a re-run continues) exit 1 (`docs/ops/clubs.md`).
 */
const seedPilotCommand: ModuleCli = {
  command: 'seed-pilot',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: {
        slug: { type: 'string' },
        slugs: { type: 'string' },
        profile: { type: 'string' },
        refresh: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
      },
      strict: false,
      allowPositionals: true,
    })
    const environment = pilotSeedEnvironment(process.env)
    if (!environment.allowed) {
      return failWith({
        status: 'refused',
        reason: 'environment_refused',
        variable: environment.variable,
        value: environment.value,
      })
    }
    if (values.refresh === true) return refreshPilots(values)
    const slug = typeof values.slug === 'string' ? values.slug.trim().toLowerCase() : ''
    const profilePath = typeof values.profile === 'string' ? values.profile : ''
    const problems = [
      ...(slug ? [] : [{ option: 'slug', problem: 'required' }]),
      ...(profilePath ? [] : [{ option: 'profile', problem: 'required' }]),
    ]
    if (problems.length > 0) {
      process.stderr.write(SEED_PILOT_USAGE)
      return failWith({ status: 'invalid', problems })
    }
    const source = await readProfile(profilePath)
    if ('problem' in source)
      return failWith({ status: 'invalid', problems: [{ option: 'profile', problem: source.problem }] })
    const parsed = parsePilotProfile(source.text)
    if (!parsed.ok) return failWith({ status: 'invalid', problems: parsed.problems })
    const container = await createRequestContainer()
    const outcome = await runPilotSeed(container, { slug, profile: parsed.profile, dryRun: values['dry-run'] === true })
    if (outcome.status === 'refused' || outcome.status === 'incomplete') return failWith(outcome)
    process.stdout.write(`${JSON.stringify(outcome)}\n`)
  },
}

/**
 * `club_core list-origins [--json]` (Google Play spec DD-GP04, REQ-GP03; #1191): the origins of every live club on the
 * configured club domain, one per line (or one JSON line `{ origins }` with `--json`), for the operator to refresh the store app's
 * trusted origin list before a release. Shell only; prints origins only, never a tenant id. Prints nothing while no
 * club domain is configured.
 */
const listOriginsCommand: ModuleCli = {
  command: 'list-origins',
  async run(argv) {
    const { values } = parseArgs({ args: argv, options: { json: { type: 'boolean' } }, strict: false })
    const origins = await liveClubOrigins(await createRequestContainer(), process.env)
    if (values.json === true) process.stdout.write(`${JSON.stringify({ origins })}\n`)
    else if (origins.length > 0) process.stdout.write(`${origins.join('\n')}\n`)
  },
}

const PILOT_REFRESH_NIGHTLY_USAGE = 'Usage: mercato club_core pilot-refresh-nightly (schedule | run)\n'

/**
 * `club_core pilot-refresh-nightly schedule|run` (pilot club refresh spec phase 3, PF-REQ-12, Q-PF07; #1608): the
 * nightly refresh of the staging pilot clubs listed in `VEREINO_PILOT_REFRESH_SLUGS`. `schedule` registers its 04:00
 * Europe/Warsaw schedule, or removes it while the job is off (the worker's start script runs it while the variable is
 * set); `run` does now what the worker does at 04:00. One JSON line; exit 1 when the job is refused or invalid, the
 * scheduler is missing, or a listed club was not refreshed.
 */
const pilotRefreshNightlyCommand: ModuleCli = {
  command: 'pilot-refresh-nightly',
  async run(argv) {
    const action = argv.find((entry) => !entry.startsWith('-'))
    if (action !== 'schedule' && action !== 'run') {
      process.stderr.write(PILOT_REFRESH_NIGHTLY_USAGE)
      throw new Error('[internal] pilot-refresh-nightly: invalid action')
    }
    const container = await createRequestContainer()
    if (action === 'schedule') {
      const outcome = await syncPilotRefreshSchedule(container, process.env)
      process.stdout.write(`${JSON.stringify(outcome)}\n`)
      if (outcome.status !== 'scheduled' && outcome.status !== 'off') {
        throw new Error(`[internal] pilot-refresh-nightly schedule: ${outcome.status}`)
      }
      return
    }
    const outcome = await runNightlyPilotRefresh(container, process.env)
    process.stdout.write(`${JSON.stringify(outcome)}\n`)
    if (outcome.status === 'off') return
    const failed =
      outcome.status === 'ran'
        ? outcome.outcomes
            .filter((entry) => entry.status !== 'refreshed' && entry.status !== 'unchanged')
            .map((entry) => entry.slug)
        : [outcome.status]
    if (failed.length > 0) throw new Error(`[internal] pilot-refresh-nightly run: not refreshed: ${failed.join(', ')}`)
  },
}

const offboardingCommands: ModuleCli[] = OFFBOARDING_COMMANDS.map((command) => ({
  command,
  run: (argv: string[]) => runOffboardingCli(command, argv),
}))

/** `club_core access-state clear --slug <slug>` (#1529): clears one club's access state (`services/access-state-cli.ts`). */
const accessStateCommand: ModuleCli = {
  command: 'access-state',
  async run(argv) {
    await runAccessStateCli(argv)
  },
}

const commands: ModuleCli[] = [
  checkBookablePlace,
  createClubCommand,
  seedPilotCommand,
  pilotRefreshNightlyCommand,
  listOriginsCommand,
  accessStateCommand,
  ...offboardingCommands,
]

export default commands
