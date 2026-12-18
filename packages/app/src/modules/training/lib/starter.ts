// The rules of Vereino's starter base (exercise library spec phase 4, DD-EX02, DD-EX09, DD-EX13, BR-EX5, Q-EX07;
// REQ-EX07; E52-S05, #1736): the starter exercises are versioned content in the repository
// (`data/starter/<discipline>.<lang>.json`), loaded into the library tenant by the shell-only `training starter-sync`.
// This file checks a starter file (its schema, tags from the discipline's lists, template age categories only, unique
// keys, a named source programme on every exercise), turns each exercise into the row content (credit "Vereino" with
// the source note, licence CC BY-SA 4.0, visibility `clubs` until ⚠ L-EX3) and plans a sync against the stored rows:
// a new key is added, a changed text raises the version, a key that left the file is set to `removed` (never deleted,
// so its ratings survive a mistaken sync) and comes back listed when it returns. Framework-free.
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { checkExerciseTags, isDisciplineId, templateAgeCategoryValues, type DisciplineId } from '@vereino/core'
import { LIBRARY_LICENCE } from './library'
import { OUTLINE_LANGUAGES, OUTLINE_LIMITS } from './outline'

/** The club a starter exercise credits (DD-EX03: a club name only). */
export const STARTER_CLUB_NAME = 'Vereino'

/** Starter exercises are seen by clubs on Vereino only, until ⚠ L-EX3 is answered (Q-EX07). */
export const STARTER_VISIBILITY = 'clubs'

/** A starter key: lower case, digits and dashes (`fb-main-01`), unique per language of a discipline. */
export const STARTER_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const STARTER_KEY_MAX = 60
const SOURCE_NOTE_MAX = 300

const FILE_NAME = /^([a-z]+)\.([a-z]{2})\.json$/

/** The discipline and language a starter file name names (`football.pl.json`); null for any other name. */
export function parseStarterFileName(fileName: string): { discipline: DisciplineId; language: string } | null {
  const match = FILE_NAME.exec(fileName)
  if (!match || !isDisciplineId(match[1])) return null
  if (!(OUTLINE_LANGUAGES as readonly string[]).includes(match[2])) return null
  return { discipline: match[1], language: match[2] }
}

const text = (max: number) => z.string().trim().max(max)

const starterExerciseSchema = z
  .object({
    key: z.string().max(STARTER_KEY_MAX).regex(STARTER_KEY_PATTERN),
    source: z.string().min(1),
    name: text(OUTLINE_LIMITS.exerciseName).min(1),
    minutes: z.number().int().min(OUTLINE_LIMITS.exerciseMinutes.min).max(OUTLINE_LIMITS.exerciseMinutes.max),
    organisation: text(OUTLINE_LIMITS.organisation).min(1),
    coachingPoints: text(OUTLINE_LIMITS.coachingPoints).min(1),
    parts: z.array(z.string()),
    ageCategories: z.array(z.string()),
    topics: z.array(z.string()).min(1),
    equipment: z.array(z.string()),
    playersMin: z.number().int(),
    playersMax: z.number().int(),
  })
  .strict()

/** A starter file: its discipline and language (as its name says), the programmes it names, its exercises. */
export const starterFileSchema = z
  .object({
    discipline: z.string(),
    language: z.string(),
    sources: z.record(z.string().regex(STARTER_KEY_PATTERN), z.object({ note: text(SOURCE_NOTE_MAX).min(1) }).strict()),
    exercises: z.array(starterExerciseSchema).min(1),
  })
  .strict()

export type StarterFile = z.infer<typeof starterFileSchema>

/** The content of one starter row, as the sync stores it. */
export type StarterRow = {
  key: string
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number
  playersMax: number
  sourceNote: string
}

/** The rows of a starter set: its discipline and language, and each exercise's content. */
export type StarterSet = { discipline: DisciplineId; language: string; rows: StarterRow[] }

export type StarterCheck = { ok: true; set: StarterSet } | { ok: false; problems: string[] }

/**
 * A starter file checked (BR-EX5's machine part; the coaching sense and the own-words rule are reviewed in the PR):
 * the schema; the discipline and language its name gives; unique keys; a source programme the file names on every
 * exercise; tags from the discipline's lists, at least one part, age categories of the template only (no club added
 * them) — at least one when the template has any, none for a discipline whose clubs add their own (`other`, Q-AD04;
 * phase 5, #1738) — and a number of players. Every problem is listed, each naming the exercise's key.
 */
export function checkStarterFile(raw: unknown, expected: { discipline: DisciplineId; language: string }): StarterCheck {
  const parsed = starterFileSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    }
  }
  const file = parsed.data
  const problems: string[] = []
  if (file.discipline !== expected.discipline)
    problems.push(`discipline: ${file.discipline} is not ${expected.discipline}`)
  if (file.language !== expected.language) problems.push(`language: ${file.language} is not ${expected.language}`)
  const template = new Set(templateAgeCategoryValues(expected.discipline))
  const keys = new Set<string>()
  const rows: StarterRow[] = []
  for (const exercise of file.exercises) {
    const { key } = exercise
    if (keys.has(key)) problems.push(`${key}: duplicate key`)
    keys.add(key)
    const source = file.sources[exercise.source]
    if (!source) problems.push(`${key}: unknown source ${exercise.source}`)
    const unknownAge = exercise.ageCategories.find((value) => !template.has(value))
    if (unknownAge !== undefined) problems.push(`${key}: ageCategories ${unknownAge} is no template value`)
    if (template.size > 0 && exercise.ageCategories.length === 0) problems.push(`${key}: ageCategories none`)
    const checked = checkExerciseTags(expected.discipline, {
      parts: exercise.parts,
      ageCategories: exercise.ageCategories,
      topics: exercise.topics,
      equipment: exercise.equipment,
      playersMin: exercise.playersMin,
      playersMax: exercise.playersMax,
    })
    if (!checked.ok) {
      problems.push(`${key}: ${checked.field}${checked.value === null ? '' : ` ${checked.value}`}`)
      continue
    }
    if (!source) continue
    rows.push({
      key,
      name: exercise.name,
      minutes: exercise.minutes,
      organisation: exercise.organisation,
      coachingPoints: exercise.coachingPoints,
      parts: checked.tags.parts,
      ageCategories: checked.tags.ageCategories,
      topics: checked.tags.topics,
      equipment: checked.tags.equipment,
      playersMin: exercise.playersMin,
      playersMax: exercise.playersMax,
      sourceNote: source.note,
    })
  }
  if (problems.length > 0) return { ok: false, problems }
  return { ok: true, set: { discipline: expected.discipline, language: expected.language, rows } }
}

/** The credit a starter row stores (DD-EX03, DD-EX13): "Vereino", no author, the programme it is based on. */
export function starterCredit(row: Pick<StarterRow, 'sourceNote'>): {
  clubName: string
  authorName: null
  adaptedFrom: null
  sourceNote: string
} {
  return { clubName: STARTER_CLUB_NAME, authorName: null, adaptedFrom: null, sourceNote: row.sourceNote }
}

/** The licence of every starter row (L-EX1: CC BY-SA 4.0, as shared outlines and exercises). */
export const STARTER_LICENCE = LIBRARY_LICENCE

/** The hash of a starter row's content (fields, tags, source note, in a fixed order): a change raises the version. */
export function starterHash(row: StarterRow): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        row.key,
        row.name,
        row.minutes,
        row.organisation,
        row.coachingPoints,
        row.parts,
        row.ageCategories,
        row.topics,
        row.equipment,
        row.playersMin,
        row.playersMax,
        row.sourceNote,
      ]),
    )
    .digest('hex')
}

/** A stored starter row of the set's discipline and language, as the plan reads it. */
export type StoredStarter = { key: string; status: string; hash: string }

export type StarterPlan = {
  /** Keys new to the library. */
  add: string[]
  /** Keys whose content changed (the version rises). */
  change: string[]
  /** Keys whose row the sync had removed and that are back in the file (listed again). */
  restore: string[]
  /** Keys that left the file (`status = removed`, ratings kept). */
  remove: string[]
  unchanged: number
}

/**
 * What a sync does (DD-EX13): adds the new keys, changes the rows whose content hash differs, lists again a `removed`
 * row whose key is back, removes the rows whose key left the file, and leaves the rest — a row hidden after reports
 * stays hidden (the operator decides with `library-moderate`).
 */
export function planStarterSync(rows: readonly StarterRow[], stored: readonly StoredStarter[]): StarterPlan {
  const byKey = new Map(stored.map((row) => [row.key, row]))
  const inFile = new Set(rows.map((row) => row.key))
  const plan: StarterPlan = { add: [], change: [], restore: [], remove: [], unchanged: 0 }
  for (const row of rows) {
    const current = byKey.get(row.key)
    if (!current) {
      plan.add.push(row.key)
      continue
    }
    const changed = current.hash !== starterHash(row)
    if (current.status === 'removed') plan.restore.push(row.key)
    if (changed) plan.change.push(row.key)
    if (!changed && current.status !== 'removed') plan.unchanged += 1
  }
  for (const row of stored) {
    if (!inFile.has(row.key) && row.status !== 'removed') plan.remove.push(row.key)
  }
  return plan
}
