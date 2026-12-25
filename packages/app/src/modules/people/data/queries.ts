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

/** A user and the instant from which its traces count (the start of a role, #1950). */
export type TraceStart = { userId: string; since: Date }

/** The first traces of a user on or after a start, with the scope of the user's account. */
export type UserTraceRow = {
  tenantId: string
  organizationId: string
  userId: string
  /** The earliest action log entry by the user as actor, accepted consent or kept session on or after the start. */
  activityAt: Date | string | null
  /** The account's last sign-in when it is on or after the start. */
  lastLoginAt: Date | string | null
}

/**
 * The first traces of activity of each user of `starts` on or after its start (the sign-in milestones of a club's
 * first steps, #1950): the earliest `action_logs` entry with the user as actor in the club's tenant, the earliest
 * `user_consents` grant and the earliest `sessions` row (deleted rows included), and the account's `last_login_at`
 * when it is on or after the start. Only users of the club's own tenant and organization are read (deleted ones
 * included); only instants and ids leave, no e-mail. Reads only unencrypted `action_logs` columns
 * (lesson `action-log-columns-encrypted-at-rest`).
 */
export async function userTracesSince(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  starts: readonly TraceStart[],
): Promise<UserTraceRow[]> {
  if (starts.length === 0) return []
  const values = starts.map(() => '(?::uuid, ?::timestamptz)').join(', ')
  const rows = await em.execute<
    Array<{
      tenant_id: string
      organization_id: string
      user_id: string
      activity_at: Date | string | null
      last_login_at: Date | string | null
    }>
  >(
    `select u.tenant_id, u.organization_id, s.user_id,
            least(
              (select min(a.created_at)
                 from action_logs a
                where a.actor_user_id = s.user_id and a.tenant_id = u.tenant_id and a.created_at >= s.since),
              (select min(c.granted_at)
                 from user_consents c
                where c.user_id = s.user_id and c.granted_at >= s.since),
              (select min(x.created_at)
                 from sessions x
                where x.user_id = s.user_id and x.created_at >= s.since)
            ) as activity_at,
            case when u.last_login_at >= s.since then u.last_login_at end as last_login_at
       from (values ${values}) as s(user_id, since)
       join users u on u.id = s.user_id and u.tenant_id = ? and u.organization_id = ?`,
    [...starts.flatMap((start) => [start.userId, start.since]), scope.tenantId, scope.organizationId],
  )
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    userId: row.user_id,
    activityAt: row.activity_at,
    lastLoginAt: row.last_login_at,
  }))
}
