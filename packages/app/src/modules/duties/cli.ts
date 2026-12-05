// Operator commands of `duties` (`yarn mercato duties <command>`; volunteer duty spec phase 3, #1128).
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import type { SystemResult } from './commands/maintenance'
import { DUTIES_TICK_COMMANDS } from './lib/club-jobs'

function readOptions(argv: string[], names: readonly string[]): Record<string, string | undefined> {
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const { values } = parseArgs({ args: argv, options, strict: false, allowPositionals: true })
  return Object.fromEntries(names.map((name) => [name, typeof values[name] === 'string' ? values[name] : undefined]))
}

/**
 * `duties tick --tenant <id> --org <id> [--now <ISO instant>]` (REQ-VD12, REQ-VD13): runs the 15-minute duties tick now
 * — the same commands the `duties:tick` club job dispatches (`duties.expire_assignments`, then `duties.send_reminders`,
 * #1129) — and prints their counts. `--now`
 * evaluates the reminders and the "still unfilled" notice as of another instant (an operator catching up; the
 * integration tests' clock).
 */
const tick: ModuleCli = {
  command: 'tick',
  async run(argv) {
    const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
    if (!tenant || !org) {
      process.stderr.write(
        'Usage: mercato duties tick --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n',
      )
      throw new Error('[internal] duties tick: invalid options')
    }
    const container = await createRequestContainer()
    const bus = container.resolve<CommandBus>('commandBus')
    const counts: Record<string, number> = {}
    for (const commandId of DUTIES_TICK_COMMANDS) {
      const { result } = await bus.execute<unknown, SystemResult>(commandId, {
        input: now ? { now } : {},
        ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
      })
      Object.assign(counts, result.counts)
    }
    process.stdout.write(`${JSON.stringify({ now: now ?? null, ...counts })}\n`)
  },
}

const commands: ModuleCli[] = [tick]

export default commands
