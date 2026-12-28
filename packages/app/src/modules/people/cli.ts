// Operator commands of `people` (`yarn mercato people <command>`). The job commands dispatch with a session-less job
// context for one organization, so they run exactly what the scheduler and the worker run; `check-own-payments` runs
// the R10 gate the phase 4 payments routes will call.
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import { auditStripAnonymized } from './services/audit-strip'
import { registerLifeCycleSchedule, registerRetentionSweepSchedule, setUpClubPeople } from './services/club-setup'
import { invitationStatusOfClub } from './services/invitation-status'
import { PEOPLE_PAYMENTS_GATE, type PaymentsGate } from './services/payments-gate'

function readOptions(argv: string[], names: readonly string[]): Record<string, string | undefined> {
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const { values } = parseArgs({ args: argv, options, strict: false, allowPositionals: true })
  return Object.fromEntries(names.map((name) => [name, typeof values[name] === 'string' ? values[name] : undefined]))
}

async function runJobCommand(commandId: string, scope: { tenantId: string; organizationId: string }, input: unknown) {
  const container = await createRequestContainer()
  const commandBus = container.resolve<CommandBus>('commandBus')
  const { result } = await commandBus.execute(commandId, { input, ctx: jobCommandContext(container, scope) })
  // Machine-readable result for operators and the integration tests.
  process.stdout.write(`${JSON.stringify(result)}\n`)
}

/** `people sync-role-expiry --tenant <id> --org <id> [--today YYYY-MM-DD]`: one run of the daily role sync. */
const syncRoleExpiry: ModuleCli = {
  command: 'sync-role-expiry',
  async run(argv) {
    const { tenant, org, today } = readOptions(argv, ['tenant', 'org', 'today'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato people sync-role-expiry --tenant <tenantId> --org <organizationId> [--today YYYY-MM-DD]\n',
      )
      throw new Error('[internal] people sync-role-expiry: invalid options')
    }
    await runJobCommand('people.persons.sync_roles', { tenantId: tenant, organizationId: org }, today ? { today } : {})
  },
}

/**
 * `people bootstrap-admin --tenant <id> --org <id> --user <userId> --first-name <n> --last-name <n> [--email <e>]`:
 * sets up the club's `vereino_*` roles (with their features) and role-expiry schedule, then makes an existing user
 * of the organization its first club administrator. Idempotent.
 */
const bootstrapAdmin: ModuleCli = {
  command: 'bootstrap-admin',
  async run(argv) {
    const options = readOptions(argv, ['tenant', 'org', 'user', 'first-name', 'last-name', 'email'])
    const { tenant, org, user } = options
    const firstName = options['first-name']
    const lastName = options['last-name']
    if (!tenant || !org || !user || !firstName || !lastName) {
      process.stderr.write(
        'Usage: mercato people bootstrap-admin --tenant <tenantId> --org <organizationId> --user <userId> --first-name <name> --last-name <name> [--email <email>]\n',
      )
      throw new Error('[internal] people bootstrap-admin: invalid options')
    }
    const scope = { tenantId: tenant, organizationId: org }
    const container = await createRequestContainer()
    // The life-cycle schedule waits for the confirmed first run on a club that may already hold data (#310).
    await setUpClubPeople(container, scope, { withRoleAcls: true, lifeCycleSchedule: false })
    await runJobCommand('people.persons.bootstrap_admin', scope, {
      userId: user,
      firstName,
      lastName,
      ...(options.email ? { email: options.email } : {}),
    })
  },
}

/**
 * `people check-own-payments --tenant <id> --org <id> --user <userId>`: runs the R10 gate (`people.paymentsGate.assert`)
 * every route of a person's own payments applies in phase 4 and prints `{ allowed, status?, code? }` — for operators
 * checking why a member does not see payments, and for the integration tests until the payments routes exist.
 */
const checkOwnPayments: ModuleCli = {
  command: 'check-own-payments',
  async run(argv) {
    const { tenant, org, user } = readOptions(argv, ['tenant', 'org', 'user'])
    if (!tenant || !org || !user) {
      process.stderr.write(
        'Usage: mercato people check-own-payments --tenant <tenantId> --org <organizationId> --user <userId>\n',
      )
      throw new Error('[internal] people check-own-payments: invalid options')
    }
    const container = await createRequestContainer()
    const gate = container.resolve<PaymentsGate>(PEOPLE_PAYMENTS_GATE)
    try {
      await gate.assert({ tenantId: tenant, organizationId: org, userId: user })
      process.stdout.write(`${JSON.stringify({ allowed: true })}\n`)
    } catch (error: unknown) {
      if (!isCrudHttpError(error)) throw error
      const code = typeof error.body.code === 'string' ? error.body.code : null
      process.stdout.write(`${JSON.stringify({ allowed: false, status: error.status, code })}\n`)
    }
  },
}

/**
 * `people purge-import-rows --tenant <id> --org <id> [--now <ISO instant>]`: one run of the daily import purge (#28);
 * `--now` lets operators and the integration tests run it as of another instant.
 */
const purgeImportRows: ModuleCli = {
  command: 'purge-import-rows',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato people purge-import-rows --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] people purge-import-rows: invalid options')
    }
    await runJobCommand('people.imports.purge', { tenantId: tenant, organizationId: org }, now ? { now } : {})
  },
}

/**
 * `people life-cycle --tenant <id> --org <id> [--today YYYY-MM-DD] [--dry-run] [--register-schedule]`: one run of the
 * daily life-cycle job (people life-cycle spec REQ-L06, REQ-L07; #310). `--dry-run` prints the counts and changes
 * nothing (the run leaves only its audit entry); `--register-schedule` registers the daily `people:life-cycle`
 * schedule after a real run — the confirmed first run on an existing club (*Rollout*, item 11). Prints the job's result
 * as JSON.
 */
const lifeCycle: ModuleCli = {
  command: 'life-cycle',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: {
        tenant: { type: 'string' },
        org: { type: 'string' },
        today: { type: 'string' },
        'dry-run': { type: 'boolean' },
        'register-schedule': { type: 'boolean' },
      },
      strict: false,
      allowPositionals: true,
    })
    const tenant = typeof values.tenant === 'string' ? values.tenant : undefined
    const org = typeof values.org === 'string' ? values.org : undefined
    const today = typeof values.today === 'string' ? values.today : undefined
    const dryRun = values['dry-run'] === true
    const register = values['register-schedule'] === true
    if (!tenant || !org || (dryRun && register)) {
      process.stderr.write(
        'Usage: mercato people life-cycle --tenant <tenantId> --org <organizationId> [--today YYYY-MM-DD] [--dry-run | --register-schedule]\n',
      )
      throw new Error('[internal] people life-cycle: invalid options')
    }
    const scope = { tenantId: tenant, organizationId: org }
    await runJobCommand('people.persons.life_cycle', scope, {
      ...(today ? { today } : {}),
      ...(dryRun ? { dryRun } : {}),
    })
    if (register) {
      const registered = await registerLifeCycleSchedule(await createRequestContainer(), scope)
      process.stdout.write(`${JSON.stringify({ scheduleRegistered: registered })}\n`)
      if (!registered) throw new Error('[internal] people:life-cycle schedule not registered')
    }
  },
}

/**
 * `people retention-sweep --tenant <id> --org <id> [--dry-run [--today YYYY-MM-DD]] [--register-schedule]`: one run of
 * the daily former participants' retention sweep (club spec REQ-041; #471). `--dry-run` prints the counts and changes
 * nothing (the run leaves only its audit entry); `--today` previews another day and only with `--dry-run` (#564); `--register-schedule` registers the daily `people:retention-sweep`
 * schedule after a real run — the confirmed first run on an existing club (`docs/ops/deploy.md`). Prints the job's
 * result as JSON (counts only).
 */
const retentionSweep: ModuleCli = {
  command: 'retention-sweep',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: {
        tenant: { type: 'string' },
        org: { type: 'string' },
        today: { type: 'string' },
        'dry-run': { type: 'boolean' },
        'register-schedule': { type: 'boolean' },
      },
      strict: false,
      allowPositionals: true,
    })
    const tenant = typeof values.tenant === 'string' ? values.tenant : undefined
    const org = typeof values.org === 'string' ? values.org : undefined
    const today = typeof values.today === 'string' ? values.today : undefined
    const dryRun = values['dry-run'] === true
    const register = values['register-schedule'] === true
    // A thrown error makes `mercato` print `Failed` and exit 1. Since 0.10 it also exits with a `process.exitCode` set
    // here, but the module's commands keep one way out (lesson `mercato-module-cli-exit-code`, #564, #927).
    if (!tenant || !org || (dryRun && register) || (today && !dryRun)) {
      process.stderr.write(
        'Usage: mercato people retention-sweep --tenant <tenantId> --org <organizationId> [--dry-run [--today YYYY-MM-DD] | --register-schedule]\n',
      )
      throw new Error('[internal] people retention-sweep: invalid options')
    }
    const scope = { tenantId: tenant, organizationId: org }
    await runJobCommand('people.persons.retention_sweep', scope, {
      ...(today ? { today } : {}),
      ...(dryRun ? { dryRun } : {}),
    })
    if (register) {
      const registered = await registerRetentionSweepSchedule(await createRequestContainer(), scope)
      process.stdout.write(`${JSON.stringify({ scheduleRegistered: registered })}\n`)
      if (!registered) throw new Error('[internal] people:retention-sweep schedule not registered')
    }
  },
}

/**
 * `people medical-reminders --tenant <id> --org <id> [--today YYYY-MM-DD] [--dry-run]`: one run of the daily medical
 * certificate job (#682) — what the club job sweep runs at 07:00. Prints the job's result as JSON (counts only).
 */
const medicalReminders: ModuleCli = {
  command: 'medical-reminders',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: {
        tenant: { type: 'string' },
        org: { type: 'string' },
        today: { type: 'string' },
        'dry-run': { type: 'boolean' },
      },
      strict: false,
      allowPositionals: true,
    })
    const tenant = typeof values.tenant === 'string' ? values.tenant : undefined
    const org = typeof values.org === 'string' ? values.org : undefined
    const today = typeof values.today === 'string' ? values.today : undefined
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato people medical-reminders --tenant <tenantId> --org <organizationId> [--today YYYY-MM-DD] [--dry-run]\n',
      )
      throw new Error('[internal] people medical-reminders: invalid options')
    }
    await runJobCommand(
      'people.persons.medical_reminders',
      { tenantId: tenant, organizationId: org },
      { ...(today ? { today } : {}), ...(values['dry-run'] === true ? { dryRun: true } : {}) },
    )
  },
}

/**
 * `people invitation-reminders --tenant <id> --org <id> [--dry-run]`: one run of the daily reminder to families who
 * have not joined (family invitations spec REQ-FI05; #1848) — what the club job sweep runs at 18:00. It sends only
 * while `VEREINO_INVITATION_REMINDERS=on`; `--dry-run` (or the switch off) counts the due reminders. Prints the job's
 * result as JSON (counts only).
 */
const invitationReminders: ModuleCli = {
  command: 'invitation-reminders',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: { tenant: { type: 'string' }, org: { type: 'string' }, 'dry-run': { type: 'boolean' } },
      strict: false,
      allowPositionals: true,
    })
    const tenant = typeof values.tenant === 'string' ? values.tenant : undefined
    const org = typeof values.org === 'string' ? values.org : undefined
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato people invitation-reminders --tenant <tenantId> --org <organizationId> [--dry-run]\n',
      )
      throw new Error('[internal] people invitation-reminders: invalid options')
    }
    await runJobCommand(
      'people.invitations.remind',
      { tenantId: tenant, organizationId: org },
      values['dry-run'] === true ? { dryRun: true } : {},
    )
  },
}

const INVITATIONS_STATUS_USAGE = `Usage: mercato people invitations status --tenant <tenantId> --org <organizationId>

Counts only (never a name, e-mail or id) how the family contacts of one club activated their accounts: the active
guardians of every current participant of a group, or the participant without one, each counted once.
  invited                 every contact with an invited or active account (the sum of the five below)
  activatedFirstEmail     active, no personal invitation link ever used
  activatedReminderLink   active, the last used link came from the reminder job
  activatedStaffLink      active, the last used link was taken by staff (a coach's link or a re-send)
  stillInvited            invited, with a live password-setup link or an unexpired, unrevoked personal link
  expired                 invited, every link has ended
Limits: no column records how an account was activated. An account that opened a link but set the password from the
first e-mail counts once, by the link. An account activated without a link (the first e-mail, the platform's
"Resend invite", a social sign-in) counts as the first e-mail. Contacts without an account or with a blocked one are
not counted.
`

/**
 * `people invitations status --tenant <id> --org <id>` (gap analysis round 3, P27; owner decision 2026-12-27 on #2050):
 * how the families of one club activated their accounts, by channel. Shell only, read only, counts only; prints one
 * JSON line. The limits of the split are in the usage text above and in `docs/ops/clubs.md`.
 */
const invitations: ModuleCli = {
  command: 'invitations',
  async run(argv) {
    const { values, positionals } = parseArgs({
      args: argv,
      options: { tenant: { type: 'string' }, org: { type: 'string' }, help: { type: 'boolean' } },
      strict: false,
      allowPositionals: true,
    })
    const tenant = typeof values.tenant === 'string' ? values.tenant : undefined
    const org = typeof values.org === 'string' ? values.org : undefined
    if (values.help === true) {
      process.stdout.write(INVITATIONS_STATUS_USAGE)
      return
    }
    if (positionals[0] !== 'status' || !tenant || !org) {
      process.stderr.write(INVITATIONS_STATUS_USAGE)
      throw new Error('[internal] people invitations: invalid options')
    }
    const counts = await invitationStatusOfClub(await createRequestContainer(), {
      tenantId: tenant,
      organizationId: org,
    })
    process.stdout.write(`${JSON.stringify(counts)}\n`)
  },
}

/**
 * `people audit-strip --anonymized [--apply]` (#1664, item 4; owner decision 2026-12-16, option A): strips the earlier
 * audit rows (redo inputs, snapshots, contexts) of every person anonymised before `people.persons.anonymize` did it
 * itself, in every live club. Shell only; without `--apply` it only counts. Run once per environment by the operator;
 * a second run finds nothing left. Prints counts only, as JSON.
 */
const auditStrip: ModuleCli = {
  command: 'audit-strip',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: { anonymized: { type: 'boolean' }, apply: { type: 'boolean' } },
      strict: false,
      allowPositionals: true,
    })
    if (values.anonymized !== true) {
      process.stderr.write('Usage: mercato people audit-strip --anonymized [--apply]\n')
      throw new Error('[internal] people audit-strip: invalid options')
    }
    const report = await auditStripAnonymized(await createRequestContainer(), values.apply === true)
    process.stdout.write(`${JSON.stringify(report)}\n`)
  },
}

const commands: ModuleCli[] = [
  syncRoleExpiry,
  bootstrapAdmin,
  checkOwnPayments,
  purgeImportRows,
  lifeCycle,
  retentionSweep,
  medicalReminders,
  invitationReminders,
  invitations,
  auditStrip,
]

export default commands
