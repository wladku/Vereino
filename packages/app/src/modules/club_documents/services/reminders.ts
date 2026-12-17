// The reminders of `club_documents` (participation declarations spec *Events* rows `club_documents.version.published`
// and `POST …/reminders`, REQ-PD07, DD-PD12; #1697, #1698): each confirmer of each missing subject gets one dispatch (in
// the app and by e-mail; push `reminders` through the `web_push` allow-list), unless a reminder of the same document
// reached them within the last 3 days (the keys of `lib/reminders.ts`, counted by `foundationDispatch.existingKeys`) —
// the reminder at publish and the staff's "Remind" share that window. Subjects with nobody to confirm are not
// reminded. The dispatches are enqueued in the caller's transaction and published after it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { ActingRole, CalendarDate } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import { CONFIRMATION_REQUESTED_TEMPLATE } from '../emails/templates'
import { nextAllowedOn, recipientsToRemind, reminderKey, windowKeys } from '../lib/reminders'
import { activeGuardians, clubClock, findPersons, type DocumentsScope } from './directory'
import { documentStatus, missingConfirmers, type StatusRow } from './status'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('club_documents').child({ component: 'reminders' })

function dispatchService(container: AwilixContainer): DispatchService | null {
  return container.hasRegistration(FOUNDATION_DISPATCH) ? container.resolve<DispatchService>(FOUNDATION_DISPATCH) : null
}

/** The confirmers of the missing subjects among `rows`, each with the subjects they confirm for. */
export async function confirmersToRemind(
  container: AwilixContainer,
  tx: EntityManager,
  scope: DocumentsScope,
  rows: readonly StatusRow[],
  today: CalendarDate,
) {
  const subjectIds = rows.filter((row) => row.state === 'missing').map((row) => row.personId)
  const persons = await findPersons(container, scope, subjectIds, tx)
  const guardians = await activeGuardians(container, scope, subjectIds, today, tx)
  return { byConfirmer: missingConfirmers(rows, persons, guardians, today), persons }
}

/** Whether "Remind" may send today for these rows, and else from which date (null when nobody is to be reminded). */
export async function reminderAvailability(
  container: AwilixContainer,
  tx: EntityManager,
  scope: DocumentsScope,
  documentId: string,
  rows: readonly StatusRow[],
  today: CalendarDate,
): Promise<{ recipients: number; available: boolean; nextAllowedOn: CalendarDate | null }> {
  const { byConfirmer } = await confirmersToRemind(container, tx, scope, rows, today)
  const confirmerIds = [...byConfirmer.keys()]
  const dispatch = dispatchService(container)
  if (confirmerIds.length === 0 || !dispatch) return { recipients: 0, available: false, nextAllowedOn: null }
  const existing = await dispatch.existingKeys(
    confirmerIds.flatMap((id) => windowKeys(documentId, id, today)),
    scope,
  )
  const next = nextAllowedOn(documentId, confirmerIds, today, existing)
  return { recipients: confirmerIds.length, available: next === null, nextAllowedOn: next }
}

export type EnqueuedReminders = {
  /** The confirmers of the missing subjects (before the 3-day window). */
  confirmers: number
  /** The confirmers reminded now. */
  reminded: number
  /** When none could be reminded because of the window: the first date one may be reminded again. */
  nextAllowedOn: CalendarDate | null
  dispatchIds: string[]
}

/**
 * Enqueues one reminder per confirmer of the missing subjects among `rows` who was not reminded about this document
 * within the window, in `tx`. Publish the returned dispatches after the commit (`publishReminders`).
 */
export async function enqueueReminders(
  container: AwilixContainer,
  tx: EntityManager,
  scope: DocumentsScope,
  input: {
    document: ClubDocument
    version: ClubDocumentVersion
    rows: readonly StatusRow[]
    today: CalendarDate
    actor: { userId: string | null; actingRole: ActingRole }
  },
): Promise<EnqueuedReminders> {
  const { document, version, rows, today } = input
  const dispatch = dispatchService(container)
  const { byConfirmer, persons } = await confirmersToRemind(container, tx, scope, rows, today)
  const confirmerIds = [...byConfirmer.keys()]
  const none = { confirmers: confirmerIds.length, reminded: 0, nextAllowedOn: null, dispatchIds: [] }
  if (!dispatch || confirmerIds.length === 0) return none
  const existing = await dispatch.existingKeys(
    confirmerIds.flatMap((id) => windowKeys(document.id, id, today)),
    scope,
  )
  const toRemind = recipientsToRemind(document.id, confirmerIds, today, existing)
  if (toRemind.length === 0)
    return { ...none, nextAllowedOn: nextAllowedOn(document.id, confirmerIds, today, existing) }
  const audienceContext = { container, ...scope, scope: [{ kind: 'system_job' as const }], em: tx }
  const dispatchIds: string[] = []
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
        actor: input.actor,
      },
      { ...scope, scope: audienceContext.scope, em: tx },
    )
    if (result.created) dispatchIds.push(result.dispatchId)
  }
  return { confirmers: confirmerIds.length, reminded: toRemind.length, nextAllowedOn: null, dispatchIds }
}

/** Publishes enqueued reminders after the commit; a failed publish is left to the sweeper. */
export async function publishReminders(
  container: AwilixContainer,
  scope: DocumentsScope,
  dispatchIds: readonly string[],
): Promise<void> {
  const dispatch = dispatchService(container)
  if (!dispatch) return
  for (const id of dispatchIds) {
    try {
      await dispatch.publish(id, scope)
    } catch (error: unknown) {
      logger.warn('Document reminder publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}

/** Reminds the confirmers of a just published version that asks again; returns how many dispatches were created. */
export async function remindOnPublish(
  container: AwilixContainer,
  scope: DocumentsScope,
  input: { documentId: string; versionId: string },
  now: Date = new Date(),
): Promise<number> {
  if (!dispatchService(container)) return 0
  const em = container.resolve<EntityManager>('em').fork()
  let created: string[] = []
  await em.transactional(async (tx) => {
    const document = await tx.findOne(ClubDocument, { id: input.documentId, ...scope, deletedAt: null })
    // A later publish, an archive or a deletion since: the newer state decides, nothing is sent for this version.
    if (!document || document.status !== 'published' || document.currentVersionId !== input.versionId) return
    const version = await tx.findOne(ClubDocumentVersion, { id: input.versionId, ...scope })
    if (!version?.asksAgain) return
    const { today } = await clubClock(container, scope, now, tx)
    const rows = await documentStatus(container, tx, scope, document, today)
    const result = await enqueueReminders(container, tx, scope, {
      document,
      version,
      rows,
      today,
      actor: { userId: null, actingRole: 'system' },
    })
    created = result.dispatchIds
  })
  await publishReminders(container, scope, created)
  return created.length
}
