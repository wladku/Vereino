// The lifts notices (parent lifts spec REQ-LF10, *Events*; #922): enqueued through the foundation dispatch inside the
// command's transaction (one dispatch per notice, keyed `lifts:<kind>:<record>:<version>:all`, so a replay sends
// nothing twice) and published after the commit; in-app for a person with an account and by e-mail when they have an
// address. The params name the session only (`emails/templates.ts`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { ActingRole } from '@vereino/core'
import { resolveMembers, type DispatchService } from '@/modules/foundation'
import { liftsTemplateId, type LiftsNoticeKind } from '../emails/templates'
import { notificationKey, type Direction } from '../lib/rules'
import type { LiftsScope, OccurrenceFact } from './directory'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('lifts').child({ component: 'notices' })

export type LiftNotice = {
  kind: LiftsNoticeKind
  recipients: readonly string[]
  /** The record the notice is about (a request or an offer id) and its version. */
  sourceId: string
  version: Date
  direction: Direction | null
}

export type NoticeContext = {
  container: AwilixContainer
  scope: LiftsScope
  session: Pick<OccurrenceFact, 'id' | 'activityName' | 'startAt'>
  timeZone: string
  actor: { userId: string | null; actingRole: ActingRole; personId: string | null }
}

/** Enqueues `notices` with the transaction's `em`; the dispatch ids to publish after the commit. */
export async function enqueueNotices(
  em: EntityManager,
  context: NoticeContext,
  notices: readonly LiftNotice[],
): Promise<string[]> {
  if (!context.container.hasRegistration(FOUNDATION_DISPATCH)) return []
  const dispatch = context.container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const audienceContext = {
    container: context.container,
    ...context.scope,
    scope: [{ kind: 'system_job' as const }],
    em,
  }
  const ids: string[] = []
  for (const notice of notices) {
    const people = [...new Set(notice.recipients)].filter((id) => id !== context.actor.personId)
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
        template: liftsTemplateId(notice.kind),
        params: {
          occurrenceId: context.session.id,
          activityName: context.session.activityName,
          startsAt: context.session.startAt,
          timeZone: context.timeZone,
          direction: notice.direction,
        },
        recipients,
        source: { module: 'lifts', type: `lifts:${notice.kind}`, id: notice.sourceId },
        idempotencyKey: notificationKey(notice.kind, notice.sourceId, notice.version, 'all'),
        actor: { userId: context.actor.userId, actingRole: context.actor.actingRole },
      },
      { ...context.scope, scope: audienceContext.scope, em },
    )
    if (result.created) ids.push(result.dispatchId)
  }
  return ids
}

/** After the commit: publishes the enqueued dispatches; a failure is logged (the dispatch sweeper republishes). */
export async function publishNotices(
  container: AwilixContainer,
  scope: LiftsScope,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0 || !container.hasRegistration(FOUNDATION_DISPATCH)) return
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  for (const id of ids) {
    try {
      await dispatch.publish(id, scope)
    } catch (error: unknown) {
      logger.warn('Lifts notice publish failed; the sweeper republishes it', {
        dispatchId: id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
