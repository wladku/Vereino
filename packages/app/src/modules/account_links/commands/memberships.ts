// Commands of `account_links` (guardian account spec *API, Command, and Error Contracts*, BR-GA1…BR-GA6, BR-GA11;
// phase 1, #1139). Both run in one club's trusted scope from a session-less job context (acting role `system`); the
// raw code never reaches a command — the link command gets the id of a code its route already checked on the club's
// address, and spends it itself in the same transaction as the writes.
//
// - `account_links.memberships.link` — the `link` redeem on the invited club's address (J-GA01 step 5): spends the
//   code, re-checks the invitation, the e-mail hashes (BR-GA5) and BR-GA1 / BR-GA2 under the account's lock (BR-GA3),
//   activates the invited user with the origin user's own password hash (DD-GA06), and writes the invited club's row
//   and — for a first link — the origin club's row in the origin club's scope. Not undoable: unlink is phase 4.
// - `account_links.cleanup` — the daily `account_links:cleanup`: deletes the club's codes used or expired 24 hours ago
//   or earlier, the merge requests ended or expired 24 hours ago or earlier, and the club's rows whose user is gone (a
//   closed account), applying BR-GA4 to the rest of each account.
// - `account_links.memberships.merge` (phase 4, #1142, J-GA05, DD-GA10) — both codes entered on the receiving club's
//   address: checks them against the session user's open merge request (a wrong entry is counted and committed; the
//   fifth locks the request), re-checks BR-GA1 / BR-GA2 under the account's lock, gives the joining club user the
//   receiving user's own password hash (Q-GA04) in the joining club's scope, and writes the rows.
// - `account_links.memberships.unlink` (phase 4, J-GA06, BR-GA10) — removes one row of the caller's own account at the
//   version the caller saw, and the last remaining row (BR-GA4). The club accounts keep their passwords.
//
// Link, merge and unlink write into a club restricted by its lapsed pilot only through these commands, whose job
// context has no user, so the pilot register's command interceptor lets them through: each asks the optional hook
// `account_links.clubAccess` about every club it writes into and answers 403 `club_read_only` (#1262).
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { z } from 'zod'
import { emailCodeMatches, normalizeEmailCode } from '@/modules/foundation'
import { accountLinksErrors } from '../api/errors'
import { Handoff, Membership, MergeRequest } from '../data/entities'
import {
  lockAccount,
  membershipUpdatedAt,
  membershipsOfAccount,
  membershipsOfClub,
  ownMembership,
  type ClubScope,
} from '../data/queries'
import {
  mergeAttempt,
  mergeRequestStanding,
  planLink,
  raisesRule,
  versionMatches,
  type MembershipRow,
} from '../lib/rules'
import { assertClubsWritable } from '../services/club-access'
import { purgeHandoffs } from '../services/handoffs'
import { purgeMergeRequests } from '../services/merge-requests'
import { clubUser, peopleContribution } from '../services/links'
import { removeRows } from '../services/removal'
import { endSessionsOf, strictestRuleOf, type ClubUserRef } from '../services/session-policy'

/** The trusted club of a job context (`jobCommandContext`); never a scope from the input. */
function trustedClub(ctx: CommandRuntimeContext): ClubScope {
  const tenantId = ctx.organizationScope?.tenantId ?? null
  const organizationId = ctx.selectedOrganizationId ?? null
  if (!ctx.systemActor || !tenantId || !organizationId) {
    throw new Error('[internal] account_links commands run only in a job context of one club')
  }
  return { tenantId, organizationId }
}

async function inTransaction<T>(
  ctx: CommandRuntimeContext,
  label: string,
  phase: (em: EntityManager) => Promise<T>,
): Promise<T> {
  const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
  const box: { value?: T } = {}
  await withAtomicFlush(
    em,
    [
      async () => {
        box.value = await phase(em)
      },
    ],
    { transaction: true, label },
  )
  return box.value as T
}

const linkSchema = z.object({ handoffId: z.uuid() })

export type LinkResult = {
  tenantId: string
  organizationId: string
  /** The invited club's user, now active, to sign in as. */
  userId: string
  membershipId: string
  origin: ClubScope & { membershipId: string | null }
}

const linkCommand: CommandHandler<unknown, LinkResult> = {
  id: 'account_links.memberships.link',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const club = trustedClub(ctx)
    const { handoffId } = linkSchema.parse(rawInput)
    const people = peopleContribution(ctx.container)
    if (!people) throw new Error('[internal] account links need the people module')
    return inTransaction(ctx, 'account_links.memberships.link', async (em) => {
      const now = new Date()
      const code = await em.findOne(Handoff, { id: handoffId, ...club, purpose: 'link', deletedAt: null })
      const spent = code
        ? await em.nativeUpdate(
            Handoff,
            { id: handoffId, ...club, usedAt: null, expiresAt: { $gt: now } },
            { usedAt: now, updatedAt: now },
          )
        : 0
      if (!code || spent !== 1 || !code.invitationLinkId || !code.sourceUserId) {
        return accountLinksErrors.throw('handoff_expired')
      }
      const origin: ClubScope = {
        tenantId: code.sourceTenantId as string,
        organizationId: code.sourceOrganizationId as string,
      }
      // #1262: a link writes into both clubs (the invited club's row and user; the origin club's row).
      await assertClubsWritable(ctx.container, [club, origin])
      const invitation = await people.invitationForLink(em, club, code.invitationLinkId)
      const originUser = await clubUser(em, origin, code.sourceUserId)
      const invitedUser = invitation ? await clubUser(em, club, invitation.userId) : null
      if (!invitation || !originUser?.passwordHash || !originUser.isConfirmed || !invitedUser) {
        return accountLinksErrors.throw('handoff_expired')
      }
      if (!originUser.emailHash || originUser.emailHash !== invitedUser.emailHash) {
        return accountLinksErrors.throw('email_mismatch')
      }
      const plan = async () => {
        const own = await ownMembership(em, origin, originUser.id)
        const account = own ? await membershipsOfAccount(em, own.accountId) : []
        return planLink({
          originAccount: account,
          invitedUserLinked: (await ownMembership(em, club, invitedUser.id)) !== null,
          invitedTenantId: club.tenantId,
          newAccountId: randomUUID(),
        })
      }
      const first = await plan()
      if (!first.ok) return accountLinksErrors.throw(first.code)
      await lockAccount(em, first.accountId)
      // BR-GA3: re-read under the lock; another link of the same person may have changed the account meanwhile.
      const locked = await plan()
      if (!locked.ok) return accountLinksErrors.throw(locked.code)
      if (
        locked.createOrigin !== first.createOrigin ||
        (!locked.createOrigin && locked.accountId !== first.accountId)
      ) {
        return accountLinksErrors.throw('conflict')
      }
      const activated = await people.activateInvitedUserForLink(
        em,
        club,
        code.invitationLinkId,
        originUser.passwordHash,
      )
      if (activated !== invitedUser.id) return accountLinksErrors.throw('handoff_expired')
      const originRow = first.createOrigin
        ? em.create(Membership, {
            ...origin,
            userId: originUser.id,
            accountId: first.accountId,
            isOrigin: true,
            linkedVia: 'origin',
          })
        : null
      const invitedRow = em.create(Membership, {
        ...club,
        userId: invitedUser.id,
        accountId: first.accountId,
        isOrigin: false,
        linkedVia: 'invitation',
      })
      if (originRow) em.persist(originRow)
      em.persist(invitedRow)
      await em.flush()
      return {
        ...club,
        userId: invitedUser.id,
        membershipId: invitedRow.id,
        origin: { ...origin, membershipId: originRow?.id ?? null },
      }
    })
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('account_links.audit.linked', 'Link a club account to an account in another club'),
      resourceKind: 'account_links.membership',
      resourceId: result.membershipId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      // One club's ids only (*Security*: a club never learns which other club).
      context: { linkedVia: 'invitation' },
    }
  },
}

export type CleanupResult = ClubScope & {
  handoffs: number
  memberships: number
  removed: { tenantId: string; organizationId: string; membershipId: string }[]
}

const cleanupCommand: CommandHandler<unknown, CleanupResult> = {
  id: 'account_links.cleanup',
  isUndoable: false,
  async execute(_rawInput, ctx) {
    const club = trustedClub(ctx)
    return inTransaction(ctx, 'account_links.cleanup', async (em) => {
      const now = new Date()
      const handoffs = (await purgeHandoffs(em, club, now)) + (await purgeMergeRequests(em, club, now))
      const rows = await membershipsOfClub(em, club)
      const live = new Set(
        rows.length === 0
          ? []
          : (
              await em.find(
                User,
                { id: { $in: rows.map((row) => row.userId) }, ...club, deletedAt: null },
                { fields: ['id'] },
              )
            ).map((user) => user.id),
      )
      const removed = await removeRows(
        em,
        rows.filter((row) => !live.has(row.userId)),
      )
      return {
        ...club,
        handoffs,
        memberships: removed.length,
        removed: removed.map((row) => ({
          tenantId: row.tenantId,
          organizationId: row.organizationId,
          membershipId: row.id,
        })),
      }
    })
  },
  async buildLog({ result }) {
    if (result.handoffs === 0 && result.memberships === 0) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('account_links.audit.cleanup', 'Delete old link codes and the links of closed accounts'),
      resourceKind: 'account_links.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: { handoffs: result.handoffs, memberships: result.memberships },
    }
  },
}

// --- Phase 4: merge and unlink (#1142) ---

const mergeSchema = z.object({
  receivingUserId: z.uuid(),
  codeReceiving: z.unknown(),
  codeJoining: z.unknown(),
})

export type MergedRow = ClubScope & { membershipId: string }

export type MergeResult =
  | { outcome: 'not_found' | 'locked' | 'expired' }
  | { outcome: 'wrong'; remaining: number; locked: boolean }
  | {
      outcome: 'merged'
      tenantId: string
      organizationId: string
      requestId: string
      receiving: MergedRow & { userId: string; created: boolean }
      joining: MergedRow & { userId: string }
    }

/** The newest merge request of the receiving user in the club, locked for this transaction; null when none. */
async function newestRequest(
  em: EntityManager,
  club: ClubScope,
  receivingUserId: string,
): Promise<MergeRequest | null> {
  return em.findOne(
    MergeRequest,
    { ...club, receivingUserId, deletedAt: null },
    { orderBy: { createdAt: 'desc' }, lockMode: LockMode.PESSIMISTIC_WRITE },
  )
}

const mergeCommand: CommandHandler<unknown, MergeResult> = {
  id: 'account_links.memberships.merge',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const club = trustedClub(ctx)
    const input = mergeSchema.parse(rawInput)
    return inTransaction(ctx, 'account_links.memberships.merge', async (em): Promise<MergeResult> => {
      const now = new Date()
      const request = await newestRequest(em, club, input.receivingUserId)
      const standing = request
        ? mergeRequestStanding(
            {
              state: request.state,
              attempts: request.attempts,
              expiresAt: request.expiresAt,
              endedAt: request.endedAt ?? null,
            },
            now,
          )
        : 'ended'
      if (!request || standing === 'ended') return { outcome: 'not_found' }
      if (standing === 'locked' || standing === 'expired') return { outcome: standing }
      // #1262: a merge writes into both clubs (rows, the joining user's password); refused before any code is counted.
      await assertClubsWritable(ctx.container, [
        club,
        { tenantId: request.joiningTenantId, organizationId: request.joiningOrganizationId },
      ])
      const receivingCode = normalizeEmailCode(input.codeReceiving)
      const joiningCode = normalizeEmailCode(input.codeJoining)
      const attempt = mergeAttempt({
        receivingOk: receivingCode !== null && emailCodeMatches(request.id, receivingCode, request.codeReceivingHash),
        joiningOk: joiningCode !== null && emailCodeMatches(request.id, joiningCode, request.codeJoiningHash),
        attempts: request.attempts,
      })
      if (attempt.outcome === 'wrong') {
        request.attempts = attempt.attempts
        if (attempt.locked) {
          request.state = 'closed'
          request.endedAt = now
        }
        await em.flush()
        return { outcome: 'wrong', remaining: attempt.remaining, locked: attempt.locked }
      }
      const joining: ClubScope = { tenantId: request.joiningTenantId, organizationId: request.joiningOrganizationId }
      const [receivingUser, joiningUser] = await Promise.all([
        clubUser(em, club, request.receivingUserId),
        clubUser(em, joining, request.joiningUserId),
      ])
      if (!receivingUser?.isConfirmed || !joiningUser) return accountLinksErrors.throw('merge_expired')
      const plan = async () => {
        const own = await ownMembership(em, club, receivingUser.id)
        const account = own ? await membershipsOfAccount(em, own.accountId) : []
        return planLink({
          originAccount: account,
          invitedUserLinked: (await ownMembership(em, joining, joiningUser.id)) !== null,
          invitedTenantId: joining.tenantId,
          newAccountId: request.accountId,
        })
      }
      const first = await plan()
      if (!first.ok) return accountLinksErrors.throw(first.code)
      await lockAccount(em, first.accountId)
      // BR-GA3: re-read under the lock; a link or another merge of the same person may have changed the account.
      const locked = await plan()
      if (!locked.ok) return accountLinksErrors.throw(locked.code)
      if (locked.createOrigin !== first.createOrigin || locked.accountId !== first.accountId) {
        return accountLinksErrors.throw('conflict')
      }
      // BR-GA7 (#1183): the rule of each side before the merge — the receiving account's clubs (or the receiving user
      // alone) and the joining user — so the sessions of a side the merge makes stricter end below.
      const receivingOwn = await ownMembership(em, club, receivingUser.id)
      const receivingUsers: ClubUserRef[] = receivingOwn
        ? await membershipsOfAccount(em, receivingOwn.accountId)
        : [{ ...club, userId: receivingUser.id }]
      const joiningUsers: ClubUserRef[] = [{ ...joining, userId: joiningUser.id }]
      const receivingRule = await strictestRuleOf(ctx.container, em, receivingUsers)
      const joiningRule = await strictestRuleOf(ctx.container, em, joiningUsers)
      // Q-GA04 (DD-GA06): the joining club account takes the receiving account's own password hash, written in the
      // joining club's scope. A receiving account without a password (social sign-in only) leaves it unchanged.
      if (receivingUser.passwordHash) {
        await em.nativeUpdate(
          User,
          { id: joiningUser.id, ...joining, deletedAt: null },
          { passwordHash: receivingUser.passwordHash, updatedAt: now },
        )
      }
      const receivingRow = first.createOrigin
        ? em.create(Membership, {
            ...club,
            userId: receivingUser.id,
            accountId: first.accountId,
            isOrigin: true,
            linkedVia: 'origin',
          })
        : null
      const joiningRow = em.create(Membership, {
        ...joining,
        userId: joiningUser.id,
        accountId: first.accountId,
        isOrigin: false,
        linkedVia: 'merge',
      })
      if (receivingRow) em.persist(receivingRow)
      em.persist(joiningRow)
      request.state = 'done'
      request.endedAt = now
      await em.flush()
      // BR-GA7 (#1183): a side whose strictest role the merge raises (second factor, staff session) loses its sessions
      // in every club at once, in this transaction, as a role gain does (`foundation` roles sync); none were challenged.
      if (raisesRule(receivingRule, joiningRule)) await endSessionsOf(em, receivingUsers)
      if (raisesRule(joiningRule, receivingRule)) await endSessionsOf(em, joiningUsers)
      const receivingMembershipId =
        receivingRow?.id ?? (await ownMembership(em, club, receivingUser.id))?.id ?? joiningRow.id
      return {
        outcome: 'merged',
        ...club,
        requestId: request.id,
        receiving: {
          ...club,
          membershipId: receivingMembershipId,
          userId: receivingUser.id,
          created: receivingRow !== null,
        },
        joining: { ...joining, membershipId: joiningRow.id, userId: joiningUser.id },
      }
    })
  },
  async buildLog({ result }) {
    // A wrong entry changes no account: only a merge is audited.
    if (result.outcome !== 'merged') return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('account_links.audit.merged', 'Merge an account of another club into this account'),
      resourceKind: 'account_links.membership',
      resourceId: result.receiving.membershipId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      // One club's ids only (*Security*).
      context: { linkedVia: 'merge', requestId: result.requestId },
      // No redo input: the raw input holds a one-time code (#1664).
      replayable: false,
    }
  },
}

const unlinkSchema = z.object({
  userId: z.uuid(),
  membershipId: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
})

export type UnlinkResult = ClubScope & { removed: MembershipRow[] }

const unlinkCommand: CommandHandler<unknown, UnlinkResult> = {
  id: 'account_links.memberships.unlink',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const club = trustedClub(ctx)
    const input = unlinkSchema.parse(rawInput)
    return inTransaction(ctx, 'account_links.memberships.unlink', async (em) => {
      const own = await ownMembership(em, club, input.userId)
      if (!own) return accountLinksErrors.throw('membership_not_found')
      await lockAccount(em, own.accountId)
      const target = (await membershipsOfAccount(em, own.accountId)).find((row) => row.id === input.membershipId)
      if (!target) return accountLinksErrors.throw('membership_not_found')
      const updatedAt = await membershipUpdatedAt(em, target)
      if (!updatedAt || !versionMatches(updatedAt, new Date(input.updatedAt))) {
        return accountLinksErrors.throw('conflict')
      }
      const removed = await removeRows(em, [target])
      // #1262: refused (and rolled back with the transaction) when a removed row's club is restricted.
      await assertClubsWritable(
        ctx.container,
        removed.map((row) => ({ tenantId: row.tenantId, organizationId: row.organizationId })),
      )
      return { ...club, removed }
    })
  },
  async buildLog({ result }) {
    const own = result.removed.find(
      (row) => row.tenantId === result.tenantId && row.organizationId === result.organizationId,
    )
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('account_links.audit.unlinked', 'Unlink a club account from an account'),
      resourceKind: 'account_links.organization',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      // Counts and this club's row only (*Security*: a club never learns which other club).
      context: { removed: result.removed.length, ownRowRemoved: own?.id ?? null },
    }
  },
}

registerCommand(linkCommand)
registerCommand(cleanupCommand)
registerCommand(mergeCommand)
registerCommand(unlinkCommand)
