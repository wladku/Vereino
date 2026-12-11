// Operator commands of `web_push` (`yarn mercato web_push vapid <init|status>`; web push spec *Rollout*, DD-WP05,
// Q-WP03; #1123). Shell only; each prints one JSON line, never the private key except as the two sealed-variable lines
// `init` prints outside Vault mode (for the operator to store and then delete from the terminal).
// - `vapid init [--rotate]`: a new key pair in Vault (kept when one exists, unless `--rotate`), or the variable lines.
// - `vapid status`: the switch, where the keys live and the public key.
// - `audit-cleanup [--apply]`: the one-off clean-up of endpoints and keys in old action-log entries (#1287).
// - `status --tenant <id> --org <id>`: the push counts of one club (#1367).
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { STATUS_USAGE, statusScope } from './lib/status'
import { auditCleanup } from './services/audit-cleanup'
import { webPushStatus } from './services/status'
import { vapidInit, vapidStatus } from './services/vapid'

const USAGE = 'Usage: mercato web_push vapid <init [--rotate]|status>'

const vapid: ModuleCli = {
  command: 'vapid',
  async run(argv) {
    const [action, ...rest] = argv
    const rotate = rest.includes('--rotate')
    const unknown = rest.filter((arg) => arg !== '--rotate')
    if ((action !== 'init' && action !== 'status') || unknown.length > 0 || (action === 'status' && rotate)) {
      process.stderr.write(`${USAGE}\n`)
      // The `mercato` runner exits 1 only on a thrown error (lesson `module-cli-exit-code-needs-a-thrown-error`).
      throw new Error('[internal] web_push vapid: invalid options')
    }
    if (action === 'status') {
      process.stdout.write(`${JSON.stringify(await vapidStatus())}\n`)
      return
    }
    const result = await vapidInit(rotate)
    process.stdout.write(`${JSON.stringify(result)}\n`)
    if (result.status === 'vault_refused') throw new Error('[internal] Vault refused the VAPID key pair')
  },
}

const AUDIT_CLEANUP_USAGE = 'Usage: mercato web_push audit-cleanup [--apply]'

/**
 * `web_push audit-cleanup [--apply]` (#1287, owner decision on #1260): clears the stored command payload (endpoint and
 * keys) of the action-log entries of subscribing and removing a device written before #1271. A dry run by default;
 * idempotent; prints counts only, never an endpoint or a key. Run once per environment by the operator.
 */
const auditCleanupCommand: ModuleCli = {
  command: 'audit-cleanup',
  async run(argv) {
    const apply = argv.includes('--apply')
    if (argv.some((arg) => arg !== '--apply')) {
      process.stderr.write(`${AUDIT_CLEANUP_USAGE}\n`)
      throw new Error('[internal] web_push audit-cleanup: invalid options')
    }
    const report = await auditCleanup(await createRequestContainer(), apply)
    process.stdout.write(`${JSON.stringify(report)}\n`)
  },
}

/**
 * `web_push status --tenant <id> --org <id>` (#1367; web push spec *Users, permissions and scope*): the counts of one
 * club — subscriptions (confirmed, unconfirmed over 60 days), preference rows, delivery rows of the last 7 days by
 * state — and whether push is available on the instance. Refused without both options; counts only.
 */
const status: ModuleCli = {
  command: 'status',
  async run(argv) {
    const scope = statusScope(argv)
    if (!scope) {
      process.stderr.write(`${STATUS_USAGE}\n`)
      throw new Error('[internal] web_push status: invalid options')
    }
    const report = await webPushStatus(await createRequestContainer(), scope)
    process.stdout.write(`${JSON.stringify(report)}\n`)
  },
}

const commands: ModuleCli[] = [vapid, auditCleanupCommand, status]

export default commands
