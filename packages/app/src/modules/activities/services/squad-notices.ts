// The call-up notices (match call-up spec *Events, Jobs, Notifications* rows `activities.squad.sent`,
// `activities.called_up` / `activities.call_up_withdrawn`; REQ-SQ05, J-SQ04, Q-SQ03; phase 2, #1928):
// - for each person a send added, the person's guardians active on the session's date and the person themself when
//   they have an account get `activities.called_up`; for each person it removed, the same people get
//   `activities.call_up_withdrawn`. One notice per child and send; in the app and, through the push allow-list entries
//   `activities` registers (`lib/squads.ts` `SQUAD_PUSH_ENTRIES`), by push in the `attendance` category. No e-mail;
// - the variables are the child's first name and the session's day and time only, never the surname;
// - no notice for a session that has started or is no longer planned (the session is read again at run time);
// - the dedupe key `(occurrenceId, personId, kind, sentAt)` is the notification's group key: a recipient who already
//   holds it is skipped, so a redelivered event tells nobody twice (serialized per session by an advisory lock).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Notification } from '@open-mercato/core/modules/notifications/data/entities'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { calendarDateInZone } from '@vereino/core'
import { createClubNotificationBatch } from '@/modules/foundation'
import { Occurrence } from '../data/entities'
import { wallTimeInZone } from '../lib/activities-rules'
import { squadClosed, squadNoticeKey, squadNotices } from '../lib/squads'
import notificationTypes from '../notifications'
import { activeGuardians, clubClock, findPersons, findUserIds, type ActivitiesScope } from './directory'

export type SquadSentEvent = {
  occurrenceId: string
  added: readonly string[]
  removed: readonly string[]
  sentAt: string
}

function typeOf(id: string) {
  const type = notificationTypes.find((entry) => entry.type === id)
  if (!type) throw new Error('[internal] the notification type is not declared: ' + id)
  return type
}

/** Sends the call-up notices of one send; returns how many notices (person × kind) reached at least one user. */
export async function notifySquadSent(
  container: AwilixContainer,
  scope: ActivitiesScope,
  event: SquadSentEvent,
  now: Date = new Date(),
): Promise<number> {
  const notices = squadNotices(event.added, event.removed)
  if (notices.length === 0) return 0
  const em = container.resolve<EntityManager>('em').fork()
  return em.transactional(async (tx) => {
    await tx.execute(`select pg_advisory_xact_lock(hashtext('vereino.squad-notice:' || ?))`, [event.occurrenceId])
    const session = await tx.findOne(Occurrence, { id: event.occurrenceId, ...scope, deletedAt: null })
    if (!session || squadClosed(session, now)) return 0
    const personIds = notices.map((notice) => notice.personId)
    const guardians = await activeGuardians(container, scope, personIds, session.occurrenceDate, tx)
    const everyone = [...new Set([...personIds, ...[...guardians.values()].flat()])]
    const userIds = await findUserIds(container, scope, everyone, tx)
    const persons = await findPersons(container, scope, personIds, tx)
    const { timeZone } = await clubClock(container, scope, now, tx)
    const date = calendarDateInZone(session.startAt, timeZone)
    const time = wallTimeInZone(session.startAt, timeZone).slice(0, 5)
    let sent = 0
    for (const notice of notices) {
      const recipients = [notice.personId, ...(guardians.get(notice.personId) ?? [])]
        .map((personId) => userIds.get(personId))
        .filter((userId): userId is string => Boolean(userId))
      const candidates = [...new Set(recipients)].sort()
      if (candidates.length === 0) continue
      const groupKey = squadNoticeKey(notice, session.id, event.sentAt)
      const told = new Set(
        (
          await tx.find(
            Notification,
            {
              tenantId: scope.tenantId,
              organizationId: scope.organizationId,
              type: notice.type,
              groupKey,
              recipientUserId: { $in: candidates },
            },
            { fields: ['id', 'recipientUserId'] },
          )
        ).map((row) => row.recipientUserId),
      )
      const recipientUserIds = candidates.filter((userId) => !told.has(userId))
      if (recipientUserIds.length === 0) continue
      const variables = { firstName: persons.get(notice.personId)?.firstName ?? '', date, time }
      await createClubNotificationBatch(
        container,
        buildBatchNotificationFromType(typeOf(notice.type), {
          recipientUserIds,
          sourceEntityType: 'activities:occurrence',
          sourceEntityId: session.id,
          linkHref: `/club/occurrences/${session.id}`,
          groupKey,
          titleVariables: variables,
          bodyVariables: variables,
        }),
        scope,
      )
      sent += 1
    }
    return sent
  })
}
