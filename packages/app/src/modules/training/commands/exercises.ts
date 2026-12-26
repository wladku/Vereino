// The exercise library's commands (exercise library spec phase 1, *API, Command, and Error Contracts*, DD-EX01,
// DD-EX03, DD-EX07, DD-EX10, BR-EX1; REQ-EX01, REQ-EX02; D-069; #1690):
// - `training.exercises.create|update|delete` — an own or club exercise of the club (typed, or saved from an exercise
//   of an outline the caller may read: its image is copied as a file of the new exercise, its section and discipline
//   and its credit are kept). An own exercise is changed by its author and the club administrator; a club exercise also
//   by a coordinator of its section. A tag outside the discipline's lists answers 422 `exercise_tag_unknown`.
// - `training.exercises.images.set|remove` — the exercise's one image (JPEG, PNG or WebP up to 5 MB), a file owned by
//   the exercise alone, so a replaced or removed one is released after the commit.
// - `training.outlines.load_exercise` — a copy of an exercise the caller may read (an own or club exercise, or since
//   phase 2 an exercise of a listed outline of the library, #1723: 409 `exercise_changed` once that outline was
//   re-published with the exercise changed) appended to a part of an outline the caller may edit, with its origin
//   (DD-EX03); 409 `part_full` at 12 exercises, `outline_locked` 72 hours after the session, the platform conflict on
//   a stale outline version; since phase 3 (#1690) also a shared or starter exercise of the library (404
//   `exercise_not_found` once withdrawn or hidden). The image's bytes are copied as a file of the outline after the commit; an outline
//   holding 12 images gets the exercise without it (`imageSkipped`). Undo restores the outline as it
//   was (the copied file is left to the outline's usual clean-up, as an outline edit's undo does).
// Exercise text is coaching content and the author a scalar id, so the stored input holds no personal data.
import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { hasKind, type ActingRole } from '@vereino/core'
import { authorizeScoped, foundationErrors, prefetchSessionScope, trustedScopeOf } from '@/modules/foundation'
import { trainingErrors } from '../api/errors'
import { Exercise, Outline } from '../data/entities'
import {
  EXERCISE_IMAGE_OWNER_ENTITY,
  EXERCISE_KINDS,
  EXERCISE_RESOURCE_KIND,
  appendExercise,
  canReadExercise,
  checkTags,
  exerciseCreateSchema,
  exerciseDeleteSchema,
  exerciseDiscipline,
  exerciseImageSchema,
  exerciseScopeTarget,
  exerciseUpdateSchema,
  isLoadedCopy,
  loadExerciseSchema,
  type ExerciseContent,
  loadOrigin,
  savedOrigin,
  type ExerciseActor,
} from '../lib/exercises'
import { OUTLINE_IMAGE_OWNER_ENTITY, OUTLINE_IMAGE_PARTITION, imageFits } from '../lib/images'
import { readCredit } from '../lib/library'
import { outlineOrigin } from '../lib/library-exercises'
import { sharedExerciseClub, sharedOrigin } from '../lib/library-shared-exercises'
import { readParts, type ExerciseOrigin, type OutlineImageRef, type OutlinePart } from '../lib/outline'
import { clubName, findOccurrence, sectionDiscipline, type TrainingScope } from '../services/directory'
import { readOutlineImage } from '../services/images'
import { TRAINING_LIBRARY, type TrainingLibrary } from '../services/library'
import { readOutline } from '../services/outline-view'
import { attachmentServiceOf, type CheckedImage } from './images'
import {
  resetReview,
  OUTLINE_KINDS,
  OUTLINE_RESOURCE_KIND,
  assertNotLocked,
  inWriteTransaction,
  outlineLoader,
  outlineSnapshot,
  outlineTarget,
  restoreOutline,
  selfPersonId,
  throwFieldError,
  type OutlineSnapshot,
} from './shared'

const libraryOf = (ctx: Pick<CommandRuntimeContext, 'container'>): TrainingLibrary =>
  ctx.container.resolve<TrainingLibrary>(TRAINING_LIBRARY)

const scopeOf = (row: { tenantId: string; organizationId: string }): TrainingScope => ({
  tenantId: row.tenantId,
  organizationId: row.organizationId,
})

export type ExerciseSnapshot = {
  id: string
  tenantId: string
  organizationId: string
  authorPersonId: string
  visibility: string
  sectionId: string | null
  discipline: string
  language: string
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  image: { attachmentId: string } | null
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
  origin: ExerciseOrigin | null
}

export function exerciseSnapshot(row: Exercise): ExerciseSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    authorPersonId: row.authorPersonId,
    visibility: row.visibility,
    sectionId: row.sectionId ?? null,
    discipline: row.discipline,
    language: row.language,
    name: row.name,
    minutes: row.minutes,
    organisation: row.organisation,
    coachingPoints: row.coachingPoints,
    image: row.image ?? null,
    parts: [...row.parts],
    ageCategories: [...row.ageCategories],
    topics: [...row.topics],
    equipment: [...row.equipment],
    playersMin: row.playersMin ?? null,
    playersMax: row.playersMax ?? null,
    origin: row.origin ?? null,
  }
}

function restoreExercise(row: Exercise, before: ExerciseSnapshot): void {
  row.visibility = before.visibility
  row.sectionId = before.sectionId
  row.discipline = before.discipline
  row.name = before.name
  row.minutes = before.minutes
  row.organisation = before.organisation
  row.coachingPoints = before.coachingPoints
  row.parts = before.parts
  row.ageCategories = before.ageCategories
  row.topics = before.topics
  row.equipment = before.equipment
  row.playersMin = before.playersMin
  row.playersMax = before.playersMax
}

export type ExerciseCommandResult = {
  entity: Exercise
  actingRole: ActingRole
  before: ExerciseSnapshot | null
}

async function exerciseLog(args: {
  result: ExerciseCommandResult
  labelKey: string
  fallback: string
  after: ExerciseSnapshot | null
}) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(args.labelKey, args.fallback),
    resourceKind: EXERCISE_RESOURCE_KIND,
    resourceId: args.result.entity.id,
    tenantId: args.result.entity.tenantId,
    organizationId: args.result.entity.organizationId,
    snapshotBefore: args.result.before,
    snapshotAfter: args.after,
    context: { actingRole: args.result.actingRole },
  }
}

/** 422 `exercise_tag_unknown` on the field whose tag is outside the discipline's lists. */
async function checkedTags(discipline: string, tags: Parameters<typeof checkTags>[1]) {
  const checked = checkTags(discipline, tags)
  if (!checked.ok) return throwFieldError('exercise_tag_unknown', checked.field)
  return checked.tags
}

/** A live exercise of the trusted tenant by id (or, for an undo, a deleted one). */
function exerciseLoader(ctx: CommandRuntimeContext, includeDeleted = false) {
  return (em: EntityManager, id: string, lock: Parameters<ReturnType<typeof outlineLoader>>[2]) => {
    const tenantId = ctx.auth?.tenantId
    if (!tenantId) return Promise.resolve(null)
    return em.findOne(Exercise, { id, tenantId, ...(includeDeleted ? {} : { deletedAt: null }) }, lock)
  }
}

/**
 * The scope check of a change of an existing exercise. An exercise the caller may not even read answers 404 (an own
 * exercise of another coach is not theirs to know of), one they read but may not change 403 `exercise_not_editable`.
 */
export async function authorizeExercise<TSchema extends z.ZodType>(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  input: TSchema,
  rawInput: unknown,
  options: { replay?: boolean; lock?: 'none'; actor?: ExerciseActor } = {},
) {
  const actor = options.actor
  const id = (rawInput as { id?: unknown } | null)?.id
  if (actor && typeof id === 'string' && !options.replay) {
    const tenantId = ctx.auth?.tenantId
    const peek = tenantId ? await em.findOne(Exercise, { id, tenantId, deletedAt: null }) : null
    if (peek && !canReadExercise(peek, actor)) return trainingErrors.throw('exercise_not_found')
  }
  try {
    return await authorizeScoped<TSchema, Exercise>(
      {
        input,
        resourceKind: EXERCISE_RESOURCE_KIND,
        allowedKinds: EXERCISE_KINDS,
        loadTarget: (parsed, tx, lock) => exerciseLoader(ctx, options.replay)(tx, (parsed as { id: string }).id, lock),
        resolveTarget: (_parsed, row) => exerciseScopeTarget(row as Exercise),
        ...(options.lock ? { lock: options.lock } : {}),
      },
      rawInput,
      ctx,
      em,
      options.replay ? { mode: 'replay' } : {},
    )
  } catch (error) {
    const code = (error as { body?: { code?: unknown } }).body?.code
    if (code === 'scope_denied') return trainingErrors.throw('exercise_not_editable')
    throw error
  }
}

/**
 * The caller as the library sees them: their person and whether they administer the club. Resolved before the write
 * transaction (#549); no session scope (a replay, a job) reads as nobody.
 */
export async function actorOf(ctx: CommandRuntimeContext): Promise<ExerciseActor> {
  const prefetched = await prefetchSessionScope(ctx)
  const scope = prefetched?.scope ?? []
  return { personId: selfPersonId(scope), clubAdmin: hasKind(scope, 'club_admin') }
}

/** Copies the bytes of an image into a new file owned by `owner`, setting it on the row in `persistLink`. */
async function copyImage(
  ctx: CommandRuntimeContext,
  club: TrainingScope,
  file: CheckedImage,
  owner: { entityId: string; recordId: string },
  persistLink: (tx: EntityManager, attachmentId: string) => Promise<void>,
): Promise<void> {
  await attachmentServiceOf(ctx).createScoped({
    ...club,
    entityId: owner.entityId,
    recordId: owner.recordId,
    partitionCode: OUTLINE_IMAGE_PARTITION,
    fileName: file.fileName,
    declaredMimeType: file.mimeType,
    buffer: file.buffer,
    persistLink,
  })
}

/** The owner of an exercise's image file (lesson `attachment-owner-assignment-and-release`). */
export function exerciseImageOwner(exerciseId: string) {
  return {
    expectedOwner: { entityId: EXERCISE_IMAGE_OWNER_ENTITY, recordId: exerciseId },
    expectedAssignment: { type: EXERCISE_IMAGE_OWNER_ENTITY, id: exerciseId },
    expectedPartitionCode: OUTLINE_IMAGE_PARTITION,
  }
}

/** The bytes of an exercise's image, read as its owner's file; null when it is not available. */
export async function readExerciseImage(
  ctx: Pick<CommandRuntimeContext, 'container'>,
  club: TrainingScope,
  exerciseId: string,
  attachmentId: string,
): Promise<CheckedImage | null> {
  if (!ctx.container.hasRegistration('attachmentService')) return null
  try {
    const file = await attachmentServiceOf(ctx as CommandRuntimeContext).readScoped({
      attachmentId,
      auth: { sub: 'training:exercise-image', tenantId: club.tenantId, orgId: club.organizationId, roles: [] },
      ...exerciseImageOwner(exerciseId),
      requirePrivatePartition: true,
    })
    return { buffer: file.buffer, mimeType: file.mimeType, fileName: file.fileName }
  } catch {
    return null
  }
}

/** Releases an exercise's image file (the exercise is its only owner); a failure keeps the file. */
async function releaseExerciseImage(ctx: CommandRuntimeContext, club: TrainingScope, exerciseId: string, id: string) {
  const service = ctx.container.hasRegistration('attachmentService') ? attachmentServiceOf(ctx) : null
  if (!service?.releaseScoped) return
  try {
    await service.releaseScoped({ attachmentId: id, ...club, ...exerciseImageOwner(exerciseId) })
  } catch {
    // The file stays; an orphaned file is not an error of the edit.
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Create, update, delete

const createExerciseCommand: CommandHandler<Record<string, unknown>, ExerciseCommandResult> = {
  id: 'training.exercises.create',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const sessionScope = await prefetchSessionScope(ctx)
    const self = sessionScope ? selfPersonId(sessionScope.scope) : null
    const box: { image?: { outline: OutlineImageRef } } = {}
    const result = await inWriteTransaction(ctx, 'training.exercises.create', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: exerciseCreateSchema,
          resourceKind: EXERCISE_RESOURCE_KIND,
          allowedKinds: OUTLINE_KINDS,
          // A new exercise is the caller's own: any grant of theirs matches their own person.
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope, personId: self }),
          lock: 'none',
        },
        rawInput,
        ctx,
        em,
        { sessionScope },
      )
      const { parsed, tenantId, organizationId } = authorized
      const club = { tenantId, organizationId }
      const author = selfPersonId(authorized.scope)
      if (!author) return foundationErrors.throw('scope_unlinked')
      let sectionId: string | null = null
      let language = parsed.language ?? 'pl'
      let origin: ExerciseOrigin | null = null
      if (parsed.fromOutline) {
        const found = await readOutline(ctx.container, club, authorized.scope, parsed.fromOutline.outlineId).catch(
          () => null,
        )
        const exercise = found?.view.parts[parsed.fromOutline.part][parsed.fromOutline.index]
        if (!found || !exercise) return throwFieldError('outline_exercise_not_found', 'fromOutline')
        sectionId = found.row.sectionId ?? null
        language = found.row.language
        origin = savedOrigin(exercise)
        if (exercise.image) box.image = { outline: exercise.image }
      }
      const discipline = exerciseDiscipline(
        await sectionDiscipline(ctx.container, club, sectionId, em),
        parsed.discipline,
      )
      const tags = await checkedTags(discipline, parsed)
      const now = new Date()
      const row = em.create(Exercise, {
        id: randomUUID(),
        ...club,
        createdAt: now,
        updatedAt: now,
        authorPersonId: author,
        visibility: parsed.visibility,
        sectionId,
        discipline,
        language,
        name: parsed.name,
        minutes: parsed.minutes,
        organisation: parsed.organisation,
        coachingPoints: parsed.coachingPoints,
        image: null,
        ...tags,
        origin,
      })
      em.persist(row)
      await em.flush()
      return { entity: row, actingRole: authorized.actingRole, before: null }
    })
    if (box.image) {
      const club = scopeOf(result.entity)
      const auth = { sub: 'training:exercise-save', tenantId: club.tenantId, orgId: club.organizationId, roles: [] }
      const file = await readOutlineImage(ctx.container, auth, box.image.outline)
      if (file) {
        await copyImage(
          ctx,
          club,
          file,
          { entityId: EXERCISE_IMAGE_OWNER_ENTITY, recordId: result.entity.id },
          async (tx, attachmentId) => {
            const row = await tx.findOne(Exercise, { id: result.entity.id, ...club, deletedAt: null })
            if (!row) return
            row.image = { attachmentId }
            await tx.flush()
            result.entity = row
          },
        )
      }
    }
    return result
  },
  buildLog: ({ result }) =>
    exerciseLog({
      result,
      labelKey: 'training.audit.exercises.create',
      fallback: 'Save a training exercise',
      after: exerciseSnapshot(result.entity),
    }),
  async undo({ ctx, logEntry }) {
    const em = ctx.transactionalEm as EntityManager
    const { entity } = await authorizeExercise(
      ctx,
      em,
      exerciseDeleteSchema,
      { id: logEntry.resourceId },
      {
        replay: true,
      },
    )
    const row = entity as Exercise
    const now = new Date()
    row.deletedAt = now
    row.updatedAt = now
    await em.flush()
  },
}

const updateExerciseCommand: CommandHandler<Record<string, unknown>, ExerciseCommandResult> = {
  id: 'training.exercises.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const actor = await actorOf(ctx)
    return inWriteTransaction(ctx, 'training.exercises.update', async (em) => {
      const authorized = await authorizeExercise(ctx, em, exerciseUpdateSchema, rawInput, { actor })
      const row = authorized.entity as Exercise
      const before = exerciseSnapshot(row)
      const patch = authorized.parsed
      // Only the author makes a club exercise their own again; the administrator may make any exercise a club one.
      if (patch.visibility === 'own' && row.visibility !== 'own' && authorized.actingRole !== 'self') {
        return trainingErrors.throw('exercise_not_editable')
      }
      const discipline = patch.discipline ?? row.discipline
      const tags = await checkedTags(discipline, {
        parts: patch.parts ?? row.parts,
        ageCategories: patch.ageCategories ?? row.ageCategories,
        topics: patch.topics ?? row.topics,
        equipment: patch.equipment ?? row.equipment,
        playersMin: patch.playersMin !== undefined ? patch.playersMin : (row.playersMin ?? null),
        playersMax: patch.playersMax !== undefined ? patch.playersMax : (row.playersMax ?? null),
      })
      if (patch.name !== undefined) row.name = patch.name
      if (patch.minutes !== undefined) row.minutes = patch.minutes
      if (patch.organisation !== undefined) row.organisation = patch.organisation
      if (patch.coachingPoints !== undefined) row.coachingPoints = patch.coachingPoints
      if (patch.visibility !== undefined) row.visibility = patch.visibility
      row.discipline = discipline
      Object.assign(row, tags)
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    exerciseLog({
      result,
      labelKey: 'training.audit.exercises.update',
      fallback: 'Change a training exercise',
      after: exerciseSnapshot(result.entity),
    }),
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as ExerciseSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing exercise snapshot for undo')
    const em = ctx.transactionalEm as EntityManager
    const { entity } = await authorizeExercise(ctx, em, exerciseDeleteSchema, { id: before.id }, { replay: true })
    const row = entity as Exercise
    restoreExercise(row, before)
    row.updatedAt = new Date()
    await em.flush()
  },
}

const deleteExerciseCommand: CommandHandler<Record<string, unknown>, ExerciseCommandResult> = {
  id: 'training.exercises.delete',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const actor = await actorOf(ctx)
    return inWriteTransaction(ctx, 'training.exercises.delete', async (em) => {
      const authorized = await authorizeExercise(ctx, em, exerciseDeleteSchema, rawInput, { actor })
      const row = authorized.entity as Exercise
      const before = exerciseSnapshot(row)
      const now = new Date()
      row.deletedAt = now
      row.updatedAt = now
      return { entity: row, actingRole: authorized.actingRole, before }
    })
  },
  buildLog: ({ result }) =>
    exerciseLog({
      result,
      labelKey: 'training.audit.exercises.delete',
      fallback: 'Delete a training exercise',
      after: null,
    }),
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as ExerciseSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing exercise snapshot for undo')
    const em = ctx.transactionalEm as EntityManager
    const { entity } = await authorizeExercise(ctx, em, exerciseDeleteSchema, { id: before.id }, { replay: true })
    const row = entity as Exercise
    restoreExercise(row, before)
    row.deletedAt = null
    row.updatedAt = new Date()
    await em.flush()
  },
}

// ---------------------------------------------------------------------------------------------------------------------
// Image

/** Where the route hands the checked upload to the command (never part of the stored command input). */
const EXERCISE_UPLOAD_CONTEXT = Symbol.for('vereino.training.exercise-upload')

export function withExerciseImage(ctx: CommandRuntimeContext, image: CheckedImage): CommandRuntimeContext {
  return Object.assign(ctx, { [EXERCISE_UPLOAD_CONTEXT]: image })
}

function uploadOf(ctx: CommandRuntimeContext): CheckedImage {
  const image = (ctx as CommandRuntimeContext & { [EXERCISE_UPLOAD_CONTEXT]?: CheckedImage })[EXERCISE_UPLOAD_CONTEXT]
  if (!image || !Buffer.isBuffer(image.buffer)) throw new CrudHttpError(400, { error: 'File is required' })
  return image
}

const setImageCommand: CommandHandler<Record<string, unknown>, ExerciseCommandResult> = {
  id: 'training.exercises.images.set',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const image = uploadOf(ctx)
    const actor = await actorOf(ctx)
    // An early refusal (403, 404, 409) before the bytes are stored; the scope check repeats under the lock below.
    await inWriteTransaction(ctx, 'training.exercises.images.set.check', async (em) => {
      await authorizeExercise(ctx, em, exerciseDeleteSchema, rawInput, { actor })
      return true
    })
    const { id } = exerciseImageSchema.parse(rawInput)
    const club = trustedScopeOf(ctx)
    if (!club) throw new Error('[internal] exercise image upload without a trusted scope')
    const box: { result?: ExerciseCommandResult; replaced?: string | null } = {}
    await copyImage(
      ctx,
      club,
      image,
      { entityId: EXERCISE_IMAGE_OWNER_ENTITY, recordId: id },
      async (tx, attachmentId) => {
        // The lock token was compared by the check above; the upload changes the version, so it is not compared twice.
        const authorized = await authorizeExercise(ctx, tx, exerciseDeleteSchema, rawInput, { lock: 'none' })
        const row = authorized.entity as Exercise
        const before = exerciseSnapshot(row)
        box.replaced = row.image?.attachmentId ?? null
        row.image = { attachmentId }
        row.updatedAt = new Date()
        await tx.flush()
        box.result = { entity: row, actingRole: authorized.actingRole, before }
      },
    )
    const result = box.result
    if (!result) throw new Error('[internal] the exercise image upload produced no result')
    if (box.replaced) await releaseExerciseImage(ctx, scopeOf(result.entity), result.entity.id, box.replaced)
    return result
  },
  buildLog: ({ result }) =>
    exerciseLog({
      result,
      labelKey: 'training.audit.exercises.imageSet',
      fallback: 'Set the image of a training exercise',
      after: exerciseSnapshot(result.entity),
    }),
}

const removeImageCommand: CommandHandler<Record<string, unknown>, ExerciseCommandResult> = {
  id: 'training.exercises.images.remove',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const box: { removed: string | null } = { removed: null }
    const actor = await actorOf(ctx)
    const result = await inWriteTransaction(ctx, 'training.exercises.images.remove', async (em) => {
      const authorized = await authorizeExercise(ctx, em, exerciseDeleteSchema, rawInput, { actor })
      const row = authorized.entity as Exercise
      if (!row.image) throw new CrudHttpError(404, { error: 'Not found' })
      const before = exerciseSnapshot(row)
      box.removed = row.image.attachmentId
      row.image = null
      row.updatedAt = new Date()
      return { entity: row, actingRole: authorized.actingRole, before }
    })
    if (box.removed) await releaseExerciseImage(ctx, scopeOf(result.entity), result.entity.id, box.removed)
    return result
  },
  buildLog: ({ result }) =>
    exerciseLog({
      result,
      labelKey: 'training.audit.exercises.imageRemove',
      fallback: 'Remove the image of a training exercise',
      after: exerciseSnapshot(result.entity),
    }),
}

// ---------------------------------------------------------------------------------------------------------------------
// Load into an outline

/**
 * The exercise of a listed outline a ref names, as the club sees the library (exercise library spec DD-EX04; #1723):
 * 404 `exercise_not_found` when the outline is not listed at a level the club sees (withdrawn, hidden, removed),
 * 409 `exercise_changed` when the outline was re-published with that exercise changed or moved.
 */
async function sourceOfOutline(ctx: CommandRuntimeContext, club: TrainingScope, ref: string, em: EntityManager) {
  const found = await libraryOf(ctx).outlineExercise(
    ref,
    { kind: 'club', organizationId: club.organizationId, personId: null },
    em,
  )
  if (found.status === 'not_found') return trainingErrors.throw('exercise_not_found')
  if (found.status === 'changed') return trainingErrors.throw('exercise_changed')
  return found
}

/**
 * A listed shared or starter exercise of the library the club may see (exercise library spec phase 3; #1690): 404
 * `exercise_not_found` once it was withdrawn, hidden or removed.
 */
async function sourceOfShared(ctx: CommandRuntimeContext, club: TrainingScope, ref: string, em: EntityManager) {
  const row = await libraryOf(ctx).sharedExercise(
    ref,
    { kind: 'club', organizationId: club.organizationId, personId: null },
    em,
  )
  if (!row) return trainingErrors.throw('exercise_not_found')
  return row
}

export type LoadExerciseResult = {
  entity: Outline
  actingRole: ActingRole
  before: OutlineSnapshot
  part: OutlinePart
  index: number
  /** The outline already held 12 images: the exercise was loaded without its image (DD-EX10). */
  imageSkipped: boolean
}

const loadExerciseCommand: CommandHandler<Record<string, unknown>, LoadExerciseResult> = {
  id: 'training.outlines.load_exercise',
  isUndoable: true,
  async execute(rawInput, ctx) {
    const actor = await actorOf(ctx)
    const box: {
      image?:
        | { kind: 'exercise'; exerciseId: string; attachmentId: string; ref: string }
        | { kind: 'outline'; entryId: string; index: number; ref: string }
        | { kind: 'shared'; ref: string }
    } = {}
    const result = await inWriteTransaction(ctx, 'training.outlines.load_exercise', async (em) => {
      // The source first: another club's exercise, or a library exercise the club may not see (or whose outline was
      // withdrawn), answers 404 whatever the outline's state; a changed outline exercise 409 `exercise_changed`.
      const trusted = trustedScopeOf(ctx)
      const probe = loadExerciseSchema.safeParse(rawInput)
      if (trusted && probe.success) {
        const source = probe.data.source
        if (source.kind === 'outline') {
          await sourceOfOutline(ctx, trusted, source.ref, em)
        } else if (source.kind === 'shared' || source.kind === 'starter') {
          await sourceOfShared(ctx, trusted, source.ref, em)
        } else {
          const row = await em.findOne(Exercise, { id: source.ref, ...trusted, deletedAt: null })
          if (!row || !canReadExercise(row, actor)) return trainingErrors.throw('exercise_not_found')
        }
      }
      const authorized = await authorizeScoped(
        {
          input: loadExerciseSchema,
          resourceKind: OUTLINE_RESOURCE_KIND,
          allowedKinds: OUTLINE_KINDS,
          loadTarget: (parsed, tx, lock) => outlineLoader(ctx)(tx, parsed.id, lock),
          resolveTarget: (_parsed, row) => outlineTarget(row as Outline),
          expectedUpdatedAt: (parsed) => parsed.outlineUpdatedAt,
        },
        rawInput,
        ctx,
        em,
      )
      const row = authorized.entity as Outline
      const club = scopeOf(row)
      await assertNotLocked(row.occurrenceId ? await findOccurrence(ctx.container, club, row.occurrenceId, em) : null)
      const { part, source } = authorized.parsed
      let loadable: { content: ExerciseContent; origin: ExerciseOrigin; hasImage: boolean }
      let image: NonNullable<typeof box.image> | null = null
      if (source.kind === 'outline') {
        const found = await sourceOfOutline(ctx, club, source.ref, em)
        loadable = {
          content: found.exercise,
          origin: outlineOrigin(source.ref, found.clubName),
          hasImage: found.exercise.image !== null,
        }
        if (found.exercise.image !== null) {
          image = { kind: 'outline', entryId: found.entry.id, index: found.exercise.image, ref: source.ref }
        }
      } else if (source.kind === 'shared' || source.kind === 'starter') {
        const shared = await sourceOfShared(ctx, club, source.ref, em)
        loadable = {
          content: shared,
          origin: sharedOrigin(
            shared,
            sharedExerciseClub(readCredit(shared.credit) ?? { clubName: '', authorName: null, adaptedFrom: null }),
          ),
          hasImage: Boolean(shared.image),
        }
        if (shared.image) image = { kind: 'shared', ref: shared.id }
      } else {
        const exercise = await em.findOne(Exercise, { id: source.ref, ...club, deletedAt: null })
        if (!exercise || !canReadExercise(exercise, actor)) return trainingErrors.throw('exercise_not_found')
        loadable = {
          content: exercise,
          origin: loadOrigin(exercise, (await clubName(ctx.container, club, em)) ?? ''),
          hasImage: Boolean(exercise.image),
        }
        if (exercise.image) {
          image = {
            kind: 'exercise',
            exerciseId: exercise.id,
            attachmentId: exercise.image.attachmentId,
            ref: exercise.id,
          }
        }
      }
      const before = outlineSnapshot(row)
      const parts = readParts(row.parts)
      const loaded = appendExercise(parts, part, loadable.content, loadable.origin)
      if (!loaded.ok) return throwFieldError('part_full', 'part')
      row.parts = loaded.parts
      resetReview(row)
      row.updatedAt = new Date()
      await em.flush()
      const imageSkipped = loadable.hasImage && !imageFits(loaded.parts, false)
      if (image && !imageSkipped) box.image = image
      return { entity: row, actingRole: authorized.actingRole, before, part, index: loaded.index, imageSkipped }
    })
    if (box.image) {
      const club = scopeOf(result.entity)
      const source = box.image
      const viewer = { kind: 'club' as const, organizationId: club.organizationId, personId: actor.personId }
      const file =
        source.kind === 'outline'
          ? await libraryOf(ctx).readImage(source.entryId, source.index, viewer)
          : source.kind === 'shared'
            ? await libraryOf(ctx).readExerciseImage(source.ref, viewer)
            : await readExerciseImage(ctx, club, source.exerciseId, source.attachmentId)
      if (file) {
        const outlineId = result.entity.id
        const ref = source.ref
        await copyImage(
          ctx,
          club,
          file,
          { entityId: OUTLINE_IMAGE_OWNER_ENTITY, recordId: outlineId },
          async (tx, attachmentId) => {
            const row = await tx.findOne(Outline, { id: outlineId, ...club, deletedAt: null })
            if (!row) return
            const parts = readParts(row.parts)
            if (!isLoadedCopy(parts, result.part, result.index, ref) || !imageFits(parts, false)) return
            const image: OutlineImageRef = { attachmentId, ownerOutlineId: outlineId }
            parts[result.part] = parts[result.part].map((item, position) =>
              position === result.index ? { ...item, image } : item,
            )
            row.parts = parts
            row.updatedAt = new Date()
            await tx.flush()
            result.entity = row
          },
        )
      }
    }
    return result
  },
  buildLog: async ({ result }) => {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('training.audit.outlines.loadExercise', 'Load an exercise into a training outline'),
      resourceKind: OUTLINE_RESOURCE_KIND,
      resourceId: result.entity.id,
      tenantId: result.entity.tenantId,
      organizationId: result.entity.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: outlineSnapshot(result.entity),
      context: { actingRole: result.actingRole },
    }
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as OutlineSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing outline snapshot for undo')
    const em = ctx.transactionalEm as EntityManager
    const { entity } = await authorizeScoped(
      {
        input: loadExerciseSchema.pick({ id: true }),
        resourceKind: OUTLINE_RESOURCE_KIND,
        allowedKinds: OUTLINE_KINDS,
        loadTarget: (parsed, tx, lock) => outlineLoader(ctx)(tx, parsed.id, lock),
        resolveTarget: (_parsed, row) => outlineTarget(row as Outline),
      },
      { id: before.id },
      ctx,
      em,
      { mode: 'replay' },
    )
    const row = entity as Outline
    restoreOutline(row, before)
    row.updatedAt = new Date()
    await em.flush()
  },
}

registerCommand(createExerciseCommand)
registerCommand(updateExerciseCommand)
registerCommand(deleteExerciseCommand)
registerCommand(setImageCommand)
registerCommand(removeImageCommand)
registerCommand(loadExerciseCommand)
