// Operator commands of `account_links` (`yarn mercato account_links <command>`; guardian account spec *API* → CLI,
// *Overview* baseline; #1139). Shell only, counts only: nothing about a person or a club leaves.
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { runCleanup } from './services/cleanup'
import { statusReport } from './services/status'

/**
 * `account_links status [--baseline]`: whether the module is on, the number of membership rows and of accounts. With
 * `--baseline` also the one-off phase 1 baseline: the number of e-mail hashes with a live user in at least two clubs
 * (run once right after phase 1 deploys, while the switch is still off).
 */
const status: ModuleCli = {
  command: 'status',
  async run(argv) {
    const report = await statusReport(await createRequestContainer(), argv.includes('--baseline'))
    process.stdout.write(`${JSON.stringify(report)}\n`)
  },
}

/** The value of `--name <value>` in `argv`, or null. */
function option(argv: string[], name: string): string | null {
  const index = argv.indexOf(`--${name}`)
  const value = index >= 0 ? argv[index + 1] : undefined
  return value && !value.startsWith('--') ? value : null
}

/**
 * `account_links cleanup --tenant <id> --org <id>`: runs the daily `account_links:cleanup` of one club now — the same
 * command the job dispatches — and prints its counts (`passwords`: pending password syncs copied, #1140).
 */
const cleanup: ModuleCli = {
  command: 'cleanup',
  async run(argv) {
    const tenantId = option(argv, 'tenant')
    const organizationId = option(argv, 'org')
    if (!tenantId || !organizationId) {
      process.stderr.write('Usage: mercato account_links cleanup --tenant <tenantId> --org <organizationId>\n')
      throw new Error('[internal] account_links cleanup: invalid options')
    }
    const result = await runCleanup(await createRequestContainer(), { tenantId, organizationId })
    process.stdout.write(
      `${JSON.stringify({ handoffs: result.handoffs, memberships: result.memberships, passwords: result.passwords })}\n`,
    )
  },
}

const commands: ModuleCli[] = [status, cleanup]

export default commands
