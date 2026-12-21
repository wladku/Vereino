// Operator commands of `activities` (`yarn mercato activities <command>`).
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import type { AbsenceNoticesDailyResult } from './commands/absence-notices'
import type { ExpireJobResult } from './commands/attendance'
import type { SettleCoverJobResult } from './commands/cover-requests'
import type { PurgeDeclarationLinksResult, RemindersJobResult } from './commands/declaration-links'
import type {
  GenerateJobResult,
  MonthlyCoachSummaryJobResult,
  ReleasePictureFilesJobResult,
  SzspDeadlineJobResult,
  SzspPlanningJobResult,
  WarnUnassignedJobResult,
} from './commands/jobs'
import { setUpClubActivities } from './services/club-setup'
import { checkAppendOnly, listContactAccessLog } from './services/contact-access-log'

function readOptions(argv: string[], names: readonly string[]): Record<string, string | undefined> {
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const { values } = parseArgs({ args: argv, options, strict: false, allowPositionals: true })
  return Object.fromEntries(names.map((name) => [name, typeof values[name] === 'string' ? values[name] : undefined]))
}

/**
 * `activities generate-occurrences --tenant <id> --org <id> [--today YYYY-MM-DD]`: runs the daily generator now — the
 * same command the `activities:generate-occurrences` job dispatches — and prints its counts. `--today` replays the run
 * of another day (an operator catching up after an outage; the integration tests' horizon moves).
 */
const generateOccurrences: ModuleCli = {
  command: 'generate-occurrences',
  async run(argv) {
    const { tenant, org, today } = readOptions(argv, ['tenant', 'org', 'today'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities generate-occurrences --tenant <tenantId> --org <organizationId> [--today YYYY-MM-DD]\n',
      )
      throw new Error('[internal] activities generate-occurrences: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, GenerateJobResult>('activities.occurrences.generate', {
      input: today ? { today } : {},
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ today: result.today, ...result.counts })}\n`)
  },
}

/**
 * `activities expire-guardian-confirmations --tenant <id> --org <id> [--now <ISO instant>]`: runs the 15-minute expiry
 * of pending guardian confirmations now — the same command the `activities:expire-guardian-confirmations` job
 * dispatches — and prints its counts. `--now` evaluates the limits as of another instant (an operator catching up; the
 * integration tests' clock).
 */
const expireGuardianConfirmations: ModuleCli = {
  command: 'expire-guardian-confirmations',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities expire-guardian-confirmations --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities expire-guardian-confirmations: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, ExpireJobResult>('activities.attendance.expire', {
      input: now ? { now } : {},
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ now: result.now, ...result.counts, changedIds: result.changedIds })}\n`)
  },
}

/**
 * `activities send-declaration-reminders --tenant <id> --org <id> [--now <ISO instant>]`: sends the evening personal
 * declaration links now — the same command the `activities:send-declaration-reminders` job dispatches — and prints its
 * counts. `--now` evaluates "tomorrow" as of another instant (an operator catching up; the integration tests' clock).
 */
const sendDeclarationReminders: ModuleCli = {
  command: 'send-declaration-reminders',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities send-declaration-reminders --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities send-declaration-reminders: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, RemindersJobResult>(
      'activities.declaration_links.send_reminders',
      { input: now ? { now } : {}, ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }) },
    )
    process.stdout.write(`${JSON.stringify({ now: result.now, ...result.counts })}\n`)
  },
}

/**
 * `activities purge-declaration-links --tenant <id> --org <id> [--now <ISO instant>]`: runs the daily purge of dead
 * declaration links now (engineering standards S9.5; #525) — the same command the `activities:purge-declaration-links`
 * job dispatches — and prints how many rows it deleted. `--now` moves the clock (an operator; the integration tests).
 */
const purgeDeclarationLinks: ModuleCli = {
  command: 'purge-declaration-links',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities purge-declaration-links --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities purge-declaration-links: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, PurgeDeclarationLinksResult>(
      'activities.declaration_links.purge_dead',
      { input: now ? { now } : {}, ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }) },
    )
    process.stdout.write(
      `${JSON.stringify({ now: result.now, deleted: result.deleted, deletedCalendarFeeds: result.deletedCalendarFeeds })}\n`,
    )
  },
}

/**
 * `activities warn-unassigned-sessions --tenant <id> --org <id> [--now <ISO instant>]`: runs the 15-minute warning about
 * sessions without a coach now — the same command the `activities:warn-unassigned-sessions` job dispatches — and prints
 * its counts. `--now` evaluates the two-hour window as of another instant (an operator catching up; the tests' clock).
 */
const warnUnassignedSessions: ModuleCli = {
  command: 'warn-unassigned-sessions',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities warn-unassigned-sessions --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities warn-unassigned-sessions: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, WarnUnassignedJobResult>(
      'activities.occurrences.warn_unassigned',
      { input: now ? { now } : {}, ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }) },
    )
    process.stdout.write(`${JSON.stringify({ now: result.now, ...result.counts })}\n`)
  },
}

/**
 * `activities settle-cover-requests --tenant <id> --org <id> [--now <ISO instant>]` (#1581): runs the 15-minute cover
 * request job now — the same command the `activities:cover-requests` job dispatches — and prints its counts. `--now`
 * evaluates the deadlines as of another instant (an operator catching up; the tests' clock).
 */
const settleCoverRequests: ModuleCli = {
  command: 'settle-cover-requests',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities settle-cover-requests --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities settle-cover-requests: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SettleCoverJobResult>('activities.cover_requests.settle', {
      input: now ? { now } : {},
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ now: result.now, ...result.counts })}\n`)
  },
}

/**
 * `activities set-up-club --tenant <id> --org <id>`: re-runs the club's `activities` setup — the generator, expiry,
 * evening-reminder, unstaffed-warning, link-purge and absence-notice schedules and the default declaration policies — and
 * prints what it registered. Idempotent (an upsert of each schedule, no policy twice); the backfill for a club set up
 * before a schedule existed, e.g. the 18:00 declaration reminders of clubs created before #105 (#192) or the 08:00
 * absence notices' daily job of clubs created before #1421.
 */
const setUpClub: ModuleCli = {
  command: 'set-up-club',
  async run(argv) {
    const { tenant, org } = readOptions(argv, ['tenant', 'org'])
    if (!tenant || !org) {
      process.stderr.write('Usage: mercato activities set-up-club --tenant <tenantId> --org <organizationId>\n')
      throw new Error('[internal] activities set-up-club: invalid options')
    }
    const container = await createRequestContainer()
    const result = await setUpClubActivities(container, { tenantId: tenant, organizationId: org })
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (!Object.values(result.schedules).every(Boolean))
      throw new Error('[internal] activities set-up-club: a schedule was not registered')
  },
}

/**
 * `activities contact-access-log --tenant <id> --org <id> [--occurrence <id> | --group <id>]`: prints the newest 100
 * reads of guardian contacts (REQ-037, DD-39; #34, #1801) as one JSON document `{ rows }`, newest first — who, in which
 * role, which session or which group page, which person ids, why — for a club's data-protection request. The rows hold
 * ids only; the contacts are never logged.
 */
const contactAccessLogCli: ModuleCli = {
  command: 'contact-access-log',
  async run(argv) {
    const { tenant, org, occurrence, group } = readOptions(argv, ['tenant', 'org', 'occurrence', 'group'])
    if (!tenant || !org || (occurrence && group)) {
      process.stderr.write(
        'Usage: mercato activities contact-access-log --tenant <tenantId> --org <organizationId> [--occurrence <id> | --group <id>]\n',
      )
      throw new Error('[internal] activities contact-access-log: invalid options')
    }
    const container = await createRequestContainer()
    const rows = await listContactAccessLog(
      container,
      { tenantId: tenant, organizationId: org },
      { occurrenceId: occurrence, groupId: group },
    )
    process.stdout.write(`${JSON.stringify({ rows })}\n`)
  },
}

/**
 * `activities check-append-only --tenant <id> --org <id>`: a deployment self-check of the foundation's `append_only`
 * guard (foundation II P-28, TEST-G05) on the newest contacts-log row: tries to change it and to delete it inside a
 * transaction that is always rolled back, and prints the refusal codes (`append_only` twice when the guard is active).
 */
const checkAppendOnlyCli: ModuleCli = {
  command: 'check-append-only',
  async run(argv) {
    const { tenant, org } = readOptions(argv, ['tenant', 'org'])
    if (!tenant || !org) {
      process.stderr.write('Usage: mercato activities check-append-only --tenant <tenantId> --org <organizationId>\n')
      throw new Error('[internal] activities check-append-only: invalid options')
    }
    const container = await createRequestContainer()
    const result = await checkAppendOnly(container, { tenantId: tenant, organizationId: org })
    process.stdout.write(`${JSON.stringify(result)}\n`)
  },
}

/**
 * `activities szsp-planning-reminders --tenant <id> --org <id> [--today YYYY-MM-DD] [--dry-run]`: one run of the daily
 * SZSP planning reminders (#1020) — what the club job sweep runs at 08:00. `--today` replays another club day (an
 * operator catching up; the integration tests' clock). Prints the job's counts as JSON.
 */
const szspPlanningReminders: ModuleCli = {
  command: 'szsp-planning-reminders',
  async run(argv) {
    const { tenant, org, today } = readOptions(argv, ['tenant', 'org', 'today'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities szsp-planning-reminders --tenant <tenantId> --org <organizationId> [--today YYYY-MM-DD] [--dry-run]\n',
      )
      throw new Error('[internal] activities szsp-planning-reminders: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspPlanningJobResult>('activities.szsp.planning_reminders', {
      input: { ...(today ? { today } : {}), ...(argv.includes('--dry-run') ? { dryRun: true } : {}) },
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ today: result.today, dryRun: result.dryRun, counts: result.counts })}\n`)
  },
}

/**
 * `activities szsp-deadline-reminders --tenant <id> --org <id> [--now <ISO instant>] [--dry-run]`: one run of the hourly
 * SZSP deadline reminders (#1022) — what the club job sweep runs every hour. `--now` replays another instant (an
 * operator catching up; the integration tests' clock). Prints the job's counts as JSON.
 */
const szspDeadlineReminders: ModuleCli = {
  command: 'szsp-deadline-reminders',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities szsp-deadline-reminders --tenant <tenantId> --org <organizationId> [--now <ISO instant>] [--dry-run]\n',
      )
      throw new Error('[internal] activities szsp-deadline-reminders: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspDeadlineJobResult>('activities.szsp.deadline_reminders', {
      input: { ...(now ? { now } : {}), ...(argv.includes('--dry-run') ? { dryRun: true } : {}) },
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ now: result.now, dryRun: result.dryRun, counts: result.counts })}\n`)
  },
}

/**
 * `activities absence-notices-daily --tenant <id> --org <id> [--now <ISO instant>] [--dry-run]`: one run of the daily
 * absence notice job's return checks and retention (#1421) — what the club job sweep runs at 08:00 after re-applying
 * the open notices. `--now` replays another instant (an operator catching up; the integration tests' clock). Prints the
 * job's counts as JSON.
 */
const absenceNoticesDaily: ModuleCli = {
  command: 'absence-notices-daily',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities absence-notices-daily --tenant <tenantId> --org <organizationId> [--now <ISO instant>] [--dry-run]\n',
      )
      throw new Error('[internal] activities absence-notices-daily: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, AbsenceNoticesDailyResult>('activities.absence_notice.daily', {
      input: { ...(now ? { now } : {}), ...(argv.includes('--dry-run') ? { dryRun: true } : {}) },
      ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
    })
    process.stdout.write(`${JSON.stringify({ now: result.now, dryRun: result.dryRun, counts: result.counts })}\n`)
  },
}

/**
 * `activities release-picture-files --tenant <id> --org <id> [--now <ISO instant>]`: releases again the stored files of
 * deleted pictures whose release failed (#1052) — the same command the `activities:release-picture-files` job
 * dispatches — and prints how many it found and released. `--now` moves the clock past the one-hour grace period (an
 * operator; the integration tests).
 */
const releasePictureFiles: ModuleCli = {
  command: 'release-picture-files',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities release-picture-files --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] activities release-picture-files: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, ReleasePictureFilesJobResult>(
      'activities.club_event_pictures.release_files',
      { input: now ? { now } : {}, ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }) },
    )
    process.stdout.write(`${JSON.stringify({ now: result.now, found: result.found, released: result.released })}\n`)
  },
}

/**
 * `activities monthly-coach-summary --tenant <id> --org <id> [--now <ISO instant>] [--dry-run]`: one run of the monthly
 * coach summary job (#1583) — what the club job sweep runs every day at 07:00 club time. From the 2nd of a month it
 * sends the previous month's summary once; `--now` replays another instant (an operator catching up; the integration
 * tests' clock). Prints the job's counts as JSON.
 */
const monthlyCoachSummary: ModuleCli = {
  command: 'monthly-coach-summary',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato activities monthly-coach-summary --tenant <tenantId> --org <organizationId> [--now <ISO instant>] [--dry-run]\n',
      )
      throw new Error('[internal] activities monthly-coach-summary: invalid options')
    }
    const container = await createRequestContainer()
    const commandBus = container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, MonthlyCoachSummaryJobResult>(
      'activities.coach_summary.monthly',
      {
        input: { ...(now ? { now } : {}), ...(argv.includes('--dry-run') ? { dryRun: true } : {}) },
        ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
      },
    )
    process.stdout.write(`${JSON.stringify({ now: result.now, dryRun: result.dryRun, counts: result.counts })}\n`)
  },
}

const commands: ModuleCli[] = [
  generateOccurrences,
  expireGuardianConfirmations,
  sendDeclarationReminders,
  purgeDeclarationLinks,
  warnUnassignedSessions,
  settleCoverRequests,
  szspPlanningReminders,
  szspDeadlineReminders,
  releasePictureFiles,
  absenceNoticesDaily,
  monthlyCoachSummary,
  setUpClub,
  contactAccessLogCli,
  checkAppendOnlyCli,
]

export default commands
