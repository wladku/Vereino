// Operator commands of `open_events` (`yarn mercato open_events <command>`; open tournaments spec DD-OE13, *API* →
// `entrant-data`, REQ-OE16; #1112).
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import type { EraseEntrantResult, RetentionJobResult } from './commands/entries'
import { entrantCharges, entrantEntries } from './services/entrant-data'

function readOptions(argv: string[], names: readonly string[]): Record<string, string | undefined> {
  const options = Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const { values } = parseArgs({ args: argv, options, strict: false, allowPositionals: true })
  return Object.fromEntries(names.map((name) => [name, typeof values[name] === 'string' ? values[name] : undefined]))
}

/**
 * `open_events expire-unconfirmed|daily --tenant <id> --org <id> [--now <ISO instant>]`: runs the club job now — the
 * same command `open_events:expire-unconfirmed` (R27) or `open_events:daily` (R27, R28, freed places, dead links)
 * dispatches — and prints its counts. `--now` moves the clock (the integration tests drive the 24-hour and 30-day rules
 * through it).
 */
function jobCli(command: 'expire-unconfirmed' | 'daily', commandId: string): ModuleCli {
  return {
    command,
    async run(argv) {
      const { tenant, org, now } = readOptions(argv, ['tenant', 'org', 'now'])
      if (!tenant || !org) {
        process.stderr.write(
          `Usage: mercato open_events ${command} --tenant <tenantId> --org <organizationId> [--now <ISO instant>]\n`,
        )
        throw new Error('[internal] open_events job command: invalid options')
      }
      const container = await createRequestContainer()
      const { result } = await container
        .resolve<CommandBus>('commandBus')
        .execute<unknown, RetentionJobResult>(commandId, {
          input: now ? { now } : {},
          ctx: jobCommandContext(container, { tenantId: tenant, organizationId: org }),
        })
      process.stdout.write(`${JSON.stringify({ now: result.now, ...result.counts })}\n`)
    },
  }
}

/** R1 (Q-OE10): why an erasure leaves the fee charges in `payments`. */
const CHARGES_KEPT_NOTE =
  'Entry fee charges stay in payments under R1 (accounting, Art. 17(3)(b)) with their encrypted payer label; never a child name.'

/**
 * `open_events entrant-data --tenant <id> --org <id> --email <address> [--erase]` (REQ-OE16): a data subject request
 * of an entrant. Prints the address's entries in that club (found by the keyed `email_key`, decrypted) as JSON; with
 * `--erase` runs `open_events.entries.erase_entrant` (delete the entries and their links, erase the address's
 * deliveries) and prints its counts. Entry fees recorded in `payments` stay under R1 (accounting, Art. 17(3)(b)): the
 * listing names each entry's charge under `charges`, and the erasure prints `chargesKept` with a note.
 */
const entrantDataCli: ModuleCli = {
  command: 'entrant-data',
  async run(argv) {
    const { tenant, org, email } = readOptions(argv, ['tenant', 'org', 'email'])
    const erase = argv.includes('--erase')
    if (!tenant || !org || !email) {
      process.stderr.write(
        'Usage: mercato open_events entrant-data --tenant <tenantId> --org <organizationId> --email <address> [--erase]\n',
      )
      throw new Error('[internal] open_events entrant-data: invalid options')
    }
    const container = await createRequestContainer()
    const scope = { tenantId: tenant, organizationId: org }
    if (erase) {
      const { result } = await container
        .resolve<CommandBus>('commandBus')
        .execute<unknown, EraseEntrantResult>('open_events.entries.erase_entrant', {
          input: { email },
          ctx: jobCommandContext(container, scope),
        })
      process.stdout.write(
        `${JSON.stringify({
          deleted: result.deleted,
          deliveries: result.deliveries,
          chargesKept: result.chargesKept,
          ...(result.chargesKept.length > 0 ? { note: CHARGES_KEPT_NOTE } : {}),
        })}\n`,
      )
      return
    }
    const entries = await entrantEntries(container, scope, email)
    const charges = entrantCharges(entries)
    process.stdout.write(
      `${JSON.stringify({ entries, charges, ...(charges.length > 0 ? { note: CHARGES_KEPT_NOTE } : {}) })}\n`,
    )
  },
}

const cli: ModuleCli[] = [
  jobCli('expire-unconfirmed', 'open_events.entries.expire_unconfirmed'),
  jobCli('daily', 'open_events.entries.daily'),
  entrantDataCli,
]

export default cli
