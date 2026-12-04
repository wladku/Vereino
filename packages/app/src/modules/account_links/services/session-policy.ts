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
import { strictestRule, type LinkedStanding, type MembershipRow } from '../lib/rules'
import { clubUser } from './links'

/** The other rows of the user's account, or none for an unlinked user. */
async function otherRows(em: EntityManager, userId: string, scope: SessionPolicyScope): Promise<MembershipRow[]> {
  const own = await ownMembership(em, scope, userId)
  if (!own) return []
  return (await membershipsOfAccount(em, own.accountId)).filter((row) => row.id !== own.id)
}

async function standingOf(container: AwilixContainer, em: EntityManager, row: MembershipRow): Promise<LinkedStanding> {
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

export function createSessionPolicy(container: AwilixContainer): SessionPolicy {
  return {
    async linkedRule(userId, scope): Promise<LinkedSessionRule> {
      const em = container.resolve<EntityManager>('em').fork()
      const rows = await otherRows(em, userId, scope)
      if (rows.length === 0) return { secondFactorRequired: false, staff: false }
      const standings: LinkedStanding[] = []
      for (const row of rows) standings.push(await standingOf(container, em, row))
      return strictestRule(standings)
    },
    async endLinkedSessions(em, userId, scope) {
      let ended = 0
      for (const row of await otherRows(em, userId, scope)) {
        ended += await em.nativeDelete(Session, { user: row.userId })
      }
      return ended
    },
  }
}
