// `club_core.pilotSeed.activities` (pilot club seed spec PL-REQ-07, PL-REQ-08, PL-D04, PL-D05, Q-PL04, Q-PL06; #968):
// the training calendar of a pilot club. The API refuses history on purpose (series create sessions from today, the
// check-off and the declarations are for the session's own time), so the history is written here, through the
// module's entities and without events, never by a route:
// - `activities.calendar` — each group's weekly series (open-ended, from the first day of the history, the test coach
//   as default coach, the club's main place), the past sessions closed (`done`) with every child's attendance marked
//   by the test coach as a coach — part of the absences declared by the guardian by link before the start — and group
//   1's unsettled session left planned; the past match of group 1 with its score and attendance;
// - `activities.sessions` — the session generator (`activities.occurrences.generate`, the job command, with the anchor
//   as its day) fills the series from the anchor day, as the daily job would; then the next session of each group gets
//   two absences its guardians declared by link, group 1's session in the second week is cancelled with a reason, each
//   group gets a match about 12 days ahead with the deadline two days before, each group of the test parent's children
//   a near away match two to four days ahead at a typed venue (`is_away`, no club place; parent lifts demo, #1686), and
//   a one-off training tomorrow when no group trains on the anchor day or the day after. The generator commits on its own, so the sessions it made are
//   adopted by their slot (series and date) when the ledger misses them.
// Ids of other modules' records (groups, section, place, persons, opponent) come from the ledger only.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { Recurrence, normalizeLocalTime, zonedInstant } from '@vereino/core'
import {
  jobCommandContext,
  parseRecurrence,
  type PilotPlan,
  type PilotPlanAttendance,
  type PilotPlanMatch,
  type PilotPlanSlot,
  type PilotSeedContext,
  type PilotSeedContributor,
  type PilotSeedLedger,
  type PilotWeekday,
} from '@/modules/foundation'
import { Activity, Attendance, Occurrence } from '../data/entities'
import type { ActivityType } from '../lib/activities-rules'
import { clubClock } from './directory'
import { declareYes } from './pilot-declarations'
import { activitiesRefreshFacts, activitiesRefreshSteps } from './pilot-refresh'

const MODULE = 'activities'
/** Past absences were declared the evening before (18 hours before the start). */
const DECLARED_HOURS_BEFORE = 18
const BYDAY: Record<PilotWeekday, string> = {
  mon: 'MO',
  tue: 'TU',
  wed: 'WE',
  thu: 'TH',
  fri: 'FR',
  sat: 'SA',
  sun: 'SU',
}

type Writer = {
  em: EntityManager
  ctx: PilotSeedContext
  plan: PilotPlan
  ledger: PilotSeedLedger
  timeZone: string
  placeId: string
  sectionId: string
  coachId: string
}

async function writer(em: EntityManager, ctx: PilotSeedContext, plan: PilotPlan, ledger: PilotSeedLedger) {
  const { timeZone } = await clubClock(ctx.container, ctx.scope, undefined, em)
  return {
    em,
    ctx,
    plan,
    ledger,
    timeZone,
    placeId: ledger.requireId(plan.mainPlace.key),
    sectionId: ledger.requireId(plan.section.key),
    coachId: ledger.requireId('person:test_coach'),
  } satisfies Writer
}

function instants(w: Writer, slot: PilotPlanSlot): { startAt: Date; endAt: Date } {
  return {
    startAt: zonedInstant(slot.date, normalizeLocalTime(slot.start), w.timeZone),
    endAt: zonedInstant(slot.date, normalizeLocalTime(slot.end), w.timeZone),
  }
}

/** A session of `activityId` on the slot's date, written as the generator or the one-off write would. */
function newOccurrence(w: Writer, activityId: string, slot: PilotPlanSlot, extra: Partial<Occurrence> = {}) {
  // A typed venue (an away match) replaces the club's place: exactly one of both (`activities_occurrences_place_or_venue`).
  const occurrence = w.em.create(Occurrence, {
    id: randomUUID(),
    ...w.ctx.scope,
    activityId,
    groupId: w.ledger.requireId(slot.groupKey),
    sectionId: w.sectionId,
    occurrenceDate: slot.date,
    ...instants(w, slot),
    placeId: extra.venueName ? null : w.placeId,
    coachPersonId: w.coachId,
    ...extra,
  })
  w.em.persist(occurrence)
  return occurrence
}

/** The attendance rows of a closed session: each child marked by the test coach, a declared absence by link first. */
function writeAttendance(w: Writer, occurrence: Occurrence, rows: readonly PilotPlanAttendance[]): void {
  const declaredAt = new Date(occurrence.startAt.getTime() - DECLARED_HOURS_BEFORE * 3_600_000)
  for (const row of rows) {
    const declared = row.declaredByKey !== null
    w.em.persist(
      w.em.create(Attendance, {
        ...w.ctx.scope,
        occurrenceId: occurrence.id,
        personId: w.ledger.requireId(row.childKey),
        declared: declared ? 'no' : 'unknown',
        declaredByPersonId: declared ? w.ledger.requireId(row.declaredByKey as string) : null,
        declaredAt: declared ? declaredAt : null,
        declarationStatus: 'final',
        source: declared ? 'link' : 'staff',
        actual: row.actual,
        markedByPersonId: w.coachId,
        markedAsRole: 'coach',
      }),
    )
  }
}

/** The one-off activity of a match or a training and its one session, each in the ledger. */
async function oneOff(
  w: Writer,
  entry: PilotPlanSlot & { sessionKey: string; name: string },
  shape: { type: ActivityType; match: PilotPlanMatch | null },
): Promise<void> {
  const { em, ctx, ledger } = w
  const activityId = await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'Activity' }, async () => {
    const activity = em.create(Activity, {
      ...ctx.scope,
      sectionId: w.sectionId,
      groupId: ledger.requireId(entry.groupKey),
      name: entry.name,
      type: shape.type,
      defaultPlaceId: shape.match?.venue ? null : w.placeId,
      venueName: shape.match?.venue?.name ?? null,
      venueAddress: shape.match?.venue?.address ?? null,
      isAway: Boolean(shape.match?.venue),
      defaultCoachPersonId: w.coachId,
      opponentExternalTeamId: shape.match ? ledger.requireId(w.plan.opponent.key) : null,
      recurrenceRule: null,
      startsOn: entry.date,
      endsOn: entry.date,
      defaultStartTime: normalizeLocalTime(entry.start),
      defaultEndTime: normalizeLocalTime(entry.end),
      confirmByMinutesBefore: shape.match?.confirmByMinutesBefore ?? null,
    })
    await em.persist(activity).flush()
    return activity.id
  })
  await ledger.ensure(em, { key: entry.sessionKey, module: MODULE, entity: 'Occurrence' }, async () => {
    const match = shape.match
    const occurrence = newOccurrence(w, activityId, entry, {
      confirmByMinutesBefore: match?.confirmByMinutesBefore ?? null,
      ...(match?.venue ? { venueName: match.venue.name, venueAddress: match.venue.address } : {}),
      ...(match?.score ? { status: 'done', scoreHome: match.score.home, scoreAway: match.score.away } : {}),
    })
    writeAttendance(w, occurrence, match?.attendance ?? [])
    await em.flush()
    return occurrence.id
  })
}

/** The generated session of `seriesKey` on the slot's date (its slot is unique), or null. */
async function slotSession(w: Writer, seriesKey: string, date: string): Promise<Occurrence | null> {
  return w.em.findOne(Occurrence, {
    ...w.ctx.scope,
    activityId: w.ledger.requireId(seriesKey),
    occurrenceDate: date,
    isDetached: false,
    deletedAt: null,
  })
}

/** The series key of a group (`series:<index>` for `group:<index>`). */
function seriesKeyOf(groupKey: string): string {
  return `series:${groupKey.slice(groupKey.indexOf(':') + 1)}`
}

/** The generated session of the slot, or one written as the generator would when it made none. */
async function generatedSession(w: Writer, slot: PilotPlanSlot): Promise<Occurrence> {
  const seriesKey = seriesKeyOf(slot.groupKey)
  const found = await slotSession(w, seriesKey, slot.date)
  if (found) return found
  const occurrence = newOccurrence(w, w.ledger.requireId(seriesKey), slot)
  await w.em.flush()
  return occurrence
}

export const activitiesPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  // `seed-pilot --refresh` (pilot club refresh spec, #1608): the fill, the facts and the two write steps.
  refreshFacts: activitiesRefreshFacts,
  refreshSteps: activitiesRefreshSteps,
  steps: [
    {
      name: 'activities.calendar',
      async apply(em, ctx, plan, ledger) {
        const w = await writer(em, ctx, plan, ledger)
        for (const series of plan.calendar.series) {
          await ledger.ensure(em, { key: series.key, module: MODULE, entity: 'Activity' }, async () => {
            const rule = await parseRecurrence({
              rrule: `FREQ=WEEKLY;BYDAY=${series.weekdays.map((day) => BYDAY[day]).join(',')}`,
              startsOn: series.startsOn,
            })
            const activity = em.create(Activity, {
              ...ctx.scope,
              sectionId: w.sectionId,
              groupId: ledger.requireId(series.groupKey),
              name: series.name,
              type: 'training',
              defaultPlaceId: w.placeId,
              defaultCoachPersonId: w.coachId,
              recurrenceRule: Recurrence.toText(rule),
              startsOn: series.startsOn,
              endsOn: null,
              defaultStartTime: normalizeLocalTime(series.start),
              defaultEndTime: normalizeLocalTime(series.end),
            })
            await em.persist(activity).flush()
            return activity.id
          })
        }
        for (const session of plan.calendar.pastSessions) {
          await ledger.ensure(em, { key: session.key, module: MODULE, entity: 'Occurrence' }, async () => {
            const occurrence = newOccurrence(w, ledger.requireId(seriesKeyOf(session.groupKey)), session, {
              status: session.settled ? 'done' : 'planned',
            })
            writeAttendance(w, occurrence, session.attendance)
            await em.flush()
            return occurrence.id
          })
        }
        const pastMatch = plan.calendar.pastMatch
        await oneOff(w, pastMatch, { type: 'match', match: pastMatch })
      },
    },
    {
      name: 'activities.sessions',
      async apply(em, ctx, plan, ledger) {
        const w = await writer(em, ctx, plan, ledger)
        const { calendar } = plan
        // The generator fills every series from the anchor day, as the daily job does; it commits on its own.
        if (
          calendar.nextSessions.some((session) => !ledger.idOf(session.key)) ||
          !ledger.idOf(calendar.cancelled.key)
        ) {
          await ctx.container.resolve<CommandBus>('commandBus').execute('activities.occurrences.generate', {
            input: { today: plan.anchorDate },
            ctx: jobCommandContext(ctx.container, ctx.scope),
          })
        }
        const now = new Date()
        for (const next of calendar.nextSessions) {
          const occurrenceId = await ledger.ensure(
            em,
            { key: next.key, module: MODULE, entity: 'Occurrence' },
            async () => (await generatedSession(w, next)).id,
            async () => (await slotSession(w, seriesKeyOf(next.groupKey), next.date))?.id ?? null,
          )
          for (const absence of next.absences) {
            const personId = ledger.requireId(absence.childKey)
            await ledger.ensure(
              em,
              { key: absence.key, module: MODULE, entity: 'Attendance' },
              async () => {
                const row = em.create(Attendance, {
                  ...ctx.scope,
                  occurrenceId,
                  personId,
                  declared: 'no',
                  declaredByPersonId: ledger.requireId(absence.guardianKey),
                  declaredAt: now,
                  declarationStatus: 'final',
                  source: 'link',
                })
                await em.persist(row).flush()
                return row.id
              },
              // One live row per session and person: a declaration already there is kept as it is.
              async () =>
                (await em.findOne(Attendance, { ...ctx.scope, occurrenceId, personId, deletedAt: null }))?.id ?? null,
            )
          }
        }
        const cancelled = calendar.cancelled
        await ledger.ensure(
          em,
          { key: cancelled.key, module: MODULE, entity: 'Occurrence' },
          async () => {
            const occurrence = await generatedSession(w, cancelled)
            occurrence.status = 'cancelled'
            occurrence.cancelReason = cancelled.reason
            occurrence.updatedAt = now
            occurrence.cancelledAt = now
            await em.flush()
            return occurrence.id
          },
          // A session already cancelled (a run that stopped before this ledger row) is the one.
          async () => {
            const found = await slotSession(w, seriesKeyOf(cancelled.groupKey), cancelled.date)
            return found?.status === 'cancelled' ? found.id : null
          },
        )
        for (const match of [...calendar.upcomingMatches, ...calendar.liftsMatches]) {
          await oneOff(w, match, { type: 'match', match })
        }
        // The guardians' final "yes" on the near away matches (#1686): those children come and need a ride.
        for (const entry of calendar.liftsDeclarations) {
          await declareYes(em, ctx.scope, ledger, {
            key: entry.key,
            occurrenceId: ledger.requireId(entry.sessionKey),
            personId: ledger.requireId(entry.childKey),
            guardianId: ledger.requireId(entry.guardianKey),
          })
        }
        if (calendar.oneOff) await oneOff(w, calendar.oneOff, { type: 'training', match: null })
      },
    },
  ],
}
