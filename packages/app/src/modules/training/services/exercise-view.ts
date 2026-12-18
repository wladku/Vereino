// The reads of the exercise library's own and club exercises (exercise library spec *API* → `GET /api/training/exercises`,
// DD-EX01, DD-EX12; REQ-EX01, REQ-EX03; #1690): one page of the exercises the caller may read in their club, filtered by
// text and tags, and one exercise. Every read names the trusted tenant and organization; an own exercise of another
// coach is never listed and reads as unknown (404). The author's name comes from `people`'s directory.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { escapeLikePattern } from '@open-mercato/shared/lib/db/escapeLikePattern'
import { findActingRole, hasKind, type Scope } from '@vereino/core'
import { selfPersonId } from '../commands/shared'
import { Exercise } from '../data/entities'
import {
  EXERCISE_KINDS,
  canReadExercise,
  exerciseScopeTarget,
  exerciseVisibilityFilter,
  type ExerciseActor,
  type ExerciseListQuery,
} from '../lib/exercises'
import { findPersons, type TrainingScope } from './directory'

export type ExerciseView = {
  id: string
  visibility: string
  authorPersonId: string
  authorName: string | null
  mine: boolean
  editable: boolean
  sectionId: string | null
  discipline: string
  language: string
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  imageUrl: string | null
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
  credit: string | null
  createdAt: string
  updatedAt: string
}

/** The authenticated route of an exercise's image. */
export function exerciseImageUrl(id: string): string {
  return `/api/training/exercises/${encodeURIComponent(id)}/image`
}

export function actorOfScope(grants: Scope): ExerciseActor {
  return { personId: selfPersonId(grants), clubAdmin: hasKind(grants, 'club_admin') }
}

function viewOf(row: Exercise, grants: Scope, names: Map<string, string>): ExerciseView {
  const self = selfPersonId(grants)
  return {
    id: row.id,
    visibility: row.visibility,
    authorPersonId: row.authorPersonId,
    authorName: names.get(row.authorPersonId) ?? null,
    mine: self !== null && row.authorPersonId === self,
    editable: findActingRole(grants, EXERCISE_KINDS, exerciseScopeTarget(row)) !== null,
    sectionId: row.sectionId ?? null,
    discipline: row.discipline,
    language: row.language,
    name: row.name,
    minutes: row.minutes,
    organisation: row.organisation,
    coachingPoints: row.coachingPoints,
    imageUrl: row.image ? exerciseImageUrl(row.id) : null,
    parts: row.parts,
    ageCategories: row.ageCategories,
    topics: row.topics,
    equipment: row.equipment,
    playersMin: row.playersMin ?? null,
    playersMax: row.playersMax ?? null,
    credit: row.origin?.clubName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

async function authorNames(container: AwilixContainer, scope: TrainingScope, rows: Exercise[], em: EntityManager) {
  const persons = await findPersons(container, scope, [...new Set(rows.map((row) => row.authorPersonId))], em)
  const names = new Map<string, string>()
  for (const [id, person] of persons) names.set(id, `${person.firstName} ${person.lastName}`.trim())
  return names
}

/** One page of the exercises the caller may read, in the chosen order (S6.4 list shape). */
export async function listExercises(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  query: ExerciseListQuery,
) {
  const em = container.resolve<EntityManager>('em').fork()
  const visibility = exerciseVisibilityFilter(query.scope, actorOfScope(grants))
  const empty = { items: [] as ExerciseView[], total: 0, page: query.page, pageSize: query.pageSize, totalPages: 0 }
  if (visibility === null) return empty
  const where: Record<string, unknown>[] = [{ ...scope, deletedAt: null }, visibility]
  if (query.q) where.push({ name: { $ilike: `%${escapeLikePattern(query.q)}%` } })
  if (query.part) where.push({ parts: { $contains: [query.part] } })
  if (query.ageCategory) where.push({ ageCategories: { $contains: [query.ageCategory] } })
  if (query.topic) where.push({ topics: { $contains: [query.topic] } })
  if (query.equipment) where.push({ equipment: { $contains: [query.equipment] } })
  if (query.discipline) where.push({ discipline: query.discipline })
  if (query.players !== undefined) {
    where.push({ playersMin: { $lte: query.players } }, { playersMax: { $gte: query.players } })
  }
  const orderBy =
    query.sort === 'name'
      ? { name: 'asc' as const, id: 'asc' as const }
      : { createdAt: 'desc' as const, id: 'asc' as const }
  const [rows, total] = await em.findAndCount(
    Exercise,
    { $and: where },
    {
      orderBy,
      limit: query.pageSize,
      offset: (query.page - 1) * query.pageSize,
    },
  )
  const names = await authorNames(container, scope, rows, em)
  return {
    items: rows.map((row) => viewOf(row, grants, names)),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.ceil(total / query.pageSize),
  }
}

/** One exercise the caller may read, or null (unknown, removed, of another club, or another coach's own exercise). */
export async function readExercise(
  container: AwilixContainer,
  scope: TrainingScope,
  grants: Scope,
  id: string,
): Promise<{ row: Exercise; view: ExerciseView } | null> {
  const em = container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(Exercise, { ...scope, id, deletedAt: null })
  if (!row || !canReadExercise(row, actorOfScope(grants))) return null
  return { row, view: viewOf(row, grants, await authorNames(container, scope, [row], em)) }
}
