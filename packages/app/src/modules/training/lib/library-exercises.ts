// The rules of the library's exercises of published outlines (exercise library spec phase 2, DD-EX04, DD-EX05, BR-EX2,
// BR-EX2a; REQ-EX03, REQ-EX04; E52-S03, #1723): nothing is copied at publish time — an exercise of a listed outline is
// addressed by a ref `(entry id, part, index, content hash)`, the hash computed on read from the exercise's fields, so a
// re-published outline whose exercise changed answers 409 `exercise_changed` instead of loading something else; the
// search's query and the filters that leave outline exercises out (they carry no tags); the credit and origin a load
// gives the copy. Framework-free (the hash comes from `node:crypto`).
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { DISCIPLINE_IDS, EXERCISE_PLAYERS, disciplineTemplate, type DisciplineId } from '@vereino/core'
import { LIBRARY_SORTS, type LibraryCredit, type LibraryExercise } from './library'
import { OUTLINE_LIMITS, OUTLINE_PARTS, type ExerciseOrigin, type OutlinePart } from './outline'

/** The sources of the "Library" tab (DD-EX12): outline exercises (phase 2), shared (phase 3) and starter rows (phase 4). */
export const LIBRARY_EXERCISE_SOURCES = ['all', 'outline', 'shared', 'starter'] as const
export type LibraryExerciseSource = (typeof LIBRARY_EXERCISE_SOURCES)[number]

/** The length of the content hash in a ref (hex characters of SHA-256): enough to tell an edit, short in a URL. */
export const EXERCISE_HASH_LENGTH = 16

/**
 * The content hash of an exercise of a listed outline: its fields and its image position, in a fixed order. The entry's
 * `updated_at` is not used — ratings, uses, reports and moderation move it (DD-EX04) — so a rating never breaks a ref.
 */
export function exerciseContentHash(exercise: LibraryExercise): string {
  const content = JSON.stringify([
    exercise.name,
    exercise.minutes,
    exercise.organisation,
    exercise.coachingPoints,
    exercise.image,
  ])
  return createHash('sha256').update(content).digest('hex').slice(0, EXERCISE_HASH_LENGTH)
}

export type OutlineExerciseRef = { entryId: string; part: OutlinePart; index: number; hash: string }

const REF_PATTERN = new RegExp(
  `^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.(warm_up|main|cool_down)\\.(\\d{1,2})\\.([0-9a-f]{${String(EXERCISE_HASH_LENGTH)}})$`,
)

/** The ref of an exercise of a listed outline: `<entry id>.<part>.<index>.<hash>` (URL-safe, lower case). */
export function outlineExerciseRef(ref: OutlineExerciseRef): string {
  return `${ref.entryId}.${ref.part}.${String(ref.index)}.${ref.hash}`
}

/** A ref read back; null when it is not one (or names an index past a part's limit). */
export function parseOutlineExerciseRef(value: string): OutlineExerciseRef | null {
  const match = REF_PATTERN.exec(value)
  if (!match) return null
  const index = Number(match[3])
  if (index >= OUTLINE_LIMITS.exercisesPerPart) return null
  return { entryId: match[1], part: match[2] as OutlinePart, index, hash: match[4] }
}

/** The ref's schema in a request (the load's `source.ref`, the read route's path). */
export const outlineExerciseRefSchema = z
  .string()
  .max(120)
  .refine((value) => parseOutlineExerciseRef(value) !== null, { message: 'Invalid exercise ref' })

export type OutlineExerciseLookup =
  { status: 'ok'; exercise: LibraryExercise } | { status: 'not_found' } | { status: 'changed' }

/**
 * The exercise a ref names in the entry's current parts (`parts` of a listed entry the reader may see): `changed` when
 * the position is gone or holds different content since the ref was read (409 `exercise_changed`).
 */
export function lookupOutlineExercise(
  parts: Record<OutlinePart, LibraryExercise[]>,
  ref: OutlineExerciseRef,
): OutlineExerciseLookup {
  const exercise = parts[ref.part].at(ref.index)
  if (!exercise || exerciseContentHash(exercise) !== ref.hash) return { status: 'changed' }
  return { status: 'ok', exercise }
}

/**
 * The club a copy of an outline's exercise credits (DD-EX03: a club name only): the exercise's own origin when it was
 * itself loaded, else the first author the outline was adapted from, else the publishing club.
 */
export function outlineExerciseClub(exercise: LibraryExercise, credit: LibraryCredit): string {
  return exercise.origin?.clubName ?? credit.adaptedFrom?.clubName ?? credit.clubName
}

/** The origin a load of an outline's exercise gives the copy (DD-EX03): its ref (library ids only) and its club. */
export function outlineOrigin(ref: string, clubName: string): ExerciseOrigin {
  return { kind: 'outline', ref, clubName }
}

/** `GET /api/training/library/exercises`: text, source, tag filters, discipline, order and page (REQ-EX03). */
export const libraryExerciseSearchSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  q: z.string().trim().max(200).optional(),
  source: z.enum(LIBRARY_EXERCISE_SOURCES).default('all'),
  part: z.enum(OUTLINE_PARTS).optional(),
  /** An age category value of a discipline template (`orlik`); matched against the entry's label (BR-EX2a). */
  ageCategory: z.string().trim().min(1).max(60).optional(),
  topic: z.string().trim().min(1).max(60).optional(),
  equipment: z.string().trim().min(1).max(60).optional(),
  players: z.coerce.number().int().min(EXERCISE_PLAYERS.min).max(EXERCISE_PLAYERS.max).optional(),
  discipline: z.enum(DISCIPLINE_IDS).optional(),
  sort: z.enum(LIBRARY_SORTS).default('ranking'),
})
export type LibraryExerciseSearch = z.infer<typeof libraryExerciseSearchSchema>

/**
 * Whether the search may hold exercises of outlines (BR-EX2a): the source names them, and no tag filter is set that
 * they cannot match — topics, equipment and the number of players leave them out (they carry no tags).
 */
export function searchesOutlineExercises(
  query: Pick<LibraryExerciseSearch, 'source' | 'topic' | 'equipment' | 'players'>,
) {
  if (query.source !== 'all' && query.source !== 'outline') return false
  return !query.topic && !query.equipment && query.players === undefined
}

/**
 * The entry labels an age category value matches (BR-EX2a): the label of that template value in the discipline, or in
 * every discipline whose template has it when no discipline is chosen. An unknown value matches nothing.
 */
export function ageCategoryLabels(value: string, discipline: DisciplineId | undefined): string[] {
  const disciplines = discipline ? [discipline] : DISCIPLINE_IDS
  const labels = disciplines.flatMap((id) =>
    disciplineTemplate(id)
      .ageCategories.filter((category) => category.value === value)
      .map((category) => category.label),
  )
  return [...new Set(labels)]
}
