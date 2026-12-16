// Phase 4 of the guardian account spec (J-GA05, J-GA06, DD-GA10, BR-GA3, BR-GA4, BR-GA10; #1142): merging an existing
// account of another club, and unlinking. Like phase 1, every step starts from a club user resolved in that club's
// scope — the session user, or the subject of a code its route checked on the club's address — reads that user's own
// row, and only then runs the DD-GA03 read of the account's rows (Q-GA01 lists the merge and the unlink among its
// callers); each further read or write runs in one found club's scope. `account_id` never leaves the server.
//
// The merge, end to end:
// 1. `POST merges` on the joining club's address (signed in): the receiving club comes from the address the person
//    typed (the D-024 slug lookup, J-GA05); a `merge` code bound to this user goes to that club's link page.
// 2. `POST merges/requests` on the receiving club's address (signed in): the code is spent, a merge request is opened
//    in the receiving club's scope for the session user, and a six-digit code goes to each account's own address.
// 3. `POST merges/confirm` (signed in there): both codes; the request is the session user's newest one.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { emailHint, hashEmailCode, jobCommandContext, newEmailCode } from '@/modules/foundation'
import { accountLinksErrors } from '../api/errors'
import type { MergeResult, UnlinkResult } from '../commands/memberships'
import { MergeRequest } from '../data/entities'
import { membershipsOfAccount, ownMembership, type ClubScope } from '../data/queries'
import { emitAccountLinksEvent, type AccountLinksEventId } from '../events'
import { MERGE_REQUEST_TTL_MS, handoffAddress, planLink, slugFromClubAddress } from '../lib/rules'
import { assertClubsWritable } from './club-access'
import { clubDisplay, clubForSlug } from './clubs'
import { inspectHandoff, issueHandoff, spendHandoff } from './handoffs'
import { clubUser } from './links'
import { emailOfUser, sendMergeCode, sendMerged, sendUnlinked } from './mails'
import { closeOpenRequests, mergeLocked } from './merge-requests'

const logger = createLogger('account_links.merges')

function forkEm(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

function scopeOf(row: { tenantId: string; organizationId: string }): ClubScope {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

/** Emits one event per row after the commit, each in its own club's scope; a failure is logged, never thrown. */
async function emitRows(
  id: AccountLinksEventId,
  rows: readonly (ClubScope & { membershipId: string; linkedVia: string | null })[],
): Promise<void> {
  for (const row of rows) {
    try {
      await emitAccountLinksEvent(
        id,
        {
          id: row.membershipId,
          tenantId: row.tenantId,
          organizationId: row.organizationId,
          membershipId: row.membershipId,
          linkedVia: row.linkedVia,
        },
        { persistent: true, tenantId: row.tenantId, organizationId: row.organizationId },
      )
    } catch (error: unknown) {
      logger.warn('An account link event could not be emitted', { id, err: error })
    }
  }
}

// --- 1. Start on the joining club's address ---

/**
 * `POST /api/account_links/merges` (J-GA05 steps 1–2): the signed-in user of the joining club `joining` names the
 * receiving club's address. 404 `merge_address_unknown` for an address that names no other club; 409
 * `already_linked` when this user already belongs to an account (unlink first). Answers the receiving club's link page
 * with a `merge` code bound to this user, valid 15 minutes (time to sign in there).
 */
export async function startMerge(
  container: AwilixContainer,
  joining: ClubScope,
  userId: string,
  receivingAddress: string,
): Promise<{ targetAddress: string }> {
  const receiving = await clubForSlug(container, slugFromClubAddress(receivingAddress, process.env))
  if (!receiving || receiving.tenantId === joining.tenantId) return accountLinksErrors.throw('merge_address_unknown')
  // #1262: no merge out of or into a club restricted by its lapsed pilot.
  await assertClubsWritable(container, [joining, receiving])
  const em = forkEm(container)
  if (await ownMembership(em, joining, userId)) return accountLinksErrors.throw('already_linked')
  const display = await clubDisplay(container, receiving, em)
  if (!display.origin) return accountLinksErrors.throw('merge_address_unknown')
  const code = await issueHandoff(container, em, joining, {
    purpose: 'merge',
    host: receiving,
    sourceUserId: userId,
    source: joining,
  })
  return { targetAddress: handoffAddress(display.origin, code) }
}

// --- 2. Open the request on the receiving club's address ---

export type OpenedMerge = {
  /** The joining club's name (the club the person comes from). */
  otherClubName: string
  /** The masked addresses the two codes went to (`a•••@example.com`). */
  receivingEmailHint: string
  joiningEmailHint: string
  expiresAt: string
}

/**
 * `POST /api/account_links/merges/requests` (J-GA05 steps 2–3): the signed-in user of the receiving club `receiving`
 * spends the `merge` code (accepted only on this club's address) and opens a merge request; a code goes to each
 * account's own address. Refused before anything is spent: 409 `already_linked` / `club_already_linked` (BR-GA1,
 * BR-GA2), 429 `merge_locked` within 15 minutes of five wrong attempts. A new request replaces an open one.
 */
export async function openMergeRequest(
  container: AwilixContainer,
  receiving: ClubScope,
  userId: string,
  rawCode: unknown,
): Promise<OpenedMerge> {
  const em = forkEm(container)
  const code = await inspectHandoff(container, em, rawCode, receiving, ['merge'])
  const joining = scopeOf(code)
  const joiningUserId = code.sourceUserId
  if (!joiningUserId || joining.tenantId === receiving.tenantId) return accountLinksErrors.throw('handoff_not_found')
  // #1262: no merge into a club restricted by its lapsed pilot; refused before any code is spent or sent.
  await assertClubsWritable(container, [receiving, joining])
  const now = new Date()
  if (await mergeLocked(em, receiving, { receivingUserId: userId, joiningUserId }, now)) {
    return accountLinksErrors.throw('merge_locked')
  }
  const [receivingUser, joiningUser] = await Promise.all([
    clubUser(em, receiving, userId),
    clubUser(em, joining, joiningUserId),
  ])
  if (!receivingUser || !joiningUser) return accountLinksErrors.throw('handoff_expired')
  const own = await ownMembership(em, receiving, userId)
  const plan = planLink({
    originAccount: own ? await membershipsOfAccount(em, own.accountId) : [],
    invitedUserLinked: (await ownMembership(em, joining, joiningUserId)) !== null,
    invitedTenantId: joining.tenantId,
    newAccountId: randomUUID(),
  })
  if (!plan.ok) return accountLinksErrors.throw(plan.code)
  const [receivingEmail, joiningEmail, receivingDisplay, joiningDisplay] = await Promise.all([
    emailOfUser(em, receiving, userId),
    emailOfUser(em, joining, joiningUserId),
    clubDisplay(container, receiving, em),
    clubDisplay(container, joining, em),
  ])
  if (!receivingEmail || !joiningEmail) return accountLinksErrors.throw('handoff_expired')
  const codes = { receiving: newEmailCode(), joining: newEmailCode() }
  const requestId = randomUUID()
  const expiresAt = new Date(now.getTime() + MERGE_REQUEST_TTL_MS)
  await em.transactional(async (tx) => {
    await spendHandoff(container, tx, rawCode, code)
    await closeOpenRequests(tx, receiving, userId, now)
    tx.persist(
      tx.create(MergeRequest, {
        id: requestId,
        ...receiving,
        accountId: plan.accountId,
        receivingUserId: userId,
        joiningUserId,
        joiningTenantId: joining.tenantId,
        joiningOrganizationId: joining.organizationId,
        codeReceivingHash: hashEmailCode(requestId, codes.receiving),
        codeJoiningHash: hashEmailCode(requestId, codes.joining),
        expiresAt,
        state: 'open',
      }),
    )
    await tx.flush()
  })
  try {
    await sendMergeCode(container, {
      to: receivingEmail,
      code: codes.receiving,
      scope: receiving,
      clubName: receivingDisplay.name,
    })
    await sendMergeCode(container, {
      to: joiningEmail,
      code: codes.joining,
      scope: joining,
      clubName: joiningDisplay.name,
    })
  } catch (error: unknown) {
    // A code that did not leave makes the request useless: close it, so the person starts again.
    await closeOpenRequests(forkEm(container), receiving, userId, new Date())
    throw error
  }
  return {
    otherClubName: joiningDisplay.name,
    receivingEmailHint: emailHint(receivingEmail),
    joiningEmailHint: emailHint(joiningEmail),
    expiresAt: expiresAt.toISOString(),
  }
}

// --- 3. Confirm with both codes ---

/**
 * `POST /api/account_links/merges/confirm` (J-GA05 step 3): both codes for the session user's newest request. 400
 * `merge_code_wrong` (with the attempts left) for a wrong entry, 429 `merge_locked` at the fifth, 410 `merge_expired`,
 * 404 `merge_not_found` without an open request. On success the rows are written, `.merged` is emitted for both, and
 * each account's address gets a confirmation.
 */
export async function confirmMerge(
  container: AwilixContainer,
  receiving: ClubScope,
  userId: string,
  codes: { codeReceiving: unknown; codeJoining: unknown },
): Promise<{ otherClubName: string }> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, MergeResult>('account_links.memberships.merge', {
      input: { receivingUserId: userId, codeReceiving: codes.codeReceiving, codeJoining: codes.codeJoining },
      ctx: jobCommandContext(container, receiving),
    })
  switch (result.outcome) {
    case 'not_found':
      return accountLinksErrors.throw('merge_not_found')
    case 'expired':
      return accountLinksErrors.throw('merge_expired')
    case 'locked':
      return accountLinksErrors.throw('merge_locked')
    case 'wrong':
      return result.locked
        ? accountLinksErrors.throw('merge_locked')
        : accountLinksErrors.throw('merge_code_wrong', { remaining: result.remaining })
    case 'merged':
      break
  }
  const joining = scopeOf(result.joining)
  await emitRows('account_links.membership.merged', [
    { ...scopeOf(result.receiving), membershipId: result.receiving.membershipId, linkedVia: 'origin' },
    { ...joining, membershipId: result.joining.membershipId, linkedVia: 'merge' },
  ])
  const em = forkEm(container)
  const [receivingDisplay, joiningDisplay, receivingEmail, joiningEmail] = await Promise.all([
    clubDisplay(container, receiving, em),
    clubDisplay(container, joining, em),
    emailOfUser(em, receiving, result.receiving.userId),
    emailOfUser(em, joining, result.joining.userId),
  ])
  if (receivingEmail) {
    await sendMerged(container, {
      to: receivingEmail,
      scope: receiving,
      clubName: receivingDisplay.name,
      otherClubName: joiningDisplay.name,
    })
  }
  if (joiningEmail) {
    await sendMerged(container, {
      to: joiningEmail,
      scope: joining,
      clubName: joiningDisplay.name,
      otherClubName: receivingDisplay.name,
    })
  }
  return { otherClubName: joiningDisplay.name }
}

// --- Unlink ---

/**
 * `DELETE /api/account_links/memberships/{id}` (J-GA06, BR-GA10, BR-GA4): removes one row of the caller's own account
 * at the version the caller saw (409 `conflict` otherwise; 404 `membership_not_found` for any other id, D-034), and
 * the last remaining row. Emits `.unlinked` for each removed row and tells each removed club account by e-mail.
 */
export async function unlinkMembership(
  container: AwilixContainer,
  scope: ClubScope,
  userId: string,
  input: { membershipId: string; updatedAt: string },
): Promise<void> {
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, UnlinkResult>('account_links.memberships.unlink', {
      input: { userId, membershipId: input.membershipId, updatedAt: input.updatedAt },
      ctx: jobCommandContext(container, scope),
    })
  await emitRows(
    'account_links.membership.unlinked',
    result.removed.map((row) => ({ ...scopeOf(row), membershipId: row.id, linkedVia: null })),
  )
  const em = forkEm(container)
  for (const row of result.removed) {
    const [email, display] = await Promise.all([
      emailOfUser(em, scopeOf(row), row.userId),
      clubDisplay(container, scopeOf(row), em),
    ])
    if (email) await sendUnlinked(container, { to: email, scope: scopeOf(row), clubName: display.name })
  }
}
