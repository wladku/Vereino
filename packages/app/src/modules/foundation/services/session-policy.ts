// The optional session-policy hook (guardian account spec DD-GA07, BR-GA7; #1139). A person may hold accounts in several
// clubs linked into one account (`account_links`); the second factor and the staff idle timeout then follow the
// strictest role the person holds in any linked club. Foundation never imports that module: `account_links` registers
// this hook under `foundation.sessionPolicy`, and foundation ORs its answer into its own rules — the second-factor
// requirement (`second-factor/requirement.ts`), the staff session at sign-in and on activity (`staff-session.ts`), and
// the role sync that ends sessions when a stricter role arrives (`roles.ts`). Without the module nothing changes. A
// failing hook throws: every caller fails closed (no session, or a refused sign-in).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'

/** DI token of the hook (optional; read with `hasRegistration`). */
export const SESSION_POLICY_TOKEN = 'foundation.sessionPolicy'

export type SessionPolicyScope = { tenantId: string; organizationId: string }

/** What the person's other linked club accounts require. */
export type LinkedSessionRule = { secondFactorRequired: boolean; staff: boolean }

export type SessionPolicy = {
  /** The rule of the user's other linked club accounts (each evaluated in its own club); none for an unlinked user. */
  linkedRule(userId: string, scope: SessionPolicyScope): Promise<LinkedSessionRule>
  /**
   * Ends the sessions of the user's other linked club accounts, in `em`'s transaction: the user gained the
   * second-factor requirement in its club, so no session of the person may stay unchallenged. Returns the count.
   */
  endLinkedSessions(em: EntityManager, userId: string, scope: SessionPolicyScope): Promise<number>
}

const NO_RULE: LinkedSessionRule = { secondFactorRequired: false, staff: false }

function fullScope(scope: { tenantId?: string | null; organizationId?: string | null }): SessionPolicyScope | null {
  return scope.tenantId && scope.organizationId
    ? { tenantId: scope.tenantId, organizationId: scope.organizationId }
    : null
}

function policyOf(container: AwilixContainer): SessionPolicy | null {
  return container.hasRegistration(SESSION_POLICY_TOKEN) ? container.resolve<SessionPolicy>(SESSION_POLICY_TOKEN) : null
}

/** The linked rule of `userId`, or none without the hook or without a club scope. Throws when the hook fails. */
export async function linkedSessionRule(
  container: AwilixContainer,
  userId: string,
  scope: { tenantId?: string | null; organizationId?: string | null },
): Promise<LinkedSessionRule> {
  const policy = policyOf(container)
  const club = fullScope(scope)
  if (!policy || !club) return NO_RULE
  return policy.linkedRule(userId, club)
}

/** Ends the sessions of the user's other linked club accounts (none without the hook). */
export async function endLinkedSessions(
  container: AwilixContainer,
  em: EntityManager,
  userId: string,
  scope: { tenantId?: string | null; organizationId?: string | null },
): Promise<number> {
  const policy = policyOf(container)
  const club = fullScope(scope)
  if (!policy || !club) return 0
  return policy.endLinkedSessions(em, userId, club)
}
