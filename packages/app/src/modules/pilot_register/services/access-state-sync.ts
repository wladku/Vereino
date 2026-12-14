// Running the register's access state sync (club access state spec *Proposed Solution* 5; #1529) outside the daily
// job: after the commit of an operator decision or a lifecycle subscriber that changed a row (so a club sees the
// decision on its next request, not on the next daily run), and for every counted club from the shell
// (`pilot_register access-state sync`, the rollout after the deploy, DD-AS07). Each run is the system command
// `pilot_register.pilots.sync_access_state` with a job context in that one club's scope.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import { clubsWithJobState } from '../data/queries'
import { operatorScopeOf, type ClubScope } from './register'

export type SyncAccessStateResult = {
  skipped: string | null
  /** True when the club now has a state (false: none, cleared or never set). */
  hasState: boolean
  changed: boolean
  notices: { kind: string; recipients: number }[]
}

const logger = createLogger('pilot_register').child({ component: 'access-state-sync' })

export async function syncAccessState(
  container: AwilixContainer,
  club: ClubScope,
  options: { notify?: boolean } = {},
): Promise<SyncAccessStateResult> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<Record<string, unknown>, SyncAccessStateResult>('pilot_register.pilots.sync_access_state', {
      input: options.notify === false ? { notify: false } : {},
      ctx: jobCommandContext(container, club),
    })
  return result
}

/**
 * After the commit of a change to the row of `club`: stores the new state without sending notices (the daily sync
 * sends them, so they keep their daily rhythm). A failure is logged; the next daily run repairs the state.
 */
export async function syncAfterCommit(container: AwilixContainer, club: ClubScope | null): Promise<void> {
  if (!club) return
  try {
    await syncAccessState(container, club, { notify: false })
  } catch (error: unknown) {
    logger.warn('Club access state sync after a register change failed; the daily job repairs it', {
      clubOrganizationId: club.organizationId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

export type SyncAllResult =
  | { status: 'configuration_missing' }
  | { status: 'done'; clubs: number; withState: number; failed: { organizationId: string; error: string }[] }

/** `pilot_register access-state sync [--tenant --org]`: every club with job state (or the one named), one by one. */
export async function syncAllAccessStates(container: AwilixContainer, only: ClubScope | null): Promise<SyncAllResult> {
  const scope = await operatorScopeOf(container)
  if (!scope) return { status: 'configuration_missing' }
  const clubs = only
    ? [only]
    : (await clubsWithJobState(container.resolve<EntityManager>('em').fork())).filter(
        (club) => club.tenantId !== scope.tenantId,
      )
  let withState = 0
  const failed: { organizationId: string; error: string }[] = []
  for (const club of clubs) {
    try {
      const result = await syncAccessState(container, { tenantId: club.tenantId, organizationId: club.organizationId })
      if (result.hasState) withState += 1
    } catch (error: unknown) {
      failed.push({
        organizationId: club.organizationId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { status: 'done', clubs: clubs.length, withState, failed }
}
