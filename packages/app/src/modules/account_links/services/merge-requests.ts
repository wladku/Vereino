// The merge requests of a club (guardian account spec *Data Models* → `account_links_merge_requests`, J-GA05, Q-GA03;
// phase 4, #1142), always read and written in the receiving club's scope and found by the session user, never by an id
// from a request.
import type { EntityManager } from '@mikro-orm/postgresql'
import { MergeRequest } from '../data/entities'
import type { ClubScope } from '../data/queries'
import { handoffCleanupCutoff, mergeRequestStanding } from '../lib/rules'

/**
 * Whether a merge between these users is locked at `now`: a request of the receiving user, or one naming the joining
 * user, was closed by five wrong attempts less than 15 minutes ago (J-GA05 step 4).
 */
export async function mergeLocked(
  em: EntityManager,
  scope: ClubScope,
  users: { receivingUserId: string; joiningUserId: string },
  now: Date,
): Promise<boolean> {
  const closed = await em.find(
    MergeRequest,
    {
      ...scope,
      deletedAt: null,
      state: 'closed',
      $or: [{ receivingUserId: users.receivingUserId }, { joiningUserId: users.joiningUserId }],
    },
    { fields: ['id', 'state', 'attempts', 'expiresAt', 'endedAt'] },
  )
  return closed.some(
    (request) =>
      mergeRequestStanding(
        {
          state: request.state,
          attempts: request.attempts,
          expiresAt: request.expiresAt,
          endedAt: request.endedAt ?? null,
        },
        now,
      ) === 'locked',
  )
}

/** Closes the receiving user's open requests (a new request replaces them); returns the count. */
export async function closeOpenRequests(
  em: EntityManager,
  scope: ClubScope,
  receivingUserId: string,
  now: Date,
): Promise<number> {
  return em.nativeUpdate(
    MergeRequest,
    { ...scope, receivingUserId, state: 'open', deletedAt: null },
    { state: 'closed', endedAt: now, updatedAt: now },
  )
}

/** `account_links:cleanup`: deletes the club's requests that ended or expired 24 hours ago or earlier (Q-GA03). */
export async function purgeMergeRequests(em: EntityManager, scope: ClubScope, now: Date): Promise<number> {
  const cutoff = handoffCleanupCutoff(now)
  return em.nativeDelete(MergeRequest, {
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    $or: [{ endedAt: { $lte: cutoff } }, { expiresAt: { $lte: cutoff } }],
  })
}
