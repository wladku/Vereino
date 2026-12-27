// The coordinator's review of an outline (season plan and inspection pack spec phase 3, *Outline review*, design
// choices 3 and 5, AF-1, AF-4; #2028):
// - `training.outlines.submit` — whoever may edit the outline (its author, a coach of its group or session, a
//   coordinator of its section, the club administrator) submits a draft or returned outline of a session or a
//   recurring activity (409 `outline_not_attached` for an outline attached to neither); a submitted or approved one is
//   left as it is.
// - `training.outlines.review` — a coordinator of the outline's section or the club administrator approves it or
//   returns it with a note (422 `note_required`), against the `updatedAt` they read (409 `outline_changed`); only a
//   submitted outline (409 `outline_not_submitted`) still attached to a session or activity (409 `outline_not_attached`,
//   #2042). A coordinator may approve an outline of their own.
// An outline the caller does not reach answers 404 `outline_not_in_scope`, like an unknown one. Informational only:
// neither command reads or writes a session, attendance or the 72-hour lock, so a locked outline is still reviewed.
// Neither is undoable; the review's stored input holds a free-text note, so the log is not replayable. After the
// commit: `training.outline.submitted` / `training.outline.reviewed` (ids, the decision and the review time only); the
// returned outline's notice to its author comes from the persistent subscriber `training:outline-returned-notice`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { GrantKind } from '@vereino/core'
import { authorizeScoped, prefetchSessionScope } from '@/modules/foundation'
import { trainingErrors } from '../api/errors'
import type { Outline } from '../data/entities'
import { emitTrainingEvent } from '../events'
import {
  outlineReviewSchema,
  outlineSubmitSchema,
  readReviewStatus,
  reviewMove,
  submitMove,
  type ReviewDecision,
} from '../lib/review'
import {
  OUTLINE_KINDS,
  OUTLINE_RESOURCE_KIND,
  REVIEW_KINDS,
  inWriteTransaction,
  outlineLoader,
  outlineTarget,
  selfPersonId,
  trainingLog,
  type TrainingCommandResult,
} from './shared'

export type ReviewSnapshot = {
  id: string
  reviewStatus: string
  reviewedByPersonId: string | null
  reviewedAt: string | null
  reviewNote: string | null
}

export function reviewSnapshot(row: Outline): ReviewSnapshot {
  return {
    id: row.id,
    reviewStatus: readReviewStatus(row.reviewStatus),
    reviewedByPersonId: row.reviewedByPersonId ?? null,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    reviewNote: row.reviewNote ?? null,
  }
}

export type ReviewCommandResult = TrainingCommandResult<ReviewSnapshot> & {
  /** Whether the status moved (a repeated submit changes nothing). */
  changed: boolean
  decision?: ReviewDecision
}

/** The row-locked outline after the scope check on `kinds`; a refused scope answers like an unknown outline. */
async function authorizedOutline(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  input: typeof outlineSubmitSchema | typeof outlineReviewSchema,
  rawInput: unknown,
  kinds: readonly GrantKind[],
  sessionScope: Awaited<ReturnType<typeof prefetchSessionScope>>,
) {
  try {
    return await authorizeScoped(
      {
        input,
        resourceKind: OUTLINE_RESOURCE_KIND,
        allowedKinds: kinds,
        loadTarget: (parsed: { id: string }, tx, lock) => outlineLoader(ctx)(tx, parsed.id, lock),
        resolveTarget: (_parsed, row) => outlineTarget(row as Outline),
        // Not a content edit: the review compares the `updatedAt` it read itself (409 `outline_changed`).
        lock: 'none',
      },
      rawInput,
      ctx,
      em,
      { sessionScope },
    )
  } catch (error) {
    const status = (error as { status?: unknown }).status
    const code = (error as { body?: { code?: unknown } }).body?.code
    if (code === 'scope_denied' || status === 404) return trainingErrors.throw('outline_not_in_scope')
    throw error
  }
}

function scopeOf(row: Outline) {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

const submitCommand: CommandHandler<Record<string, unknown>, ReviewCommandResult> = {
  id: 'training.outlines.submit',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'training.outlines.submit', async (em) => {
      const authorized = await authorizedOutline(ctx, em, outlineSubmitSchema, rawInput, OUTLINE_KINDS, sessionScope)
      const row = authorized.entity as Outline
      const before = reviewSnapshot(row)
      const move = submitMove({
        occurrenceId: row.occurrenceId,
        activityId: row.activityId,
        reviewStatus: readReviewStatus(row.reviewStatus),
      })
      if (move.kind === 'refuse') return trainingErrors.throw(move.code)
      if (move.kind === 'unchanged') return { entity: row, actingRole: authorized.actingRole, before, changed: false }
      row.reviewStatus = move.status
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before, changed: true }
    })
    if (result.changed) {
      const row = result.entity
      await emitTrainingEvent(
        'training.outline.submitted',
        { outlineId: row.id, authorPersonId: row.authorPersonId, sectionId: row.sectionId ?? null, ...scopeOf(row) },
        { persistent: true, ...scopeOf(row) },
      )
    }
    return result
  },
  buildLog: ({ result }) =>
    result.changed
      ? trainingLog({
          result,
          labelKey: 'training.audit.outlines.submit',
          fallback: 'Submit a training outline for review',
          after: reviewSnapshot(result.entity),
        })
      : null,
}

const reviewCommand: CommandHandler<Record<string, unknown>, ReviewCommandResult> = {
  id: 'training.outlines.review',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    const result = await inWriteTransaction(ctx, 'training.outlines.review', async (em) => {
      const authorized = await authorizedOutline(ctx, em, outlineReviewSchema, rawInput, REVIEW_KINDS, sessionScope)
      const row = authorized.entity as Outline
      const parsed = authorized.parsed as ReturnType<typeof outlineReviewSchema.parse>
      const before = reviewSnapshot(row)
      const move = reviewMove(
        {
          occurrenceId: row.occurrenceId,
          activityId: row.activityId,
          reviewStatus: readReviewStatus(row.reviewStatus),
          updatedAt: row.updatedAt,
        },
        parsed,
      )
      if (move.kind === 'refuse') return trainingErrors.throw(move.code)
      const now = new Date()
      row.reviewStatus = move.status
      row.reviewNote = move.note
      row.reviewedByPersonId = selfPersonId(authorized.scope)
      row.reviewedAt = now
      row.updatedAt = now
      return { entity: row, actingRole: authorized.actingRole, before, changed: true, decision: parsed.decision }
    })
    const row = result.entity
    await emitTrainingEvent(
      'training.outline.reviewed',
      {
        outlineId: row.id,
        decision: result.decision,
        authorPersonId: row.authorPersonId,
        reviewedByPersonId: row.reviewedByPersonId ?? null,
        reviewedAt: (row.reviewedAt as Date).toISOString(),
        ...scopeOf(row),
      },
      { persistent: true, ...scopeOf(row) },
    )
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await trainingLog({
      result,
      labelKey: 'training.audit.outlines.review',
      fallback: 'Review a training outline',
      after: reviewSnapshot(result.entity),
      context: { decision: result.decision ?? null },
    })),
    // The input carries the reviewer's free-text note: the command bus keeps no raw input of it.
    replayable: false,
  }),
}

registerCommand(submitCommand)
registerCommand(reviewCommand)
