// Operator commands of `pilot_register` (`yarn mercato pilot_register <command>`; pilot register spec *Rollout*,
// *Users, Permissions, and Scope* → "Operator in the shell"; #993). Shell only; each prints one JSON line.
// - `init-operator-scope [--email <e-mail>] [--name <name>] [--locale pl|en]`: the operator tenant, its `operator` role
//   and (with `--email`) the operator's user with an invitation; idempotent; prints the ids for the configuration.
// - `backfill`: the register rows of clubs created before the module (idempotent).
// - `status`: rows by status, clubs ending in 30 days, configuration warnings.
// - `daily --tenant <id> --org <id>`: the daily job's steps for one club now (status move, due reminder; #995), in this
//   process — the same commands the `pilot_register:daily` club job runs.
// - `lapse-status` (phase 4, #1027): the lapse switch, counts per lapse stage and the clubs due for deletion with the
//   `club_core delete-club` commands to run (dry run first). Deletes nothing.
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { initOperatorScope } from './services/operator-scope-init'
import { syncAllAccessStates } from './services/access-state-sync'
import { runDaily } from './services/daily'
import { backfillRegister, lapseStatus, registerStatus } from './services/operator-cli'

const INIT_USAGE =
  'Usage: mercato pilot_register init-operator-scope [--email <e-mail>] [--name <name>] [--locale pl|en]'

/** A usage error: the `mercato` runner exits 1 only on a thrown error (lesson `module-cli-exit-code-needs-a-thrown-error`). */
function fail(message: string): never {
  process.stderr.write(`${message}\n${INIT_USAGE}\n`)
  throw new Error('[internal] pilot_register init-operator-scope: invalid options')
}

const initOperator: ModuleCli = {
  command: 'init-operator-scope',
  async run(argv) {
    let values: { email?: string; name?: string; locale?: string }
    try {
      values = parseArgs({
        args: argv,
        options: { email: { type: 'string' }, name: { type: 'string' }, locale: { type: 'string' } },
        strict: true,
      }).values
    } catch (error: unknown) {
      fail(error instanceof Error ? error.message : String(error))
    }
    const email = values.email?.trim() ?? ''
    if (values.email !== undefined && !email.includes('@')) fail('--email must be an e-mail address')
    const locale = values.locale ?? 'pl'
    if (!['pl', 'en'].includes(locale)) fail('--locale must be pl or en')
    const container = await createRequestContainer()
    const result = await initOperatorScope(container, {
      email: email === '' ? null : email,
      name: values.name?.trim() || null,
      locale,
    })
    process.stdout.write(`${JSON.stringify(result)}\n`)
  },
}

const backfill: ModuleCli = {
  command: 'backfill',
  async run() {
    const result = await backfillRegister(await createRequestContainer())
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'configuration_missing') throw new Error('[internal] VEREINO_OPERATOR_* is not configured')
  },
}

const status: ModuleCli = {
  command: 'status',
  async run() {
    const result = await registerStatus(await createRequestContainer())
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'configuration_missing') throw new Error('[internal] VEREINO_OPERATOR_* is not configured')
  },
}

const lapseStatusCommand: ModuleCli = {
  command: 'lapse-status',
  async run() {
    const result = await lapseStatus(await createRequestContainer())
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'configuration_missing') throw new Error('[internal] VEREINO_OPERATOR_* is not configured')
  },
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAILY_USAGE = 'Usage: mercato pilot_register daily --tenant <tenant id> --org <organization id>'

const daily: ModuleCli = {
  command: 'daily',
  async run(argv) {
    let values: { tenant?: string; org?: string }
    try {
      values = parseArgs({
        args: argv,
        options: { tenant: { type: 'string' }, org: { type: 'string' } },
        strict: true,
      }).values
    } catch (error: unknown) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${DAILY_USAGE}\n`)
      throw new Error('[internal] pilot_register daily: invalid options')
    }
    const tenantId = values.tenant?.trim() ?? ''
    const organizationId = values.org?.trim() ?? ''
    if (!UUID.test(tenantId) || !UUID.test(organizationId)) {
      process.stderr.write(`--tenant and --org must be UUIDs\n${DAILY_USAGE}\n`)
      throw new Error('[internal] pilot_register daily: invalid options')
    }
    const result = await runDaily(await createRequestContainer(), {
      tenantId: tenantId.toLowerCase(),
      organizationId: organizationId.toLowerCase(),
    })
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'configuration_missing') throw new Error('[internal] VEREINO_OPERATOR_* is not configured')
  },
}

const ACCESS_STATE_USAGE =
  'Usage: mercato pilot_register access-state sync [--tenant <tenant id> --org <organization id>]'

/**
 * `pilot_register access-state sync [--tenant --org]` (club access state spec *Rollout*, DD-AS07; #1529): writes the
 * club access state of every club with job state (or of the one named) from its register row, one club's scope at a
 * time — once right after the deploy that adds the state, and to repair a club. Prints one JSON line; per-club
 * failures are listed and exit 1.
 */
const accessStateCommand: ModuleCli = {
  command: 'access-state',
  async run(argv) {
    let parsed: { values: { tenant?: string; org?: string }; positionals: string[] }
    try {
      parsed = parseArgs({
        args: argv,
        options: { tenant: { type: 'string' }, org: { type: 'string' } },
        strict: true,
        allowPositionals: true,
      })
    } catch (error: unknown) {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${ACCESS_STATE_USAGE}\n`)
      throw new Error('[internal] pilot_register access-state: invalid options')
    }
    const tenantId = parsed.values.tenant?.trim().toLowerCase() ?? ''
    const organizationId = parsed.values.org?.trim().toLowerCase() ?? ''
    const one = tenantId !== '' || organizationId !== ''
    if (parsed.positionals[0] !== 'sync' || (one && (!UUID.test(tenantId) || !UUID.test(organizationId)))) {
      process.stderr.write(`${ACCESS_STATE_USAGE}\n`)
      throw new Error('[internal] pilot_register access-state: invalid options')
    }
    const result = await syncAllAccessStates(await createRequestContainer(), one ? { tenantId, organizationId } : null)
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'configuration_missing') throw new Error('[internal] VEREINO_OPERATOR_* is not configured')
    if (result.failed.length > 0) throw new Error('[internal] pilot_register access-state sync: some clubs failed')
  },
}

const commands: ModuleCli[] = [initOperator, backfill, status, daily, lapseStatusCommand, accessStateCommand]

export default commands
