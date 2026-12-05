// The reads of `account_links_memberships` (guardian account spec DD-GA03, *Users* → System scope; #1139).
//
// System scope (Q-GA01, applied by default on #1082, 2026-12-02; recorded in `AGENTS.md`): `membershipsOfAccount` is
// the one read of the table across clubs. Its `accountId` always comes from a row read in one club's scope for a user
// resolved there (the session user, the user a sign-in in progress authenticated, or the subject of a command or
// contributor of that club), and it returns ids and scope only; every further step works in one found club's scope.
// `baselineCount` is the shell-only, counts-only baseline of `account_links status --baseline`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { MembershipRow } from '../lib/rules'
import { Membership } from './entities'

export type ClubScope = { tenantId: string; organizationId: string }

const ROW_FIELDS = ['id', 'tenantId', 'organizationId', 'userId', 'accountId'] as const

function rowOf(membership: Pick<Membership, (typeof ROW_FIELDS)[number]>): MembershipRow {
  return {
    id: membership.id,
    tenantId: membership.tenantId,
    organizationId: membership.organizationId,
    userId: membership.userId,
    accountId: membership.accountId,
  }
}

/** The membership row of `userId` in its own club's scope, or null (a single-club person has none, BR-GA4). */
export async function ownMembership(
  em: EntityManager,
  scope: ClubScope,
  userId: string,
): Promise<MembershipRow | null> {
  const row = await em.findOne(
    Membership,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, userId },
    { fields: [...ROW_FIELDS] },
  )
  return row ? rowOf(row) : null
}

/** One membership of a club by id, in that club's scope. */
export async function membershipInScope(
  em: EntityManager,
  scope: ClubScope,
  membershipId: string,
): Promise<MembershipRow | null> {
  const row = await em.findOne(
    Membership,
    { id: membershipId, tenantId: scope.tenantId, organizationId: scope.organizationId },
    { fields: [...ROW_FIELDS] },
  )
  return row ? rowOf(row) : null
}

/** The version (`updated_at`) of one row, read in its own club's scope; null when it is gone (phase 4, #1142). */
export async function membershipUpdatedAt(
  em: EntityManager,
  row: Pick<MembershipRow, 'id' | 'tenantId' | 'organizationId'>,
): Promise<Date | null> {
  const found = await em.findOne(
    Membership,
    { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
    { fields: ['id', 'updatedAt'] },
  )
  return found?.updatedAt ?? null
}

/** The rows of a club whose ids are listed, in that club's scope. */
export async function membershipsOfUsers(
  em: EntityManager,
  scope: ClubScope,
  userIds: readonly string[],
): Promise<MembershipRow[]> {
  if (userIds.length === 0) return []
  const rows = await em.find(
    Membership,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, userId: { $in: [...userIds] } },
    { fields: [...ROW_FIELDS] },
  )
  return rows.map(rowOf)
}

/** Every row of a club (its account ids), in that club's scope. */
export async function membershipsOfClub(em: EntityManager, scope: ClubScope): Promise<MembershipRow[]> {
  const rows = await em.find(
    Membership,
    { tenantId: scope.tenantId, organizationId: scope.organizationId },
    { fields: [...ROW_FIELDS] },
  )
  return rows.map(rowOf)
}

/**
 * DD-GA03 — the one system-scope read: the rows of one account, ids and scope only, ordered by id. The caller took
 * `accountId` from a row it read in one club's scope (see the file header).
 */
export async function membershipsOfAccount(em: EntityManager, accountId: string): Promise<MembershipRow[]> {
  const rows = await em.find(Membership, { accountId }, { fields: [...ROW_FIELDS], orderBy: { id: 'asc' } })
  return rows.map(rowOf)
}

/** BR-GA3: the transaction-level advisory lock on one account; must run inside the writing transaction. */
export async function lockAccount(em: EntityManager, accountId: string): Promise<void> {
  if (!em.isInTransaction()) throw new Error('[internal] lockAccount must run inside a transaction (BR-GA3)')
  await em.getConnection().execute('select pg_advisory_xact_lock(hashtext(?))', [`account_links:${accountId}`])
}

/** Deletes rows by id, each in its own club's scope (BR-GA11); returns the number deleted. */
export async function deleteMemberships(em: EntityManager, rows: readonly MembershipRow[]): Promise<number> {
  let deleted = 0
  for (const row of rows) {
    deleted += await em.nativeDelete(Membership, {
      id: row.id,
      tenantId: row.tenantId,
      organizationId: row.organizationId,
    })
  }
  return deleted
}

/** Counts of `account_links status`: rows and accounts with at least two rows. Counts only. */
export async function statusCounts(em: EntityManager): Promise<{ memberships: number; accounts: number }> {
  const result = await em
    .getConnection()
    .execute<{ memberships: string; accounts: string }[]>(
      'select count(*)::text as memberships, count(distinct account_id)::text as accounts from account_links_memberships',
    )
  return { memberships: Number(result[0]?.memberships ?? 0), accounts: Number(result[0]?.accounts ?? 0) }
}

/**
 * The phase 1 baseline (*Overview*): the number of e-mail hashes with a live user in at least two tenants. Shell only,
 * run once while the switch is still off; counts only, nothing else leaves.
 */
export async function baselineCount(em: EntityManager): Promise<number> {
  const result = await em.getConnection().execute<{ count: string }[]>(
    `select count(*)::text as count from (
       select email_hash from users
       where deleted_at is null and email_hash is not null and tenant_id is not null
       group by email_hash having count(distinct tenant_id) >= 2
     ) as shared`,
  )
  return Number(result[0]?.count ?? 0)
}

/**
 * BR-GA4 after a club deletion (BR-GA11): the deletion removed the club's rows with its tables, so every account it
 * left with one row is found by that shape alone — a row with no other row of its account — and deleted in the
 * deletion's transaction. Ids and scope only are returned (no personal data exists in the table).
 */
export async function deleteLoneRows(em: EntityManager): Promise<MembershipRow[]> {
  const rows = await em
    .getConnection()
    .execute<{ id: string; tenant_id: string; organization_id: string; user_id: string; account_id: string }[]>(
      `delete from account_links_memberships m
      where not exists (
        select 1 from account_links_memberships o where o.account_id = m.account_id and o.id <> m.id
      )
      returning id, tenant_id, organization_id, user_id, account_id`,
    )
  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    userId: row.user_id,
    accountId: row.account_id,
  }))
}

/** The password sync state of one row, in its own club's scope (guardian account spec BR-GA8; #1140). */
export async function syncStateInScope(
  em: EntityManager,
  scope: ClubScope,
  membershipId: string,
): Promise<{
  id: string
  accountId: string
  userId: string
  passwordSyncedAt: Date | null
  passwordFingerprint: string | null
} | null> {
  const row = await em.findOne(
    Membership,
    { id: membershipId, tenantId: scope.tenantId, organizationId: scope.organizationId },
    { fields: ['id', 'accountId', 'userId', 'passwordSyncedAt', 'passwordFingerprint'] },
  )
  return row
    ? {
        id: row.id,
        accountId: row.accountId,
        userId: row.userId,
        passwordSyncedAt: row.passwordSyncedAt ?? null,
        passwordFingerprint: row.passwordFingerprint ?? null,
      }
    : null
}

/**
 * Records the own change one row's club user carries — its time and the fingerprint of its hash — in that row's club
 * scope (BR-GA8, DD-GA06; #1140).
 */
export async function markPasswordSynced(
  em: EntityManager,
  scope: ClubScope,
  membershipId: string,
  sync: { at: Date; fingerprint: string },
): Promise<void> {
  await em.nativeUpdate(
    Membership,
    { id: membershipId, tenantId: scope.tenantId, organizationId: scope.organizationId },
    { passwordSyncedAt: sync.at, passwordFingerprint: sync.fingerprint, updatedAt: new Date() },
  )
}
