// The duties notices (volunteer duty spec VD-D07, *Events*; #1126): enqueued through the foundation dispatch inside the
// command's transaction (one dispatch per notice, keyed `duties:<kind>:<record>:<version>`, so a replay sends nothing
// twice) and published after the commit; in-app for a person with an account and by e-mail when they have an address.
// The params name the slot, the activity (the club event's name for a slot on the event as a whole, phase 5) and the
// slot's start only (`emails/templates.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { ActingRole } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { dutiesTemplateId, type DutiesNoticeKind } from '../emails/templates'
import { noticeKey } from '../lib/rules'
import { clubEventParts, clubTimeZone, sessionFacts, type DutiesScope } from './directory'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('duties').child({ component: 'notices' })

export type DutyNotice = {
  kind: DutiesNoticeKind
  recipients: readonly string[]
  /** The record the notice is about (a sign-up or a slot id) and the version that caused it. */
  sourceId: string
  version: Date
  /** The slot's session, or its club event as a whole (phase 5). */
  slot: { occurrenceId: string | null; clubEventId: string | null; name: string; startsAt: Date }
}

export type NoticeActor = { userId: string | null; actingRole: ActingRole; personId: string | null }

/** Enqueues `notices` with the transaction's `em`; the dispatch ids to publish after the commit. */
export async function enqueueNotices(
  container: AwilixContainer,
  em: EntityManager,
  scope: DutiesScope,
  actor: NoticeActor,
  notices: readonly DutyNotice[],
): Promise<string[]> {
  if (notices.length === 0 || !container.hasRegistration(FOUNDATION_DISPATCH)) return []
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const timeZone = await clubTimeZone(container, scope, em)
  const occurrenceIds = notices.flatMap((n) => (n.slot.occurrenceId ? [n.slot.occurrenceId] : []))
  const sessions = await sessionFacts(container, scope, [...new Set(occurrenceIds)], em)
  const eventNames = new Map<string, string | null>()
  for (const id of new Set(notices.flatMap((n) => (n.slot.clubEventId ? [n.slot.clubEventId] : [])))) {
    eventNames.set(id, (await clubEventParts(container, scope, id, em))?.name ?? null)
  }
  const activityOf = (slot: DutyNotice['slot']): string | null =>
    slot.occurrenceId
      ? (sessions.get(slot.occurrenceId)?.activityName ?? null)
      : (eventNames.get(slot.clubEventId ?? '') ?? null)
  const audienceContext = { container, ...scope, scope: [{ kind: 'system_job' as const }], em }
  const ids: string[] = []
  for (const notice of notices) {
    const people = [...new Set(notice.recipients)].filter((id) => id !== actor.personId)
    if (people.length === 0) continue
    const audience = await resolveMembers(
      people.map((personId) => ({ personId, reason: 'direct' as const })),
      audienceContext,
    )
    const recipients = audience.recipients.filter((recipient) => recipient.channels.length > 0)
    if (recipients.length === 0) continue
    const result = await dispatch.enqueue(
      em,
      {
        template: dutiesTemplateId(notice.kind),
        params: {
          occurrenceId: notice.slot.occurrenceId,
          activityName: activityOf(notice.slot),
          slotName: notice.slot.name,
          startsAt: notice.slot.startsAt.toISOString(),
          timeZone,
        },
        recipients,
        source: { module: 'duties', type: `duties:${notice.kind}`, id: notice.sourceId },
        idempotencyKey: noticeKey(notice.kind, notice.sourceId, notice.version),
        actor: { userId: actor.userId, actingRole: actor.actingRole },
      },
      { ...scope, scope: audienceContext.scope, em },
    )
    if (result.created) ids.push(result.dispatchId)
  }
  return ids
}

/** After the commit: publishes the enqueued dispatches; a failure is logged (the dispatch sweeper republishes). */
export async function publishNotices(
  container: AwilixContainer,
  scope: DutiesScope,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0 || !container.hasRegistration(FOUNDATION_DISPATCH)) return
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  for (const id of ids) {
    try {
      await dispatch.publish(id, scope)
    } catch (error: unknown) {
      logger.warn('Duties notice publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
