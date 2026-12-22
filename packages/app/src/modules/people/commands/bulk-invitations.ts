// `people.invitations.bulk_invite` (family invitations after the import spec phase 1: REQ-FI02, REQ-FI06, DD-FI01,
// DD-FI02, DD-FI04; Ask First approved by the owner on #1756, 2026-12-21; #1846). The club administrator — and, with
// Q-FI01 (phase 2, #1847), a coordinator for the families of the own sections under IL-D03 — invites the guardians of a
// selection: the command recomputes the plan under the club's bulk lock and invites only the ids of the
// send that the fresh plan holds as `to_invite`, each through the existing `people.persons.create_account` (its age
// policy, roles, invitation e-mail, link and event, and its own audit entry marked `bulk`). A per-person failure is
// reported, never the call's status.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandBus, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { foundationErrors, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { peopleErrors } from '../api/errors'
import { withBulkInvitationLock } from '../data/queries'
import { bulkInvitationSendSchema } from '../data/validators'
import {
  BULK_INVITATION_CHUNK,
  bulkReach,
  bulkSendSplit,
  selectionKind,
  type BulkSkipReason,
} from '../lib/bulk-invitations'
import { bulkInvitationPlanFor } from '../services/bulk-invitations'
import type { CreateAccountCommandResult } from '../services/person-accounts'

export type BulkInviteCommandResult = {
  tenantId: string
  organizationId: string
  selection: 'club' | 'section' | 'group'
  requested: number
  invited: number
  failed: { personId: string; code: string }[]
  skipped: { personId: string; category: BulkSkipReason }[]
}

const logger = createLogger('people').child({ component: 'bulk-invitations' })

/** The coded error of a failed account, or `account_create_failed` for an uncoded one (logged without personal data). */
function errorCodeOf(error: unknown): string {
  const body = (error as { body?: { code?: unknown } } | null)?.body
  if (typeof body?.code === 'string') return body.code
  logger.warn('An account of a bulk invitation failed without a code', { err: error })
  return 'account_create_failed'
}

/** Not undoable: the invitation e-mails are sent; each account is closed on its own, as any other. */
const bulkInviteCommand: CommandHandler<Record<string, unknown>, BulkInviteCommandResult> = {
  id: 'people.invitations.bulk_invite',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = bulkInvitationSendSchema.parse(rawInput)
    if (input.personIds.length > BULK_INVITATION_CHUNK) {
      return peopleErrors.throw('bulk_invitation_too_many_ids', { max: BULK_INVITATION_CHUNK })
    }
    const scope = trustedScopeOf(ctx)
    if (!scope || !ctx.auth?.sub) return foundationErrors.throw('scope_denied')
    // The club administrator, or a coordinator for the own sections (Q-FI01); a coach never sends (spec *Security*).
    const reach = bulkReach(await scopeContract.resolve(ctx))
    if (reach.kind === 'none') return foundationErrors.throw('scope_denied')
    const selection = { groupId: input.groupId ?? null, sectionId: input.sectionId ?? null }
    const em = ctx.container.resolve<EntityManager>('em').fork()

    return withBulkInvitationLock(em, scope.organizationId, async () => {
      const plan = await bulkInvitationPlanFor(ctx.container, em, scope, reach, selection)
      const split = bulkSendSplit(plan, input.personIds)
      const bus = ctx.container.resolve<CommandBus>('commandBus')
      const result: BulkInviteCommandResult = {
        ...scope,
        selection: selectionKind(selection),
        requested: new Set(input.personIds).size,
        invited: 0,
        failed: [],
        skipped: split.skipped,
      }
      for (const guardian of split.invite) {
        try {
          const { result: created } = await bus.execute<Record<string, unknown>, CreateAccountCommandResult>(
            'people.persons.create_account',
            { input: { id: guardian.personId, email: guardian.login, bulk: true }, ctx },
          )
          if (created.warning) result.failed.push({ personId: guardian.personId, code: created.warning })
          else result.invited += 1
        } catch (error: unknown) {
          result.failed.push({ personId: guardian.personId, code: errorCodeOf(error) })
        }
      }
      return result
    })
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('people.audit.invitations.bulk_invite', 'Invite families'),
      resourceKind: 'people.invitations',
      resourceId: result.organizationId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      // Counts and the kind of selection only: no e-mail, name or id (spec *Security*).
      context: {
        selection: result.selection,
        requested: result.requested,
        invited: result.invited,
        failed: result.failed.length,
        skipped: result.skipped.length,
      },
      replayable: false,
    }
  },
}

registerCommand(bulkInviteCommand)
