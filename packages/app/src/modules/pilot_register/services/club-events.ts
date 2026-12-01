// The register's side of a club's lifecycle (pilot register spec *Events* → `club_core.club.created`,
// `club_core.club.deleted`, `auth.login.success`; REQ-PR01, REQ-PR02; #993). Each runs one system command with a job
// context in the club's own scope; without the operator scope it logs `configuration_missing` and does nothing.
import type { AwilixContainer } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import { operatorScopeOf, type ClubScope } from './register'

const logger = createLogger('pilot_register').child({ component: 'club-events' })

export type ClubEventCommand =
  'pilot_register.pilots.create_for_club' | 'pilot_register.pilots.capture_start' | 'pilot_register.pilots.club_deleted'

/**
 * Runs `command` for `club`; null (and a logged problem) when the operator scope is not configured. The sign-in
 * subscriber logs that at debug level only (`quiet`): every sign-in of an unconfigured instance would repeat it.
 */
export async function runForClub(
  container: AwilixContainer,
  club: ClubScope,
  command: ClubEventCommand,
  input: Record<string, unknown> = {},
  options: { quiet?: boolean } = {},
): Promise<{ skipped?: string } | null> {
  if (!(await operatorScopeOf(container))) {
    const log = options.quiet ? logger.debug.bind(logger) : logger.warn.bind(logger)
    log('Pilot register skipped: configuration_missing (VEREINO_OPERATOR_*)', { command })
    return null
  }
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<Record<string, unknown>, { skipped?: string }>(command, { input, ctx: jobCommandContext(container, club) })
  return result
}

/**
 * The club of a signed-in user: the user row read in the tenant and organization the sign-in named, so a user
 * without an organization (or of another tenant) yields nothing.
 */
export async function clubOfUser(
  container: AwilixContainer,
  signIn: { userId: string; tenantId: string; organizationId: string },
): Promise<ClubScope | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const user = await em.findOne(
    User,
    { id: signIn.userId, tenantId: signIn.tenantId, organizationId: signIn.organizationId, deletedAt: null },
    { fields: ['id', 'tenantId', 'organizationId'] },
  )
  if (!user?.tenantId || !user.organizationId) return null
  return { tenantId: String(user.tenantId), organizationId: String(user.organizationId) }
}
