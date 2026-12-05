// `account_links.cleanup` in one club, and the `.unlinked` events of the rows it removed, emitted after the commit in
// each removed row's own club scope (guardian account spec *Events, Jobs*, BR-GA11; #1139), then the retry of the
// club's pending password syncs (BR-GA8; #1140). The daily club job, the
// departure subscriber and the operator CLI run it.
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import type { CleanupResult } from '../commands/memberships'
import type { ClubScope } from '../data/queries'
import { emitAccountLinksEvent } from '../events'
import { retryPasswordSyncs } from './password-sync'

const logger = createLogger('account_links.cleanup')

export async function runCleanup(
  container: AwilixContainer,
  scope: ClubScope,
): Promise<CleanupResult & { passwords: number }> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, CleanupResult>('account_links.cleanup', { input: {}, ctx: jobCommandContext(container, scope) })
  for (const row of result.removed) {
    try {
      await emitAccountLinksEvent(
        'account_links.membership.unlinked',
        {
          id: row.membershipId,
          tenantId: row.tenantId,
          organizationId: row.organizationId,
          membershipId: row.membershipId,
          linkedVia: null,
        },
        { persistent: true, tenantId: row.tenantId, organizationId: row.organizationId },
      )
    } catch (error: unknown) {
      logger.warn('An unlink event could not be emitted', { err: error })
    }
  }
  // Phase 2 (BR-GA8; #1140): the club's rows that still lack the person's newest own password change.
  let passwords = 0
  try {
    passwords = await retryPasswordSyncs(container, scope)
  } catch (error: unknown) {
    logger.warn('Pending password syncs not retried; the next run tries again', { err: error })
  }
  return { ...result, passwords }
}
