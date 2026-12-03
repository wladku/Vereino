// Operator commands of `account_links` (`yarn mercato account_links <command>`; guardian account spec *API* → CLI,
// *Overview* baseline; #1139). Shell only, counts only: nothing about a person or a club leaves.
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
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

const commands: ModuleCli[] = [status]

export default commands
