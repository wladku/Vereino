// The cross-club steps of phase 1 (guardian account spec J-GA01, J-GA02, BR-GA1…BR-GA6, DD-GA03…DD-GA06, DD-GA09;
// #1139). Each step starts from a club user resolved in that club's scope — the session user, or the subject of a
// redeemed code — reads that user's own membership row, and only then runs the DD-GA03 read of the account's rows; each
// further read or write runs in one found club's scope. The invitation's raw token never leaves the invited club's
// address (DD-GA09): the origin club sees only a `link-request` code. E-mails are compared by `email_hash`, never
// decrypted across clubs. Responses about other clubs carry only their display data; `account_id` never leaves.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import type { AccountLinkContribution } from '../../people/services/invitation-links'
import { accountLinksErrors } from '../api/errors'
import type { Handoff } from '../data/entities'
import {
  membershipInScope,
  membershipUpdatedAt,
  membershipsOfAccount,
  ownMembership,
  type ClubScope,
} from '../data/queries'
import {
  handoffAddress,
  orderClubs,
  planLink,
  slugFromClubAddress,
  type HandoffPurpose,
  type MembershipRow,
} from '../lib/rules'
import { assertClubsWritable } from './club-access'
import { clubDisplay, clubForSlug, type ClubDisplay } from './clubs'
import { inspectHandoff, issueHandoff, spendHandoff } from './handoffs'
import { passwordSyncedAtOf } from './password-sync'

const PEOPLE_CONTRIBUTION = 'people.accountLinkContribution'

export function peopleContribution(container: AwilixContainer): AccountLinkContribution | null {
  return container.hasRegistration(PEOPLE_CONTRIBUTION)
    ? container.resolve<AccountLinkContribution>(PEOPLE_CONTRIBUTION)
    : null
}

function forkEm(container: AwilixContainer): EntityManager {
  return container.resolve<EntityManager>('em').fork()
}

/** A live platform user of one club, read in that club's scope (id, e-mail hash, password hash). */
export async function clubUser(
  em: EntityManager,
  scope: ClubScope,
  userId: string,
): Promise<{ id: string; emailHash: string | null; passwordHash: string | null; isConfirmed: boolean } | null> {
  const user = await em.findOne(
    User,
    { id: userId, tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null },
    { fields: ['id', 'emailHash', 'passwordHash', 'isConfirmed'] },
  )
  return user
    ? {
        id: user.id,
        emailHash: user.emailHash ?? null,
        passwordHash: user.passwordHash ?? null,
        isConfirmed: user.isConfirmed,
      }
    : null
}

function scopeOf(row: { tenantId: string; organizationId: string }): ClubScope {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

function sourceOf(link: Handoff): { userId: string; scope: ClubScope } | null {
  if (!link.sourceUserId || !link.sourceTenantId || !link.sourceOrganizationId) return null
  return {
    userId: link.sourceUserId,
    scope: { tenantId: link.sourceTenantId, organizationId: link.sourceOrganizationId },
  }
}

// --- Link request (on the invited club's address, sessionless) ---

/**
 * `POST /api/account_links/link-requests` (J-GA01 step 3): the invited club `host` records a `link-request` code for
 * the club the person typed and answers its link page there. Null — one answer for every cause — when the invitation
 * is unknown, invalid or of another club, or the address names no other club (`link-requests` must answer alike for
 * every invitation and address, *Security*).
 */
export async function createLinkRequest(
  container: AwilixContainer,
  host: ClubScope,
  input: { invitationToken: string; originAddress: string },
): Promise<{ targetAddress: string } | null> {
  const people = peopleContribution(container)
  if (!people) return null
  const invitation = await people.peekInvitationForLink(input.invitationToken)
  if (!invitation || invitation.tenantId !== host.tenantId || invitation.organizationId !== host.organizationId) {
    return null
  }
  const origin = await clubForSlug(container, slugFromClubAddress(input.originAddress, process.env))
  if (!origin || origin.tenantId === host.tenantId) return null
  const em = forkEm(container)
  const display = await clubDisplay(container, origin, em)
  if (!display.origin) return null
  const code = await issueHandoff(container, em, host, {
    purpose: 'link-request',
    host: origin,
    invitationLinkId: invitation.invitationLinkId,
  })
  return { targetAddress: handoffAddress(display.origin, code) }
}

// --- Peek (sessionless, on the code's host) ---

export type HandoffPeek = {
  purpose: HandoffPurpose
  /** The first name of the account the code signs in as (`link`, `switch`); null for a `link-request` or `merge`. */
  firstName: string | null
  /**
   * The club the code concerns: the inviting club of a `link-request`, the joining club of a `merge` (phase 4), else
   * the host club.
   */
  clubName: string
  clubShortName: string
  /** The club whose address the page runs at (QA of #1146: the person must see where they confirm). */
  hostClubName: string
  /** The club the person comes from: the source club of a `link` or `switch` code; null for the others. */
  otherClubName: string | null
}

/** The user a `link` or `switch` code signs in as, in the host club's scope; null when it is gone. */
async function targetUserOf(container: AwilixContainer, em: EntityManager, link: Handoff): Promise<string | null> {
  const scope = scopeOf(link)
  if (link.purpose === 'switch') {
    if (!link.targetMembershipId) return null
    return (await membershipInScope(em, scope, link.targetMembershipId))?.userId ?? null
  }
  const people = peopleContribution(container)
  if (!people || !link.invitationLinkId) return null
  return (await people.invitationForLink(em, scope, link.invitationLinkId))?.userId ?? null
}

/** `GET /api/account_links/handoffs/peek` (DD-GA05): what the "Continue as …" page shows; spends nothing. */
export async function peekHandoff(container: AwilixContainer, host: ClubScope, rawCode: unknown): Promise<HandoffPeek> {
  const em = forkEm(container)
  const link = await inspectHandoff(container, em, rawCode, host, ['link-request', 'link', 'switch', 'merge'])
  const display: ClubDisplay = await clubDisplay(container, scopeOf(link), em)
  const purpose = link.purpose
  const names = { clubName: display.name, clubShortName: display.shortName }
  // A `link-request` and a `merge` (phase 4, #1142) ask the signed-in person of this club to confirm; the code's row
  // lives in the other club, which the page names.
  if (purpose === 'link-request' || purpose === 'merge') {
    const hostDisplay = await clubDisplay(container, host, em)
    return { purpose, firstName: null, ...names, hostClubName: hostDisplay.name, otherClubName: null }
  }
  const userId = await targetUserOf(container, em, link)
  if (!userId) return accountLinksErrors.throw('handoff_expired')
  const firstName = (await peopleContribution(container)?.firstNameOfUser(em, scopeOf(link), userId)) ?? null
  const source = sourceOf(link)
  const otherClubName = source ? (await clubDisplay(container, source.scope, em)).name || null : null
  return { purpose, firstName, ...names, hostClubName: display.name, otherClubName }
}

// --- Link confirmation (on the origin club's address, signed in) ---

/**
 * `POST /api/account_links/link-confirmations` (J-GA01 step 5): the signed-in user of the origin club `origin` confirms
 * the invited club's `link-request`. BR-GA5: the invitation must still be valid and both users must have the same
 * e-mail hash (403 `email_mismatch`, nothing written); BR-GA1 / BR-GA2 are checked before anything is spent. Spends
 * the request and answers the invited club's page with a `link` code bound to this user.
 */
export async function confirmLink(
  container: AwilixContainer,
  origin: ClubScope,
  userId: string,
  rawCode: unknown,
): Promise<{ targetAddress: string }> {
  const em = forkEm(container)
  const request = await inspectHandoff(container, em, rawCode, origin, ['link-request'])
  const invited = scopeOf(request)
  const people = peopleContribution(container)
  const invitation =
    people && request.invitationLinkId ? await people.invitationForLink(em, invited, request.invitationLinkId) : null
  if (!invitation) return accountLinksErrors.throw('handoff_expired')
  const [originUser, invitedUser] = await Promise.all([
    clubUser(em, origin, userId),
    clubUser(em, invited, invitation.userId),
  ])
  if (!originUser?.emailHash || !invitedUser?.emailHash || originUser.emailHash !== invitedUser.emailHash) {
    return accountLinksErrors.throw('email_mismatch')
  }
  await assertLinkable(em, { origin, userId, invited, invitedUserId: invitation.userId })
  // #1262: no link into a club restricted by its lapsed pilot; refused before the request is spent.
  await assertClubsWritable(container, [origin, invited])
  const display = await clubDisplay(container, invited, em)
  if (!display.origin) return accountLinksErrors.throw('handoff_expired')
  const code = await em.transactional(async (tx) => {
    await spendHandoff(container, tx, rawCode, request)
    return issueHandoff(container, tx, invited, {
      purpose: 'link',
      host: invited,
      sourceUserId: userId,
      source: origin,
      invitationLinkId: request.invitationLinkId,
    })
  })
  return { targetAddress: handoffAddress(display.origin, code) }
}

/** BR-GA1, BR-GA2 for a link of `invitedUserId` (club `invited`) to the account of `userId` (club `origin`). */
export async function assertLinkable(
  em: EntityManager,
  input: { origin: ClubScope; userId: string; invited: ClubScope; invitedUserId: string },
): Promise<void> {
  const own = await ownMembership(em, input.origin, input.userId)
  const account = own ? await membershipsOfAccount(em, own.accountId) : []
  const invitedRow = await ownMembership(em, input.invited, input.invitedUserId)
  const plan = planLink({
    originAccount: account,
    invitedUserLinked: invitedRow !== null,
    invitedTenantId: input.invited.tenantId,
    newAccountId: '',
  })
  if (!plan.ok) await accountLinksErrors.throw(plan.code)
}

// --- Switch (signed in on the source club's address) ---

/**
 * `POST /api/account_links/handoffs` (J-GA02): a `switch` code for another membership of the caller's own account,
 * issued in the target club's scope; 404 `membership_not_found` for any other id (D-034).
 */
export async function issueSwitch(
  container: AwilixContainer,
  source: ClubScope,
  userId: string,
  input: { targetMembershipId: string; returnPath: string | null },
): Promise<{ targetAddress: string }> {
  const em = forkEm(container)
  const own = await ownMembership(em, source, userId)
  const target = own
    ? (await membershipsOfAccount(em, own.accountId)).find(
        (row) => row.id === input.targetMembershipId && row.tenantId !== source.tenantId,
      )
    : undefined
  if (!target) return accountLinksErrors.throw('membership_not_found')
  const display = await clubDisplay(container, scopeOf(target), em)
  if (!display.origin) return accountLinksErrors.throw('membership_not_found')
  const code = await issueHandoff(container, em, scopeOf(target), {
    purpose: 'switch',
    host: scopeOf(target),
    sourceUserId: userId,
    source,
    targetMembershipId: target.id,
    returnPath: input.returnPath,
  })
  return { targetAddress: handoffAddress(display.origin, code) }
}

/**
 * Spends a `switch` code on its host club's address and answers the user to sign in as: the target membership must
 * still be in the same account as the source user's own row (an unlink or a deletion meanwhile ends the code).
 */
export async function redeemSwitch(
  container: AwilixContainer,
  host: ClubScope,
  rawCode: unknown,
): Promise<{ userId: string; returnPath: string | null }> {
  const em = forkEm(container)
  const link = await inspectHandoff(container, em, rawCode, host, ['switch'])
  const source = sourceOf(link)
  const target = link.targetMembershipId ? await membershipInScope(em, host, link.targetMembershipId) : null
  const sourceRow = source ? await ownMembership(em, source.scope, source.userId) : null
  if (!target || !sourceRow || sourceRow.accountId !== target.accountId) {
    return accountLinksErrors.throw('handoff_expired')
  }
  await em.transactional((tx) => spendHandoff(container, tx, rawCode, link))
  return { userId: target.userId, returnPath: link.returnPath ?? null }
}

// --- Me ---

export type LinkedClub = {
  membershipId: string
  name: string
  shortName: string
  accent: ClubDisplay['accent']
  address: string | null
  current: boolean
  /** The row's version, sent back by an unlink (phase 4, #1142). */
  updatedAt: string
  /**
   * Phase 2 (BR-GA8; #1140): whether this club's user has the same password as the caller's user (true for the
   * current club). False while a copy is pending, and after a staff reset there, until the person's next own change.
   */
  passwordSynced: boolean
  /** When this club's user last received (or, at the source, made) the person's own password change; null: none since the link. */
  passwordSyncedAt: string | null
}

/** One club of the caller's account with its display data (`me` and "All clubs"). */
export type AccountClub = { row: MembershipRow; current: boolean; name: string; display: ClubDisplay }

/**
 * The clubs of the caller's own account, the current club first and then by name, or none for a single-club user
 * (DD-GA11). The account comes from the caller's own row in its own scope; the DD-GA03 read follows, and each club's
 * display data is read in that club's scope. A club whose user is gone is left out.
 */
export async function clubsOfAccount(
  container: AwilixContainer,
  scope: ClubScope,
  userId: string,
): Promise<AccountClub[]> {
  const em = forkEm(container)
  const own = await ownMembership(em, scope, userId)
  if (!own) return []
  const clubs: AccountClub[] = []
  for (const row of await membershipsOfAccount(em, own.accountId)) {
    const current = row.id === own.id
    if (!current && !(await clubUser(em, scopeOf(row), row.userId))) continue
    const display = await clubDisplay(container, scopeOf(row), em)
    clubs.push({ row, current, name: display.name, display })
  }
  return clubs.length > 1 ? orderClubs(clubs) : []
}

/**
 * `GET /api/account_links/me`: the clubs of the caller's own account (empty for a single-club user, DD-GA11), each
 * with its password state (phase 2, BR-GA8; #1140), the other club's user read in that club's scope.
 */
export async function linkedClubs(container: AwilixContainer, scope: ClubScope, userId: string): Promise<LinkedClub[]> {
  const clubs = await clubsOfAccount(container, scope, userId)
  if (clubs.length === 0) return []
  const em = forkEm(container)
  const ownHash = (await clubUser(em, scope, userId))?.passwordHash ?? null
  const linked: LinkedClub[] = []
  for (const { row, current, display } of clubs) {
    // The row's version for an unlink (phase 4, #1142); a row deleted meanwhile is left out.
    const updatedAt = await membershipUpdatedAt(em, row)
    if (!updatedAt) continue
    const user = current ? null : await clubUser(em, scopeOf(row), row.userId)
    const syncedAt = await passwordSyncedAtOf(em, row)
    linked.push({
      membershipId: row.id,
      name: display.name,
      shortName: display.shortName,
      accent: display.accent,
      address: display.origin,
      current,
      updatedAt: updatedAt.toISOString(),
      // Only this boolean leaves: the hashes are compared here and never sent.
      passwordSynced: current || (ownHash !== null && user?.passwordHash === ownHash),
      passwordSyncedAt: syncedAt ? syncedAt.toISOString() : null,
    })
  }
  return linked.length > 1 ? linked : []
}
