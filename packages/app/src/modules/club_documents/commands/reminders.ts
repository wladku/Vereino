// `club_documents.reminders.send` — "Remind" (participation declarations spec *API* row reminders, J-PD04, REQ-PD07,
// DD-PD12, Q-PD05; phase 2, #1698): the club administrator, or the section coordinator for their sections' groups,
// reminds the confirmers of the missing people of a published document that asks today — optionally of one group, or
// only some of the missing people. Each confirmer is reminded at most once per document in any 3 days, the reminder at
// publish included (`lib/reminders.ts`); when every one of them was reminded within that window the command answers 429
// `club_documents_reminder_too_soon` with `nextAllowedOn`. Route features `club_documents.remind` or `.manage`; the
// grants decide the reach (never a role name). The dispatches are enqueued in the transaction and published after it.
// Not undoable: a sent reminder cannot be taken back.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import type { ActingRole } from '@vereino/core'
import { scopeContract } from '@/modules/foundation'
import { clubDocumentsErrors } from '../api/errors'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import { remindSchema } from '../data/validators'
import { nextAllowedDate } from '../lib/reminders'
import { isAsking } from '../lib/status'
import { managesGroup, staffReach } from '../lib/staff'
import { clubClock, findGroups } from '../services/directory'
import { enqueueReminders, publishReminders } from '../services/reminders'
import { holdsAnyFeature, reachableGroups } from '../services/staff'
import { documentStatus } from '../services/status'
import { afterCommit, documentsLog, documentsScope, inWriteTransaction, type DocumentsCommandResult } from './shared'

export type RemindResult = DocumentsCommandResult & {
  reminders: { recipients: number; nextAllowedOn: string | null; dispatchIds: string[] }
}

const remindCommand: CommandHandler<Record<string, unknown>, RemindResult> = {
  id: 'club_documents.reminders.send',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const scope = await documentsScope(ctx)
    const parsed = remindSchema.safeParse(rawInput)
    if (!parsed.success) return clubDocumentsErrors.throw('club_documents_invalid', { issues: parsed.error.issues })
    const input = parsed.data
    if (!(await holdsAnyFeature(ctx, scope, ['club_documents.remind', 'club_documents.manage']))) {
      return clubDocumentsErrors.throw('club_documents_not_found')
    }
    const done = await inWriteTransaction(ctx, 'club_documents.reminders.send', async (em: EntityManager) => {
      const grants = await scopeContract.resolve(ctx, { em })
      const reach = staffReach(grants)
      const document = await em.findOne(ClubDocument, { id: input.id, ...scope, deletedAt: null })
      if (!document) return clubDocumentsErrors.throw('club_documents_not_found')
      // The groups the caller reminds for: the administrator every group; a coordinator their sections' groups (a coach
      // never: `managesGroup`).
      const reachable = await reachableGroups(ctx.container, scope, reach, em)
      let only: Set<string> | null = reachable
        ? new Set([...reachable.values()].filter((group) => managesGroup(reach, group)).map((group) => group.id))
        : null
      if (input.groupId) {
        const group = (await findGroups(ctx.container, scope, [input.groupId], em)).get(input.groupId)
        if (!group || !managesGroup(reach, group)) return clubDocumentsErrors.throw('club_documents_scope_not_found')
        only = new Set([group.id])
      }
      if (only !== null && only.size === 0) return clubDocumentsErrors.throw('club_documents_not_found')
      const now = new Date()
      const { today } = await clubClock(ctx.container, scope, now, em)
      if (!isAsking({ status: document.status, validUntil: document.validUntil ?? null }, today)) {
        return clubDocumentsErrors.throw('club_documents_wrong_status')
      }
      const version = document.currentVersionId
        ? await em.findOne(ClubDocumentVersion, { id: document.currentVersionId, ...scope })
        : null
      if (!version) return clubDocumentsErrors.throw('club_documents_wrong_status')
      const wanted = input.personIds ? new Set(input.personIds) : null
      const rows = (await documentStatus(ctx.container, em, scope, document, today, only)).filter(
        (row) => wanted === null || wanted.has(row.personId),
      )
      const actingRole: ActingRole = reach.clubWide ? 'club_admin' : 'coordinator'
      const sent = await enqueueReminders(ctx.container, em, scope, {
        document,
        version,
        rows,
        today,
        actor: { userId: ctx.auth?.sub ?? null, actingRole },
      })
      if (sent.confirmers > 0 && sent.reminded === 0) {
        return clubDocumentsErrors.throw('club_documents_reminder_too_soon', { nextAllowedOn: sent.nextAllowedOn })
      }
      return {
        kind: 'document' as const,
        id: document.id,
        status: document.status,
        updatedAt: document.updatedAt.toISOString(),
        scope,
        actingRole,
        before: null,
        after: {
          documentId: document.id,
          versionId: version.id,
          groupId: input.groupId ?? null,
          reminded: sent.reminded,
        },
        events: [],
        reminders: {
          recipients: sent.reminded,
          nextAllowedOn: sent.reminded > 0 ? nextAllowedDate(today) : null,
          dispatchIds: sent.dispatchIds,
        },
      }
    })
    await afterCommit(done)
    await publishReminders(ctx.container, scope, done.reminders.dispatchIds)
    return done
  },
  buildLog: ({ result }) => documentsLog(result, 'club_documents.audit.reminders.send', 'Remind about a club document'),
}

registerCommand(remindCommand)
