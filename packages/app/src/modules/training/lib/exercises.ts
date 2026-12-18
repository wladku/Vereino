// The rules of the exercise library's own and club exercises (exercise library spec *Domain Vocabulary*, DD-EX01,
// DD-EX03, DD-EX07, BR-EX1; REQ-EX01…REQ-EX03, REQ-EX09; D-069; #1690): who reads and changes an exercise, the input
// of a save and of an edit, the tags, the list's filters, and the copy a load puts into an outline's part — an
// independent copy with its origin, so a later change of the exercise never changes the outline. Framework-free.
import { z } from 'zod'
import {
  DEFAULT_DISCIPLINE,
  DISCIPLINE_IDS,
  EXERCISE_PLAYERS,
  EXERCISE_TAG_PARTS,
  checkExerciseTags,
  type ExerciseTagField,
  type ExerciseTags,
  type GrantKind,
} from '@vereino/core'
import { outlineExerciseRefSchema } from './library-exercises'
import {
  OUTLINE_LANGUAGES,
  OUTLINE_LIMITS,
  OUTLINE_PARTS,
  type ExerciseOrigin,
  type OutlineExercise,
  type OutlinePart,
  type OutlineParts,
} from './outline'

export const EXERCISE_VISIBILITIES = ['own', 'club'] as const
export type ExerciseVisibility = (typeof EXERCISE_VISIBILITIES)[number]

/** The audit resource kind and the attachment owner of an exercise's image (DD-EX10). */
export const EXERCISE_RESOURCE_KIND = 'training.exercise'
export const EXERCISE_IMAGE_OWNER_ENTITY = 'training:exercise'

/** Who may change an exercise, least-privileged first (DD-F08): its author, a coordinator of its section, the admin. */
export const EXERCISE_KINDS: readonly GrantKind[] = ['self', 'coordinator', 'club_admin']

const text = (max: number) => z.string().trim().max(max)
const tagList = (max: number) => z.array(z.string().trim().min(1).max(60)).max(max).default([])

const playerCount = z.number().int().min(EXERCISE_PLAYERS.min).max(EXERCISE_PLAYERS.max).nullable()
const players = playerCount.default(null)

/** The fields of an exercise: an outline exercise's (`OUTLINE_LIMITS`). */
const fieldsShape = {
  name: text(OUTLINE_LIMITS.exerciseName).min(1),
  minutes: z.number().int().min(OUTLINE_LIMITS.exerciseMinutes.min).max(OUTLINE_LIMITS.exerciseMinutes.max),
  organisation: text(OUTLINE_LIMITS.organisation).default(''),
  coachingPoints: text(OUTLINE_LIMITS.coachingPoints).default(''),
}

/** The tags of an exercise (DD-EX07), checked against the discipline's lists by `checkExerciseTags`. */
const tagsShape = {
  parts: z.array(z.enum(EXERCISE_TAG_PARTS)).min(1).max(EXERCISE_TAG_PARTS.length),
  ageCategories: tagList(20),
  topics: tagList(20),
  equipment: tagList(20),
  playersMin: players,
  playersMax: players,
}

/**
 * A new exercise: typed, or saved from an exercise of an outline the caller may read (`fromOutline`), whose image is
 * copied, whose section and discipline the exercise takes, and whose credit it keeps.
 */
export const exerciseCreateSchema = z
  .object({
    ...fieldsShape,
    ...tagsShape,
    visibility: z.enum(EXERCISE_VISIBILITIES).default('own'),
    discipline: z.enum(DISCIPLINE_IDS).optional(),
    language: z.enum(OUTLINE_LANGUAGES).optional(),
    fromOutline: z
      .object({
        outlineId: z.uuid(),
        part: z.enum(OUTLINE_PARTS),
        index: z
          .number()
          .int()
          .min(0)
          .max(OUTLINE_LIMITS.exercisesPerPart - 1),
      })
      .strict()
      .optional(),
  })
  .strict()

/** A change of an exercise; the lock token travels in the platform header. */
export const exerciseUpdateSchema = z
  .object({
    id: z.uuid(),
    name: fieldsShape.name.optional(),
    minutes: fieldsShape.minutes.optional(),
    organisation: text(OUTLINE_LIMITS.organisation).optional(),
    coachingPoints: text(OUTLINE_LIMITS.coachingPoints).optional(),
    parts: tagsShape.parts.optional(),
    ageCategories: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    topics: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    equipment: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    playersMin: playerCount.optional(),
    playersMax: playerCount.optional(),
    visibility: z.enum(EXERCISE_VISIBILITIES).optional(),
    discipline: z.enum(DISCIPLINE_IDS).optional(),
  })
  .strict()

export const exerciseDeleteSchema = z.object({ id: z.uuid() }).strict()

/** An exercise's image (`multipart/form-data` field `id` next to `file`), or its removal. */
export const exerciseImageSchema = z.object({ id: z.uuid() }).strict()

/**
 * Loads an exercise into a part of an outline (`training.outlines.load_exercise`): an own or club exercise of the club
 * (`kind: 'exercise'`, phase 1) or an exercise of a listed outline of the library (`kind: 'outline'`, its ref
 * `<entry id>.<part>.<index>.<hash>`, phase 2, #1723) or a shared or starter exercise of the library (`kind: 'shared'`
 * or `'starter'`, its id, phase 3, #1690); `outlineUpdatedAt` is the outline's lock token.
 */
export const loadExerciseSchema = z
  .object({
    id: z.uuid(),
    part: z.enum(OUTLINE_PARTS),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('exercise'), ref: z.uuid() }).strict(),
      z.object({ kind: z.literal('outline'), ref: outlineExerciseRefSchema }).strict(),
      // A shared or starter exercise of the library by its id (phase 3, #1690); the copy's origin takes the row's kind.
      z.object({ kind: z.literal('shared'), ref: z.uuid() }).strict(),
      z.object({ kind: z.literal('starter'), ref: z.uuid() }).strict(),
    ]),
    outlineUpdatedAt: z.string().min(1).max(64),
  })
  .strict()

/** `GET /api/training/exercises`: text, scope and tag filters, order and page. */
export const exerciseListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
  scope: z.enum(['mine', 'club', 'all']).default('all'),
  part: z.enum(OUTLINE_PARTS).optional(),
  ageCategory: z.string().trim().min(1).max(60).optional(),
  topic: z.string().trim().min(1).max(60).optional(),
  equipment: z.string().trim().min(1).max(60).optional(),
  players: z.coerce.number().int().min(EXERCISE_PLAYERS.min).max(EXERCISE_PLAYERS.max).optional(),
  discipline: z.enum(DISCIPLINE_IDS).optional(),
  sort: z.enum(['newest', 'name']).default('newest'),
})
export type ExerciseListQuery = z.infer<typeof exerciseListQuerySchema>

/** The person who may do what with an exercise (*Users, Permissions, and Scope*). */
export type ExerciseActor = { personId: string | null; clubAdmin: boolean }

export type ExerciseAccessRow = { visibility: string; authorPersonId: string }

/** Own exercises: the author and the administrator; club exercises: every coach of the club. */
export function canReadExercise(row: ExerciseAccessRow, actor: ExerciseActor): boolean {
  if (row.visibility === 'club' || actor.clubAdmin) return true
  return actor.personId !== null && row.authorPersonId === actor.personId
}

/**
 * The record target of an edit: an own exercise matches only its author (and the administrator); a club exercise also
 * a coordinator of its section, and without a section only its author and the administrator.
 */
export function exerciseScopeTarget(row: {
  id: string
  tenantId: string
  organizationId: string
  visibility: string
  authorPersonId: string
  sectionId?: string | null
}) {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    personId: row.authorPersonId,
    sectionId: row.visibility === 'club' ? (row.sectionId ?? null) : null,
  }
}

/**
 * The list's scope condition (a MikroORM filter): `mine` the caller's own rows, `club` the club rows, `all` both — or,
 * for the administrator, every row. Null when the caller has no person (nothing of theirs to list).
 */
export function exerciseVisibilityFilter(
  scope: ExerciseListQuery['scope'],
  actor: ExerciseActor,
): Record<string, unknown> | null {
  const self = actor.personId
  if (scope === 'mine') return self ? { authorPersonId: self } : null
  if (scope === 'club') return { visibility: 'club' }
  if (actor.clubAdmin) return {}
  return self ? { $or: [{ visibility: 'club' }, { authorPersonId: self }] } : { visibility: 'club' }
}

export type TagInput = Omit<ExerciseTags, 'playersMin' | 'playersMax'> & {
  playersMin?: number | null
  playersMax?: number | null
}

/** The tags checked against the discipline's lists (422 `exercise_tag_unknown` on the named field). */
export function checkTags(
  discipline: string,
  tags: TagInput,
): { ok: true; tags: ExerciseTags } | { ok: false; field: ExerciseTagField } {
  const checked = checkExerciseTags(discipline, {
    ...tags,
    playersMin: tags.playersMin ?? null,
    playersMax: tags.playersMax ?? null,
  })
  return checked.ok ? checked : { ok: false, field: checked.field }
}

/**
 * The discipline a saved exercise takes (*Domain Vocabulary* → Discipline of an exercise): the outline's section's,
 * else the one the caller chose, else football.
 */
export function exerciseDiscipline(sectionDiscipline: string | null, chosen: string | undefined): string {
  if (sectionDiscipline && (DISCIPLINE_IDS as readonly string[]).includes(sectionDiscipline)) return sectionDiscipline
  return chosen ?? DEFAULT_DISCIPLINE
}

export type ExerciseContent = {
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
}

/** The origin a loaded copy carries (DD-EX03): the exercise's kind, its id, and the credit it keeps. */
export function loadOrigin(
  row: { id: string; visibility: string; origin?: ExerciseOrigin | null },
  ownClubName: string,
): ExerciseOrigin {
  return {
    kind: row.visibility === 'club' ? 'club' : 'own',
    ref: row.id,
    clubName: row.origin?.clubName ?? ownClubName,
  }
}

/** The origin a saved exercise keeps of the outline exercise it came from: its credit, or none. */
export function savedOrigin(exercise: OutlineExercise): ExerciseOrigin | null {
  return exercise.origin ?? null
}

export type LoadResult = { ok: true; parts: OutlineParts; index: number } | { ok: false; reason: 'part_full' }

/** The parts with a copy of the exercise appended to `part` (409 `part_full` at 12, BR-EX1: a copy, never a link). */
export function appendExercise(
  parts: OutlineParts,
  part: OutlinePart,
  content: ExerciseContent,
  origin: ExerciseOrigin,
): LoadResult {
  if (parts[part].length >= OUTLINE_LIMITS.exercisesPerPart) return { ok: false, reason: 'part_full' }
  const copy: OutlineExercise = {
    name: content.name,
    minutes: content.minutes,
    organisation: content.organisation,
    coachingPoints: content.coachingPoints,
    image: null,
    origin,
  }
  return { ok: true, parts: { ...parts, [part]: [...parts[part], copy] }, index: parts[part].length }
}

/** Whether the exercise at `part`/`index` is still the copy a load appended (for setting its image afterwards). */
export function isLoadedCopy(parts: OutlineParts, part: OutlinePart, index: number, ref: string): boolean {
  const exercise = parts[part].at(index)
  return exercise !== undefined && exercise.image === null && exercise.origin?.ref === ref
}
