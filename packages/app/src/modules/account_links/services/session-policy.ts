// The `foundation.sessionPolicy` hook of `account_links` (guardian account spec DD-GA07, BR-GA7; #1139): the second
// factor and the staff session follow the strictest role the person holds in any linked club. For a user resolved in
// its own club (the user a sign-in authenticated, the session user, the subject of a redeemed code), it reads the
// user's own row, then the account's rows (DD-GA03), and evaluates each other club's user in that club's scope: RBAC
// for `foundation.second_factor.required`, and the user's live role names for `isStaffAccount`. Nothing about another
// club leaves this file but the two booleans. Errors propagate: foundation fails closed.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Session, UserRole } from '@open-mercato/core/modules/auth/data/entities'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { SECOND_FACTOR_REQUIRED_FEATURE } from '@vereino/core'
import type { LinkedSessionRule, SessionPolicy, SessionPolicyScope } from '@/modules/foundation'
import { membershipsOfAccount, ownMembership } from '../data/queries'
import { strictestRule, type LinkedStanding, type MembershipRow, type SessionRule } from '../lib/rules'
import { clubUser } from './links'

/** The other rows of the user's account, or none for an unlinked user. */
async function otherRows(em: EntityManager, userId: string, scope: SessionPolicyScope): Promise<MembershipRow[]> {
  const own = await ownMembership(em, scope, userId)
  if (!own) return []
  return (await membershipsOfAccount(em, own.accountId)).filter((row) => row.id !== own.id)
}

/** One club user, named with its own club's scope. */
export type ClubUserRef = { tenantId: string; organizationId: string; userId: string }

async function standingOf(container: AwilixContainer, em: EntityManager, row: ClubUserRef): Promise<LinkedStanding> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  if (!(await clubUser(em, scope, row.userId))) return { secondFactorRequired: false, roles: [] }
  const rbac = container.resolve<RbacService>('rbacService')
  const [secondFactorRequired, links] = await Promise.all([
    rbac.userHasAllFeatures(row.userId, [SECOND_FACTOR_REQUIRED_FEATURE], scope),
    findWithDecryption(
      em,
      UserRole,
      { user: row.userId, deletedAt: null, role: { deletedAt: null, tenantId: row.tenantId } },
      { populate: ['role'] },
      scope,
    ),
  ])
  return { secondFactorRequired, roles: links.map((link) => link.role.name) }
}

/** BR-GA7: the strictest rule of the given club users, each evaluated in its own club's scope. */
export async function strictestRuleOf(
  container: AwilixContainer,
  em: EntityManager,
  users: readonly ClubUserRef[],
): Promise<SessionRule> {
  const standings: LinkedStanding[] = []
  for (const user of users) standings.push(await standingOf(container, em, user))
  return strictestRule(standings)
}

/** Ends every session of the given club users, in `em`'s transaction. Returns the count. */
export async function endSessionsOf(em: EntityManager, users: readonly ClubUserRef[]): Promise<number> {
  let ended = 0
  for (const user of users) ended += await em.nativeDelete(Session, { user: user.userId })
  return ended
}

export function createSessionPolicy(container: AwilixContainer): SessionPolicy {
  return {
    async linkedRule(userId, scope): Promise<LinkedSessionRule> {
      const em = container.resolve<EntityManager>('em').fork()
      const rows = await otherRows(em, userId, scope)
      if (rows.length === 0) return { secondFactorRequired: false, staff: false }
      return strictestRuleOf(container, em, rows)
    },
    async endLinkedSessions(em, userId, scope) {
      return endSessionsOf(em, await otherRows(em, userId, scope))
    },
  }
}
