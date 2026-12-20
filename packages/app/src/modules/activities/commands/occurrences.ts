// `activities.occurrences.update` and `activities.occurrences.cancel` (club spec glossary *Session*, *Session
// cancellation*, *Session conflict*; DD-10; foundation II DD-G03, DD-G04; #31):
// - moving or re-staffing one planned session detaches it from its series (`is_detached`), so a later series change
//   never touches it; the move is refused when it overbooks the place tree or the coach (409 with the list) — by the
//   coordinator of the session's section or the club administrator, and by a coach of the group, also for a single
//   session of a series (REQ-A08, DD-A05 as amended by D-049; the series itself stays with the coordinator). The session
//   of a one-off event may move to a typed venue and back (422 `venue_requires_one_off` for a series session);
// - cancelling a planned session with a reason (`planned → cancelled`; a cancelled or done session answers 409
//   `invalid_transition`) — also by a coach of the session's group; `activities.occurrence.cancelled` after commit
//   sends the in-app notice (`subscribers/notify-occurrence-cancelled.ts`). Where the club setting `coach_may_cancel`
//   is off (#199), a coach cancels only through a coordinator or administrator grant they also hold; otherwise 403
//   `coach_cancel_disabled`;
// - restoring a cancelled session that has not ended (`cancelled → planned`) — by the club administrator only (#268);
// - reopening a done session (`done → planned`) with a reason — by the club administrator only (AC-G02, #588).
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { z } from 'zod'
import type { AwilixContainer } from 'awilix'
import { findActingRole, type ActingRole, type GrantKind, type Scope } from '@vereino/core'
import { assertTransition, authorizeScoped, type TargetLock } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { checkedSzspSelection } from '../services/szsp-dictionary'
import { Activity, Occurrence } from '../data/entities'
import { lockSchedule } from '../data/queries'
import { supersedeCoverRequests } from '../services/substitution-writes'
import {
  occurrenceCancelSchema,
  occurrenceReopenSchema,
  occurrenceRestoreSchema,
  occurrenceUpdateSchema,
} from '../data/validators'
import { permittedCancelRole, sessionTransitions, type OccurrenceStatus } from '../lib/activities-rules'
import { attendanceSettings, coachMayCancel } from '../services/directory'
import { nextConfirmByMinutes } from '../lib/confirm-by'
import { gatheringOffset } from '../lib/gathering'
import { chooseLocation, storedVenue } from '../lib/venue'
import { sessionChangeOf, type SessionChange, type SessionFacts } from '../lib/session-change'
import { assertNoConflicts, findConflicts } from '../services/schedule'
import {
  clubEventManagerRole,
  clubEventTarget,
  partEventOf,
  partEventsOf,
  type PartEvent,
} from '../services/club-event-scope'
import { maySessionBeEdited } from '../lib/session-edit'
import { findPlaces } from '../services/directory'
import {
  COACH_KINDS,
  PLAN_KINDS,
  activitiesLog,
  assertReferences,
  emitAfterCommit,
  inWriteTransaction,
  scheduleTarget,
  selfPersonId,
  trustedTenantId,
  type ActivitiesCommandResult,
} from './shared'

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

export type OccurrenceCommandResult = ActivitiesCommandResult<Occurrence, OccurrenceSnapshot> & {
  /** The announced change of a move or a restore (REQ-A09), null when nothing is announced. */
  change?: SessionChange | null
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

function restoreOccurrence(row: Occurrence, before: OccurrenceSnapshot): void {
  row.startAt = new Date(before.startAt)
  row.endAt = new Date(before.endAt)
  row.placeId = before.placeId
  row.venueName = before.venueName ?? null
  row.venueAddress = before.venueAddress ?? null
  row.coachPersonId = before.coachPersonId
  row.status = before.status
  row.cancelReason = before.cancelReason
  row.cancelledAt = before.cancelledAt ? new Date(before.cancelledAt) : null
  row.isDetached = before.isDetached
  row.needsReschedule = before.needsReschedule
  // A snapshot written before DD-43 has no gathering field: no gathering time.
  row.gatheringMinutesBefore = before.gatheringMinutesBefore ?? null
  row.confirmByMinutesBefore = before.confirmByMinutesBefore ?? null
  row.scoreHome = before.scoreHome ?? null
  row.scoreAway = before.scoreAway ?? null
  row.resultNote = before.resultNote ?? null
  row.szspEventType = before.szspEventType ?? null
  row.szspEventSubtype = before.szspEventSubtype ?? null
}

function loadOccurrence(ctx: CommandRuntimeContext) {
  return (em: EntityManager, id: string, lock: TargetLock): Promise<Occurrence | null> => {
    const tenantId = trustedTenantId(ctx)
    if (!tenantId) return Promise.resolve(null)
    return em.findOne(Occurrence, { id, tenantId, deletedAt: null }, lock)
  }
}

function occurrenceSpec<TSchema extends z.ZodType<{ id: string }>>(
  ctx: CommandRuntimeContext,
  input: TSchema,
  kinds: readonly GrantKind[],
) {
  const load = loadOccurrence(ctx)
  return {
    input,
    resourceKind: OCCURRENCE_RESOURCE_KIND,
    allowedKinds: kinds,
    loadTarget: (parsed: z.output<TSchema>, em: EntityManager, lock: TargetLock) => load(em, parsed.id, lock),
    resolveTarget: (_parsed: z.output<TSchema>, entity: Occurrence | null) =>
      scheduleTarget(entity as Occurrence, (entity as Occurrence).id),
  }
}

async function authorizeOccurrenceReplay(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
  kinds: readonly GrantKind[],
): Promise<Occurrence> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] session replay needs the replay transaction and the id')
  const authorized = await authorizeScoped(occurrenceSpec(ctx, z.object({ id: z.uuid() }), kinds), { id }, ctx, em, {
    mode: 'replay',
  })
  return authorized.entity as Occurrence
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

/**
 * DD-T06: the session of a club event's part is moved only by who manages the event — 403
 * `club_event_part_managed_by_event`. Any other session the caller reached through `COACH_KINDS` (a coach of its group,
 * a coordinator of its section, the club administrator) is theirs to move (DD-A05, D-049).
 */
async function assertMayEditPart(grants: Scope, part: PartEvent | null): Promise<void> {
  if (part && !clubEventManagerRole(grants, part)) await activitiesErrors.throw('club_event_part_managed_by_event')
}

/**
 * Whether `grants` may edit the session (`maySessionBeEdited`: a coordinator, the club administrator or a coach of its
 * group, a single session of a series too — D-049; a part session only its club event's managers — DD-T06), as the
 * update command decides it. For the reads that offer "Edit" (M-04).
 */
export function mayEditSession(
  grants: Scope,
  row: Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'sectionId' | 'groupId'>,
  part: PartEvent | null = null,
): boolean {
  return maySessionBeEdited(grants, scheduleTarget(row, row.id), part ? clubEventTarget(part) : null)
}

/** The undo of a session edit is authorized like the edit: a coach of the group, a part session by its managers. */
async function authorizeSessionEditReplay(
  ctx: CommandRuntimeContext,
  id: string | null | undefined,
): Promise<{ row: Occurrence; scope: Scope; actingRole: string }> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] session replay needs the replay transaction and the id')
  const authorized = await authorizeScoped(
    occurrenceSpec(ctx, z.object({ id: z.uuid() }), COACH_KINDS),
    { id },
    ctx,
    em,
    { mode: 'replay' },
  )
  const row = authorized.entity as Occurrence
  const part = await partEventOf(em, { tenantId: row.tenantId, organizationId: row.organizationId }, row.activityId)
  await assertMayEditPart(authorized.scope, part)
  return {
    row,
    scope: authorized.scope,
    actingRole: (part && clubEventManagerRole(authorized.scope, part)) || authorized.actingRole,
  }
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

const updateOccurrenceCommand: CommandHandler<Record<string, unknown>, OccurrenceCommandResult> = {
  id: 'activities.occurrences.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.occurrences.update', async (em) => {
      const authorized = await authorizeScoped(
        occurrenceSpec(ctx, occurrenceUpdateSchema, COACH_KINDS),
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Occurrence
      const patch = authorized.parsed
      const scope = { tenantId: row.tenantId, organizationId: row.organizationId }
      const activity = await sessionActivity(em, row)
      const part = await partEventOf(em, scope, row.activityId)
      await assertMayEditPart(authorized.scope, part)
      // DD-T05: a part takes place at its club event's place; only the event's place change moves it.
      if (part && (patch.venue !== undefined || (patch.placeId !== undefined && patch.placeId !== row.placeId))) {
        await activitiesErrors.throw('club_event_part_place_fixed')
      }
      const actingRole = (part && clubEventManagerRole(authorized.scope, part)) || authorized.actingRole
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
      return {
        entity: row,
        actingRole,
        before,
        change: sessionChangeOf(beforeFacts, sessionFacts(row), row.updatedAt),
        actorPersonId: selfPersonId(authorized.scope),
      }
    })
    const row = result.entity
    await emitSessionUpdated(row, result.change, {
      userId: ctx.auth?.sub ?? null,
      personId: result.actorPersonId,
      actingRole: result.actingRole,
    })
    return { entity: row, actingRole: result.actingRole, before: result.before, change: result.change }
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.occurrences.update',
      fallback: 'Move a session',
      after: occurrenceSnapshot(result.entity),
      parent: { resourceKind: 'activities.activity', resourceId: result.entity.activityId },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeSessionEditReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as OccurrenceSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing session snapshot for undo')
    const { row, scope, actingRole } = await authorizeSessionEditReplay(ctx, before.id)
    const em = ctx.transactionalEm as EntityManager
    const beforeFacts = sessionFacts(row)
    const coachBefore = row.coachPersonId ?? null
    restoreOccurrence(row, before)
    row.updatedAt = new Date()
    await assertSessionFits(ctx, em, row)
    // BR-CS4: the undo moves the session or changes its coach just like the update, so it ends a cover request too.
    if (
      row.startAt.getTime() !== beforeFacts.startAt.getTime() ||
      row.endAt.getTime() !== beforeFacts.endAt.getTime() ||
      (row.coachPersonId ?? null) !== coachBefore
    ) {
      await supersedeCoverRequests(em, { tenantId: row.tenantId, organizationId: row.organizationId }, [row.id])
    }
    await em.flush()
    // A move back by undo is a move and is announced again (J-A03 step 5).
    await emitSessionUpdated(row, sessionChangeOf(beforeFacts, sessionFacts(row), row.updatedAt), {
      userId: ctx.auth?.sub ?? null,
      personId: selfPersonId(scope),
      actingRole,
    })
  },
}

/**
 * The role the caller cancels the session in (#199): the first of their `COACH_KINDS` grants on the session
 * (least-privileged first), except that where the club setting `coach_may_cancel` is off a coach cancels only through
 * a coordinator or administrator grant they also hold; null when they may not cancel. The command and the member reads
 * (M-04, M-05) and the backend session reads (B-15, #215) share it, so "Cancel" is offered only when the cancellation
 * would be accepted — an assigned coach of another group, who reads the session through `self`, is not offered it.
 */
export async function cancelRoleOf(
  container: AwilixContainer,
  grants: Scope,
  row: CancelTargetRow,
  em?: EntityManager,
): Promise<ActingRole | null> {
  return (await cancelRolesOf(container, grants, [row], em)).get(row.id) ?? null
}

type CancelTargetRow = Pick<Occurrence, 'id' | 'tenantId' | 'organizationId' | 'sectionId' | 'groupId' | 'activityId'>

/**
 * `cancelRoleOf` for the sessions of one club page (#215): the role per session id, reading the club setting
 * `coach_may_cancel` at most once and only when a session is reached through a coach grant.
 */
export async function cancelRolesOf(
  container: AwilixContainer,
  grants: Scope,
  rows: CancelTargetRow[],
  em?: EntityManager,
): Promise<Map<string, ActingRole | null>> {
  const roles = new Map<string, ActingRole | null>()
  if (rows.length === 0) return roles
  const first = rows[0]
  const parts = await partEventsOf(
    em ?? container.resolve<EntityManager>('em').fork(),
    { tenantId: first.tenantId, organizationId: first.organizationId },
    rows.map((row) => row.activityId),
  )
  let mayCancel: Promise<boolean> | undefined
  for (const row of rows) {
    // DD-T06: a part session is cancelled only by who manages its club event.
    const part = parts.get(row.activityId)
    if (part) {
      roles.set(row.id, clubEventManagerRole(grants, part))
      continue
    }
    const target = scheduleTarget(row, row.id)
    // The command's own check (`COACH_KINDS` on the schedule target), so a read never promises more than it accepts.
    const actingRole = findActingRole(grants, COACH_KINDS, target)
    if (actingRole !== 'coach') {
      roles.set(row.id, actingRole)
      continue
    }
    mayCancel ??= coachMayCancel(container, { tenantId: row.tenantId, organizationId: row.organizationId }, em)
    roles.set(row.id, permittedCancelRole(await mayCancel, actingRole, findActingRole(grants, PLAN_KINDS, target)))
  }
  return roles
}

const cancelOccurrenceCommand: CommandHandler<Record<string, unknown>, OccurrenceCommandResult> = {
  id: 'activities.occurrences.cancel',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.occurrences.cancel', async (em) => {
      const authorized = await authorizeScoped(
        occurrenceSpec(ctx, occurrenceCancelSchema, COACH_KINDS),
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Occurrence
      const part = await partEventOf(em, { tenantId: row.tenantId, organizationId: row.organizationId }, row.activityId)
      const actingRole = await cancelRoleOf(ctx.container, authorized.scope, row, em)
      if (!actingRole && part) return activitiesErrors.throw('club_event_part_managed_by_event')
      if (!actingRole) return activitiesErrors.throw('coach_cancel_disabled', { setting: 'coach_may_cancel' })
      await assertTransition(sessionTransitions, row.status, 'cancelled')
      const before = occurrenceSnapshot(row)
      row.status = 'cancelled'
      row.cancelReason = authorized.parsed.reason
      row.updatedAt = new Date()
      row.cancelledAt = row.updatedAt
      // #1581 (BR-CS4): a cancelled session needs no cover; a restore does not revive the request.
      await supersedeCoverRequests(em, { tenantId: row.tenantId, organizationId: row.organizationId }, [row.id])
      return {
        entity: row,
        actingRole,
        before,
        actorPersonId: selfPersonId(authorized.scope),
      }
    })
    const row = result.entity
    // #139: the payload names who cancelled and in which role (R01), for the coordinators' notice and the thread.
    await emitAfterCommit(
      'activities.occurrence.cancelled',
      { tenantId: row.tenantId, organizationId: row.organizationId },
      {
        id: row.id,
        activityId: row.activityId,
        groupId: row.groupId,
        actorUserId: ctx.auth?.sub ?? null,
        actorPersonId: result.actorPersonId,
        actingRole: result.actingRole,
        updatedAt: row.updatedAt.toISOString(),
      },
    )
    return { entity: result.entity, actingRole: result.actingRole, before: result.before }
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.occurrences.cancel',
      fallback: 'Cancel a session',
      after: occurrenceSnapshot(result.entity),
      parent: { resourceKind: 'activities.activity', resourceId: result.entity.activityId },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeOccurrenceReplay(ctx, logEntry.resourceId, COACH_KINDS)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as OccurrenceSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing session snapshot for undo')
    const row = await authorizeOccurrenceReplay(ctx, before.id, COACH_KINDS)
    const em = ctx.transactionalEm as EntityManager
    // The undo of a cancellation puts the session back on the schedule, so it must still fit there.
    restoreOccurrence(row, before)
    row.updatedAt = new Date()
    await assertSessionFits(ctx, em, row)
    await em.flush()
    await emitAfterCommit(
      'activities.occurrence.updated',
      { tenantId: row.tenantId, organizationId: row.organizationId },
      { id: row.id, activityId: row.activityId },
    )
  },
}

/** Only the club administrator restores a cancelled session (club spec glossary *Session*; Q-A20). */
const RESTORE_KINDS: readonly GrantKind[] = ['club_admin']

/**
 * `activities.occurrences.restore` (REQ-A05 of the groups and activities parity spec, #268): a cancelled session
 * becomes `planned` again with the administrator's reason (3–500 characters, kept in the audit log), only while its end
 * is in the future (409 `occurrence_already_ended`), and only when the place tree and the coach are still free (409 with
 * the list). Another status answers 409 `occurrence_not_cancelled`. A restore is announced as a session change (#271).
 */
const restoreOccurrenceCommand: CommandHandler<
  Record<string, unknown>,
  OccurrenceCommandResult & { reason: string }
> = {
  id: 'activities.occurrences.restore',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.occurrences.restore', async (em) => {
      const authorized = await authorizeScoped(
        occurrenceSpec(ctx, occurrenceRestoreSchema, RESTORE_KINDS),
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Occurrence
      if (row.status !== 'cancelled') {
        return activitiesErrors.throw('occurrence_not_cancelled', { status: row.status })
      }
      if (row.endAt.getTime() <= Date.now()) {
        return activitiesErrors.throw('occurrence_already_ended', { endAt: row.endAt.toISOString() })
      }
      await assertTransition(sessionTransitions, row.status, 'planned')
      const before = occurrenceSnapshot(row)
      const beforeFacts = sessionFacts(row)
      row.status = 'planned'
      row.cancelReason = null
      row.cancelledAt = null
      row.updatedAt = new Date()
      await assertSessionFits(ctx, em, row)
      return {
        entity: row,
        actingRole: authorized.actingRole,
        before,
        reason: authorized.parsed.reason,
        change: sessionChangeOf(beforeFacts, sessionFacts(row), row.updatedAt),
        actorPersonId: selfPersonId(authorized.scope),
      }
    })
    const row = result.entity
    // REQ-A09: a restore is announced — the session takes place after all (TEST-A07).
    await emitSessionUpdated(row, result.change, {
      userId: ctx.auth?.sub ?? null,
      personId: result.actorPersonId,
      actingRole: result.actingRole,
    })
    return {
      entity: row,
      actingRole: result.actingRole,
      before: result.before,
      reason: result.reason,
      change: result.change,
    }
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.occurrences.restore',
      fallback: 'Restore a session',
      after: occurrenceSnapshot(result.entity),
      parent: { resourceKind: 'activities.activity', resourceId: result.entity.activityId },
      context: { reason: result.reason },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeOccurrenceReplay(ctx, logEntry.resourceId, RESTORE_KINDS)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as OccurrenceSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing session snapshot for undo')
    const row = await authorizeOccurrenceReplay(ctx, before.id, RESTORE_KINDS)
    const em = ctx.transactionalEm as EntityManager
    // The undo cancels the session again, so nothing on the schedule has to be checked.
    restoreOccurrence(row, before)
    row.updatedAt = new Date()
    await em.flush()
    await emitAfterCommit(
      'activities.occurrence.updated',
      { tenantId: row.tenantId, organizationId: row.organizationId },
      { id: row.id, activityId: row.activityId },
    )
  },
}

/** Only the club administrator reopens a done session (foundation II AC-G02; owner decision on #588). */
const REOPEN_KINDS: readonly GrantKind[] = ['club_admin']

/**
 * `activities.occurrences.reopen` (foundation II AC-G02, #588): a done session becomes `planned` again with the
 * administrator's reason (3–500 characters, kept in the audit log), so its attendance can be checked off and the session
 * closed again. The attendance and the score recorded on it stay as they are. Unlike a restore, a session that has ended
 * may be reopened (a done session usually has); its place tree and coach must still be free (409 with the list), because
 * a planned session occupies them again. Another status answers 409 `occurrence_not_done`. Nothing is announced to the
 * members: the session took place either way, so `activities.occurrence.updated` carries no `change`.
 */
const reopenOccurrenceCommand: CommandHandler<Record<string, unknown>, OccurrenceCommandResult & { reason: string }> = {
  id: 'activities.occurrences.reopen',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'activities.occurrences.reopen', async (em) => {
      const authorized = await authorizeScoped(
        occurrenceSpec(ctx, occurrenceReopenSchema, REOPEN_KINDS),
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Occurrence
      if (row.status !== 'done') return activitiesErrors.throw('occurrence_not_done', { status: row.status })
      await assertTransition(sessionTransitions, row.status, 'planned')
      const before = occurrenceSnapshot(row)
      row.status = 'planned'
      // An open session has not been closed by anyone (#1582); the undo restores who closed it and when.
      row.completedByPersonId = null
      row.completedAt = null
      row.updatedAt = new Date()
      await assertSessionFits(ctx, em, row)
      return {
        entity: row,
        actingRole: authorized.actingRole,
        before,
        reason: authorized.parsed.reason,
        actorPersonId: selfPersonId(authorized.scope),
      }
    })
    const row = result.entity
    await emitSessionUpdated(row, null, {
      userId: ctx.auth?.sub ?? null,
      personId: result.actorPersonId,
      actingRole: result.actingRole,
    })
    return { entity: row, actingRole: result.actingRole, before: result.before, reason: result.reason }
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.occurrences.reopen',
      fallback: 'Reopen a session',
      after: occurrenceSnapshot(result.entity),
      parent: { resourceKind: 'activities.activity', resourceId: result.entity.activityId },
      context: { reason: result.reason },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeOccurrenceReplay(ctx, logEntry.resourceId, REOPEN_KINDS)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as OccurrenceSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing session snapshot for undo')
    const row = await authorizeOccurrenceReplay(ctx, before.id, REOPEN_KINDS)
    // The undo closes the session again, only while it is still open: a session cancelled or closed meanwhile stays so.
    if (row.status !== 'planned') await activitiesErrors.throw('occurrence_not_planned', { status: row.status })
    const em = ctx.transactionalEm as EntityManager
    // Only the status, with who closed the session and when (#1582), goes back: a move, a coach change or a check-off
    // made since the reopen stays.
    row.status = before.status
    row.completedByPersonId = before.completedByPersonId ?? null
    row.completedAt = before.completedAt ? new Date(before.completedAt) : null
    row.updatedAt = new Date()
    await em.flush()
    await emitAfterCommit(
      'activities.occurrence.updated',
      { tenantId: row.tenantId, organizationId: row.organizationId },
      { id: row.id, activityId: row.activityId },
    )
  },
}

registerCommand(updateOccurrenceCommand)
registerCommand(cancelOccurrenceCommand)
registerCommand(restoreOccurrenceCommand)
registerCommand(reopenOccurrenceCommand)
