// `activities.occurrenceFacts` (training outlines spec DD-O07a; E24-S03, #683): the facts of sessions and activities
// another module needs without reading `activities` tables — `training` checks the scope of an attach (the group and
// the section), the 72-hour lock after a session's end (BR-O3), copies a series outline into the activity's future
// sessions (DD-O07) and prints the header of an outline (M-O7); `enrolment` lists a group's next sessions for the
// trial-session picker and reads the session of a trial participant (sign-up form spec DD-J12, #801); `lifts` reads who
// counts as present on a session, and who has not answered yet, for the coach's Transport tab (parent lifts spec REQ-LF14,
// #923, #974); `duties` reads the part sessions of a club event for duty slots on the event as a whole (volunteer duty
// spec REQ-VD16, Q-VD06b — default applied on #1079, 2026-12-03; #1130). Read only, for ids in the caller's tenant and
// organization: an id of another club, a removed session or an unknown id is simply missing from the answer. The
// consumer resolves the token with `hasRegistration`, so `activities` stays optional for it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Activity, Attendance, ClubEvent, ClubEventPart, Occurrence } from '../data/entities'
import type { ActivityType, OccurrenceStatus } from '../lib/activities-rules'
import type { ClubEventStatus } from '../lib/club-events'
import { awaitsAnswer, countsAsPresent } from '../lib/policy'
import { scoreFact } from '../lib/score'
import { attendanceSettings, findPlaces, type ActivitiesScope } from './directory'

/** The DI token `training` resolves (`training/services/session-facts.ts`). */
export const ACTIVITIES_OCCURRENCE_FACTS = 'activities.occurrenceFacts'

export type OccurrenceFact = {
  id: string
  activityId: string
  activityName: string | null
  groupId: string
  sectionId: string
  type: ActivityType
  status: OccurrenceStatus
  /** The session's day in the club's calendar (`YYYY-MM-DD`). */
  occurrenceDate: string
  startAt: string
  endAt: string
  coachPersonId: string | null
  /** The club place's name, else the typed venue, else null. */
  placeLabel: string | null
  /** Whether the session's activity is an away trip (#96; #1632). */
  isAway: boolean
  /**
   * The recorded score of a match or sparring (#1632), as the score route stores it: `home` is the club's team unless
   * the activity is away (`isAway`); null when no score is recorded.
   */
  score: { home: number; away: number } | null
}

export type ActivityFact = {
  id: string
  name: string
  groupId: string
  sectionId: string
  type: ActivityType
  /** Whether the activity is a weekly series (an outline attached to it is a series outline, DD-O07). */
  recurring: boolean
}

export type OccurrenceFactsContract = {
  /** The sessions among `ids` in the organization, by id; removed sessions are left out. */
  occurrences(scope: ActivitiesScope, ids: readonly string[], em?: EntityManager): Promise<Map<string, OccurrenceFact>>
  /** The live activities among `ids` in the organization, by id. */
  activities(scope: ActivitiesScope, ids: readonly string[], em?: EntityManager): Promise<Map<string, ActivityFact>>
  /** The planned live sessions of an activity that start at or after `from`, by start. */
  upcomingSessions(
    scope: ActivitiesScope,
    activityId: string,
    from: Date,
    em?: EntityManager,
  ): Promise<OccurrenceFact[]>
  /**
   * The next `limit` planned live sessions of a group that start at or after `from`, by start (sign-up form spec
   * DD-J12: the trial-session picker of `enrolment`; Ask First approved on #788, 2026-11-26). `limit` is 1–50.
   */
  upcomingSessionsOfGroup(
    scope: ActivitiesScope,
    groupId: string,
    from: Date,
    limit: number,
    em?: EntityManager,
  ): Promise<OccurrenceFact[]>
  /**
   * The live sessions of a group whose club-calendar day (`occurrenceDate`) lies from `from` to `to` (inclusive,
   * `YYYY-MM-DD`), every status (cancelled included), by start, at most `SESSIONS_IN_RANGE_MAX` (the inspection pack of
   * `training`, season plan and inspection pack spec phase 1; #2026). A group of another club returns nothing.
   */
  sessionsOfGroupBetween(
    scope: ActivitiesScope,
    groupId: string,
    window: { from: string; to: string },
    em?: EntityManager,
  ): Promise<OccurrenceFact[]>
  /**
   * Who counts as present on each session among the given participants (parent lifts spec REQ-LF14, Q-LF12; #923): the
   * coach's mark when there is one, else the expectation of the club's declaration kind for the activity type (under
   * `absence_only` everyone without a final "no", under `confirm` a final "yes"; `countsAsPresent`). A session of
   * another club or a removed one is missing from the answer.
   */
  declaredPresent(
    scope: ActivitiesScope,
    sessions: readonly { occurrenceId: string; participantIds: readonly string[] }[],
    em?: EntityManager,
  ): Promise<Map<string, Set<string>>>
  /**
   * `declaredPresent` plus who still owes an answer on each session (#974): under `confirm` the participants without a
   * coach's mark and without a final "yes" or "no" (`awaitsAnswer`); under `absence_only` nobody. A session of another
   * club or a removed one is missing from the answer.
   */
  attendanceAnswers(
    scope: ActivitiesScope,
    sessions: readonly { occurrenceId: string; participantIds: readonly string[] }[],
    em?: EntityManager,
  ): Promise<Map<string, AttendanceAnswers>>
  /**
   * The club event `clubEventId` with its part sessions (volunteer duty spec REQ-VD16, Q-VD06b; #1130), or null for a
   * removed event, an unknown id or one of another club.
   */
  clubEventParts(scope: ActivitiesScope, clubEventId: string, em?: EntityManager): Promise<ClubEventPartsFact | null>
}

/**
 * A club event with the sessions of its parts (volunteer duty spec REQ-VD16, Q-VD06b; #1130): the live parts with a club
 * group, each through its one-off activity's session (planned and cancelled, removed ones left out), by start. An open
 * part (no club group) has no session and is not listed.
 */
export type ClubEventPartsFact = {
  id: string
  name: string
  /** Null for a whole-club event. */
  sectionId: string | null
  status: ClubEventStatus
  sessions: OccurrenceFact[]
}

/** Who counts as present on a session and who has not answered yet (#974). */
export type AttendanceAnswers = { present: Set<string>; unanswered: Set<string> }

/** The most sessions `upcomingSessionsOfGroup` returns. */
export const UPCOMING_SESSIONS_MAX = 50

/** The most sessions `sessionsOfGroupBetween` returns (a month of a group holds far fewer). */
export const SESSIONS_IN_RANGE_MAX = 200

async function toFacts(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em: EntityManager,
  rows: readonly Occurrence[],
): Promise<OccurrenceFact[]> {
  if (rows.length === 0) return []
  const activityIds = [...new Set(rows.map((row) => row.activityId))]
  const placeIds = [...new Set(rows.flatMap((row) => (row.placeId ? [row.placeId] : [])))]
  const [activities, places] = await Promise.all([
    em.find(Activity, { id: { $in: activityIds }, ...scope }, { fields: ['id', 'name', 'type', 'isAway'] }),
    findPlaces(container, scope, placeIds, em),
  ])
  const byId = new Map(activities.map((row) => [row.id, row]))
  return rows.map((row) => {
    const activity = byId.get(row.activityId)
    return {
      id: row.id,
      activityId: row.activityId,
      activityName: activity?.name ?? null,
      groupId: row.groupId,
      sectionId: row.sectionId,
      type: activity?.type ?? 'other',
      status: row.status,
      occurrenceDate: row.occurrenceDate,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      coachPersonId: row.coachPersonId ?? null,
      placeLabel: (row.placeId ? places.get(row.placeId)?.name : null) ?? row.venueName ?? null,
      isAway: activity?.isAway ?? false,
      score: scoreFact(row),
    }
  })
}

export function createOccurrenceFacts(container: AwilixContainer): OccurrenceFactsContract {
  const emOf = (em?: EntityManager) => em ?? container.resolve<EntityManager>('em').fork()
  const contract: OccurrenceFactsContract = {
    async occurrences(scope, ids, em) {
      const unique = [...new Set(ids)]
      if (unique.length === 0) return new Map()
      const reader = emOf(em)
      const rows = await reader.find(Occurrence, { id: { $in: unique }, ...scope, deletedAt: null })
      const facts = await toFacts(container, scope, reader, rows)
      return new Map(facts.map((fact) => [fact.id, fact]))
    },
    async activities(scope, ids, em) {
      const unique = [...new Set(ids)]
      if (unique.length === 0) return new Map()
      const rows = await emOf(em).find(Activity, { id: { $in: unique }, ...scope, deletedAt: null })
      return new Map(
        rows.map((row) => [
          row.id,
          {
            id: row.id,
            name: row.name,
            groupId: row.groupId,
            sectionId: row.sectionId,
            type: row.type,
            recurring: Boolean(row.recurrenceRule),
          },
        ]),
      )
    },
    async upcomingSessions(scope, activityId, from, em) {
      const reader = emOf(em)
      const rows = await reader.find(
        Occurrence,
        { ...scope, activityId, status: 'planned', startAt: { $gte: from }, deletedAt: null },
        { orderBy: { startAt: 'asc', id: 'asc' } },
      )
      return toFacts(container, scope, reader, rows)
    },
    async upcomingSessionsOfGroup(scope, groupId, from, limit, em) {
      const reader = emOf(em)
      const rows = await reader.find(
        Occurrence,
        { ...scope, groupId, status: 'planned', startAt: { $gte: from }, deletedAt: null },
        {
          orderBy: { startAt: 'asc', id: 'asc' },
          limit: Math.min(Math.max(Math.trunc(limit), 1), UPCOMING_SESSIONS_MAX),
        },
      )
      return toFacts(container, scope, reader, rows)
    },
    async sessionsOfGroupBetween(scope, groupId, window, em) {
      const reader = emOf(em)
      const rows = await reader.find(
        Occurrence,
        { ...scope, groupId, occurrenceDate: { $gte: window.from, $lte: window.to }, deletedAt: null },
        { orderBy: { startAt: 'asc', id: 'asc' }, limit: SESSIONS_IN_RANGE_MAX },
      )
      return toFacts(container, scope, reader, rows)
    },
    async attendanceAnswers(scope, sessions, em) {
      const ids = [...new Set(sessions.map((session) => session.occurrenceId))]
      if (ids.length === 0) return new Map()
      const reader = emOf(em)
      const occurrences = await reader.find(
        Occurrence,
        { id: { $in: ids }, ...scope, deletedAt: null },
        { fields: ['id', 'activityId'] },
      )
      if (occurrences.length === 0) return new Map()
      const activityIds = [...new Set(occurrences.map((row) => row.activityId))]
      const [activities, settings, attendances] = await Promise.all([
        reader.find(Activity, { id: { $in: activityIds }, ...scope }, { fields: ['id', 'type'] }),
        attendanceSettings(container, scope, reader),
        reader.find(
          Attendance,
          { ...scope, occurrenceId: { $in: occurrences.map((row) => row.id) }, deletedAt: null },
          { fields: ['occurrenceId', 'personId', 'declared', 'declarationStatus', 'actual'] },
        ),
      ])
      const typeOf = new Map(activities.map((row) => [row.id, row.type]))
      const rows = new Map(attendances.map((row) => [`${row.occurrenceId}:${row.personId}`, row]))
      const result = new Map<string, AttendanceAnswers>()
      for (const occurrence of occurrences) {
        const kind = settings.declarationKinds[typeOf.get(occurrence.activityId) ?? 'other'] ?? 'confirm'
        const present = new Set<string>()
        const unanswered = new Set<string>()
        for (const session of sessions) {
          if (session.occurrenceId !== occurrence.id) continue
          for (const personId of session.participantIds) {
            const row = rows.get(`${occurrence.id}:${personId}`)
            if (countsAsPresent(kind, row)) present.add(personId)
            else if (awaitsAnswer(kind, row)) unanswered.add(personId)
          }
        }
        result.set(occurrence.id, { present, unanswered })
      }
      return result
    },
    async clubEventParts(scope, clubEventId, em) {
      const reader = emOf(em)
      const event = await reader.findOne(
        ClubEvent,
        { id: clubEventId, ...scope, deletedAt: null },
        { fields: ['id', 'name', 'sectionId', 'status'] },
      )
      if (!event) return null
      const parts = await reader.find(
        ClubEventPart,
        { ...scope, clubEventId: event.id, activityId: { $ne: null }, deletedAt: null },
        { fields: ['id', 'activityId'] },
      )
      const activityIds = parts.flatMap((part) => (part.activityId ? [part.activityId] : []))
      const rows =
        activityIds.length > 0
          ? await reader.find(
              Occurrence,
              { ...scope, activityId: { $in: activityIds }, deletedAt: null },
              { orderBy: { startAt: 'asc', id: 'asc' } },
            )
          : []
      return {
        id: event.id,
        name: event.name,
        sectionId: event.sectionId ?? null,
        status: event.status,
        sessions: await toFacts(container, scope, reader, rows),
      }
    },
    async declaredPresent(scope, sessions, em) {
      const answers = await contract.attendanceAnswers(scope, sessions, em)
      return new Map([...answers].map(([id, answer]) => [id, answer.present]))
    },
  }
  return contract
}
