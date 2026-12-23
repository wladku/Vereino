// `activities.fixtures.import` (fixture import spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 1, #1853;
// REQ-FI01…FI04, REQ-FI06; DD-FI02, DD-FI04, DD-FI07, DD-FI08, DD-FI10, DD-FI12): the section coordinator of a team
// (or the club administrator) writes the fixture rows they kept from the preview. Under the club's schedule lock, in
// one transaction, the command classifies the rows again: a kept row that is no longer writable, or rows whose stamps
// no longer hash to the preview's `previewHash`, answer 409 `fixture_preview_stale`; then every kept row is checked at
// once against the opening hours and `findConflicts` (409 `fixture_conflict` with the full list, nothing written).
// A `new` row becomes a one-off `match` through `writeOneOffEvent` with its fixture key; an `adopted` row stamps the
// key on the hand-typed match; `updated`, `moved` and changed `adopted` rows move their session through `moveSession`
// (a `moved` row also re-keys it). The opponents of new rows were created by the route before the lock; a missing one
// means the preview is stale. A concurrent insert of the same key (the partial unique index) answers 409 stale too.
// Undoable from phase 2 (#1870; REQ-FI07, DD-FI13): the undo deletes the created matches and restores the sessions it
// adopted, updated or moved, or answers 409 `fixture_undo_blocked` with the reasons and changes nothing. The audit
// entry holds ids, times and keys only, never the input (`redoInput` of ids, no redo: an import is not replayed).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { isCrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { normalizeTeamName } from '@vereino/core'
import { z } from 'zod'
import { authorizeScoped, trustedScopeOf } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Activity, Attendance, Occurrence } from '../data/entities'
import { lockSchedule } from '../data/queries'
import { fixtureCommitSchema } from '../data/validators'
import {
  fixtureUndoBlockers,
  type ClassifiedFixture,
  type CreatedMatchState,
  type FixtureTarget,
  type TouchedSessionState,
} from '../lib/fixture-import'
import { sessionChangeOf, type SessionChange } from '../lib/session-change'
import { supersedeCoverRequests } from '../services/substitution-writes'
import { findExternalTeamsByNames } from '../services/directory'
import { assertImportableTeam, classifyCommit, fixtureConflicts, fixtureTeam } from '../services/fixture-import'
import { assertSessionFits, emitSessionUpdated, moveSession, sessionFacts, type SessionMovePatch } from './move-session'
import { writeOneOffEvent } from './one-off-event'
import {
  PLAN_KINDS,
  activitiesLog,
  emitAfterCommit,
  groupTarget,
  inWriteTransaction,
  selfPersonId,
  type ActivitiesCommandResult,
} from './shared'

export const FIXTURE_IMPORT_RESOURCE_KIND = 'activities.fixture_import'

type SessionFields = {
  startAt: string
  endAt: string
  placeId: string | null
  venueName: string | null
  key: string | null
  /** The fields a move also writes, restored by the undo (#1870); absent in an entry of phase 1. */
  venueAddress?: string | null
  isDetached?: boolean
  needsReschedule?: boolean
  confirmByMinutesBefore?: number | null
}

/** The audit snapshot: the created activities and, per touched session, its fields before and after. */
export type FixtureImportSnapshot = {
  groupId: string
  createdActivityIds: string[]
  sessions: Array<{
    occurrenceId: string
    activityId: string
    classification: 'adopted' | 'updated' | 'moved'
    before: SessionFields
    after: SessionFields
  }>
}

export type FixtureImportCounts = { created: number; adopted: number; updated: number; moved: number; skipped: number }

export type FixtureImportResult = ActivitiesCommandResult<
  { id: string; tenantId: string; organizationId: string },
  FixtureImportSnapshot
> & {
  counts: FixtureImportCounts
  activityIds: string[]
  snapshot: FixtureImportSnapshot
}

/** The error codes `writeOneOffEvent` refuses a row with; mapped to the import's own 409 (DD-FI08 safety net). */
const ROW_REFUSALS = new Set(['event_place_closed', 'occurrence_place_conflict', 'occurrence_coach_conflict'])

function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current && typeof current === 'object'; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: unknown }).code === '23505') return true
  }
  return false
}

function sessionFields(row: Occurrence, key: string | null): SessionFields {
  return {
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    placeId: row.placeId,
    venueName: row.venueName ?? null,
    key,
    venueAddress: row.venueAddress ?? null,
    isDetached: row.isDetached,
    needsReschedule: row.needsReschedule,
    confirmByMinutesBefore: row.confirmByMinutesBefore ?? null,
  }
}

/** The session edit a row's changes ask for, or null when the session stays as it is. */
function movePatch(row: ClassifiedFixture, session: Occurrence): SessionMovePatch | null {
  const changes = row.changes ?? []
  if (changes.length === 0) return null
  const target = row.target as FixtureTarget
  const patch: SessionMovePatch = {}
  if (changes.includes('start')) patch.startAt = target.startAt
  if (changes.includes('end')) patch.endAt = target.endAt
  if (changes.includes('place') || changes.includes('venue')) {
    if (target.placeId) patch.placeId = target.placeId
    else {
      // A typed venue keeps its address while its name stays; a new name has none yet.
      const sameName = session.venueName === target.venueName
      patch.venue = { name: target.venueName as string, address: sameName ? (session.venueAddress ?? '') : '' }
    }
  }
  return patch
}

const importFixturesCommand: CommandHandler<Record<string, unknown>, FixtureImportResult> = {
  id: 'activities.fixtures.import',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const now = new Date()
    const created: Array<{ activityId: string; occurrenceId: string }> = []
    const moves: Array<{ row: Occurrence; change: SessionChange | null }> = []
    let result: FixtureImportResult & { actorPersonId: string | null }
    try {
      result = await inWriteTransaction(ctx, 'activities.fixtures.import', async (em) => {
        const authorized = await authorizeScoped(
          {
            input: fixtureCommitSchema,
            resourceKind: FIXTURE_IMPORT_RESOURCE_KIND,
            allowedKinds: PLAN_KINDS,
            loadTarget: async (parsed, txEm) => {
              const trusted = trustedScopeOf(ctx)
              return { group: trusted ? await fixtureTeam(ctx, txEm, trusted, parsed.groupId) : null }
            },
            lock: 'none',
            resolveTarget: (parsed, holder, scope) => groupTarget(parsed.groupId, scope, holder?.group ?? null),
          },
          rawInput,
          ctx,
          em,
        )
        const { parsed, tenantId, organizationId } = authorized
        const scope = { tenantId, organizationId }
        const group = authorized.entity?.group
        if (!group) return activitiesErrors.throw('fixture_group_not_found', { field: 'groupId' })
        await assertImportableTeam(group)
        await lockSchedule(em, organizationId)
        const { context, rows, kept, fresh } = await classifyCommit(ctx, em, scope, parsed, now)
        if (!fresh) return activitiesErrors.throw('fixture_preview_stale')
        const checked = await fixtureConflicts(ctx, em, scope, kept, context.timeZone, 'save')
        if (checked.conflicts.size > 0) {
          return activitiesErrors.throw('fixture_conflict', {
            conflicts: [...checked.conflicts].map(([rowNo, conflict]) => ({ rowNo, ...conflict })),
          })
        }
        const newRows = kept.filter((row) => row.classification === 'new')
        const opponents = await findExternalTeamsByNames(
          ctx.container,
          scope,
          newRows.map((row) => (row.target as FixtureTarget).opponent),
          em,
        )
        if (newRows.some((row) => !opponents.has(normalizeTeamName((row.target as FixtureTarget).opponent)))) {
          return activitiesErrors.throw('fixture_preview_stale')
        }
        const records = new Map(context.records.map((record) => [record.occurrence.id, record]))
        const snapshot: FixtureImportSnapshot = { groupId: group.id, createdActivityIds: [], sessions: [] }
        const counts: FixtureImportCounts = { created: 0, adopted: 0, updated: 0, moved: 0, skipped: 0 }
        counts.skipped = rows.length - kept.length
        for (const row of kept) {
          const target = row.target as FixtureTarget
          if (row.classification === 'new') {
            const id = randomUUID()
            const occurrenceId = randomUUID()
            try {
              await writeOneOffEvent(ctx, em, scope, {
                id,
                occurrenceId,
                group,
                name: target.name,
                type: 'match',
                placeId: target.placeId,
                venue: target.placeId ? null : { name: target.venueName as string, address: '' },
                coachPersonId: null,
                startAt: new Date(target.startAt),
                endAt: new Date(target.endAt),
                gatheringMinutesBefore: null,
                confirmByMinutesBefore: null,
                description: target.description,
                publicNotes: null,
                opponentExternalTeamId: opponents.get(normalizeTeamName(target.opponent))?.id ?? null,
                invitedExternalTeamIds: [],
                isAway: target.isAway,
                clubEventId: null,
                coachOnly: false,
                externalFixtureId: row.key ?? null,
              })
            } catch (error: unknown) {
              if (isCrudHttpError(error) && ROW_REFUSALS.has(String(error.body?.code))) {
                const body: Record<string, unknown> = { ...(error.body ?? {}) }
                return await activitiesErrors.throw('fixture_conflict', {
                  conflicts: [{ rowNo: row.rowNo, kind: String(body.code), ...body }],
                })
              }
              throw error
            }
            created.push({ activityId: id, occurrenceId })
            snapshot.createdActivityIds.push(id)
            counts.created += 1
            continue
          }
          const record = records.get((row.existing as NonNullable<ClassifiedFixture['existing']>).occurrenceId)
          if (!record) return activitiesErrors.throw('fixture_preview_stale')
          const keyBefore = record.activity.externalFixtureId ?? null
          const before = sessionFields(record.occurrence, keyBefore)
          if (row.classification !== 'updated') {
            record.activity.externalFixtureId = row.key ?? null
            record.activity.updatedAt = new Date()
          }
          const patch = movePatch(row, record.occurrence)
          if (patch) {
            const { change } = await moveSession(ctx, em, record.occurrence, patch, null)
            moves.push({ row: record.occurrence, change })
          }
          const classification = row.classification as 'adopted' | 'updated' | 'moved'
          counts[classification] += 1
          snapshot.sessions.push({
            occurrenceId: record.occurrence.id,
            activityId: record.activity.id,
            classification,
            before,
            after: sessionFields(record.occurrence, record.activity.externalFixtureId ?? null),
          })
        }
        return {
          entity: { id: group.id, tenantId, organizationId },
          actingRole: authorized.actingRole,
          before: null,
          counts,
          activityIds: snapshot.createdActivityIds,
          snapshot,
          actorPersonId: selfPersonId(authorized.scope),
        }
      })
    } catch (error: unknown) {
      // A concurrent import stamped the same key between this preview and the commit (the partial unique index).
      if (isUniqueViolation(error)) return activitiesErrors.throw('fixture_preview_stale')
      throw error
    }
    const scope = { tenantId: result.entity.tenantId, organizationId: result.entity.organizationId }
    for (const entry of created) {
      await emitAfterCommit('activities.activity.created', scope, { id: entry.activityId })
      await emitAfterCommit('activities.occurrence.generated', scope, {
        id: entry.activityId,
        createdIds: [entry.occurrenceId],
        updatedIds: [],
        removedIds: [],
      })
    }
    // A moved session tells its families through the existing "match moved" notice (REQ-A09); new ones are silent (Q-FI08).
    for (const move of moves) {
      await emitSessionUpdated(move.row, move.change, {
        userId: ctx.auth?.sub ?? null,
        personId: result.actorPersonId,
        actingRole: result.actingRole,
      })
    }
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await activitiesLog({
      result,
      resourceKind: FIXTURE_IMPORT_RESOURCE_KIND,
      labelKey: 'activities.audit.fixtures.import',
      fallback: 'Import fixtures',
      after: result.snapshot,
      context: { counts: result.counts },
    })),
    // The input (team names of up to 200 rows) stays out of the audit log: the undo reads the snapshot only. An undone
    // import is redone by importing the file again; a platform redo of this entry answers 400 (no rows to write).
    redoInput: { groupId: result.snapshot.groupId },
  }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeImportReplay(ctx, importSnapshotOf(logEntry.snapshotAfter))
  },
  async undo({ ctx, logEntry }) {
    const snapshot = importSnapshotOf(logEntry.snapshotAfter)
    const { scope, actingRole, actorPersonId } = await authorizeImportReplay(ctx, snapshot)
    const em = ctx.transactionalEm as EntityManager
    await lockSchedule(em, scope.organizationId)
    const plan = await undoPlan(em, scope, snapshot)
    const blockers = fixtureUndoBlockers(plan.createdStates, plan.touchedStates)
    if (blockers.length > 0) return activitiesErrors.throw('fixture_undo_blocked', { blockers })
    const now = new Date()
    // The created matches go first, so the restored sessions fit where they were and no key collides.
    for (const activity of plan.createdActivities) {
      activity.deletedAt = now
      activity.updatedAt = now
    }
    for (const session of plan.createdSessions) {
      session.deletedAt = now
      session.updatedAt = now
    }
    await em.flush()
    const restored: Array<{ row: Occurrence; change: SessionChange | null }> = []
    for (const entry of snapshot.sessions) {
      const session = plan.sessions.get(entry.occurrenceId) as Occurrence
      const activity = plan.activities.get(entry.activityId)
      const beforeFacts = sessionFacts(session)
      restoreSession(session, entry.before)
      if (activity) {
        activity.externalFixtureId = entry.before.key
        activity.updatedAt = now
      }
      session.updatedAt = now
      await assertSessionFits(ctx, em, session)
      if (
        session.startAt.getTime() !== beforeFacts.startAt.getTime() ||
        session.endAt.getTime() !== beforeFacts.endAt.getTime()
      ) {
        await supersedeCoverRequests(em, scope, [session.id])
      }
      restored.push({ row: session, change: sessionChangeOf(beforeFacts, sessionFacts(session), session.updatedAt) })
    }
    await em.flush()
    for (const activity of plan.createdActivities) {
      await emitAfterCommit('activities.activity.deleted', scope, { id: activity.id })
    }
    // A session moved back by the undo is a move and is announced again, as for the undo of a session edit.
    for (const entry of restored) {
      await emitSessionUpdated(entry.row, entry.change, {
        userId: ctx.auth?.sub ?? null,
        personId: actorPersonId,
        actingRole,
      })
    }
  },
}

function importSnapshotOf(value: unknown): FixtureImportSnapshot {
  const snapshot = value as Partial<FixtureImportSnapshot> | null | undefined
  if (!snapshot?.groupId || !Array.isArray(snapshot.createdActivityIds) || !Array.isArray(snapshot.sessions)) {
    throw new Error('[internal] missing fixture import snapshot for undo')
  }
  return snapshot as FixtureImportSnapshot
}

/** The undo is authorized like the import: the coordinator of the team's section or the club administrator. */
async function authorizeImportReplay(ctx: CommandRuntimeContext, snapshot: FixtureImportSnapshot) {
  const em = ctx.transactionalEm
  if (!em) throw new Error('[internal] fixture import replay needs the replay transaction')
  const authorized = await authorizeScoped(
    {
      input: z.object({ groupId: z.uuid() }),
      resourceKind: FIXTURE_IMPORT_RESOURCE_KIND,
      allowedKinds: PLAN_KINDS,
      loadTarget: async (parsed, txEm) => {
        const trusted = trustedScopeOf(ctx)
        return { group: trusted ? await fixtureTeam(ctx, txEm, trusted, parsed.groupId) : null }
      },
      lock: 'none',
      resolveTarget: (parsed, holder, scope) => groupTarget(parsed.groupId, scope, holder?.group ?? null),
    },
    { groupId: snapshot.groupId },
    ctx,
    em,
    { mode: 'replay' },
  )
  return {
    scope: { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
    actingRole: authorized.actingRole,
    actorPersonId: selfPersonId(authorized.scope),
  }
}

type UndoPlan = {
  createdActivities: Activity[]
  createdSessions: Occurrence[]
  createdStates: CreatedMatchState[]
  activities: Map<string, Activity>
  sessions: Map<string, Occurrence>
  touchedStates: TouchedSessionState[]
}

/**
 * The rows the undo touches, read in the club's scope: the created matches still alive (one deleted by hand is gone
 * already) with their sessions and whether any has a declaration or an attendance, and the sessions the import touched.
 */
async function undoPlan(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  snapshot: FixtureImportSnapshot,
): Promise<UndoPlan> {
  const createdIds = snapshot.createdActivityIds
  const touchedIds = snapshot.sessions.map((entry) => entry.occurrenceId)
  const activityIds = [...new Set([...createdIds, ...snapshot.sessions.map((entry) => entry.activityId)])]
  const activityRows =
    activityIds.length > 0 ? await em.find(Activity, { ...scope, id: { $in: activityIds }, deletedAt: null }) : []
  const activities = new Map(activityRows.map((row) => [row.id, row]))
  const createdActivities = createdIds.flatMap((id) => {
    const row = activities.get(id)
    return row && row.groupId === snapshot.groupId ? [row] : []
  })
  const createdSessions =
    createdActivities.length > 0
      ? await em.find(Occurrence, {
          ...scope,
          activityId: { $in: createdActivities.map((row) => row.id) },
          deletedAt: null,
        })
      : []
  const used =
    createdSessions.length > 0
      ? await em.find(
          Attendance,
          {
            ...scope,
            occurrenceId: { $in: createdSessions.map((row) => row.id) },
            deletedAt: null,
            $or: [{ declared: { $ne: 'unknown' } }, { actual: { $ne: null } }],
          },
          { fields: ['id', 'occurrenceId'] },
        )
      : []
  const usedIds = new Set(used.map((row) => row.occurrenceId))
  const touchedRows =
    touchedIds.length > 0 ? await em.find(Occurrence, { ...scope, id: { $in: touchedIds }, deletedAt: null }) : []
  const sessions = new Map(touchedRows.map((row) => [row.id, row]))
  return {
    createdActivities,
    createdSessions,
    createdStates: createdSessions.map((row) => ({
      activityId: row.activityId,
      occurrenceId: row.id,
      status: row.status,
      scoreHome: row.scoreHome ?? null,
      scoreAway: row.scoreAway ?? null,
      hasAttendance: usedIds.has(row.id),
    })),
    activities,
    sessions,
    touchedStates: snapshot.sessions.map((entry) => ({
      activityId: entry.activityId,
      occurrenceId: entry.occurrenceId,
      status: sessions.get(entry.occurrenceId)?.status ?? null,
    })),
  }
}

/** Puts a session back where it was before the import: its time, place or venue and what the move also wrote. */
function restoreSession(row: Occurrence, before: SessionFields): void {
  row.startAt = new Date(before.startAt)
  row.endAt = new Date(before.endAt)
  row.placeId = before.placeId
  row.venueName = before.venueName
  if (before.venueAddress !== undefined) row.venueAddress = before.venueAddress
  else if (before.venueName === null) row.venueAddress = null
  if (before.isDetached !== undefined) row.isDetached = before.isDetached
  if (before.needsReschedule !== undefined) row.needsReschedule = before.needsReschedule
  if (before.confirmByMinutesBefore !== undefined) row.confirmByMinutesBefore = before.confirmByMinutesBefore
}

registerCommand(importFixturesCommand)
