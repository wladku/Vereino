// Raw SQL of `people` (engineering standards S5.8: raw SQL lives only in a module's `data/queries.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import { peopleErrors } from '../api/errors'
import { bulkInvitationLockKey } from '../lib/bulk-invitations'

/** The parts of the `pg` pool the lock uses (the driver's own types are not a dependency of the app). */
type LockClient = {
  query(sql: string, params: readonly unknown[]): Promise<{ rows: { locked?: boolean }[] }>
  release(): void
}
type LockPool = { connect(): Promise<LockClient> }

/**
 * Runs `fn` while holding the club's bulk invitation lock (family invitations spec DD-FI04; #1846): a session-level
 * advisory lock on `people:bulk-invite:{organizationId}`, taken on one reserved connection before `fn` and released in
 * `finally`, so every transaction `fn` opens (each `createPersonAccount` runs three) runs under it. Another holder
 * answers 423 `bulk_invitation_running` at once, without waiting. The key names the organization explicitly.
 */
export async function withBulkInvitationLock<T>(
  em: EntityManager,
  organizationId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const key = bulkInvitationLockKey(organizationId)
  const pool = (await em.getConnection().getNativeClient()) as unknown as LockPool
  const client = await pool.connect()
  try {
    const taken = await client.query('select pg_try_advisory_lock(hashtextextended($1, 0)) as locked', [key])
    if (!taken.rows[0]?.locked) return await peopleErrors.throw('bulk_invitation_running')
    try {
      return await fn()
    } finally {
      await client.query('select pg_advisory_unlock(hashtextextended($1, 0))', [key])
    }
  } finally {
    client.release()
  }
}
