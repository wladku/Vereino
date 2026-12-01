// Operator commands of `pilot_register` (`yarn mercato pilot_register <command>`; pilot register spec *Rollout*,
// *Users, Permissions, and Scope* → "Operator in the shell"; #993). Shell only; each prints one JSON line.
// - `init-operator-scope [--email <e-mail>] [--name <name>] [--locale pl|en]`: the operator tenant, its `operator` role
//   and (with `--email`) the operator's user with an invitation; idempotent; prints the ids for the configuration.
// - `backfill`: the register rows of clubs created before the module (idempotent).
// - `status`: rows by status, clubs ending in 30 days, configuration warnings.
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { initOperatorScope } from './services/operator-scope-init'
import { backfillRegister, registerStatus } from './services/operator-cli'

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

const commands: ModuleCli[] = [initOperator, backfill, status]

export default commands
