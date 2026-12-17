// The activities part of `seed-pilot --refresh` (pilot club refresh spec *Proposed Solution* 3–4, PF-REQ-03, PF-REQ-05,
// PF-REQ-06, PF-D08; #1608), registered with the activities pilot seed contributor:
// - facts: first the fill — every date of an active group's weekly training series from 28 days before to 28 days
//   after the anchor that has no live session is written as the generator writes a session, directly and without the
//   generator's `activities.occurrence.generated` event (in a live club it supersedes rental requests, e-mailing the
//   renter, and re-applies absence notices, which notify); a dry run only plans them. Then the series and the sessions
//   of the active groups: from the oldest planned one to 28 days after the anchor, with who has an attendance row,
//   how many declared `no`, and whether a person checked one off (a row with `actual` that the ledger does not list);
// - `activities.refresh_history` — closes the plan's sessions with attendance marked by the session's coach: a new row
//   for a participant without one, only `actual` on a declaration row (the declaration stays as declared);
// - `activities.refresh_upcoming` — the guardians' declared absences on the next sessions, the cancellation, the
//   matches (a past one closed with its score and attendance), the near away matches of the lifts demo at their typed
//   venue (`is_away`, no club place; #1686) and the one-off training tomorrow.
// No event, no notification: rows are written through the module's entities, never by a route. Ids of other modules'
// records come from the facts and the plan only.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { addCalendarDays, expandOccurrences, normalizeLocalTime, zonedInstant, type CalendarDate } from '@vereino/core'
import {
  PILOT_REFRESH_OPPONENT_KEY,
  type PilotRefreshAttendance,
  type PilotRefreshContext,
  type PilotRefreshFacts,
  type PilotRefreshOneOff,
  type PilotRefreshSession,
  type PilotRefreshStep,
  type PilotSeedLedger,
  type PilotSeedScope,
} from '@/modules/foundation'
import { Activity, Attendance, Occurrence } from '../data/entities'
import { lastSessionDay } from '../lib/activities-rules'
import { declareYes } from './pilot-declarations'
import { activityRule } from './series'

const MODULE = 'activities'
/** The days before and after the anchor the fill covers (the refresh's history and its upcoming weeks). */
export const REFRESH_FILL_DAYS = 28
/** Absences of a closed session were declared the evening before (18 hours before the start), as the seed does. */
const DECLARED_HOURS_BEFORE = 18

function emOf(ctx: PilotRefreshContext): EntityManager {
  return ctx.container.resolve<EntityManager>('em').fork()
}

/** `HH:MM` of `instant` in `timeZone`. */
export function wallTimeIn(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    instant,
  )
}

type SeriesRow = {
  activity: Activity
  weekdays: string[]
  dates: (from: CalendarDate, to: CalendarDate) => CalendarDate[]
}

/** The active weekly training series of the active groups that still run on the anchor day, oldest first. */
async function weeklySeries(em: EntityManager, scope: PilotSeedScope, facts: PilotRefreshFacts): Promise<SeriesRow[]> {
  const groupIds = facts.groups.map((group) => group.id)
  if (groupIds.length === 0) return []
  const activities = await em.find(
    Activity,
    {
      ...scope,
      groupId: { $in: groupIds },
      type: 'training',
      recurrenceRule: { $ne: null },
      isActive: true,
      deletedAt: null,
    },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  const rows: SeriesRow[] = []
  for (const activity of activities) {
    const rule = await activityRule(activity)
    if (!rule || rule.freq !== 'WEEKLY') continue
    const last = lastSessionDay(rule, activity.startsOn, activity.endsOn ?? null)
    if (last !== null && last < facts.anchorDate) continue
    rows.push({
      activity,
      weekdays: [...rule.byDay],
      dates: (from, to) => {
        const start = from > activity.startsOn ? from : activity.startsOn
        const end = last !== null && last < to ? last : to
        if (start > end) return []
        return expandOccurrences(
          rule,
          {
            startsOn: activity.startsOn,
            startTime: activity.defaultStartTime,
            endTime: activity.defaultEndTime,
            timeZone: facts.timeZone,
          },
          { from: start, to: end },
        ).map((session) => session.date)
      },
    })
  }
  return rows
}

/** The fields of a series session on `date`, as the generator writes one (no conflict check: the club is a pilot). */
function generatedFields(scope: PilotSeedScope, activity: Activity, date: CalendarDate, timeZone: string) {
  return {
    id: randomUUID(),
    ...scope,
    activityId: activity.id,
    groupId: activity.groupId,
    sectionId: activity.sectionId,
    occurrenceDate: date,
    startAt: zonedInstant(date, normalizeLocalTime(activity.defaultStartTime), timeZone),
    endAt: zonedInstant(date, normalizeLocalTime(activity.defaultEndTime), timeZone),
    placeId: activity.defaultPlaceId,
    venueName: activity.venueName ?? null,
    venueAddress: activity.venueAddress ?? null,
    coachPersonId: activity.defaultCoachPersonId ?? null,
    gatheringMinutesBefore: activity.gatheringMinutesBefore ?? null,
    confirmByMinutesBefore: activity.confirmByMinutesBefore ?? null,
  }
}

/**
 * Writes the missing series sessions of the fill window, one transaction per series; returns the planned sessions of a
 * dry run (written nothing) and the count.
 */
async function fill(
  ctx: PilotRefreshContext,
  facts: PilotRefreshFacts,
  series: SeriesRow[],
): Promise<{ count: number; planned: PilotRefreshSession[] }> {
  const from = addCalendarDays(facts.anchorDate, -REFRESH_FILL_DAYS)
  const to = addCalendarDays(facts.anchorDate, REFRESH_FILL_DAYS)
  let count = 0
  const planned: PilotRefreshSession[] = []
  const missingOf = async (em: EntityManager, activity: Activity, wanted: CalendarDate[]) => {
    const taken = await em.find(
      Occurrence,
      { ...ctx.scope, activityId: activity.id, deletedAt: null, occurrenceDate: { $gte: from, $lte: to } },
      { fields: ['id', 'occurrenceDate'] },
    )
    const takenDates = new Set(taken.map((row) => row.occurrenceDate))
    return wanted.filter((entry) => !takenDates.has(entry))
  }
  for (const { activity, dates } of series) {
    const wanted = dates(from, to)
    if (wanted.length === 0) continue
    if (ctx.dryRun) {
      // Planned only: the facts carry the sessions the real run would write, nothing is written.
      for (const date of await missingOf(emOf(ctx), activity, wanted)) {
        const fields = generatedFields(ctx.scope, activity, date, facts.timeZone)
        planned.push(sessionFact({ ...fields, status: 'planned' }, activity, [], new Set(), facts.timeZone))
        count += 1
      }
      continue
    }
    await emOf(ctx).transactional(async (em) => {
      for (const date of await missingOf(em, activity, wanted)) {
        em.persist(em.create(Occurrence, generatedFields(ctx.scope, activity, date, facts.timeZone)))
        count += 1
      }
    })
  }
  return { count, planned }
}

type AttendanceRow = Pick<Attendance, 'id' | 'occurrenceId' | 'personId' | 'actual' | 'declared'>

type OccurrenceFields = Pick<
  Occurrence,
  'id' | 'activityId' | 'groupId' | 'occurrenceDate' | 'startAt' | 'endAt' | 'status' | 'coachPersonId'
>

function sessionFact(
  occurrence: OccurrenceFields,
  activity: Pick<Activity, 'type' | 'recurrenceRule' | 'isAway'> | undefined,
  rows: readonly AttendanceRow[],
  seeded: Set<string>,
  timeZone: string,
): PilotRefreshSession {
  return {
    id: occurrence.id,
    activityId: occurrence.activityId,
    groupId: occurrence.groupId,
    type: activity?.type ?? 'training',
    series: Boolean(activity?.recurrenceRule),
    date: occurrence.occurrenceDate,
    startAt: occurrence.startAt.toISOString(),
    endAt: occurrence.endAt.toISOString(),
    start: wallTimeIn(occurrence.startAt, timeZone),
    end: wallTimeIn(occurrence.endAt, timeZone),
    status: occurrence.status,
    coachPersonId: occurrence.coachPersonId ?? null,
    touched: rows.some((row) => row.actual != null && !seeded.has(row.id)),
    attendancePersonIds: rows.map((row) => row.personId),
    declaredNo: rows.filter((row) => row.declared === 'no').length,
    hasOutline: false,
    away: activity?.isAway ?? false,
  }
}

/** The activities facts of a refresh: the fill, then the series and the sessions of the active groups. */
export async function activitiesRefreshFacts(
  ctx: PilotRefreshContext,
  facts: PilotRefreshFacts,
  ledger: PilotSeedLedger,
): Promise<void> {
  const em = emOf(ctx)
  const series = await weeklySeries(em, ctx.scope, facts)
  const filled = await fill(ctx, facts, series)
  facts.filled = filled.count
  facts.series = series.map(({ activity, weekdays }) => ({
    id: activity.id,
    groupId: activity.groupId,
    sectionId: activity.sectionId,
    placeId: activity.defaultPlaceId ?? null,
    coachPersonId: activity.defaultCoachPersonId ?? null,
    weekdays,
    start: activity.defaultStartTime.slice(0, 5),
    end: activity.defaultEndTime.slice(0, 5),
  }))
  const groupIds = facts.groups.map((group) => group.id)
  if (groupIds.length === 0) return
  const from = addCalendarDays(facts.anchorDate, -REFRESH_FILL_DAYS)
  const to = addCalendarDays(facts.anchorDate, REFRESH_FILL_DAYS)
  const occurrences = await emOf(ctx).find(
    Occurrence,
    {
      ...ctx.scope,
      groupId: { $in: groupIds },
      deletedAt: null,
      $or: [{ status: 'planned', occurrenceDate: { $lt: from } }, { occurrenceDate: { $gte: from, $lte: to } }],
    },
    { orderBy: { startAt: 'asc', id: 'asc' } },
  )
  const activityIds = [...new Set(occurrences.map((row) => row.activityId))]
  const activities = activityIds.length
    ? await em.find(
        Activity,
        { ...ctx.scope, id: { $in: activityIds } },
        { fields: ['id', 'type', 'recurrenceRule', 'isAway'] },
      )
    : []
  const activityById = new Map(activities.map((row) => [row.id, row]))
  const rows: AttendanceRow[] = occurrences.length
    ? await em.find(
        Attendance,
        { ...ctx.scope, occurrenceId: { $in: occurrences.map((row) => row.id) }, deletedAt: null },
        { fields: ['id', 'occurrenceId', 'personId', 'actual', 'declared'] },
      )
    : []
  const seeded = ledger.seededIds('Attendance')
  facts.sessions = [
    ...occurrences.map((occurrence) =>
      sessionFact(
        occurrence,
        activityById.get(occurrence.activityId),
        rows.filter((row) => row.occurrenceId === occurrence.id),
        seeded,
        facts.timeZone,
      ),
    ),
    ...filled.planned,
  ]
}

/** The coach's marks on a closed session: a new row per participant without one, `actual` on a declaration row. */
async function markAttendance(
  em: EntityManager,
  scope: PilotSeedScope,
  occurrence: Occurrence,
  planned: readonly PilotRefreshAttendance[],
  markedById: string,
): Promise<void> {
  const existing = await em.find(Attendance, { ...scope, occurrenceId: occurrence.id, deletedAt: null })
  const byPerson = new Map(existing.map((row) => [row.personId, row]))
  const declaredAt = new Date(occurrence.startAt.getTime() - DECLARED_HOURS_BEFORE * 3_600_000)
  const now = new Date()
  for (const entry of planned) {
    const row = byPerson.get(entry.personId)
    if (row) continue
    const declared = entry.declaredById !== null
    em.persist(
      em.create(Attendance, {
        ...scope,
        occurrenceId: occurrence.id,
        personId: entry.personId,
        declared: declared ? 'no' : 'unknown',
        declaredByPersonId: entry.declaredById,
        declaredAt: declared ? declaredAt : null,
        declarationStatus: 'final',
        source: declared ? 'link' : 'staff',
        actual: entry.actual,
        markedByPersonId: markedById,
        markedAsRole: 'coach',
      }),
    )
  }
  const drawn = new Map(planned.map((entry) => [entry.personId, entry.actual]))
  for (const row of existing) {
    if (row.actual != null) continue
    // A declaration stays as declared; the coach marks what happened: absent after a declared `no`.
    row.actual = row.declared === 'no' ? 'absent' : (drawn.get(row.personId) ?? 'present')
    row.markedByPersonId = markedById
    row.markedAsRole = 'coach'
    row.updatedAt = now
  }
}

/** True when a person checked the session off (a row with `actual` the ledger does not list). */
async function touchedNow(em: EntityManager, scope: PilotSeedScope, occurrenceId: string, ledger: PilotSeedLedger) {
  const seeded = ledger.seededIds('Attendance')
  const rows = await em.find(
    Attendance,
    { ...scope, occurrenceId, deletedAt: null, actual: { $ne: null } },
    { fields: ['id'] },
  )
  return rows.some((row) => !seeded.has(row.id))
}

/** The one-off activity of a match or a training and its one session, each in the ledger. */
async function writeOneOff(
  em: EntityManager,
  ctx: PilotRefreshContext,
  ledger: PilotSeedLedger,
  entry: PilotRefreshOneOff,
  opponentId: string | null,
  timeZone: string,
): Promise<void> {
  const { scope } = ctx
  const activityId = await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'Activity' }, async () => {
    const activity = em.create(Activity, {
      ...scope,
      sectionId: entry.sectionId,
      groupId: entry.groupId,
      name: entry.name,
      type: entry.type,
      defaultPlaceId: entry.placeId,
      // A near away match of the lifts demo is at a typed venue, never a club place (#1686).
      venueName: entry.venue?.name ?? null,
      venueAddress: entry.venue?.address ?? null,
      isAway: entry.venue !== null,
      defaultCoachPersonId: entry.coachPersonId,
      opponentExternalTeamId: entry.type === 'match' ? opponentId : null,
      recurrenceRule: null,
      startsOn: entry.date,
      endsOn: entry.date,
      defaultStartTime: normalizeLocalTime(entry.start),
      defaultEndTime: normalizeLocalTime(entry.end),
      confirmByMinutesBefore: entry.confirmByMinutesBefore,
    })
    await em.persist(activity).flush()
    return activity.id
  })
  await ledger.ensure(em, { key: `${entry.key}:session`, module: MODULE, entity: 'Occurrence' }, async () => {
    const occurrence = em.create(Occurrence, {
      id: randomUUID(),
      ...scope,
      activityId,
      groupId: entry.groupId,
      sectionId: entry.sectionId,
      occurrenceDate: entry.date,
      startAt: zonedInstant(entry.date, normalizeLocalTime(entry.start), timeZone),
      endAt: zonedInstant(entry.date, normalizeLocalTime(entry.end), timeZone),
      placeId: entry.placeId,
      venueName: entry.venue?.name ?? null,
      venueAddress: entry.venue?.address ?? null,
      coachPersonId: entry.coachPersonId,
      confirmByMinutesBefore: entry.confirmByMinutesBefore,
      ...(entry.past ? { status: 'done', scoreHome: entry.past.score.home, scoreAway: entry.past.score.away } : {}),
    })
    em.persist(occurrence)
    if (entry.past) await markAttendance(em, scope, occurrence, entry.past.attendance, entry.past.markedById)
    await em.flush()
    return occurrence.id
  })
}

export const activitiesRefreshSteps: readonly PilotRefreshStep[] = [
  {
    name: 'activities.refresh_history',
    async apply(em, ctx, plan, ledger) {
      for (const entry of plan.close) {
        await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'Occurrence' }, async () => {
          const occurrence = await em.findOneOrFail(Occurrence, {
            ...ctx.scope,
            id: entry.occurrenceId,
            deletedAt: null,
          })
          // Re-checked in the step's transaction: a session closed or checked off since the facts is left alone.
          if (occurrence.status !== 'planned' || (await touchedNow(em, ctx.scope, occurrence.id, ledger))) {
            return occurrence.id
          }
          await markAttendance(em, ctx.scope, occurrence, entry.attendance, entry.markedById)
          occurrence.status = 'done'
          if (entry.score) {
            occurrence.scoreHome = entry.score.home
            occurrence.scoreAway = entry.score.away
          }
          occurrence.updatedAt = new Date()
          await em.flush()
          return occurrence.id
        })
      }
    },
  },
  {
    name: 'activities.refresh_upcoming',
    async apply(em, ctx, plan, ledger) {
      const now = new Date()
      for (const absence of plan.absences) {
        await ledger.ensure(
          em,
          { key: absence.key, module: MODULE, entity: 'Attendance' },
          async () => {
            const row = em.create(Attendance, {
              ...ctx.scope,
              occurrenceId: absence.occurrenceId,
              personId: absence.personId,
              declared: 'no',
              declaredByPersonId: absence.guardianId,
              declaredAt: now,
              declarationStatus: 'final',
              source: 'link',
            })
            await em.persist(row).flush()
            return row.id
          },
          // One live row per session and person: a declaration already there is kept as it is.
          async () =>
            (
              await em.findOne(Attendance, {
                ...ctx.scope,
                occurrenceId: absence.occurrenceId,
                personId: absence.personId,
                deletedAt: null,
              })
            )?.id ?? null,
        )
      }
      const cancellation = plan.cancellation
      if (cancellation) {
        await ledger.ensure(em, { key: cancellation.key, module: MODULE, entity: 'Occurrence' }, async () => {
          const occurrence = await em.findOneOrFail(Occurrence, {
            ...ctx.scope,
            id: cancellation.occurrenceId,
            deletedAt: null,
          })
          if (occurrence.status === 'planned' && !(await touchedNow(em, ctx.scope, occurrence.id, ledger))) {
            occurrence.status = 'cancelled'
            occurrence.cancelReason = cancellation.reason
            occurrence.updatedAt = now
            await em.flush()
          }
          return occurrence.id
        })
      }
      const opponentId = plan.opponentId ?? ledger.idOf(PILOT_REFRESH_OPPONENT_KEY)
      for (const entry of [...plan.matches, ...plan.liftsMatches, ...(plan.oneOff ? [plan.oneOff] : [])]) {
        await writeOneOff(em, ctx, ledger, entry, opponentId, plan.timeZone)
      }
      // The guardians' final "yes" on the new near away matches (#1686).
      for (const entry of plan.liftsDeclarations) {
        await declareYes(em, ctx.scope, ledger, {
          key: entry.key,
          occurrenceId: ledger.requireId(`${entry.matchKey}:session`),
          personId: entry.personId,
          guardianId: entry.guardianId,
        })
      }
    },
  },
]
