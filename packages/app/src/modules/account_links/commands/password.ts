// `account_links.password.copy` (guardian account spec phase 2, DD-GA06, BR-GA8; #1140): copies the person's own new
// password hash from the club where they changed it (the source row) into one linked club's user. Runs in that one
// club's trusted job scope (acting role `system`), so its write and its audit entry stay in that club. The input names
// two rows by id, never a scope to trust: the target row must be of this club, and the source row — read in its own
// club's scope — must belong to the same account. The hash is copied only while the source user's hash still has the
// fingerprint of the own change (`sourceStillOwn`): a staff reset or e-mail reset at the source is never carried over.
// It is copied only while both users still have the same login e-mail (`sameLoginEmail`, compared by `email_hash` as
// the link compared them, BR-GA5; DD-GA06, #1222): after the e-mail of either user changed, each keeps its own password.
// Copying
// ends the target user's sessions, as the platform does for the user whose password changed. Not undoable: the next
// own change re-syncs.
import type { EntityManager } from '@mikro-orm/postgresql'
import { Session, User } from '@open-mercato/core/modules/auth/data/entities'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { z } from 'zod'
import { markPasswordSynced, syncStateInScope, type ClubScope } from '../data/queries'
import { sameLoginEmail, sourceStillOwn, syncPending } from '../lib/password-sync'

const copySchema = z.object({
  membershipId: z.uuid(),
  source: z.object({ membershipId: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() }),
})

export type CopyOutcome = 'copied' | 'already_synced' | 'source_changed' | 'email_changed' | 'not_linked'

export type CopyResult = ClubScope & { membershipId: string; outcome: CopyOutcome }

function trustedClub(ctx: CommandRuntimeContext): ClubScope {
  const tenantId = ctx.organizationScope?.tenantId ?? null
  const organizationId = ctx.selectedOrganizationId ?? null
  if (!ctx.systemActor || !tenantId || !organizationId) {
    throw new Error('[internal] account_links commands run only in a job context of one club')
  }
  return { tenantId, organizationId }
}

async function copyIn(em: EntityManager, club: ClubScope, input: z.infer<typeof copySchema>): Promise<CopyOutcome> {
  const sourceScope: ClubScope = { tenantId: input.source.tenantId, organizationId: input.source.organizationId }
  const [target, source] = await Promise.all([
    syncStateInScope(em, club, input.membershipId),
    syncStateInScope(em, sourceScope, input.source.membershipId),
  ])
  if (!target || !source || source.accountId !== target.accountId || source.id === target.id) return 'not_linked'
  const changedAt = source.passwordSyncedAt
  const fingerprint = source.passwordFingerprint
  if (!changedAt || !syncPending(target, source)) return 'already_synced'
  const [sourceUser, targetUser] = await Promise.all([
    em.findOne(
      User,
      { id: source.userId, ...sourceScope, deletedAt: null },
      { fields: ['id', 'passwordHash', 'emailHash'] },
    ),
    em.findOne(User, { id: target.userId, ...club, deletedAt: null }, { fields: ['id', 'passwordHash', 'emailHash'] }),
  ])
  if (!targetUser) return 'not_linked'
  if (!sameLoginEmail(sourceUser?.emailHash, targetUser.emailHash)) return 'email_changed'
  if (!fingerprint || !sourceUser?.passwordHash || !sourceStillOwn(sourceUser.passwordHash, fingerprint)) {
    return 'source_changed'
  }
  if (targetUser.passwordHash !== sourceUser.passwordHash) {
    await em.nativeUpdate(User, { id: targetUser.id, ...club }, { passwordHash: sourceUser.passwordHash })
    await em.nativeDelete(Session, { user: targetUser.id })
  }
  await markPasswordSynced(em, club, target.id, { at: changedAt, fingerprint })
  return 'copied'
}

const copyCommand: CommandHandler<unknown, CopyResult> = {
  id: 'account_links.password.copy',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const club = trustedClub(ctx)
    const input = copySchema.parse(rawInput)
    const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
    const box: { outcome: CopyOutcome } = { outcome: 'not_linked' }
    await withAtomicFlush(
      em,
      [
        async () => {
          box.outcome = await copyIn(em, club, input)
        },
      ],
      { transaction: true, label: 'account_links.password.copy' },
    )
    return { ...club, membershipId: input.membershipId, outcome: box.outcome }
  },
  async buildLog({ result }) {
    if (result.outcome !== 'copied') return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate(
        'account_links.audit.passwordCopied',
        'Apply the person’s own new password from their account in another club',
      ),
      resourceKind: 'account_links.membership',
      resourceId: result.membershipId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      // One club's ids only (*Security*: a club never learns which other club).
      context: { outcome: result.outcome },
    }
  },
}

registerCommand(copyCommand)
