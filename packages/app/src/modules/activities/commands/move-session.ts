// `moveSession`: the body of `activities.occurrences.update` (club spec glossary *Session*, DD-10; parity spec REQ-A07,
// REQ-A08, REQ-A09; DD-43; #1021; #1581), extracted for the fixture import (fixture import spec, phase 1, #1853) so
// `activities.fixtures.import` moves sessions on its own EntityManager inside the schedule lock it already holds,
// instead of calling the command (whose own lock would wait on a second connection). The caller has authorized the
// edit. No `registerCommand` here, as for `one-off-event.ts`, so commands share it freely. Also the session helpers the
// session commands share: the audit snapshot, the facts a notice compares, the post-commit event and the fit check.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { z } from 'zod'
import { activitiesErrors } from '../api/errors'
import { Activity, type Occurrence } from '../data/entities'
import { lockSchedule } from '../data/queries'
import type { occurrenceUpdateSchema } from '../data/validators'
import type { OccurrenceStatus } from '../lib/activities-rules'
import { nextConfirmByMinutes } from '../lib/confirm-by'
import { gatheringOffset } from '../lib/gathering'
import { sessionChangeOf, type SessionChange, type SessionFacts } from '../lib/session-change'
import { chooseLocation, storedVenue } from '../lib/venue'
import type { PartEvent } from '../services/club-event-scope'
import { partEventOf } from '../services/club-event-scope'
import { attendanceSettings, findPlaces } from '../services/directory'
import { assertNoConflicts, findConflicts } from '../services/schedule'
import { supersedeCoverRequests } from '../services/substitution-writes'
import { checkedSzspSelection } from '../services/szsp-dictionary'
import { assertReferences, emitAfterCommit } from './shared'

export const OCCURRENCE_RESOURCE_KIND = 'activities.occurrence'

export type OccurrenceSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  activityId: string
  occurrenceDate: string
  startAt: string
  endAt: string
  /** Null at a typed venue (REQ-A08). */
  placeId: string | null
  /** Absent in a snapshot written before REQ-A08 (#270): a club place, no venue. */
  venueName?: string | null
  venueAddress?: string | null
  coachPersonId: string | null
  status: OccurrenceStatus
  cancelReason: string | null
  isDetached: boolean
  needsReschedule: boolean
  gatheringMinutesBefore?: number | null
  /** Absent in a snapshot written before REQ-A07 (#269): no deadline. */
  confirmByMinutesBefore?: number | null
  /** Absent in a snapshot written before REQ-A15 (#272): no score. */
  scoreHome?: number | null
  scoreAway?: number | null
  resultNote?: string | null
  /** The session's SZSP pair (#1021); absent in a snapshot written before it: none. */
  szspEventType?: string | null
  szspEventSubtype?: string | null
  /** Who closed the session and when (#1582); absent in a snapshot written before it: not recorded. */
  completedByPersonId?: string | null
  completedAt?: string | null
  /** When the session was cancelled (#1781); absent in a snapshot written before it: not recorded. */
  cancelledAt?: string | null
}

export function occurrenceSnapshot(row: Occurrence): OccurrenceSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    activityId: row.activityId,
    occurrenceDate: row.occurrenceDate,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    placeId: row.placeId,
    venueName: row.venueName ?? null,
    venueAddress: row.venueAddress ?? null,
    coachPersonId: row.coachPersonId ?? null,
    status: row.status,
    cancelReason: row.cancelReason ?? null,
    isDetached: row.isDetached,
    needsReschedule: row.needsReschedule,
    gatheringMinutesBefore: row.gatheringMinutesBefore ?? null,
    confirmByMinutesBefore: row.confirmByMinutesBefore ?? null,
    scoreHome: row.scoreHome ?? null,
    scoreAway: row.scoreAway ?? null,
    resultNote: row.resultNote ?? null,
    szspEventType: row.szspEventType ?? null,
    szspEventSubtype: row.szspEventSubtype ?? null,
    completedByPersonId: row.completedByPersonId ?? null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
  }
}

type SessionActivity = Pick<Activity, 'type' | 'recurrenceRule'>

/** The session's activity: its type (the declaration kind) and whether it is a one-off event (no rule). */
async function sessionActivity(em: EntityManager, row: Occurrence): Promise<SessionActivity> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  const activity = await em.findOne(
    Activity,
    { id: row.activityId, ...scope },
    { fields: ['id', 'type', 'recurrenceRule'] },
  )
  return { type: activity?.type ?? 'other', recurrenceRule: activity?.recurrenceRule ?? null }
}

/** Whether the session's declaration kind is `confirm` (the club setting for its activity type, D-026). */
async function confirmKind(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Occurrence,
  activity: SessionActivity,
): Promise<boolean> {
  const settings = await attendanceSettings(
    ctx.container,
    { tenantId: row.tenantId, organizationId: row.organizationId },
    em,
  )
  return (settings.declarationKinds[activity.type] ?? 'confirm') === 'confirm'
}

/** The facts of a session a notice compares (REQ-A09), read before a write changes them. */
export function sessionFacts(row: Occurrence): SessionFacts {
  return {
    status: row.status,
    startAt: row.startAt,
    endAt: row.endAt,
    placeId: row.placeId,
    venueName: row.venueName ?? null,
    venueAddress: row.venueAddress ?? null,
    gatheringMinutesBefore: row.gatheringMinutesBefore ?? null,
  }
}

/**
 * `activities.occurrence.updated` after commit (REQ-A09, #271): the ids, and for an announced change (a move, its undo,
 * a restore) the `change` with the values before it, who made it and in which role, and the version it wrote — the
 * key of the notices. An event without `change` (a coach or deadline change, the `needs_reschedule` flag) is silent.
 */
export function emitSessionUpdated(
  row: Occurrence,
  change: SessionChange | null,
  actor: { userId: string | null; personId: string | null; actingRole: string },
): Promise<void> {
  return emitAfterCommit(
    'activities.occurrence.updated',
    { tenantId: row.tenantId, organizationId: row.organizationId },
    {
      id: row.id,
      activityId: row.activityId,
      groupId: row.groupId,
      ...(change ? { change } : {}),
      actorUserId: actor.userId,
      actorPersonId: actor.personId,
      actingRole: actor.actingRole,
      updatedAt: row.updatedAt.toISOString(),
    },
  )
}

/**
 * DD-T07 (Q-T11): a part session at an external place is checked for its coach only; every other session keeps the
 * full check of its place tree.
 */
export async function partAtExternalPlace(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Pick<Occurrence, 'tenantId' | 'organizationId' | 'activityId' | 'placeId'>,
  part?: PartEvent | null,
): Promise<boolean> {
  if (!row.placeId) return false
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  const event = part === undefined ? await partEventOf(em, scope, row.activityId) : part
  if (!event) return false
  return (await findPlaces(ctx.container, scope, [row.placeId], em)).get(row.placeId)?.isExternal === true
}

/** The session's place tree and coach must stay free for its (new) time — 409 with the list otherwise. */
export async function assertSessionFits(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Occurrence,
  part?: PartEvent | null,
): Promise<void> {
  if (row.status !== 'planned') return
  const coachOnly = await partAtExternalPlace(ctx, em, row, part)
  await lockSchedule(em, row.organizationId)
  await assertNoConflicts(
    await findConflicts(
      ctx.container,
      em,
      { tenantId: row.tenantId, organizationId: row.organizationId },
      {
        candidates: [{ key: row.id, startAt: row.startAt, endAt: row.endAt }],
        placeId: coachOnly ? null : row.placeId,
        coachPersonId: row.coachPersonId ?? null,
        ignoreIds: [row.id],
      },
      'save',
    ),
  )
}

/** Whether a session edit touches its schedule — every field of the edit except the SZSP pair. */
function schedulePatched(patch: Record<string, unknown>): boolean {
  return Object.entries(patch).some(
    ([key, value]) => value !== undefined && key !== 'id' && key !== 'szspEventType' && key !== 'szspEventSubtype',
  )
}

/** The edit of one session: the update command's input without its id. */
export type SessionMovePatch = Omit<z.output<typeof occurrenceUpdateSchema>, 'id'>

/**
 * Moves or re-staffs one planned session (the update command's rules: a part session keeps its club event's place
 * (DD-T05), a typed venue only for a one-off activity, the references, the times, the SZSP pair, the gathering and
 * deadline offsets, the fit check, the end of a superseded cover request) and returns its snapshot before the edit and
 * the announced change. Writes the row; the caller flushes and emits `emitSessionUpdated` after commit.
 */
export async function moveSession(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  row: Occurrence,
  patch: SessionMovePatch,
  part: PartEvent | null,
): Promise<{ before: OccurrenceSnapshot; change: SessionChange | null }> {
  const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
  const activity = await sessionActivity(em, row)
  // DD-T05: a part takes place at its club event's place; only the event's place change moves it.
  if (part && (patch.venue !== undefined || (patch.placeId !== undefined && patch.placeId !== row.placeId))) {
    await activitiesErrors.throw('club_event_part_place_fixed')
  }
  if (row.status !== 'planned') await activitiesErrors.throw('occurrence_not_planned', { status: row.status })
  // REQ-A08: a submitted place or venue replaces the other; untouched, the session stays where it is.
  const relocated = patch.placeId !== undefined || patch.venue !== undefined
  const chosen = chooseLocation(
    relocated ? { placeId: patch.placeId, venue: patch.venue } : { placeId: row.placeId, venue: storedVenue(row) },
  )
  if (!chosen.ok) return activitiesErrors.throw(chosen.code)
  if (chosen.location.venue && activity.recurrenceRule) await activitiesErrors.throw('venue_requires_one_off')
  await assertReferences(ctx, em, scope, {
    placeId: patch.placeId !== undefined && patch.placeId !== row.placeId ? patch.placeId : undefined,
    coachPersonId:
      patch.coachPersonId !== undefined && patch.coachPersonId !== row.coachPersonId ? patch.coachPersonId : null,
  })
  const startAt = patch.startAt ? new Date(patch.startAt) : row.startAt
  const endAt = patch.endAt ? new Date(patch.endAt) : row.endAt
  if (endAt.getTime() <= startAt.getTime()) await activitiesErrors.throw('activity_times_inverted')
  // SZSP copy view spec phase 2 (#1021): the session's own SZSP pair, checked against the club's dictionary.
  const szsp = await checkedSzspSelection(
    em,
    scope,
    { type: row.szspEventType ?? null, subtype: row.szspEventSubtype ?? null },
    patch,
  )
  // DD-43: a moved session keeps its offset; a submitted gathering instant sets the offset from the new start.
  let gatheringMinutesBefore = row.gatheringMinutesBefore ?? null
  if (patch.gatheringAt === null) gatheringMinutesBefore = null
  else if (patch.gatheringAt !== undefined) {
    const offset = gatheringOffset(startAt, new Date(patch.gatheringAt))
    if (!offset.ok) return activitiesErrors.throw(offset.code)
    gatheringMinutesBefore = offset.minutes
  }
  // REQ-A07, DD-A01: the deadline keeps its offset too, but a move that puts a deadline with effect (a `confirm`
  // kind) in the past must send `confirmBy` — a new instant or null.
  const moved = startAt.getTime() !== row.startAt.getTime()
  const confirmBy = nextConfirmByMinutes({
    startAt,
    moved,
    current: row.confirmByMinutesBefore ?? null,
    submitted: patch.confirmBy,
    applies: moved && (await confirmKind(ctx, em, row, activity)),
    now: new Date(),
  })
  if (!confirmBy.ok) return activitiesErrors.throw(confirmBy.code)
  const before = occurrenceSnapshot(row)
  const beforeFacts = sessionFacts(row)
  row.startAt = startAt
  row.endAt = endAt
  row.placeId = chosen.location.placeId
  row.venueName = chosen.location.venue?.name ?? null
  row.venueAddress = chosen.location.venue?.address ?? null
  if (patch.coachPersonId !== undefined) row.coachPersonId = patch.coachPersonId
  row.gatheringMinutesBefore = gatheringMinutesBefore
  row.confirmByMinutesBefore = confirmBy.minutes
  row.szspEventType = szsp.type
  row.szspEventSubtype = szsp.subtype
  // Only a change of the schedule (time, place, coach, gathering, deadline) detaches the session from its series;
  // an SZSP type alone keeps it in the series, which updates it in place (#1021).
  if (schedulePatched(patch)) row.isDetached = true
  row.needsReschedule = false
  row.updatedAt = new Date()
  await assertSessionFits(ctx, em, row, part)
  // #1581 (BR-CS4): a new day or time, or another coach, ends the session's open or accepted cover request.
  if (
    row.startAt.getTime() !== new Date(before.startAt).getTime() ||
    row.endAt.getTime() !== new Date(before.endAt).getTime() ||
    (row.coachPersonId ?? null) !== (before.coachPersonId ?? null)
  ) {
    await supersedeCoverRequests(em, scope, [row.id])
  }
  return { before, change: sessionChangeOf(beforeFacts, sessionFacts(row), row.updatedAt) }
}
