// The notice of a returned outline (season plan and inspection pack spec phase 3, *Outline review* → "Return with a
// note", *Edge Cases* → "Notice delivery fails", AF-4; #2028): the author of the outline gets one in-app notice through
// the foundation dispatch, in the club's scope, keyed by the outline and the review time, so a redelivered event sends
// nothing twice. An author without an account is skipped; a failure never touches the review (the status change is
// committed before the event). Called by the persistent subscriber `training:outline-returned-notice`.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { Recipient } from '@vereino/core'
import type { DispatchService } from '@/modules/foundation'
import { OUTLINE_RETURNED_TEMPLATE } from '../emails/templates'
import { userIdsOf, type TrainingScope } from './directory'

const FOUNDATION_DISPATCH = 'foundationDispatch'
const logger = createLogger('training').child({ component: 'review-notice' })

export type ReturnedNotice = { outlineId: string; authorPersonId: string; reviewedAt: string }

/** The dispatch key of one return of one outline. */
export function returnedNoticeKey(notice: Pick<ReturnedNotice, 'outlineId' | 'reviewedAt'>): string {
  return `training:outline_returned:${notice.outlineId}:${notice.reviewedAt}`
}

/** Enqueues and publishes the notice; false when there is nobody to reach or the key was used before. */
export async function sendReturnedNotice(
  container: AwilixContainer,
  scope: TrainingScope,
  notice: ReturnedNotice,
): Promise<boolean> {
  if (!container.hasRegistration(FOUNDATION_DISPATCH)) {
    throw new Error('[internal] training returned-outline notices need the foundation dispatch')
  }
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const em = container.resolve<EntityManager>('em').fork()
  const userId = (await userIdsOf(container, scope, [notice.authorPersonId], em)).get(notice.authorPersonId)
  if (!userId) {
    logger.info('Returned outline notice skipped: the author has no account', { outlineId: notice.outlineId })
    return false
  }
  const recipients: Recipient[] = [
    {
      personId: notice.authorPersonId,
      userId,
      email: null,
      locale: 'en',
      reasons: ['direct'],
      channels: ['in_app'],
    },
  ]
  const enqueued = await em.transactional((tx) =>
    dispatch.enqueue(
      tx,
      {
        template: OUTLINE_RETURNED_TEMPLATE,
        params: { outlineId: notice.outlineId },
        recipients,
        source: { module: 'training', type: 'training:outline', id: notice.outlineId },
        idempotencyKey: returnedNoticeKey(notice),
        actor: { userId: null, actingRole: 'system' },
      },
      { ...scope, scope: [{ kind: 'system_job' }], em: tx },
    ),
  )
  if (!enqueued.created) return false
  await dispatch.publish(enqueued.dispatchId, scope)
  return true
}
