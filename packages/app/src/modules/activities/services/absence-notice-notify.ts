// The notifications of absence notices (absence notices spec *Events, Jobs, Notifications* rows
// `activities.absence_notice.created` / `updated`, REQ-AN09, J-AN05, DD-AN08, DD-AN10, Q-AN07; D-053; phase 2, #1421):
// - the coach of each session the notice covers that starts within the next 24 hours (its assigned coach, else the
//   group's coaches and assistants) gets `activities.absence_notice_reported`, once per notice and day: the group key
//   holds the notice and the club day, and a recipient who already has it is skipped. In the app and by push
//   (`attendance`): the person's first name and the session's day and time only — never the surname, the category or
//   the note. No e-mail; the coordinator gets nothing (they use the group's list);
// - when a coach (or the ward themself) reported it, the person's active guardians with an account get
//   `activities.absence_notice_by_other`, so a wrong notice is noticed (in the app only; no category) — unless the
//   ward's own notice already asks them to confirm its sessions (`guardian_confirm`): one notification per notice (#1438).
// Never the user who acted. Each run reads the notice and its declarations again: a notice closed or a session no
// longer held since the event tells nobody.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Notification } from '@open-mercato/core/modules/notifications/data/entities'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { calendarDateInZone } from '@vereino/core'
import { createClubNotificationBatch } from '@/modules/foundation'
import { AbsenceNotice, Attendance, Occurrence } from '../data/entities'
import { wallTimeInZone } from '../lib/activities-rules'
import { coachNoticeDue, sessionLeaderIds } from '../lib/absence-notices'
import notificationTypes from '../notifications'
import { activeGuardians, clubClock, findPersons, findUserIds, rosterOn, type ActivitiesScope } from './directory'

export const ABSENCE_REPORTED_TYPE = 'activities.absence_notice_reported'
export const ABSENCE_BY_OTHER_TYPE = 'activities.absence_notice_by_other'

/** The group key of the coach's notice: one per notice and club day (spec: one per coach per notice per day). */
export function coachNoticeKey(noticeId: string, today: string): string {
  return `${ABSENCE_REPORTED_TYPE}:${noticeId}:${today}`
}

function typeOf(id: string) {
  const type = notificationTypes.find((entry) => entry.type === id)
  if (!type) throw new Error('[internal] the notification type is not declared: ' + id)
  return type
}

/**
 * Tells the coaches of the covered sessions starting within 24 hours; returns the users told now (sorted). Serialized
 * per notice by a transaction-level advisory lock, so two deliveries at once never tell a coach twice.
 */
export async function notifyCoachesOfNotice(
  container: AwilixContainer,
  scope: ActivitiesScope,
  event: { noticeId: string; occurrenceIds: readonly string[]; actorUserId: string | null },
  now: Date = new Date(),
): Promise<string[]> {
  if (event.occurrenceIds.length === 0) return []
  const type = typeOf(ABSENCE_REPORTED_TYPE)
  const em = container.resolve<EntityManager>('em').fork()
  return em.transactional(async (tx) => {
    await tx.execute(`select pg_advisory_xact_lock(hashtext('vereino.absence-notice-coach:' || ?))`, [event.noticeId])
    const notice = await tx.findOne(AbsenceNotice, { id: event.noticeId, ...scope, deletedAt: null })
    if (!notice || notice.status !== 'active') return []
    const sessions = (
      await tx.find(Occurrence, {
        ...scope,
        id: { $in: [...event.occurrenceIds] },
        deletedAt: null,
        status: 'planned',
      })
    ).filter((session) => coachNoticeDue(session.startAt, now))
    if (sessions.length === 0) return []
    // Only sessions whose "no" the notice still holds (a later answer of someone else took the session over).
    const held = new Set(
      (
        await tx.find(
          Attendance,
          {
            ...scope,
            absenceNoticeId: notice.id,
            occurrenceId: { $in: sessions.map((session) => session.id) },
            deletedAt: null,
          },
          { fields: ['occurrenceId'] },
        )
      ).map((row) => row.occurrenceId),
    )
    const due = sessions
      .filter((session) => held.has(session.id))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.id.localeCompare(b.id))
    if (due.length === 0) return []
    const { today, timeZone } = await clubClock(container, scope, now, tx)
    // Each leader is told about the first due session they run.
    const sessionOfLeader = new Map<string, Occurrence>()
    for (const session of due) {
      const roster = session.coachPersonId
        ? []
        : await rosterOn(container, scope, session.groupId, session.occurrenceDate, tx)
      for (const leaderId of sessionLeaderIds(session.coachPersonId ?? null, roster)) {
        if (!sessionOfLeader.has(leaderId)) sessionOfLeader.set(leaderId, session)
      }
    }
    const userIds = await findUserIds(container, scope, [...sessionOfLeader.keys()], tx)
    const groupKey = coachNoticeKey(notice.id, today)
    const candidates = [...new Set(userIds.values())].filter((userId) => userId !== event.actorUserId)
    if (candidates.length === 0) return []
    const told = new Set(
      (
        await tx.find(
          Notification,
          {
            tenantId: scope.tenantId,
            organizationId: scope.organizationId,
            type: ABSENCE_REPORTED_TYPE,
            groupKey,
            recipientUserId: { $in: candidates },
          },
          { fields: ['id', 'recipientUserId'] },
        )
      ).map((row) => row.recipientUserId),
    )
    const bySession = new Map<string, { session: Occurrence; users: Set<string> }>()
    for (const [leaderId, session] of sessionOfLeader) {
      const userId = userIds.get(leaderId)
      if (!userId || userId === event.actorUserId || told.has(userId)) continue
      const entry = bySession.get(session.id) ?? { session, users: new Set<string>() }
      entry.users.add(userId)
      bySession.set(session.id, entry)
    }
    if (bySession.size === 0) return []
    const person = (await findPersons(container, scope, [notice.personId], tx)).get(notice.personId)
    const notified: string[] = []
    for (const { session, users } of bySession.values()) {
      const recipientUserIds = [...users].sort()
      const variables = {
        firstName: person?.firstName ?? '',
        date: calendarDateInZone(session.startAt, timeZone),
        time: wallTimeInZone(session.startAt, timeZone).slice(0, 5),
      }
      await createClubNotificationBatch(
        container,
        buildBatchNotificationFromType(type, {
          recipientUserIds,
          sourceEntityType: 'activities:occurrence',
          sourceEntityId: session.id,
          linkHref: `/club/occurrences/${session.id}/attendance`,
          groupKey,
          titleVariables: variables,
          bodyVariables: variables,
        }),
        scope,
      )
      notified.push(...recipientUserIds)
    }
    return notified.sort()
  })
}

/**
 * Tells the person's active guardians that a coach (or the ward) reported the absence; returns the users told (none
 * for a guardian's own notice, a ward's own notice whose sessions wait for the guardian's confirmation, an adult
 * without guardians, or a closed notice).
 */
export async function notifyGuardiansOfNotice(
  container: AwilixContainer,
  scope: ActivitiesScope,
  event: { noticeId: string; actorUserId: string | null },
  now: Date = new Date(),
): Promise<string[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const notice = await em.findOne(AbsenceNotice, { id: event.noticeId, ...scope, deletedAt: null })
  if (!notice || notice.status !== 'active' || notice.reportedAs === 'guardian') return []
  // A ward's own notice under `guardian_confirm` already asks the guardians to confirm each covered session
  // (`activities.guardian_confirmation_needed`): that request tells them, so a second notification is not sent (#1438).
  // A row the guardian has decided already (a fast decision before this run) counts as asked.
  if (notice.reportedAs === 'self') {
    const asked = await em.count(Attendance, {
      ...scope,
      absenceNoticeId: notice.id,
      deletedAt: null,
      $or: [{ declarationStatus: 'pending_guardian' }, { guardianDecidedAt: { $ne: null } }],
    })
    if (asked > 0) return []
  }
  const { today } = await clubClock(container, scope, now, em)
  const guardians = (await activeGuardians(container, scope, [notice.personId], today, em)).get(notice.personId) ?? []
  if (guardians.length === 0) return []
  const userIds = await findUserIds(container, scope, guardians, em)
  const recipientUserIds = [...new Set(userIds.values())].filter((userId) => userId !== event.actorUserId).sort()
  if (recipientUserIds.length === 0) return []
  const names = await findPersons(
    container,
    scope,
    [notice.personId, ...(notice.reportedByPersonId ? [notice.reportedByPersonId] : [])],
    em,
  )
  const person = names.get(notice.personId)
  const reporter = notice.reportedByPersonId ? names.get(notice.reportedByPersonId) : undefined
  const variables = {
    firstName: person?.firstName ?? '',
    reporter: reporter ? `${reporter.firstName} ${reporter.lastName}`.trim() : '',
    from: notice.startsOn,
  }
  const type = typeOf(ABSENCE_BY_OTHER_TYPE)
  await createClubNotificationBatch(
    container,
    buildBatchNotificationFromType(type, {
      recipientUserIds,
      sourceEntityType: 'activities:absence_notice',
      sourceEntityId: notice.id,
      linkHref: `/club/absence-notices/${notice.id}`,
      groupKey: `${ABSENCE_BY_OTHER_TYPE}:${notice.id}`,
      titleVariables: variables,
      bodyVariables: variables,
    }),
    scope,
  )
  return recipientUserIds
}
