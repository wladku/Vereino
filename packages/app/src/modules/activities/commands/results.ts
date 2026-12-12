// `activities.occurrences.record_results` (any-discipline spec REQ-AD08, *API, Command, and Error Contracts*; #1503):
// the participant results of a competition session — per person an optional place (1–999) and/or a short value such as a
// time (1–40 characters) — recorded, changed or cleared by the coach of the session with the check-off authorisation of
// the match score (the session's assigned coach, a coach of its group, the coordinator of its section, the club
// administrator), once the session started and also after it is closed. One save replaces the session's results: a
// person left out loses their result (soft delete). Only people on the session's list (its roster on the session date
// and anyone with an attendance row) take a result: 422 `result_person_not_in_session`. 422 `result_not_applicable` for
// another type, 422 `result_empty` for a row with neither a place nor a value, 409 `score_before_start` before the
// start, 409 `occurrence_not_planned` for a cancelled session. Saved against the session version (the platform
// optimistic-lock header), which every save moves, so a second coach with a stale page gets 409. Undoable: the undo
// restores the rows of the last save while the session did not change since.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { enforceCommandOptimisticLock } from '@open-mercato/shared/lib/crud/optimistic-lock-command'
import { z } from 'zod'
import { authorizeScoped, trustedScopeOf, type TargetLock } from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { Activity, Attendance, CompetitionResult, Occurrence } from '../data/entities'
import { liveResults } from '../data/queries'
import { competitionResultsSchema } from '../data/validators'
import { normalizedResult, planResults, resultProblem, type ResultEntry } from '../lib/competition-results'
import { CHECK_OFF_KINDS, checkOffRole, checkOffTarget, listedPersonIds } from './check-off'
import { OCCURRENCE_RESOURCE_KIND } from './occurrences'
import { activitiesLog, emitAfterCommit, inWriteTransaction, type ActivitiesCommandResult } from './shared'

/** One stored result as the audit log keeps it (personal data of a participant: ids, place and value only). */
export type CompetitionResultSnapshot = {
  id: string
  personId: string
  place: number | null
  value: string | null
  deletedAt: string | null
}

/** The session's results before or after a save. */
export type ResultsSnapshot = {
  occurrenceId: string
  /** The session version; an undo refuses (409) when the session changed since the save. */
  occurrenceUpdatedAt: string
  /** The rows the save changed or removed, as they were (before) or became (after). */
  results: CompetitionResultSnapshot[]
  /** Rows the save created (an undo removes them). */
  createdIds: string[]
}

export type ResultsCommandResult = ActivitiesCommandResult<Occurrence, ResultsSnapshot> & {
  after: ResultsSnapshot
  /** The live results of the session after the save. */
  results: Array<{ personId: string } & ResultEntry & { updatedAt: string }>
}

function resultSnapshot(row: CompetitionResult): CompetitionResultSnapshot {
  return {
    id: row.id,
    personId: row.personId,
    place: row.place ?? null,
    value: row.value ?? null,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
  }
}

function loadOccurrence(ctx: CommandRuntimeContext) {
  return (em: EntityManager, id: string, lock: TargetLock): Promise<Occurrence | null> => {
    const scope = trustedScopeOf(ctx)
    if (!scope) return Promise.resolve(null)
    return em.findOne(Occurrence, { id, ...scope, deletedAt: null }, lock)
  }
}

function resultsSpec<TSchema extends z.ZodType<{ id: string }>>(ctx: CommandRuntimeContext, input: TSchema) {
  const load = loadOccurrence(ctx)
  return {
    input,
    resourceKind: OCCURRENCE_RESOURCE_KIND,
    allowedKinds: CHECK_OFF_KINDS,
    loadTarget: (parsed: z.output<TSchema>, em: EntityManager, lock: TargetLock) => load(em, parsed.id, lock),
    resolveTarget: (_parsed: z.output<TSchema>, entity: Occurrence | null) => checkOffTarget(entity as Occurrence),
  }
}

async function emitRecorded(occurrence: Occurrence, count: number, undo: boolean, actorUserId: string | null) {
  await emitAfterCommit(
    'activities.occurrence.results_recorded',
    { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId },
    { occurrenceId: occurrence.id, activityId: occurrence.activityId, count, undo, actorUserId },
  )
}

const recordResultsCommand: CommandHandler<Record<string, unknown>, ResultsCommandResult> = {
  id: 'activities.occurrences.record_results',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const now = new Date()
    const result = await inWriteTransaction(ctx, 'activities.occurrences.record_results', async (em) => {
      // The default lock compares the session version the client sent with the locked row (409 when stale).
      const authorized = await authorizeScoped(resultsSpec(ctx, competitionResultsSchema), rawInput, ctx, em)
      const occurrence = authorized.entity as Occurrence
      const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
      const activity = await em.findOne(Activity, { id: occurrence.activityId, ...scope }, { fields: ['id', 'type'] })
      const problem = resultProblem(activity?.type ?? 'other', occurrence, now)
      if (problem === 'not_applicable') await activitiesErrors.throw('result_not_applicable')
      if (problem === 'cancelled') await activitiesErrors.throw('occurrence_not_planned', { status: occurrence.status })
      if (problem === 'before_start') await activitiesErrors.throw('score_before_start')

      const next: Array<{ personId: string } & ResultEntry> = []
      for (const item of authorized.parsed.items) {
        const entry = normalizedResult(item)
        if (!entry) return activitiesErrors.throw('result_empty', { personId: item.personId })
        next.push({ personId: item.personId, ...entry })
      }
      if (next.length > 0) {
        const attendances = await em.find(Attendance, { ...scope, occurrenceId: occurrence.id, deletedAt: null })
        const { listed } = await listedPersonIds(ctx, em, occurrence, attendances)
        const outside = next.find((entry) => !listed.has(entry.personId))
        if (outside) await activitiesErrors.throw('result_person_not_in_session', { personId: outside.personId })
      }

      const stored = await liveResults(em, occurrence)
      const byId = new Map(stored.map((row) => [row.id, row]))
      const plan = planResults(
        stored.map((row) => ({
          id: row.id,
          personId: row.personId,
          place: row.place ?? null,
          value: row.value ?? null,
        })),
        next,
      )
      const before: ResultsSnapshot = {
        occurrenceId: occurrence.id,
        occurrenceUpdatedAt: occurrence.updatedAt.toISOString(),
        results: [...plan.update.map((entry) => entry.id), ...plan.remove].map((id) =>
          resultSnapshot(byId.get(id) as CompetitionResult),
        ),
        createdIds: [],
      }
      const changed: CompetitionResult[] = []
      for (const entry of plan.update) {
        const row = byId.get(entry.id) as CompetitionResult
        row.place = entry.place
        row.value = entry.value
        row.updatedAt = now
        changed.push(row)
      }
      for (const id of plan.remove) {
        const row = byId.get(id) as CompetitionResult
        row.deletedAt = now
        row.updatedAt = now
        changed.push(row)
      }
      const created = plan.create.map((entry) =>
        em.create(CompetitionResult, {
          ...scope,
          occurrenceId: occurrence.id,
          personId: entry.personId,
          place: entry.place,
          value: entry.value,
        }),
      )
      for (const row of created) em.persist(row)
      // The session version moves with every save, so the next stale page answers 409.
      occurrence.updatedAt = now
      await em.flush()
      before.createdIds = created.map((row) => row.id)
      const after: ResultsSnapshot = {
        occurrenceId: occurrence.id,
        occurrenceUpdatedAt: occurrence.updatedAt.toISOString(),
        results: [...changed, ...created].map(resultSnapshot),
        createdIds: before.createdIds,
      }
      const live = await liveResults(em, occurrence)
      return {
        entity: occurrence,
        actingRole: checkOffRole(authorized.actingRole),
        before,
        after,
        results: live.map((row) => ({
          personId: row.personId,
          place: row.place ?? null,
          value: row.value ?? null,
          updatedAt: row.updatedAt.toISOString(),
        })),
      }
    })
    await emitRecorded(result.entity, result.results.length, false, ctx.auth?.sub ?? null)
    return result
  },
  buildLog: ({ result }) =>
    activitiesLog({
      result,
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      labelKey: 'activities.audit.occurrences.recordResults',
      fallback: 'Record competition results',
      after: result.after,
      parent: { resourceKind: 'activities.activity', resourceId: result.entity.activityId },
      context: { results: result.results.length },
    }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeResultsReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const occurrence = await authorizeResultsReplay(ctx, logEntry.resourceId)
    const em = ctx.transactionalEm as EntityManager
    const before = logEntry.snapshotBefore as ResultsSnapshot | null | undefined
    const after = logEntry.snapshotAfter as ResultsSnapshot | null | undefined
    if (!before || !after) throw new Error('[internal] missing results snapshots for undo')
    // Only the last save is undone: a later save or a change of the session wins (409).
    enforceCommandOptimisticLock({
      resourceKind: OCCURRENCE_RESOURCE_KIND,
      resourceId: occurrence.id,
      current: occurrence.updatedAt,
      expected: after.occurrenceUpdatedAt,
    })
    const scope = { tenantId: occurrence.tenantId, organizationId: occurrence.organizationId }
    const now = new Date()
    const ids = [...before.results.map((row) => row.id), ...before.createdIds]
    const rows = ids.length > 0 ? await em.find(CompetitionResult, { ...scope, id: { $in: ids } }) : []
    const byId = new Map(rows.map((row) => [row.id, row]))
    for (const snapshot of before.results) {
      const row = byId.get(snapshot.id)
      if (!row) throw new Error('[internal] a result row is missing for undo: ' + snapshot.id)
      row.place = snapshot.place
      row.value = snapshot.value
      row.deletedAt = snapshot.deletedAt ? new Date(snapshot.deletedAt) : null
      row.updatedAt = now
    }
    for (const id of before.createdIds) {
      const row = byId.get(id)
      if (row) {
        row.deletedAt = now
        row.updatedAt = now
      }
    }
    occurrence.updatedAt = now
    await em.flush()
    const live = await liveResults(em, occurrence)
    await emitRecorded(occurrence, live.length, true, ctx.auth?.sub ?? null)
  },
}

/** The undo of a results save is authorized like the save, through the session. */
async function authorizeResultsReplay(ctx: CommandRuntimeContext, id: string | null | undefined): Promise<Occurrence> {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] results replay needs the replay transaction and the id')
  const authorized = await authorizeScoped(resultsSpec(ctx, z.object({ id: z.uuid() })), { id }, ctx, em, {
    mode: 'replay',
  })
  return authorized.entity as Occurrence
}

registerCommand(recordResultsCommand)
