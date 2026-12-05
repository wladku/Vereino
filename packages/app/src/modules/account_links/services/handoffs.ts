// The handoff codes of `account_links` (guardian account spec DD-GA04, DD-GA05, BR-GA6; foundation P-10; #1139): one
// token-link service over `account_links_handoffs`, built in `di.ts`. Single use; a `link-request` lives 15 minutes, a
// `link` or `switch` 60 seconds (`lib/rules.ts`).
//
// System scope (Q-GA01, applied on #1082, 2026-12-02; recorded in `AGENTS.md`): `TokenLinkService.inspect` / `redeem`
// run the one read-only, index-backed lookup of `account_links_handoffs.token_hash` — callers: the peek and redeem
// routes and `link-confirmations` — and every caller compares the row's `host_*` club with the club of the request's
// address (or the session's club) before it reads anything further. Nothing here logs or stores the raw code.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { createTokenLinkService, type TokenLinkService } from '@/modules/foundation'
import { accountLinksErrors } from '../api/errors'
import { Handoff } from '../data/entities'
import type { ClubScope } from '../data/queries'
import { LINK_REQUEST_TTL_MS, handoffCleanupCutoff, handoffTtlMs, type HandoffPurpose } from '../lib/rules'

/** DI token of the handoff service. */
export const ACCOUNT_LINKS_HANDOFFS = 'accountLinks.handoffs'

export type HandoffService = TokenLinkService<Handoff>

export function createHandoffService(): HandoffService {
  // The longest lifetime is the service's; shorter purposes pass their own expiry at issue.
  return createTokenLinkService(Handoff, { use: 'single', ttlMs: LINK_REQUEST_TTL_MS, dedicatedTable: true })
}

export function handoffService(container: AwilixContainer): HandoffService {
  return container.resolve<HandoffService>(ACCOUNT_LINKS_HANDOFFS)
}

export type HandoffSubject = {
  purpose: HandoffPurpose
  host: ClubScope
  sourceUserId?: string | null
  source?: ClubScope | null
  targetMembershipId?: string | null
  invitationLinkId?: string | null
  returnPath?: string | null
}

/** Issues a code of `subject.purpose` in `scope` (the club that owns its subject); returns the raw code once. */
export async function issueHandoff(
  container: AwilixContainer,
  em: EntityManager,
  scope: ClubScope,
  subject: HandoffSubject,
  now: Date = new Date(),
): Promise<string> {
  const issued = await handoffService(container).issue(
    em,
    {
      purpose: subject.purpose,
      hostTenantId: subject.host.tenantId,
      hostOrganizationId: subject.host.organizationId,
      sourceUserId: subject.sourceUserId ?? null,
      sourceTenantId: subject.source?.tenantId ?? null,
      sourceOrganizationId: subject.source?.organizationId ?? null,
      targetMembershipId: subject.targetMembershipId ?? null,
      invitationLinkId: subject.invitationLinkId ?? null,
      returnPath: subject.returnPath ?? null,
    },
    scope,
    { expiresAt: new Date(now.getTime() + handoffTtlMs(subject.purpose)) },
  )
  return issued.rawToken
}

/**
 * The live code of `purposes` whose host is `host`, spending nothing: 404 `handoff_not_found` for an unknown code, one
 * of another club's address or of another purpose (the same answer), 410 `handoff_expired` for an expired or used one.
 */
export async function inspectHandoff(
  container: AwilixContainer,
  em: EntityManager,
  rawCode: unknown,
  host: ClubScope,
  purposes: readonly HandoffPurpose[],
): Promise<Handoff> {
  const inspected = await handoffService(container).inspect(em, rawCode)
  const link = inspected?.view.link
  if (
    !inspected ||
    !link ||
    link.hostTenantId !== host.tenantId ||
    link.hostOrganizationId !== host.organizationId ||
    !purposes.includes(link.purpose)
  ) {
    return accountLinksErrors.throw('handoff_not_found')
  }
  if (inspected.state !== 'active') return accountLinksErrors.throw('handoff_expired')
  return link
}

/** Spends a code in `em`'s transaction; a lost race or an expiry meanwhile answers 410 `handoff_expired`. */
export async function spendHandoff(
  container: AwilixContainer,
  em: EntityManager,
  rawCode: unknown,
  link: Handoff,
): Promise<void> {
  let spent: unknown
  try {
    spent = await handoffService(container).redeem(em, rawCode, {
      scope: { tenantId: link.tenantId, organizationId: link.organizationId },
    })
  } catch (error: unknown) {
    const code: unknown = isCrudHttpError(error) ? error.body.code : null
    if (code === 'token_link_used' || code === 'token_link_expired') await accountLinksErrors.throw('handoff_expired')
    throw error
  }
  if (!spent) await accountLinksErrors.throw('handoff_not_found')
}

/** `account_links:cleanup`: deletes the club's codes used or expired 24 hours ago or earlier; returns the count. */
export async function purgeHandoffs(em: EntityManager, scope: ClubScope, now: Date): Promise<number> {
  const cutoff = handoffCleanupCutoff(now)
  return em.nativeDelete(Handoff, {
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    $or: [{ expiresAt: { $lte: cutoff } }, { usedAt: { $lte: cutoff } }, { deletedAt: { $lte: cutoff } }],
  })
}
