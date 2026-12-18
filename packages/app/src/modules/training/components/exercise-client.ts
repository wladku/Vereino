// The HTTP side of the exercise library (exercise library spec *UI*, REQ-EX01…REQ-EX03; #1690), shared by the phone
// editor, the panel editor and the exercise pages: the list and one exercise, save (from an outline or typed), edit,
// delete, image, and the load into an outline. Authorization stays on the routes and commands.
import { useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { OWN_FORBIDDEN_HEADERS } from '@vereino/ui'
import type { OutlinePart } from '../lib/outline'

export const EXERCISES_HREF = '/club/training/exercises'
export const EXERCISES_QUERY_KEY = 'training-exercises'
export const EXERCISE_QUERY_KEY = 'training-exercise'

export function exerciseHref(id: string): string {
  return `${EXERCISES_HREF}/${encodeURIComponent(id)}`
}

export type ExerciseVisibility = 'own' | 'club'

export type Exercise = {
  id: string
  visibility: ExerciseVisibility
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
  parts: OutlinePart[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
  credit: string | null
  createdAt: string
  updatedAt: string
}

export type ExerciseFilters = {
  q?: string
  scope?: 'mine' | 'club' | 'all'
  part?: OutlinePart | ''
  topic?: string
  equipment?: string
  ageCategory?: string
  players?: string
  discipline?: string
  sort?: 'newest' | 'name'
  page?: number
  pageSize?: number
}

export type ExercisePage = { items: Exercise[]; total: number; page: number; pageSize: number; totalPages: number }

export function exerciseListUrl(filters: ExerciseFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== null) params.set(key, String(value))
  }
  const query = params.toString()
  return `/api/training/exercises${query ? `?${query}` : ''}`
}

export function useExercises(filters: ExerciseFilters, enabled = true) {
  return useQuery({
    queryKey: [EXERCISES_QUERY_KEY, filters],
    enabled,
    queryFn: async (): Promise<ExercisePage> => {
      const call = await apiCallOrThrow<ExercisePage>(exerciseListUrl(filters))
      return call.result ?? { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 }
    },
  })
}

export type ExerciseLoad = { status: 'ok'; exercise: Exercise } | { status: 'not_found' }

export function useExercise(id: string) {
  return useQuery({
    queryKey: [EXERCISE_QUERY_KEY, id],
    queryFn: async (): Promise<ExerciseLoad> => {
      const call = await apiCall<Exercise>(`/api/training/exercises/${encodeURIComponent(id)}`)
      if (call.status === 404) return { status: 'not_found' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', exercise: call.result }
    },
  })
}

/**
 * A club's age categories with their values (a caller without `groups.view` gets none, never the platform's 403 toast)
 * — the dictionary of the discipline's section, football by default — and that discipline.
 */
export function useAgeCategoryOptions(sectionId?: string | null) {
  return useQuery({
    queryKey: ['training-age-category-options', sectionId ?? null],
    queryFn: async (): Promise<{ items: { value: string; label: string }[]; discipline: string | null }> => {
      const query = sectionId ? `?sectionId=${encodeURIComponent(sectionId)}` : ''
      const call = await apiCall<{ items?: { value: string; label: string }[]; discipline?: string }>(
        `/api/groups/options/age-categories${query}`,
        { headers: { ...OWN_FORBIDDEN_HEADERS } },
      )
      return call.ok
        ? { items: call.result?.items ?? [], discipline: call.result?.discipline ?? null }
        : { items: [], discipline: null }
    },
  })
}

export type ExerciseInput = {
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  parts: OutlinePart[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
  visibility: ExerciseVisibility
  discipline?: string
}

const json = { 'content-type': 'application/json' }

export async function createExercise(
  input: ExerciseInput & { fromOutline?: { outlineId: string; part: OutlinePart; index: number } },
  errorMessage: string,
): Promise<{ id: string; updatedAt: string }> {
  const call = await apiCallOrThrow<{ id: string; updatedAt: string }>(
    '/api/training/exercises',
    { method: 'POST', headers: json, body: JSON.stringify(input) },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function updateExercise(
  id: string,
  input: Partial<ExerciseInput>,
  lockToken: string,
  errorMessage: string,
): Promise<{ id: string; updatedAt: string }> {
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ id: string; updatedAt: string }>(
      `/api/training/exercises/${encodeURIComponent(id)}`,
      { method: 'PUT', headers: json, body: JSON.stringify(input) },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function deleteExercise(id: string, lockToken: string, errorMessage: string): Promise<void> {
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(`/api/training/exercises/${encodeURIComponent(id)}`, { method: 'DELETE' }, { errorMessage }),
  )
}

export async function setExerciseImage(id: string, file: File, lockToken: string, errorMessage: string) {
  const form = new FormData()
  form.set('file', file)
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(
      `/api/training/exercises/${encodeURIComponent(id)}/image`,
      { method: 'POST', body: form },
      { errorMessage },
    ),
  )
}

export async function removeExerciseImage(id: string, lockToken: string, errorMessage: string) {
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(`/api/training/exercises/${encodeURIComponent(id)}/image`, { method: 'DELETE' }, { errorMessage }),
  )
}

export type LoadedExercise = { id: string; updatedAt: string; part: OutlinePart; index: number; imageSkipped: boolean }

/** What a load names: an own or club exercise, or an exercise of a listed library outline by its ref (#1723). */
export type ExerciseSource = { kind: 'exercise' | 'outline'; ref: string }

/** Loads a copy of an exercise at the end of `part` of the outline (its lock token in the body). */
export async function loadExercise(
  outlineId: string,
  input: { part: OutlinePart; source: ExerciseSource; outlineUpdatedAt: string },
  errorMessage: string,
): Promise<LoadedExercise> {
  const call = await apiCallOrThrow<LoadedExercise>(
    `/api/training/outlines/${encodeURIComponent(outlineId)}/exercises`,
    {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        part: input.part,
        source: input.source,
        outlineUpdatedAt: input.outlineUpdatedAt,
      }),
    },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

// ---------------------------------------------------------------------------------------------------------------------
// The library's exercises of listed outlines (exercise library spec phase 2, DD-EX04, DD-EX12; #1723)

export const LIBRARY_EXERCISES_QUERY_KEY = 'training-library-exercises'

export type LibraryExercise = {
  ref: string
  source: 'outline'
  entryId: string
  part: OutlinePart
  index: number
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  imageUrl: string | null
  topic: string
  ageCategory: string
  discipline: string
  language: string
  clubName: string
  authorName: string | null
  averageRating: number | null
  ratingCount: number
  userCount: number
  publishedAt: string
  ownClub: boolean
}

export type LibraryExerciseFilters = {
  q?: string
  part?: OutlinePart
  ageCategory?: string
  discipline?: string
  topic?: string
  equipment?: string
  players?: string
  sort?: 'ranking' | 'used' | 'newest'
  page?: number
  pageSize?: number
}

export type LibraryExercisePage = {
  items: LibraryExercise[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export function libraryExerciseListUrl(filters: LibraryExerciseFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== null) params.set(key, String(value))
  }
  const query = params.toString()
  return `/api/training/library/exercises${query ? `?${query}` : ''}`
}

/**
 * Whether the library serves this coach: false while it is not configured on the instance (404
 * `library_not_configured`) or the coach lacks `training.library.use` (403, kept off the platform's toast).
 */
export function useLibraryExercisesAvailable(enabled: boolean) {
  return useQuery({
    queryKey: [LIBRARY_EXERCISES_QUERY_KEY, 'available'],
    enabled,
    queryFn: async (): Promise<boolean> => {
      const call = await apiCall<LibraryExercisePage>(libraryExerciseListUrl({ pageSize: 1 }), {
        headers: { ...OWN_FORBIDDEN_HEADERS },
      })
      return call.ok
    },
  })
}

/** Reads one page of the library's exercises (403 kept off the platform's toast). */
export async function fetchLibraryExercises(filters: LibraryExerciseFilters): Promise<LibraryExercisePage> {
  const call = await apiCall<LibraryExercisePage>(libraryExerciseListUrl(filters), {
    headers: { ...OWN_FORBIDDEN_HEADERS },
  })
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return call.result
}

/** The error code of a failed call (`apiCallOrThrow` copies the response body onto the error). */
export function errorCodeOf(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : null
}
