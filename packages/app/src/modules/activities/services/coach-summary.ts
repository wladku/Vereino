// The monthly coach summary's work for one club (coach substitutions spec REQ-CS08, BR-CS7, J-CS04, DD-CS10, Q-CS08;
// phase 3, #1583) — the daily `activities:monthly-coach-summary` job at 07:00 club time:
// - from the 2nd of a month (`lib/coach-summary.ts`) the previous month is summarised once per club; a run that finds
//   the month's marker (`activities_coach_summary_runs`) sends nothing, so the job's daily runs after the 2nd are the
//   catch-up of a missed run and never a repeat;
// - the club administrators get `activities.coach_summary_month` for the whole club and each coordinator (not an
//   administrator) for their sections: coaches, sessions led, hours, substitutions and the sessions still unsettled,
//   linking to the backend report; every coach with a row (or with an unsettled session) gets
//   `activities.coach_summary_own`: their sessions led, hours, substitutions and unsettled sessions, linking to
//   `/club/coach/units`. Counts only: names stay in the report behind its feature check;
// - "once": a transaction-level advisory lock on the club and month serializes two runs; the notices are created with
//   the platform's `skipExistingGroup` (one per recipient, type and month), then the marker is written in the same
//   transaction that holds the lock. A run that failed half way repeats no notice and writes the marker next time.
// - text (#1606): each recipient's notice is written in their locale (`localeForPerson` through the contact resolver):
//   one batch per locale, with the month by name and the numbers as that locale writes them.
// `dryRun` counts and writes nothing.
import type { FilterQuery } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { calendarDateInZone } from '@vereino/core'
import { contactResolver, createClubNotificationBatch, messageVocabulary } from '@/modules/foundation'
import { CoachSummaryRun, Occurrence } from '../data/entities'
import {
  coachSummaryGroupKey,
  coachSummaryMonth,
  coachSummaryVariables,
  monthTotals,
  recipientsByLocale,
  sectionsByCoordinator,
  sessionsLed,
  summaryAudiences,
  type SummaryFigures,
  type SummaryRecipient,
} from '../lib/coach-summary'
import { monthRange } from '../lib/coach-units'
import { unsettledCutoff } from '../lib/substitutions'
import notificationTypes from '../notifications'
import { buildCoachUnitsReport, ranInMonth, type CoachUnitsReport } from './coach-units'
import {
  clubAdminIds,
  clubClock,
  findUserIds,
  listSectionsAmong,
  sectionCoordinatorIdsOn,
  type ActivitiesScope,
} from './directory'

export const COACH_SUMMARY_MONTH_TYPE = 'activities.coach_summary_month'
export const COACH_SUMMARY_OWN_TYPE = 'activities.coach_summary_own'

export type CoachSummaryCounts = {
  /** The summarised month, or null before the summary day. */
  month: string | null
  /** The month's marker was already there: nothing was sent. */
  alreadySent: boolean
  /** Administrators and coordinators told (users). */
  monthNotified: number
  /** Coaches told their own line (users). */
  ownNotified: number
}

function notificationType(type: string) {
  const found = notificationTypes.find((entry) => entry.type === type)
  if (!found) throw new Error('[internal] the notification type is not declared: ' + type)
  return found
}

/** The month's planned sessions that ended 24 hours ago or more (README B-15 "Unsettled"), by coach id. */
async function unsettledByCoach(
  em: EntityManager,
  scope: ActivitiesScope,
  month: string,
  timeZone: string,
  now: Date,
): Promise<Map<string, number>> {
  const range = monthRange(month) as { from: string; to: string }
  const where: FilterQuery<Occurrence> = {
    ...scope,
    status: 'planned',
    deletedAt: null,
    coachPersonId: { $ne: null },
    ...ranInMonth({ ...range, timeZone }),
    endAt: { $lte: unsettledCutoff(now) },
  }
  const rows = await em.find(Occurrence, where, { fields: ['id', 'coachPersonId'] })
  const counts = new Map<string, number>()
  for (const row of rows) {
    const coach = row.coachPersonId as string
    counts.set(coach, (counts.get(coach) ?? 0) + 1)
  }
  return counts
}

/** The coordinators' sections on `today`, by person. */
async function coordinatorSections(
  container: AwilixContainer,
  scope: ActivitiesScope,
  today: string,
  em: EntityManager,
): Promise<Map<string, string[]>> {
  const sections = await listSectionsAmong(container, scope, null, em)
  const bySection = new Map<string, string[]>()
  for (const section of sections) {
    bySection.set(section.id, await sectionCoordinatorIdsOn(container, scope, section.id, today, em))
  }
  return sectionsByCoordinator(bySection)
}

type Notice = { recipients: SummaryRecipient[]; linkHref: string; figures: SummaryFigures }

/** The users of `personIds` with the locale each one's notice is written in; a person without a user is left out. */
async function summaryRecipients(
  container: AwilixContainer,
  scope: ActivitiesScope,
  personIds: readonly string[],
  em: EntityManager,
): Promise<Map<string, SummaryRecipient>> {
  const unique = [...new Set(personIds)]
  // One after the other: both read on the same EntityManager fork.
  const userIds = await findUserIds(container, scope, unique, em)
  const contacts = await contactResolver(container).contacts(unique, { container, ...scope, scope: [], em })
  const locales = new Map(contacts.map((contact) => [contact.personId, contact.locale]))
  const recipients = new Map<string, SummaryRecipient>()
  for (const personId of unique) {
    const userId = userIds.get(personId)
    const locale = locales.get(personId)
    if (userId && locale) recipients.set(personId, { userId, locale })
  }
  return recipients
}

async function monthNotices(
  container: AwilixContainer,
  scope: ActivitiesScope,
  month: string,
  clubReport: CoachUnitsReport,
  today: string,
  now: Date,
  em: EntityManager,
): Promise<Notice[]> {
  const [adminIds, coordinators] = await Promise.all([
    clubAdminIds(container, scope, today, em),
    coordinatorSections(container, scope, today, em),
  ])
  const audiences = summaryAudiences(adminIds, coordinators)
  const recipients = await summaryRecipients(
    container,
    scope,
    audiences.flatMap((audience) => audience.personIds),
    em,
  )
  const notices: Notice[] = []
  for (const audience of audiences) {
    const report = audience.sectionIds
      ? await buildCoachUnitsReport(
          container,
          scope,
          { kind: 'sections', sectionIds: audience.sectionIds },
          { month },
          false,
          now,
        )
      : clubReport
    const totals = monthTotals(report.items)
    // A part of the club with nothing to report (no closed session, nothing unsettled) gets no notice.
    if (totals.coaches === 0 && report.unsettledCount === 0) continue
    const users = audience.personIds
      .map((id) => recipients.get(id))
      .filter((recipient): recipient is SummaryRecipient => !!recipient)
    if (users.length === 0) continue
    notices.push({
      recipients: users,
      linkHref: `/backend/activities/reports/coach-units?month=${month}`,
      figures: {
        month,
        coaches: totals.coaches,
        sessions: totals.sessions,
        minutes: totals.minutes,
        substitutions: totals.substitutions,
        unsettled: report.unsettledCount,
      },
    })
  }
  return notices
}

async function ownNotices(
  container: AwilixContainer,
  scope: ActivitiesScope,
  month: string,
  clubReport: CoachUnitsReport,
  timeZone: string,
  now: Date,
  em: EntityManager,
): Promise<Notice[]> {
  const unsettled = await unsettledByCoach(em, scope, month, timeZone, now)
  const rows = new Map(clubReport.items.map((row) => [row.personId, row]))
  const coachIds = [...new Set([...rows.keys(), ...unsettled.keys()])].sort()
  const recipients = await summaryRecipients(container, scope, coachIds, em)
  const notices: Notice[] = []
  for (const personId of coachIds) {
    const recipient = recipients.get(personId)
    if (!recipient) continue
    const row = rows.get(personId)
    notices.push({
      recipients: [recipient],
      linkHref: `/club/coach/units?month=${month}`,
      figures: {
        month,
        sessions: row ? sessionsLed(row) : 0,
        minutes: row?.minutesLed ?? 0,
        substitutions: row?.takenOver ?? 0,
        unsettled: unsettled.get(personId) ?? 0,
      },
    })
  }
  return notices
}

async function send(
  container: AwilixContainer,
  scope: ActivitiesScope,
  type: string,
  month: string,
  notice: Notice,
): Promise<number> {
  let sent = 0
  // The club's summary speaks the club's words (REQ-SV03, REQ-SV08, #1683); a coach's own summary names nobody's role.
  const vocabulary =
    type === COACH_SUMMARY_MONTH_TYPE ? await messageVocabulary(container, scope, { club: true }) : null
  for (const [locale, userIds] of recipientsByLocale(notice.recipients)) {
    const variables = coachSummaryVariables(locale, notice.figures)
    const created = await createClubNotificationBatch(
      container,
      buildBatchNotificationFromType(notificationType(type), {
        recipientUserIds: userIds,
        sourceEntityType: 'activities:organization',
        sourceEntityId: scope.organizationId,
        linkHref: notice.linkHref,
        groupKey: coachSummaryGroupKey(type, month),
        titleVariables: variables,
        bodyVariables: variables,
      }),
      scope,
      { skipExistingGroup: true },
      vocabulary,
    )
    sent += created.length
  }
  return sent
}

/** One run of the monthly coach summary for the club; returns what it sent (or, with `dryRun`, would send). */
export async function runMonthlyCoachSummary(
  container: AwilixContainer,
  scope: ActivitiesScope,
  now: Date,
  dryRun = false,
): Promise<CoachSummaryCounts> {
  const em = container.resolve<EntityManager>('em').fork()
  const { today, timeZone } = await clubClock(container, scope, now, em)
  const month = coachSummaryMonth(today)
  const counts: CoachSummaryCounts = { month, alreadySent: false, monthNotified: 0, ownNotified: 0 }
  if (!month) return counts
  // The notices go out now, so the staff who get them are today's administrators and coordinators, also when `now`
  // replays another instant (an operator catching up; the tests' clock).
  const staffDay = calendarDateInZone(new Date(), timeZone)
  return em.transactional(async (tx) => {
    await tx.execute(`select pg_advisory_xact_lock(hashtext('vereino.coach-summary:' || ? || ':' || ?))`, [
      scope.organizationId,
      month,
    ])
    if ((await tx.count(CoachSummaryRun, { ...scope, month })) > 0) return { ...counts, alreadySent: true }
    const read = container.resolve<EntityManager>('em').fork()
    const clubReport = await buildCoachUnitsReport(
      container,
      scope,
      { kind: 'sections', sectionIds: null },
      { month },
      false,
      now,
    )
    const [toStaff, toCoaches] = await Promise.all([
      monthNotices(container, scope, month, clubReport, staffDay, now, read),
      ownNotices(container, scope, month, clubReport, timeZone, now, read.fork()),
    ])
    if (dryRun) {
      return {
        ...counts,
        monthNotified: toStaff.reduce((sum, notice) => sum + new Set(notice.recipients.map((r) => r.userId)).size, 0),
        ownNotified: toCoaches.length,
      }
    }
    for (const notice of toStaff)
      counts.monthNotified += await send(container, scope, COACH_SUMMARY_MONTH_TYPE, month, notice)
    for (const notice of toCoaches)
      counts.ownNotified += await send(container, scope, COACH_SUMMARY_OWN_TYPE, month, notice)
    tx.persist(tx.create(CoachSummaryRun, { ...scope, month, sentAt: new Date() }))
    await tx.flush()
    return counts
  })
}
