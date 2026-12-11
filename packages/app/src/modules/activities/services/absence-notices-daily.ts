// The daily club job's work for absence notices (absence notices spec *Events, Jobs, Notifications* row
// `activities:absence-notices-daily`, REQ-AN10, REQ-AN12, J-AN04, Q-AN02, Q-AN06; phase 2, #1421), one club per run:
// - the return check: an active notice until further notice whose expected return has come asks its reporter "is …
//   back?" (`activities.absence_notice_return_check`, linking to the notice: "back from today" or a new expected date),
//   then again at most once a week while it stays open. An open notice never ends by itself;
// - retention: 30 days after a notice ended (its last day; a withdrawn one: the day it was withdrawn), its category,
//   note and withdrawal reason are cleared and `category_cleared_at` is set. Dates, status and the excused declarations
//   stay (the notice then shows "absence" without a category).
// Idempotent per day: a reminded notice records `last_reminded_at`, a cleared one `category_cleared_at`; a second run
// changes nothing. Neither write moves `updated_at`, so a form open on a phone does not turn stale. `dryRun` counts.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { addDays, calendarDateInZone } from '@vereino/core'
import { createClubNotificationBatch } from '@/modules/foundation'
import { AbsenceNotice } from '../data/entities'
import { ABSENCE_RETENTION_DAYS, retentionDue, returnCheckDue } from '../lib/absence-notices'
import notificationTypes from '../notifications'
import { clubClock, findPersons, findUserIds, type ActivitiesScope } from './directory'

export const RETURN_CHECK_TYPE = 'activities.absence_notice_return_check'

export type AbsenceNoticesDailyCounts = {
  /** Reporters asked "is … back?" this run. */
  reminded: number
  /** Due return checks whose reporter has no account (recorded as asked, so the week's pace holds). */
  unreachable: number
  /** Notices whose category and note were cleared. */
  cleared: number
}

async function remindReturns(
  container: AwilixContainer,
  em: EntityManager,
  scope: ActivitiesScope,
  now: Date,
  dryRun: boolean,
  counts: AbsenceNoticesDailyCounts,
): Promise<void> {
  const { today, timeZone } = await clubClock(container, scope, now, em)
  const candidates = await em.find(
    AbsenceNotice,
    { ...scope, deletedAt: null, status: 'active', endsOn: null, expectedReturnOn: { $ne: null, $lte: today } },
    { orderBy: { expectedReturnOn: 'asc', id: 'asc' } },
  )
  const due = candidates.filter((notice) =>
    returnCheckDue(
      {
        status: notice.status,
        endsOn: notice.endsOn ?? null,
        expectedReturnOn: notice.expectedReturnOn ?? null,
        lastRemindedOn: notice.lastRemindedAt ? calendarDateInZone(notice.lastRemindedAt, timeZone) : null,
      },
      today,
    ),
  )
  if (due.length === 0) return
  const reporterIds = [...new Set(due.map((notice) => notice.reportedByPersonId).filter((id): id is string => !!id))]
  const [userIds, names] = await Promise.all([
    findUserIds(container, scope, reporterIds, em),
    findPersons(container, scope, [...new Set(due.map((notice) => notice.personId))], em),
  ])
  const type = notificationTypes.find((entry) => entry.type === RETURN_CHECK_TYPE)
  if (!type) throw new Error('[internal] the notification type is not declared: ' + RETURN_CHECK_TYPE)
  for (const notice of due) {
    const userId = notice.reportedByPersonId ? userIds.get(notice.reportedByPersonId) : undefined
    if (dryRun) {
      if (userId) counts.reminded += 1
      else counts.unreachable += 1
      continue
    }
    if (userId) {
      const variables = {
        firstName: names.get(notice.personId)?.firstName ?? '',
        date: notice.expectedReturnOn ?? today,
      }
      await createClubNotificationBatch(
        container,
        buildBatchNotificationFromType(type, {
          recipientUserIds: [userId],
          sourceEntityType: 'activities:absence_notice',
          sourceEntityId: notice.id,
          linkHref: `/club/absence-notices/${notice.id}`,
          groupKey: `${RETURN_CHECK_TYPE}:${notice.id}:${today}`,
          titleVariables: variables,
          bodyVariables: variables,
        }),
        scope,
      )
      counts.reminded += 1
    } else {
      counts.unreachable += 1
    }
    // A native update: the reminder is no change of the notice (`updated_at`, the client's version, stays).
    await em.nativeUpdate(AbsenceNotice, { id: notice.id, ...scope }, { lastRemindedAt: now })
  }
}

async function clearExpired(
  container: AwilixContainer,
  em: EntityManager,
  scope: ActivitiesScope,
  now: Date,
  dryRun: boolean,
  counts: AbsenceNoticesDailyCounts,
): Promise<void> {
  const { today, timeZone } = await clubClock(container, scope, now, em)
  const before = addDays(today, -ABSENCE_RETENTION_DAYS)
  const candidates = await em.find(
    AbsenceNotice,
    {
      ...scope,
      deletedAt: null,
      categoryClearedAt: null,
      $or: [{ status: { $in: ['ended', 'withdrawn'] } }, { endsOn: { $lt: before } }],
    },
    { fields: ['id', 'status', 'endsOn', 'closedAt'] },
  )
  const ids = candidates
    .filter((notice) =>
      retentionDue(
        {
          status: notice.status,
          endsOn: notice.endsOn ?? null,
          closedOn: notice.closedAt ? calendarDateInZone(notice.closedAt, timeZone) : null,
        },
        today,
      ),
    )
    .map((notice) => notice.id)
  if (ids.length === 0) return
  if (!dryRun) {
    await em.nativeUpdate(
      AbsenceNotice,
      { ...scope, id: { $in: ids }, categoryClearedAt: null },
      { category: null, note: null, closeReason: null, categoryClearedAt: now },
    )
  }
  counts.cleared += ids.length
}

/** One club's daily run: the return checks first, then retention. */
export async function runAbsenceNoticesDaily(
  container: AwilixContainer,
  scope: ActivitiesScope,
  options: { now: Date; dryRun: boolean },
): Promise<AbsenceNoticesDailyCounts> {
  const counts: AbsenceNoticesDailyCounts = { reminded: 0, unreachable: 0, cleared: 0 }
  const em = container.resolve<EntityManager>('em').fork()
  await remindReturns(container, em, scope, options.now, options.dryRun, counts)
  await clearExpired(container, em, scope, options.now, options.dryRun, counts)
  return counts
}
