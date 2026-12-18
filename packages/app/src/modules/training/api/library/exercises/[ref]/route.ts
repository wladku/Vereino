// `GET /api/training/library/exercises/{ref}` (exercise library spec phase 2, *API*, DD-EX04; REQ-EX03, REQ-EX04;
// E52-S03, #1723): one exercise of a listed outline the signed-in coach may see, by its ref
// `<entry id>.<part>.<index>.<hash>`, or (phase 3, #1690) a listed shared or starter exercise by its id, with what the
// coach did with it (`mine`: used, rated, reported). 404 `exercise_not_found` for a withdrawn, hidden, removed or unknown outline (or a
// malformed ref); 409 `exercise_changed` when the outline was re-published with that exercise changed or moved.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { libraryExerciseRefSchema } from '../../../../lib/library-shared-exercises'
import { trainingErrors } from '../../../errors'
import { clubViewer, errorSchema, libraryExerciseViewSchema, libraryOf } from '../../../library-shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.library.use'] },
}

const paramsSchema = z.object({ ref: libraryExerciseRefSchema })

export async function GET(request: Request, context: { params: Promise<{ ref: string }> }): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return Response.json({ error: 'Not found' }, { status: 404 })
    const ctx = await commandContextForRequest(request)
    const viewer = ctx ? await clubViewer(ctx) : null
    if (!ctx || !viewer) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const found = await libraryOf(ctx).viewExercise(params.data.ref, viewer)
    if (found.status === 'not_found') return await trainingErrors.throw('exercise_not_found')
    if (found.status === 'changed') return await trainingErrors.throw('exercise_changed')
    return Response.json(found.view, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.exercises.read')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercise library exercise',
  methods: {
    GET: {
      summary: 'Read one exercise of the library',
      description:
        'An exercise of a shared outline (its outline’s topic, age category and discipline, its credit and the outline’s rating) or a shared or starter exercise (its tags, credit, rating and what the caller did with it).',
      responses: [{ status: 200, description: 'The exercise', schema: libraryExerciseViewSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`exercise_not_found`, `library_not_configured`', schema: errorSchema },
        { status: 409, description: '`exercise_changed`', schema: errorSchema },
      ],
    },
  },
}
