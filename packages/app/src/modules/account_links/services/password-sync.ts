// The password sync of linked club accounts (guardian account spec phase 2, J-GA03, DD-GA06, BR-GA8; #1140).
//
// - `syncOwnPassword` — after `foundation.password.self_changed`: the user changed their own password in club `scope`.
//   It reads the user's own row in that club, marks it the source of the change, then runs the DD-GA03 read of the
//   account's rows and copies the hash into each other club's user through `account_links.password.copy`, each in
//   that club's job scope. A failed copy leaves that club pending; the daily `account_links:cleanup` retries it.
// - `retryPasswordSyncs` — the club job's sync step: for each row of one club that lacks the account's newest own
//   change, the same command in that club's scope.
// Both run only while account links are on (`VEREINO_ACCOUNT_LINKS`): turned off, each club keeps its own password.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext } from '@/modules/foundation'
import type { CopyResult } from '../commands/password'
import {
  markPasswordSynced,
  membershipsOfAccount,
  membershipsOfClub,
  ownMembership,
  syncStateInScope,
  type ClubScope,
} from '../data/queries'
import {
  passwordFingerprint,
  sourceUnchangedSince,
  syncPending,
  syncSource,
  type SyncState,
} from '../lib/password-sync'
import { emitAccountLinksEvent } from '../events'
import { accountLinksEnabled, type MembershipRow } from '../lib/rules'

const logger = createLogger('account_links.password-sync')

function scopeOf(row: { tenantId: string; organizationId: string }): ClubScope {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

type RowState = MembershipRow & SyncState

/** The account's rows with their sync state, each state read in its own club's scope. */
async function statesOfAccount(em: EntityManager, accountId: string): Promise<RowState[]> {
  const states: RowState[] = []
  for (const row of await membershipsOfAccount(em, accountId)) {
    const state = await syncStateInScope(em, scopeOf(row), row.id)
    if (state) states.push({ ...row, passwordSyncedAt: state.passwordSyncedAt })
  }
  return states
}

async function copyInto(container: AwilixContainer, target: MembershipRow, source: MembershipRow): Promise<boolean> {
  try {
    const { result } = await container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, CopyResult>('account_links.password.copy', {
        input: {
          membershipId: target.id,
          source: { membershipId: source.id, tenantId: source.tenantId, organizationId: source.organizationId },
        },
        ctx: jobCommandContext(container, scopeOf(target)),
      })
    if (result.outcome === 'copied') await announceCopy(target)
    return result.outcome === 'copied' || result.outcome === 'already_synced'
  } catch (error: unknown) {
    logger.warn('A linked club keeps its old password until the club job retries', { err: error })
    return false
  }
}

/**
 * After the copy committed: tells the club of `target` that its user's password changed (#1954; `activities` ends that
 * user's calendar feeds). A failed emit is logged, never thrown: the password itself is already copied.
 */
async function announceCopy(target: MembershipRow): Promise<void> {
  try {
    await emitAccountLinksEvent(
      'account_links.password.copied',
      {
        id: target.id,
        tenantId: target.tenantId,
        organizationId: target.organizationId,
        membershipId: target.id,
        userId: target.userId,
      },
      { persistent: true, tenantId: target.tenantId, organizationId: target.organizationId },
    )
  } catch (error: unknown) {
    logger.warn('The copied password was not announced to the linked club', { err: error })
  }
}

/** Copies the own new password of `userId` (club `scope`) into the person's other linked club accounts. */
export async function syncOwnPassword(
  container: AwilixContainer,
  scope: ClubScope,
  userId: string,
  changedAt: Date,
): Promise<{ copied: number; pending: number }> {
  if (!accountLinksEnabled(process.env)) return { copied: 0, pending: 0 }
  const em = container.resolve<EntityManager>('em').fork()
  const own = await ownMembership(em, scope, userId)
  if (!own) return { copied: 0, pending: 0 }
  // The hash the person set: only while nothing wrote the user after the change answered (DD-GA06).
  const user = await em.findOne(
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id', 'passwordHash', 'updatedAt'] },
  )
  if (!user?.passwordHash || !sourceUnchangedSince(user.updatedAt, changedAt)) {
    logger.warn('The own password change could not be confirmed; linked clubs keep their password')
    return { copied: 0, pending: 0 }
  }
  await markPasswordSynced(em, scope, own.id, { at: changedAt, fingerprint: passwordFingerprint(user.passwordHash) })
  let copied = 0
  let pending = 0
  for (const row of await membershipsOfAccount(em, own.accountId)) {
    if (row.id === own.id) continue
    if (await copyInto(container, row, own)) copied += 1
    else pending += 1
  }
  return { copied, pending }
}

/** The club job's sync step: copies the newest own change into every row of club `scope` that still lacks it. */
export async function retryPasswordSyncs(container: AwilixContainer, scope: ClubScope): Promise<number> {
  if (!accountLinksEnabled(process.env)) return 0
  const em = container.resolve<EntityManager>('em').fork()
  let copied = 0
  for (const row of await membershipsOfClub(em, scope)) {
    const states = await statesOfAccount(em, row.accountId)
    const target = states.find((state) => state.id === row.id)
    const source = syncSource(states.filter((state) => state.id !== row.id))
    if (!target || !source || !syncPending(target, source)) continue
    if (await copyInto(container, target, source)) copied += 1
  }
  return copied
}

/** Per linked club for `me`: the time of the own change its user carries (null: none since the link). */
export async function passwordSyncedAtOf(em: EntityManager, row: MembershipRow): Promise<Date | null> {
  return (await syncStateInScope(em, scopeOf(row), row.id))?.passwordSyncedAt ?? null
}
