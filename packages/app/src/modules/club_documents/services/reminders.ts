// The reminder at publish (participation declarations spec *Events* row `club_documents.version.published`, REQ-PD07,
// DD-PD12; #1697): when a version asks again, each confirmer of each missing subject in scope gets one dispatch (in the
// app and by e-mail; push `reminders` through the `web_push` allow-list), unless a reminder of the same document reached
// them within the last 3 days (the keys of `lib/reminders.ts`, counted by `foundationDispatch.existingKeys`). Subjects
// with nobody to confirm are not reminded. Run after the commit by `subscribers/remind-on-publish.ts`; the dispatches
// are enqueued in one transaction and published after it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import { CONFIRMATION_REQUESTED_TEMPLATE } from '../emails/templates'
import { recipientsToRemind, reminderKey, windowKeys } from '../lib/reminders'
import { activeGuardians, clubClock, findPersons, type DocumentsScope } from './directory'
import { documentStatus, missingConfirmers } from './status'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('club_documents').child({ component: 'reminders' })

/** Reminds the confirmers of a just published version that asks again; returns how many dispatches were created. */
export async function remindOnPublish(
  container: AwilixContainer,
  scope: DocumentsScope,
  input: { documentId: string; versionId: string },
  now: Date = new Date(),
): Promise<number> {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) return 0
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const em = container.resolve<EntityManager>('em').fork()
  const created: string[] = []
  await em.transactional(async (tx) => {
    const document = await tx.findOne(ClubDocument, { id: input.documentId, ...scope, deletedAt: null })
    // A later publish, an archive or a deletion since: the newer state decides, nothing is sent for this version.
    if (!document || document.status !== 'published' || document.currentVersionId !== input.versionId) return
    const version = await tx.findOne(ClubDocumentVersion, { id: input.versionId, ...scope })
    if (!version?.asksAgain) return
    const { today } = await clubClock(container, scope, now, tx)
    const rows = await documentStatus(container, tx, scope, document, today)
    const subjectIds = rows.filter((row) => row.state === 'missing').map((row) => row.personId)
    const persons = await findPersons(container, scope, subjectIds, tx)
    const guardians = await activeGuardians(container, scope, subjectIds, today, tx)
    const byConfirmer = missingConfirmers(rows, persons, guardians, today)
    const confirmerIds = [...byConfirmer.keys()]
    const existing = await dispatch.existingKeys(
      confirmerIds.flatMap((id) => windowKeys(document.id, id, today)),
      scope,
    )
    const toRemind = recipientsToRemind(document.id, confirmerIds, today, existing)
    if (toRemind.length === 0) return
    const audienceContext = { container, ...scope, scope: [{ kind: 'system_job' as const }], em: tx }
    for (const recipientId of toRemind) {
      const audience = await resolveMembers([{ personId: recipientId, reason: 'direct' as const }], audienceContext)
      const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
      if (recipients.length === 0) continue
      const wardFirstNames = (byConfirmer.get(recipientId) ?? [])
        .filter((subjectId) => subjectId !== recipientId)
        .map((subjectId) => persons.get(subjectId)?.firstName ?? '')
        .filter((name) => name.length > 0)
      const result = await dispatch.enqueue(
        tx,
        {
          template: CONFIRMATION_REQUESTED_TEMPLATE,
          params: { documentId: document.id, documentTitle: version.title, wardFirstNames },
          recipients,
          source: { module: 'club_documents', type: 'club_documents:confirmation_requested', id: version.id },
          idempotencyKey: reminderKey(document.id, recipientId, today),
          actor: { userId: null, actingRole: 'system' },
        },
        { ...scope, scope: audienceContext.scope, em: tx },
      )
      if (result.created) created.push(result.dispatchId)
    }
  })
  for (const id of created) {
    try {
      await dispatch.publish(id, scope)
    } catch (error: unknown) {
      logger.warn('Document reminder publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return created.length
}
