// The server side of the public exercise page `/library/e/[id]` (exercise library spec phase 3; #1690): the page reads
// the exercise through its own public API handler (`loadPublicRoute`, the single data source, the same rate limit), so
// a guest or a link preview gets it without JavaScript. One read per request (`cache`). A read the server could not
// make leaves the page to the browser fetch.
import { cache } from 'react'
import { loadPublicRoute } from '@/modules/foundation'
import * as exerciseRoute from '../api/public/library/exercises/[id]/route'
import type { LibraryExercise } from './exercise-client'

export type PublicExerciseLoad = { status: 'ok'; exercise: LibraryExercise } | { status: 'not_found' }

export const loadPublicExercise = cache(async (id: string): Promise<PublicExerciseLoad | undefined> => {
  const answer = await loadPublicRoute({
    handler: exerciseRoute.GET as never,
    path: `/api/training/public/library/exercises/${encodeURIComponent(id)}`,
    params: { id },
    rateLimit: exerciseRoute.metadata.GET.rateLimit,
  })
  if (!answer) return undefined
  if (answer.ok && answer.body && typeof answer.body === 'object') {
    return { status: 'ok', exercise: answer.body as LibraryExercise }
  }
  return answer.status === 404 ? { status: 'not_found' } : undefined
})
