// The writes every path that changes a session's coach shares (club spec glossary *Substitution*, REQ-008, DD-12;
// coach substitutions spec DD-CS05, BR-CS2, BR-CS4; #1581):
// - `applySubstitution` — the effect of `assign_coach`, extracted so a confirmed cover request writes exactly what an
//   assignment writes: the busy check under the schedule lock (409 `occurrence_coach_conflict` with the overlapping
//   sessions), the entry kind (`substitute_assigned`, or `coach_restored` when the own coach comes back), the new coach
//   and one append-only history entry. Authorization stays with each caller;
// - `supersedeCoverRequests` — every other path that changes a session's coach or time (assignment, absence, take-over,
//   a move, a cancellation, a departure hand-over) ends the session's open or accepted cover request as `superseded`
//   inside its own transaction, after its own session lock (one lock order: session, schedule, request);
// - `coverRequestBusyOf` — the sessions a person already accepted to cover (and that are not confirmed yet) which
//   overlap a session: such a person is busy then too (BR-CS2).
// Never a command file: `services/departure-contribution.ts`, which `di.ts` loads, calls `supersedeCoverRequests`.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { activitiesErrors } from '../api/errors'
import { CoverRequest, Occurrence, SubstitutionEntry } from '../data/entities'
import { lockSchedule } from '../data/queries'
import { ACTIVE_COVER_STATUSES } from '../lib/cover-requests'
import { assignmentKind, type SubstitutionKind } from '../lib/substitutions'
import type { ActivitiesScope } from './directory'
import { busySessionsOf, substitutionStepsOf, type BusyCheck, type BusyCoachSession } from './substitutions'

/** Writes one append-only entry; the decider is a person of the club. */
export async function appendSubstitutionEntry(
  em: EntityManager,
  row: Occurrence,
  entry: {
    kind: SubstitutionKind
    previousCoachPersonId: string | null
    newCoachPersonId: string | null
    reason: string | null
    decidedByPersonId: string
    actingRole: string
  },
): Promise<SubstitutionEntry> {
  const created = em.create(SubstitutionEntry, {
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    occurrenceId: row.id,
    ...entry,
  })
  em.persist(created)
  await em.flush()
  return created
}

/**
 * The sessions `personId` accepted to cover that overlap `occurrence` and are not confirmed yet (other than the
 * request `exceptRequestId`), as busy sessions.
 */
export async function coverRequestBusyOf(
  em: EntityManager,
  scope: ActivitiesScope,
  occurrence: Pick<Occurrence, 'id' | 'startAt' | 'endAt'>,
  personId: string,
  exceptRequestId: string | null,
): Promise<BusyCoachSession[]> {
  const accepted = await em.find(
    CoverRequest,
    {
      ...scope,
      status: 'accepted',
      acceptedByPersonId: personId,
      occurrenceId: { $ne: occurrence.id },
      ...(exceptRequestId ? { id: { $ne: exceptRequestId } } : {}),
    },
    { fields: ['id', 'occurrenceId'] },
  )
  if (accepted.length === 0) return []
  const rows = await em.find(
    Occurrence,
    {
      ...scope,
      deletedAt: null,
      status: 'planned',
      id: { $in: accepted.map((row) => row.occurrenceId) },
      startAt: { $lt: occurrence.endAt },
      endAt: { $gt: occurrence.startAt },
    },
    { fields: ['id', 'activityId', 'groupId', 'placeId', 'startAt', 'endAt'], orderBy: { startAt: 'asc', id: 'asc' } },
  )
  return rows.map((row) => ({
    id: row.id,
    coachPersonId: personId,
    activityId: row.activityId,
    activityName: null,
    groupId: row.groupId,
    placeId: row.placeId,
    startAt: row.startAt,
    endAt: row.endAt,
  }))
}

/**
 * 409 `occurrence_coach_conflict` with the overlapping sessions (planned ones, and accepted cover requests; for the
 * correction of a closed session's coach, `check: 'correct'`, also the done ones — BR-CS6, #1582).
 */
export async function assertCoachFree(
  em: EntityManager,
  scope: ActivitiesScope,
  row: Occurrence,
  coachPersonId: string,
  options: { exceptCoverRequestId?: string | null; check?: BusyCheck } = {},
): Promise<void> {
  // One schedule writer at a time, so two assignments cannot both find the coach free.
  await lockSchedule(em, row.organizationId)
  const busy = [
    ...(await busySessionsOf(em, scope, row, [coachPersonId], options.check ?? 'assign')),
    ...(await coverRequestBusyOf(em, scope, row, coachPersonId, options.exceptCoverRequestId ?? null)),
  ]
  if (busy.length === 0) return
  await activitiesErrors.throw('occurrence_coach_conflict', {
    conflicts: [
      {
        key: row.id,
        startAt: row.startAt.toISOString(),
        endAt: row.endAt.toISOString(),
        kind: 'coach',
        sessions: busy.map((session) => ({
          id: session.id,
          activityId: session.activityId,
          activityName: session.activityName,
          groupId: session.groupId,
          placeId: session.placeId,
          startAt: session.startAt.toISOString(),
          endAt: session.endAt.toISOString(),
        })),
        blocks: [],
      },
    ],
  })
}

export type AppliedSubstitution = {
  entry: SubstitutionEntry
  kind: Exclude<SubstitutionKind, 'absence_reported'>
  previousCoachPersonId: string | null
}

/**
 * Gives the (locked, planned) session to `coachPersonId` (DD-CS05): busy check, entry kind, the new coach and one
 * entry. The caller has authorized the change and checked that the coach is a candidate.
 */
export async function applySubstitution(
  em: EntityManager,
  row: Occurrence,
  change: {
    coachPersonId: string
    reason: string | null
    decidedByPersonId: string
    actingRole: string
    exceptCoverRequestId?: string | null
  },
): Promise<AppliedSubstitution> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  await assertCoachFree(em, scope, row, change.coachPersonId, { exceptCoverRequestId: change.exceptCoverRequestId })
  const previousCoachPersonId = row.coachPersonId ?? null
  const steps = (await substitutionStepsOf(em, scope, [row.id])).get(row.id) ?? []
  const kind = assignmentKind(steps, previousCoachPersonId, change.coachPersonId)
  row.coachPersonId = change.coachPersonId
  row.updatedAt = new Date()
  const entry = await appendSubstitutionEntry(em, row, {
    kind,
    previousCoachPersonId,
    newCoachPersonId: change.coachPersonId,
    reason: change.reason,
    decidedByPersonId: change.decidedByPersonId,
    actingRole: change.actingRole,
  })
  return { entry, kind, previousCoachPersonId }
}

/**
 * Ends the open or accepted cover requests of the sessions `occurrenceIds` as `superseded` (BR-CS4): another path
 * changed their coach or time. Runs inside the caller's transaction after its session lock; returns the ended ids.
 */
export async function supersedeCoverRequests(
  em: EntityManager,
  scope: ActivitiesScope,
  occurrenceIds: readonly string[],
): Promise<string[]> {
  const ids = [...new Set(occurrenceIds)]
  if (ids.length === 0) return []
  const rows = await em.find(
    CoverRequest,
    { ...scope, occurrenceId: { $in: ids }, status: { $in: [...ACTIVE_COVER_STATUSES] } },
    { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { id: 'asc' } },
  )
  if (rows.length === 0) return []
  const now = new Date()
  for (const row of rows) {
    row.status = 'superseded'
    row.decidedAt = now
    row.updatedAt = now
  }
  await em.flush()
  return rows.map((row) => row.id)
}
