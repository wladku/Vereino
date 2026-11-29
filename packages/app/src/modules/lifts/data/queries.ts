// Raw statements of `lifts` (parent lifts spec LF-D04, LF-D06; #922).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { LiftsScope } from '../services/directory'

/**
 * Changes an offer's `seats_taken` by `delta` with a targeted update that leaves `updated_at` alone (LF-D04: an
 * acceptance never makes the driver's next edit conflict). The caller holds the offer's row lock; the check constraint
 * refuses a result outside `0..seats`.
 */
export async function adjustSeatsTaken(
  em: EntityManager,
  scope: LiftsScope,
  offerId: string,
  delta: number,
): Promise<void> {
  if (delta === 0) return
  await em.execute(
    'update "lifts_offers" set "seats_taken" = "seats_taken" + ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?',
    [delta, offerId, scope.tenantId, scope.organizationId],
  )
}

/**
 * Whether the action log already records that `userId` saw the counterpart's phone of the lift `requestId` (REQ-LF06:
 * only the first reveal per lift and viewer is logged). Reads the unencrypted columns only (lesson
 * `action-log-columns-encrypted-at-rest`).
 */
export async function phoneRevealLogged(
  em: EntityManager,
  scope: LiftsScope,
  requestId: string,
  userId: string,
): Promise<boolean> {
  const rows = await em.execute<Array<{ found: number }>>(
    'select 1 as found from "action_logs" where "resource_kind" = ? and "resource_id" = ? and "actor_user_id" = ? and "tenant_id" = ? and "organization_id" = ? limit 1',
    ['lifts.phone_reveal', requestId, userId, scope.tenantId, scope.organizationId],
  )
  return rows.length > 0
}
