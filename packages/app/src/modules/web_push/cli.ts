// Operator commands of `web_push` (`yarn mercato web_push vapid <init|status>`; web push spec *Rollout*, DD-WP05,
// Q-WP03; #1123). Shell only; each prints one JSON line, never the private key except as the two sealed-variable lines
// `init` prints outside Vault mode (for the operator to store and then delete from the terminal).
// - `vapid init [--rotate]`: a new key pair in Vault (kept when one exists, unless `--rotate`), or the variable lines.
// - `vapid status`: the switch, where the keys live and the public key.
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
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

const commands: ModuleCli[] = [vapid]

export default commands
