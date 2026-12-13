// `yarn mercato club_core access-state clear --slug <slug>` (club access state spec *API* table, J-AS03, REQ-AS05;
// Q-AS02 approved by the owner on #1529, 2026-12-13): clears one club's access state through
// `club_core.access_state.set` with `state: null`, run as a job command for that club (`jobCommandContext`, BR-M1) —
// for the operator before removing a writer, so no stored restricting state outlives it. The club is found by its
// slug through the operator's lookup (`lookupClubForOffboarding`, the D-024 key; shell only, never from a request).
// Prints one JSON line with a `status`: `cleared` (or `unchanged` for a club without a state), exit 0; `invalid` or
// `refused` (`club_not_found`, `club_deleted`), exit 1.
import { parseArgs } from 'node:util'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'
import { lookupClubForOffboarding } from '../data/queries'

export const ACCESS_STATE_USAGE = 'Usage: mercato club_core access-state clear --slug <slug>\n'

type Output = Record<string, unknown> & { status: string }

function fail(output: Output): never {
  process.stdout.write(`${JSON.stringify(output)}\n`)
  throw new Error(
    `[internal] club_core access-state: ${typeof output.reason === 'string' ? output.reason : output.status}`,
  )
}

export async function runAccessStateCli(argv: string[]): Promise<Output> {
  const { values, positionals } = parseArgs({
    args: argv,
    options: { slug: { type: 'string' } },
    strict: false,
    allowPositionals: true,
  })
  const slug = typeof values.slug === 'string' ? values.slug.trim().toLowerCase() : ''
  if (positionals[0] !== 'clear' || !slug) {
    process.stderr.write(ACCESS_STATE_USAGE)
    return fail({ status: 'invalid' })
  }
  const resolved: AwilixContainer = await createRequestContainer()
  const club = await lookupClubForOffboarding(resolved.resolve<EntityManager>('em').fork(), slug)
  if (!club) return fail({ status: 'refused', reason: 'club_not_found', slug })
  if (club.deletedAt) return fail({ status: 'refused', reason: 'club_deleted', slug })
  const scope = { tenantId: club.tenantId, organizationId: club.organizationId }
  const { result } = await resolved
    .resolve<CommandBus>('commandBus')
    .execute<Record<string, unknown>, { changed: boolean }>('club_core.access_state.set', {
      input: { source: 'club_core', state: null },
      ctx: jobCommandContext(resolved, scope),
    })
  const output = { status: result.changed ? 'cleared' : 'unchanged', slug, ...scope }
  process.stdout.write(`${JSON.stringify(output)}\n`)
  return output
}
