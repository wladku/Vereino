// The season plan's commands (season plan and inspection pack spec phase 2: *Season plan week*, design choices 1, 5
// and 7, AF-1, AF-2; #2027):
// - `training.plan.weeks.create` — one week of a team group's plan (any day names the week; the row keeps its Monday):
//   409 `plan_week_exists` when the group already has a live row for that week.
// - `training.plan.weeks.update` — its theme, goal, note and outline link, with the week's lock token.
// - `training.plan.weeks.delete` — soft delete, with the lock token.
// The writer is who the club setting `trainingPlanAuthor` names: the group's coaches (`coach`, the default) or the
// coordinators of its section (`coordinator`); the club administrator under either. A caller who reaches the group but
// is not that writer gets 403 `plan_forbidden_by_setting`; a group they do not reach, a group that is not a team, an
// unknown one or one of another club 404 `group_not_in_scope`. A linked outline must be an outline of the group (its
// own outline, its series outline or a session copy), else 422 `outline_not_in_group`. All three are undoable. A week's
// texts are coaching content (the field help says "no names of children") and its author a scalar id, so the stored
// input holds no personal data.
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole, Scope } from '@vereino/core'
import {
  authorizeScoped,
  foundationErrors,
  prefetchSessionScope,
  trustedScopeOf,
  type TargetLock,
} from '@/modules/foundation'
import { trainingErrors } from '../api/errors'
import { Outline, PlanWeek } from '../data/entities'
import { weekStartOf } from '../lib/coverage'
import { reachesGroup } from '../lib/inspection'
import {
  planTarget,
  planWeekCreateSchema,
  planWeekDeleteSchema,
  planWeekUpdateSchema,
  planWriterKinds,
  type PlanAuthor,
} from '../lib/plan'
import { clubPlanAuthor, findGroups, type TrainingScope } from '../services/directory'
import { inWriteTransaction, selfPersonId, throwFieldError } from './shared'

export const PLAN_WEEK_RESOURCE_KIND = 'training.plan_week'

export type PlanWeekSnapshot = {
  id: string
  groupId: string
  weekStart: string
  theme: string
  goal: string
  note: string
  outlineId: string | null
}

export function planWeekSnapshot(row: PlanWeek): PlanWeekSnapshot {
  return {
    id: row.id,
    groupId: row.groupId,
    weekStart: row.weekStart,
    theme: row.theme,
    goal: row.goal,
    note: row.note,
    outlineId: row.outlineId ?? null,
  }
}

function restorePlanWeek(row: PlanWeek, before: PlanWeekSnapshot): void {
  row.theme = before.theme
  row.goal = before.goal
  row.note = before.note
  row.outlineId = before.outlineId
}

export type PlanWeekCommandResult = {
  entity: PlanWeek
  actingRole: ActingRole
  before: PlanWeekSnapshot | null
}

async function planWeekLog(args: {
  result: PlanWeekCommandResult
  labelKey: string
  fallback: string
  after: PlanWeekSnapshot | null
}) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(args.labelKey, args.fallback),
    resourceKind: PLAN_WEEK_RESOURCE_KIND,
    resourceId: args.result.entity.id,
    tenantId: args.result.entity.tenantId,
    organizationId: args.result.entity.organizationId,
    snapshotBefore: args.result.before,
    snapshotAfter: args.after,
    context: { actingRole: args.result.actingRole },
  }
}

type Group = { id: string; sectionId: string }

/**
 * The group of a plan: a live team group of the club the caller reaches (404 `group_not_in_scope` otherwise). A replay
 * (undo) skips the reach check: `authorizeScoped` checks the current grants against the writer kinds.
 */
async function planGroup(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  club: TrainingScope,
  groupId: string,
  grants: Scope | null,
): Promise<Group> {
  const group = (await findGroups(ctx.container, club, [groupId], em)).get(groupId)
  if (!group || group.kind !== 'team' || (grants && !reachesGroup(grants, group, club))) {
    return trainingErrors.throw('group_not_in_scope')
  }
  return { id: group.id, sectionId: group.sectionId }
}

/** The scope check of a plan write: the writer kinds of the setting, 403 `plan_forbidden_by_setting` otherwise. */
async function authorizePlan(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  args: {
    input: typeof planWeekCreateSchema | typeof planWeekUpdateSchema | typeof planWeekDeleteSchema
    rawInput: unknown
    author: PlanAuthor
    group: Group
    sessionScope?: Awaited<ReturnType<typeof prefetchSessionScope>>
    load?: { id: string; includeDeleted?: boolean }
    replay?: boolean
  },
) {
  try {
    return await authorizeScoped(
      {
        input: args.input,
        resourceKind: PLAN_WEEK_RESOURCE_KIND,
        allowedKinds: planWriterKinds(args.author),
        ...(args.load
          ? {
              loadTarget: (_parsed: unknown, tx: EntityManager, lock: TargetLock) => {
                const tenantId = trustedScopeOf(ctx)?.tenantId
                if (!tenantId || !args.load) return Promise.resolve(null)
                return tx.findOne(
                  PlanWeek,
                  { id: args.load.id, tenantId, ...(args.load.includeDeleted ? {} : { deletedAt: null }) },
                  lock,
                )
              },
            }
          : { lock: 'none' as const }),
        resolveTarget: (_parsed, _entity, scope) => planTarget(args.group, scope),
      },
      args.rawInput,
      ctx,
      em,
      args.replay ? { mode: 'replay' } : args.sessionScope ? { sessionScope: args.sessionScope } : {},
    )
  } catch (error) {
    const code = (error as { body?: { code?: unknown } }).body?.code
    if (code === 'scope_denied') return trainingErrors.throw('plan_forbidden_by_setting')
    throw error
  }
}

/** 422 `outline_not_in_group` unless the outline is a live outline of the group (design choice 7). */
async function assertOutlineInGroup(
  em: EntityManager,
  club: TrainingScope,
  outlineId: string | null | undefined,
  groupId: string,
): Promise<void> {
  if (!outlineId) return
  const outline = await em.findOne(Outline, { ...club, id: outlineId, deletedAt: null }, { fields: ['id', 'groupId'] })
  if (!outline || outline.groupId !== groupId) await throwFieldError('outline_not_in_group', 'outlineId')
}

/** 409 `plan_week_exists` when the group already holds a live row for the week (one row per week). */
async function assertWeekFree(em: EntityManager, club: TrainingScope, groupId: string, weekStart: string, id?: string) {
  const existing = await em.count(PlanWeek, {
    ...club,
    groupId,
    weekStart,
    deletedAt: null,
    ...(id ? { id: { $ne: id } } : {}),
  })
  if (existing > 0) await throwFieldError('plan_week_exists', 'weekStart')
}

/** Flushes, turning a lost race on the one-row-per-week index into 409 `plan_week_exists`. */
async function flushWeek(em: EntityManager): Promise<void> {
  try {
    await em.flush()
  } catch (error) {
    if (error instanceof UniqueConstraintViolationException) await throwFieldError('plan_week_exists', 'weekStart')
    throw error
  }
}

/** The caller's club; a context without one is refused like any other scope failure. */
async function clubOf(ctx: CommandRuntimeContext): Promise<TrainingScope> {
  const club = trustedScopeOf(ctx)
  return club ?? foundationErrors.throw('scope_denied')
}

/** A live (or, for an undo, any) week of the trusted tenant, read without a lock to find its group. */
async function peekWeek(ctx: CommandRuntimeContext, em: EntityManager, id: unknown, includeDeleted = false) {
  const club = trustedScopeOf(ctx)
  if (!club || typeof id !== 'string' || !planWeekDeleteSchema.shape.id.safeParse(id).success) return null
  return em.findOne(PlanWeek, { id, ...club, ...(includeDeleted ? {} : { deletedAt: null }) })
}

const notFound = () => trainingErrors.throw('group_not_in_scope')

// ---------------------------------------------------------------------------------------------------------------------

const createPlanWeekCommand: CommandHandler<Record<string, unknown>, PlanWeekCommandResult> = {
  id: 'training.plan.weeks.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    const parsedInput = planWeekCreateSchema.parse(rawInput)
    return inWriteTransaction(ctx, 'training.plan.weeks.create', async (em) => {
      const club = await clubOf(ctx)
      const group = await planGroup(ctx, em, club, parsedInput.groupId, sessionScope?.scope ?? [])
      const author = await clubPlanAuthor(ctx.container, club, em)
      const authorized = await authorizePlan(ctx, em, {
        input: planWeekCreateSchema,
        rawInput,
        author,
        group,
        sessionScope,
      })
      // The input as parsed before the transaction (the same schema `authorizeScoped` checked).
      const parsed = parsedInput
      const creator = selfPersonId(authorized.scope)
      if (!creator) return foundationErrors.throw('scope_unlinked')
      const weekStart = weekStartOf(parsed.weekStart)
      await assertWeekFree(em, club, group.id, weekStart)
      await assertOutlineInGroup(em, club, parsed.outlineId, group.id)
      const now = new Date()
      const row = em.create(PlanWeek, {
        id: randomUUID(),
        ...club,
        createdAt: now,
        updatedAt: now,
        groupId: group.id,
        weekStart,
        theme: parsed.theme,
        goal: parsed.goal,
        note: parsed.note,
        outlineId: parsed.outlineId,
        createdByPersonId: creator,
      })
      em.persist(row)
      await flushWeek(em)
      return { entity: row, actingRole: authorized.actingRole, before: null }
    })
  },
  buildLog: ({ result }) =>
    planWeekLog({
      result,
      labelKey: 'training.audit.plan.create',
      fallback: 'Add a season plan week',
      after: planWeekSnapshot(result.entity),
    }),
  async undo({ ctx, logEntry }) {
    const em = ctx.transactionalEm as EntityManager
    const row = await replayWeek(ctx, em, logEntry.resourceId, false)
    const now = new Date()
    row.deletedAt = now
    row.updatedAt = now
    await em.flush()
  },
}

/** The week of an undo, checked against the caller's current grants and the current setting. */
async function replayWeek(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  id: string | null | undefined,
  includeDeleted: boolean,
): Promise<PlanWeek> {
  const peek = await peekWeek(ctx, em, id, includeDeleted)
  if (!peek) return notFound()
  const club = await clubOf(ctx)
  const group = await planGroup(ctx, em, club, peek.groupId, null)
  const { entity } = await authorizePlan(ctx, em, {
    input: planWeekDeleteSchema,
    rawInput: { id: peek.id },
    author: await clubPlanAuthor(ctx.container, club, em),
    group,
    load: { id: peek.id, includeDeleted },
    replay: true,
  })
  return entity as PlanWeek
}

/** The week of a change: its group (404 out of reach), then the writer check, the row lock and the lock token. */
async function authorizedWeek(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  rawInput: unknown,
  input: typeof planWeekUpdateSchema | typeof planWeekDeleteSchema,
  sessionScope: Awaited<ReturnType<typeof prefetchSessionScope>>,
) {
  const parsedInput = input.parse(rawInput)
  const peek = await peekWeek(ctx, em, parsedInput.id)
  if (!peek) return notFound()
  const club = await clubOf(ctx)
  const group = await planGroup(ctx, em, club, peek.groupId, sessionScope?.scope ?? [])
  const authorized = await authorizePlan(ctx, em, {
    input,
    rawInput,
    author: await clubPlanAuthor(ctx.container, club, em),
    group,
    sessionScope,
    load: { id: peek.id },
  })
  return { ...authorized, row: authorized.entity as PlanWeek, club, group }
}

const updatePlanWeekCommand: CommandHandler<Record<string, unknown>, PlanWeekCommandResult> = {
  id: 'training.plan.weeks.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    return inWriteTransaction(ctx, 'training.plan.weeks.update', async (em) => {
      const authorized = await authorizedWeek(ctx, em, rawInput, planWeekUpdateSchema, sessionScope)
      const { row, club, group } = authorized
      const patch = authorized.parsed as ReturnType<typeof planWeekUpdateSchema.parse>
      const before = planWeekSnapshot(row)
      if (patch.outlineId !== undefined) await assertOutlineInGroup(em, club, patch.outlineId, group.id)
      if (patch.theme !== undefined) row.theme = patch.theme
      if (patch.goal !== undefined) row.goal = patch.goal
      if (patch.note !== undefined) row.note = patch.note
      if (patch.outlineId !== undefined) row.outlineId = patch.outlineId
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    planWeekLog({
      result,
      labelKey: 'training.audit.plan.update',
      fallback: 'Change a season plan week',
      after: planWeekSnapshot(result.entity),
    }),
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as PlanWeekSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing plan week snapshot for undo')
    const em = ctx.transactionalEm as EntityManager
    const row = await replayWeek(ctx, em, before.id, false)
    restorePlanWeek(row, before)
    row.updatedAt = new Date()
    await em.flush()
  },
}

const deletePlanWeekCommand: CommandHandler<Record<string, unknown>, PlanWeekCommandResult> = {
  id: 'training.plan.weeks.delete',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    return inWriteTransaction(ctx, 'training.plan.weeks.delete', async (em) => {
      const authorized = await authorizedWeek(ctx, em, rawInput, planWeekDeleteSchema, sessionScope)
      const { row } = authorized
      const before = planWeekSnapshot(row)
      const now = new Date()
      row.deletedAt = now
      row.updatedAt = now
      return { entity: row, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    planWeekLog({
      result,
      labelKey: 'training.audit.plan.delete',
      fallback: 'Remove a season plan week',
      after: null,
    }),
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as PlanWeekSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing plan week snapshot for undo')
    const em = ctx.transactionalEm as EntityManager
    const row = await replayWeek(ctx, em, before.id, true)
    restorePlanWeek(row, before)
    row.deletedAt = null
    row.updatedAt = new Date()
    await flushWeek(em)
  },
}

registerCommand(createPlanWeekCommand)
registerCommand(updatePlanWeekCommand)
registerCommand(deletePlanWeekCommand)
