// The rules of shared exercises (exercise library spec phase 3, DD-EX02, DD-EX03, DD-EX06, DD-EX08, DD-EX09, DD-EX11,
// BR-EX3, BR-EX4; REQ-EX05, REQ-EX06; E52-S04, #1690): an own or club exercise published into the library tenant as an
// allow-listed snapshot — its fields and tags, the club's own age categories dropped — with a credit naming the club
// (and the author only with their name consent); the origin a load of it gives the copy; the hash that tells a club
// exercise changed since its publication; the refs of shared exercises an outline holds (their uses); and the inputs of
// the publish, rating and report commands. Framework-free.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { disciplineTemplate } from '@vereino/core'
import { PUBLISH_VISIBILITIES, REPORT_NOTE_MAX, REPORT_REASONS, STARS, type LibraryCredit } from './library'
import { parseOutlineExerciseRef, type LibraryExerciseSource } from './library-exercises'
import { OUTLINE_PARTS, type ExerciseOrigin, type OutlineParts } from './outline'

/** The kinds of library exercise rows: published by a club, or Vereino's starter base (phase 4). */
export const SHARED_EXERCISE_KINDS = ['shared', 'starter'] as const
export type SharedExerciseKind = (typeof SHARED_EXERCISE_KINDS)[number]

/** What the rating, use and report rows name (DD-EX06, Q-EX11): an outline entry or a library exercise. */
export const LIBRARY_SUBJECTS = ['outline', 'exercise'] as const
export type LibrarySubject = (typeof LIBRARY_SUBJECTS)[number]

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Whether a library exercise ref names a shared or starter row (its id) rather than an outline's exercise. */
export function isSharedExerciseRef(ref: string): boolean {
  return UUID.test(ref)
}

/** A library exercise ref in a request: a shared or starter row's id, or an outline exercise's ref (#1723). */
export const libraryExerciseRefSchema = z
  .string()
  .max(120)
  .refine((value) => isSharedExerciseRef(value) || parseOutlineExerciseRef(value) !== null, {
    message: 'Invalid exercise ref',
  })

/** The row kinds a search of `source` reads: both for `all`, one for `shared` or `starter`, none for `outline`. */
export function sharedKindsFor(source: LibraryExerciseSource): SharedExerciseKind[] {
  if (source === 'all') return [...SHARED_EXERCISE_KINDS]
  return source === 'shared' || source === 'starter' ? [source] : []
}

export type ShareableTags = {
  parts: readonly string[]
  ageCategories: readonly string[]
  topics: readonly string[]
  equipment: readonly string[]
  playersMin: number | null
  playersMax: number | null
}

/** The tags of a shared row (the club's own age categories dropped). */
export type SharedTagSet = {
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
}

/**
 * The tags a publication copies (DD-EX08): an age category the club added itself (not a value of the discipline's
 * template) stays in the club; the publication drops it and names what it dropped.
 */
export function sharedTags(discipline: string, tags: ShareableTags): { tags: SharedTagSet; dropped: string[] } {
  const known = new Set(disciplineTemplate(discipline).ageCategories.map((category) => category.value))
  const kept = tags.ageCategories.filter((value) => known.has(value))
  const dropped = tags.ageCategories.filter((value) => !known.has(value))
  return {
    tags: {
      parts: [...tags.parts],
      ageCategories: kept,
      topics: [...tags.topics],
      equipment: [...tags.equipment],
      playersMin: tags.playersMin,
      playersMax: tags.playersMax,
    },
    dropped,
  }
}

export type ShareableContent = { name: string; minutes: number; organisation: string; coachingPoints: string }

/**
 * The hash of what a publication copies (fields and shared tags, in a fixed order): a club exercise whose hash differs
 * from its shared row's was changed after it was published ("Shared version is older — publish again", J-EX04).
 */
export function shareHash(discipline: string, content: ShareableContent, tags: ShareableTags): string {
  const shared = sharedTags(discipline, tags).tags
  const sorted = (values: readonly string[]) => [...values].sort()
  return createHash('sha256')
    .update(
      JSON.stringify([
        discipline,
        content.name,
        content.minutes,
        content.organisation,
        content.coachingPoints,
        sorted(shared.parts),
        sorted(shared.ageCategories),
        sorted(shared.topics),
        sorted(shared.equipment),
        shared.playersMin,
        shared.playersMax,
      ]),
    )
    .digest('hex')
}

/**
 * The credit of a shared exercise (DD-EX03, REQ-O14): the club always, the author's "First L." only with their name
 * consent; an exercise saved from another club's work keeps that club as the first author ("adapted by" this club).
 */
export function sharedExerciseCredit(input: {
  clubName: string
  authorName: string | null
  origin: ExerciseOrigin | null
}): LibraryCredit {
  const first = input.origin?.clubName
  return {
    clubName: input.clubName,
    authorName: input.authorName,
    adaptedFrom: first && first !== input.clubName ? { entryId: null, clubName: first, authorName: null } : null,
  }
}

/** The club a loaded copy of a shared exercise credits (DD-EX03: a club name only): its first author's, else its own. */
export function sharedExerciseClub(credit: LibraryCredit): string {
  return credit.adaptedFrom?.clubName ?? credit.clubName
}

/** The origin a load of a shared or starter exercise gives the copy: its kind, its library id and version, the club. */
export function sharedOrigin(row: { id: string; kind: string; version: number }, clubName: string): ExerciseOrigin {
  return { kind: row.kind === 'starter' ? 'starter' : 'shared', ref: row.id, version: row.version, clubName }
}

/** The library exercises an outline holds (`origin.kind` `shared` or `starter` with a library id): their uses. */
export function sharedRefsOf(parts: OutlineParts): string[] {
  const refs = OUTLINE_PARTS.flatMap((part) =>
    parts[part].flatMap((exercise) => {
      const origin = exercise.origin
      if (!origin || (origin.kind !== 'shared' && origin.kind !== 'starter')) return []
      return origin.ref && isSharedExerciseRef(origin.ref) ? [origin.ref] : []
    }),
  )
  return [...new Set(refs)]
}

/**
 * Publishes an own or club exercise at `visibility` (BR-EX3): `acceptTerms` accepts the library terms of the current
 * version; `confirmImageRights` confirms the author holds the rights to the image and no child is recognisable on it
 * (⚠ L-EX4), required when the exercise has an image.
 */
export const shareExerciseSchema = z
  .object({
    id: z.uuid(),
    visibility: z.enum(PUBLISH_VISIBILITIES),
    acceptTerms: z.boolean().optional(),
    confirmImageRights: z.boolean().optional(),
  })
  .strict()

export const withdrawExerciseSchema = z.object({ id: z.uuid() }).strict()

/** BR-EX4: one rating of a shared exercise per coach, after a use. */
export const rateExerciseSchema = z
  .object({ exerciseId: z.uuid(), stars: z.number().int().min(STARS.min).max(STARS.max) })
  .strict()

export const reportExerciseSchema = z
  .object({
    exerciseId: z.uuid(),
    reason: z.enum(REPORT_REASONS),
    note: z.string().trim().max(REPORT_NOTE_MAX).nullable().default(null),
  })
  .strict()
