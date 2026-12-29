// The coach's attendance list behind `GET /api/activities/occurrences/{id}/attendance` (club spec UI row
// `/club/occurrences/[id]/attendance`, glossary *Actual attendance*; R11, D-026; AC-007; #33): the group's participants
// on the session date and anyone with an attendance row, each with what the declarations say (per the kind: expected or
// absent under `absence_only`, confirmed, declined or unanswered under `confirm`), the actual attendance and who marked
// it in which role, plus the summary line and whether the check-off is open. Read by the same grants that check off: a
// coach of another group gets 403 `scope_denied`, an unknown session 404. For the coach of the session (acting role
// `coach`) each row also carries `consentFlags` — whether the `image` and `trips` consents are given today (people
// life-cycle spec REQ-L10, #309); a coordinator's or an administrator's list carries none.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, type ActingRole } from '@vereino/core'
import { assertInScope, scopeContract } from '@/modules/foundation'
import { CHECK_OFF_KINDS, checkOffRole, checkOffTarget, listedPersonIds } from '../commands/check-off'
import { cancelRoleOf } from '../commands/occurrences'
import { Attendance, Occurrence } from '../data/entities'
import {
  checkOffOpensAt,
  checkOffWindow,
  declarationSummary,
  declarationWindow,
  excusedCount,
  expectationOf,
  isExcused,
  type ActualAttendance,
  type CheckOffWindow,
  type Declared,
  type DeclarationKind,
  type DeclarationStatus,
  type DeclarationSummary,
  type Expectation,
} from '../lib/policy'
import { activityOf, describeOccurrence, type CalendarOccurrenceView } from './calendar'
import { deadlineReached, effectiveConfirmByMinutes, listRank } from '../lib/confirm-by'
import type { AbsenceCategory } from '../lib/absence-notices'
import { noticesByIds } from './absence-notices'
import { familyReminderSentAt } from './declaration-links'
import { familyReminderOffered } from '../lib/declaration-links'
import { attendanceSettings, consentFlags, findPersons, type ActivitiesScope } from './directory'
import type { ClosedBy } from './substitutions'

export type AttendanceListRow = {
  personId: string
  firstName: string | null
  lastName: string | null
  /** A participant of the group on the session date (others are on the list through their attendance row). */
  onRoster: boolean
  declared: Declared | null
  declarationStatus: DeclarationStatus | null
  expectation: Expectation
  actual: ActualAttendance | null
  markedByPersonId: string | null
  markedByName: string | null
  markedAsRole: string | null
  /** The coach of the session only (REQ-L10): whether the `image` and `trips` consents are given today. */
  consentFlags?: { image: boolean; trips: boolean }
  /** A final "no" declared before the start, not marked present (absence notices spec *Excused*, #1420). */
  excused: boolean
  /** The absence notice whose "no" the row holds: the category and dates for the tag, never the note. */
  absenceNotice?: {
    id: string
    category: AbsenceCategory | null
    endsOn: string | null
    expectedReturnOn: string | null
    hasNote: boolean
  }
}

export type AttendanceList = {
  occurrence: CalendarOccurrenceView
  declarationKind: DeclarationKind
  summary: DeclarationSummary & { excused: number }
  /** `confirm`: the participants who have not answered (REQ-A07); 0 for `absence_only`. */
  unansweredCount: number
  /** `open` from 30 minutes before the start until closed (DD-A13); `not_started` before; `not_planned` otherwise. */
  checkOff: CheckOffWindow
  /** The instant the check-off opens (the "opens at {time}" state of M-05). */
  checkOffOpensAt: string
  /** The role the caller checks off in. */
  actingRole: ActingRole
  /** Whether the caller may cancel the session (`coach_may_cancel`, #199). */
  mayCancel: boolean
  /** Who closed the session and when (#1582, REQ-CS05), or null. */
  closedBy: ClosedBy | null
  /**
   * "Remind who has not answered" (#2101): when a coach reminded the session's unanswered families (once per session),
   * and whether the list offers the button now.
   */
  familyReminder: { sentAt: string | null; offered: boolean }
  timeZone: string
  rows: AttendanceListRow[]
}

function fullName(person: { firstName: string; lastName: string } | undefined): string | null {
  return person ? `${person.firstName} ${person.lastName}`.trim() : null
}

/** The list for one session, or null when the session does not exist in the organization. */
export async function readAttendanceList(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
  now: Date = new Date(),
): Promise<AttendanceList | null> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const occurrence = await em.findOne(Occurrence, { id, ...scope, deletedAt: null })
  if (!occurrence) return null
  const grants = await scopeContract.resolve(ctx)
  const actingRole = checkOffRole(await assertInScope(grants, CHECK_OFF_KINDS, checkOffTarget(occurrence)))
  const attendances = await em.find(Attendance, { ...scope, occurrenceId: occurrence.id, deletedAt: null })
  const byPerson = new Map(attendances.map((row) => [row.personId, row]))
  const { rosterIds, listed } = await listedPersonIds(ctx, em, occurrence, attendances)
  const markerIds = [
    ...attendances.flatMap((row) => (row.markedByPersonId ? [row.markedByPersonId] : [])),
    ...(occurrence.completedByPersonId ? [occurrence.completedByPersonId] : []),
  ]
  const [persons, settings, activity, cancelRole] = await Promise.all([
    findPersons(ctx.container, scope, [...new Set([...listed, ...markerIds])], em),
    attendanceSettings(ctx.container, scope),
    activityOf(em, scope, occurrence.activityId),
    cancelRoleOf(ctx.container, grants, occurrence),
  ])
  // REQ-L10 (#309): the consent flags go to the coach of the session only, never to a coordinator or the administrator.
  const flags =
    actingRole === 'coach'
      ? await consentFlags(ctx.container, scope, [...listed], calendarDateInZone(now, settings.timeZone), em)
      : null
  const kind = settings.declarationKinds[activity?.type ?? 'other'] ?? 'confirm'
  const view = await describeOccurrence(ctx, scope, occurrence, kind, now)
  // REQ-A07: once the deadline is reached the list puts "no answer" first, so the coach sees whom to chase.
  const unansweredFirst = deadlineReached(
    occurrence.startAt,
    effectiveConfirmByMinutes(kind, occurrence.confirmByMinutesBefore),
    now,
  )
  const roster = new Set(rosterIds)
  const notices = await noticesByIds(
    em,
    scope,
    attendances.flatMap((row) => (row.absenceNoticeId ? [row.absenceNoticeId] : [])),
  )
  const rows = [...listed].map((personId): AttendanceListRow => {
    const person = persons.get(personId)
    const row = byPerson.get(personId)
    const notice = row?.absenceNoticeId ? notices.get(row.absenceNoticeId) : undefined
    return {
      personId,
      firstName: person?.firstName ?? null,
      lastName: person?.lastName ?? null,
      onRoster: roster.has(personId),
      declared: row?.declared ?? null,
      declarationStatus: row?.declarationStatus ?? null,
      expectation: expectationOf(kind, row),
      actual: row?.actual ?? null,
      markedByPersonId: row?.markedByPersonId ?? null,
      markedByName: row?.markedByPersonId ? fullName(persons.get(row.markedByPersonId)) : null,
      markedAsRole: row?.markedAsRole ?? null,
      ...(flags ? { consentFlags: flags.get(personId) ?? { image: false, trips: false } } : {}),
      excused: isExcused(row, occurrence.startAt),
      ...(notice
        ? {
            absenceNotice: {
              id: notice.id,
              category: notice.category ?? null,
              endsOn: notice.endsOn ?? null,
              expectedReturnOn: notice.expectedReturnOn ?? null,
              hasNote: typeof notice.note === 'string' && notice.note.length > 0,
            },
          }
        : {}),
    }
  })
  rows.sort(
    (a, b) =>
      listRank(a.expectation, unansweredFirst) - listRank(b.expectation, unansweredFirst) ||
      (a.lastName ?? '').localeCompare(b.lastName ?? '') ||
      (a.firstName ?? '').localeCompare(b.firstName ?? '') ||
      a.personId.localeCompare(b.personId),
  )
  const summary = {
    ...declarationSummary(kind, rosterIds, attendances),
    excused: excusedCount(rosterIds, attendances, occurrence.startAt),
  }
  const reminderSentAt = (await familyReminderSentAt(ctx.container, scope, occurrence.id))?.toISOString() ?? null
  return {
    occurrence: view,
    declarationKind: kind,
    summary,
    unansweredCount: summary.unanswered,
    checkOff: checkOffWindow(occurrence, now),
    checkOffOpensAt: checkOffOpensAt(occurrence.startAt).toISOString(),
    actingRole,
    mayCancel: cancelRole !== null,
    closedBy: occurrence.completedAt
      ? {
          personId: occurrence.completedByPersonId ?? null,
          name: occurrence.completedByPersonId ? fullName(persons.get(occurrence.completedByPersonId)) : null,
          at: occurrence.completedAt.toISOString(),
        }
      : null,
    familyReminder: {
      sentAt: reminderSentAt,
      offered: familyReminderOffered({
        kind,
        window: declarationWindow(occurrence, now),
        sentAt: reminderSentAt,
        unanswered: summary.unanswered,
      }),
    },
    timeZone: settings.timeZone,
    rows,
  }
}
