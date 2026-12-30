// The match call-up's reads (match call-up spec *Proposed Solution* 5, *Architecture and Data Flow*; phase 1, #1927):
// the sent squads of sessions by id, the coach block's squad view, and `activities.squads` — "who is called up" for the
// calendar and, under `lifts.calledUp` (LF-D05), for the lifts circle. No squad means the whole group (DD-SQ04), so a
// training or a match without a sent squad answers the roster unchanged. Read only; every query is narrowed to the
// caller's tenant and organization. This file imports no command file: `di.ts` loads it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate } from '@vereino/core'
import { Activity, Squad, SquadMember } from '../data/entities'
import { lastSquadSessionOfGroup } from '../data/queries'
import { calledUpAmong, calledUpStatus, copyableSquad, isSquadActivityType } from '../lib/squads'
import { findPersons, rosterOn, type ActivitiesScope } from './directory'

/** The DI token of the call-up reads. */
export const ACTIVITIES_SQUADS = 'activities.squads'
/** The lifts seam (`LIFTS_CALLED_UP` in `lifts/services/directory.ts`), registered by `activities` (LF-D05). */
export const LIFTS_CALLED_UP_TOKEN = 'lifts.calledUp'

export type SentSquad = {
  squadId: string
  occurrenceId: string
  members: ReadonlySet<string>
  sentAt: Date
  sentByPersonId: string | null
  updatedAt: Date
}

/** The live squads of the sessions among `occurrenceIds`, by session id; a session without one is absent. */
export async function sentSquads(
  em: EntityManager,
  scope: ActivitiesScope,
  occurrenceIds: readonly string[],
): Promise<Map<string, SentSquad>> {
  if (occurrenceIds.length === 0) return new Map()
  const squads = await em.find(Squad, { ...scope, deletedAt: null, occurrenceId: { $in: [...occurrenceIds] } })
  if (squads.length === 0) return new Map()
  const members = await em.find(
    SquadMember,
    { ...scope, squadId: { $in: squads.map((row) => row.id) } },
    { fields: ['squadId', 'personId'] },
  )
  const bySquad = new Map<string, Set<string>>()
  for (const row of members) {
    const set = bySquad.get(row.squadId) ?? new Set<string>()
    set.add(row.personId)
    bySquad.set(row.squadId, set)
  }
  return new Map(
    squads.map((row) => [
      row.occurrenceId,
      {
        squadId: row.id,
        occurrenceId: row.occurrenceId,
        members: bySquad.get(row.id) ?? new Set<string>(),
        sentAt: row.sentAt,
        sentByPersonId: row.sentByPersonId ?? null,
        updatedAt: row.updatedAt,
      },
    ]),
  )
}

/** The squad as `GET`/`PUT …/squad` answer it: the members still on the roster, who sent it and its version. */
export type SquadView = {
  personIds: string[]
  sentAt: string
  sentBy: { name: string | null }
  updatedAt: string
}

/** The session a squad view belongs to: its group and date name the roster the members are narrowed to. */
export type SquadViewSession = { groupId: string; occurrenceDate: CalendarDate }

/**
 * A member who left the group before the session's date is not called up at read (spec *Proposed Solution* 5), so the
 * view lists only the members still among the group's participants on that date: the coach's picker then sends back
 * no hidden id, and the next send removes the former member (#1933 QA).
 */
export async function squadView(
  container: AwilixContainer,
  scope: ActivitiesScope,
  session: SquadViewSession,
  squad: SentSquad | undefined,
  em?: EntityManager,
): Promise<SquadView | null> {
  if (!squad) return null
  const roster = (await rosterOn(container, scope, session.groupId, session.occurrenceDate, em))
    .filter((entry) => entry.role === 'participant')
    .map((entry) => entry.personId)
  const sender = squad.sentByPersonId
    ? (await findPersons(container, scope, [squad.sentByPersonId], em)).get(squad.sentByPersonId)
    : undefined
  return {
    personIds: [...new Set(calledUpAmong(roster, squad.members))].sort(),
    sentAt: squad.sentAt.toISOString(),
    sentBy: { name: sender ? `${sender.firstName} ${sender.lastName}`.trim() || null : null },
    updatedAt: squad.updatedAt.toISOString(),
  }
}

/** The participants (`role = participant`) of a group on a date, once each. */
async function participantsOn(
  container: AwilixContainer,
  scope: ActivitiesScope,
  groupId: string,
  date: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  const roster = await rosterOn(container, scope, groupId, date, em)
  return [...new Set(roster.filter((entry) => entry.role === 'participant').map((entry) => entry.personId))]
}

/**
 * "Copy the last squad" (match call-up spec phase 3a, REQ-SQ07; #2057): the group's last sent squad before this session
 * — the session it was sent for, the members who are candidates of this session, and how many were left out.
 */
export type LastSquadView = { occurrenceId: string; startAt: string; personIds: string[]; leftOut: number }

export async function lastSquadView(
  container: AwilixContainer,
  scope: ActivitiesScope,
  session: SquadViewSession & { id: string; startAt: Date },
  em: EntityManager,
): Promise<LastSquadView | null> {
  const last = await lastSquadSessionOfGroup(em, scope, {
    groupId: session.groupId,
    before: session.startAt,
    exceptId: session.id,
  })
  if (!last) return null
  const squad = (await sentSquads(em, scope, [last.occurrenceId])).get(last.occurrenceId)
  if (!squad) return null
  const copy = copyableSquad(
    squad.members,
    await participantsOn(container, scope, session.groupId, session.occurrenceDate, em),
  )
  return { occurrenceId: last.occurrenceId, startAt: last.startAt.toISOString(), ...copy }
}

/**
 * The size of a session's sent squad as the share text gives it (REQ-SQ08, #2057): the members still among the group's
 * participants on its date; null for a session that takes no squad or has none sent.
 */
export async function sentSquadSize(
  container: AwilixContainer,
  scope: ActivitiesScope,
  session: { id: string; activityId: string; groupId: string; occurrenceDate: string },
  em: EntityManager,
): Promise<number | null> {
  const squad = (await sentSquads(em, scope, [session.id])).get(session.id)
  if (!squad) return null
  const activity = await em.findOne(Activity, { ...scope, id: session.activityId }, { fields: ['id', 'type'] })
  if (!isSquadActivityType(activity?.type ?? null)) return null
  const participants = await participantsOn(container, scope, session.groupId, session.occurrenceDate, em)
  return calledUpAmong(participants, squad.members).length
}

/** A session as the call-up reads need it. */
export type SquadSessionRef = { id: string; groupId: string; occurrenceDate: string; activityType: string | null }

export type ActivitiesSquads = {
  /**
   * The called-up participants of a session: the group's participants on its date, narrowed by a sent squad of a
   * match, sparring or tournament (none sent, or another type: the whole roster).
   */
  calledUpOf(scope: ActivitiesScope, session: SquadSessionRef, em?: EntityManager): Promise<string[]>
  /**
   * "Called up" of persons on sessions, by `occurrenceId:personId`: true or false once a squad of a squad session was
   * sent, null otherwise. `onRoster` names the persons on each session's roster (a member who left is not called up).
   */
  statusOf(
    scope: ActivitiesScope,
    sessions: readonly (SquadSessionRef & { personIds: readonly string[]; rosterIds: ReadonlySet<string> })[],
    em?: EntityManager,
  ): Promise<Map<string, boolean | null>>
}

export function createActivitiesSquads(container: AwilixContainer): ActivitiesSquads {
  const emOf = (em?: EntityManager) => em ?? container.resolve<EntityManager>('em').fork()
  return {
    async calledUpOf(scope, session, em) {
      const roster = (await rosterOn(container, scope, session.groupId, session.occurrenceDate, em))
        .filter((entry) => entry.role === 'participant')
        .map((entry) => entry.personId)
      const participants = [...new Set(roster)]
      if (!isSquadActivityType(session.activityType)) return participants
      const squad = (await sentSquads(emOf(em), scope, [session.id])).get(session.id)
      return calledUpAmong(participants, squad?.members)
    },
    async statusOf(scope, sessions, em) {
      const result = new Map<string, boolean | null>()
      const squadSessions = sessions.filter((session) => isSquadActivityType(session.activityType))
      const squads = await sentSquads(
        emOf(em),
        scope,
        squadSessions.map((session) => session.id),
      )
      for (const session of sessions) {
        const members = squads.get(session.id)?.members
        for (const personId of session.personIds) {
          result.set(
            `${session.id}:${personId}`,
            calledUpStatus({
              activityType: session.activityType,
              members,
              personId,
              onRoster: session.rosterIds.has(personId),
            }),
          )
        }
      }
      return result
    },
  }
}

/** The lifts seam's shape (`LiftsCalledUp` in `lifts/services/directory.ts`), kept structural: no import of `lifts`. */
export type LiftsCalledUpAdapter = {
  participants(
    scope: ActivitiesScope,
    session: { id: string; type: string },
    rosterParticipantIds: readonly string[],
  ): Promise<string[]>
}

/** `lifts.calledUp` (LF-D05, REQ-SQ04): the roster's participants narrowed by the session's sent squad. */
export function createLiftsCalledUp(container: AwilixContainer): LiftsCalledUpAdapter {
  return {
    async participants(scope, session, rosterParticipantIds) {
      if (!isSquadActivityType(session.type)) return [...rosterParticipantIds]
      const em = container.resolve<EntityManager>('em').fork()
      const squad = (await sentSquads(em, scope, [session.id])).get(session.id)
      return calledUpAmong(rosterParticipantIds, squad?.members)
    },
  }
}
