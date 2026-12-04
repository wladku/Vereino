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
//   or earlier and the club's rows whose user is gone (a closed account), applying BR-GA4 to the rest of each account.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { z } from 'zod'
import { accountLinksErrors } from '../api/errors'
import { Handoff, Membership } from '../data/entities'
import { lockAccount, membershipsOfAccount, membershipsOfClub, ownMembership, type ClubScope } from '../data/queries'
import { planLink } from '../lib/rules'
import { purgeHandoffs } from '../services/handoffs'
import { clubUser, peopleContribution } from '../services/links'
import { removeRows } from '../services/removal'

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
      const handoffs = await purgeHandoffs(em, club, now)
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

registerCommand(linkCommand)
registerCommand(cleanupCommand)
