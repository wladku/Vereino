// `GET /api/training/library/exercises` (exercise library spec phase 2, *API*, DD-EX04, DD-EX05, DD-EX12, BR-EX2,
// BR-EX2a; REQ-EX03, REQ-EX04; E52-S03, #1723): the "Library" tab of the exercise sheet — the exercises of listed
// outlines a signed-in coach may see (`clubs` and `public`), searched by text (name, organisation, coaching points) and
// filtered by part, age category (a template value), discipline and source; topic, equipment and players filters leave
// outline exercises out (they carry no tags). Sorted by the outline's ranking, uses or newest. Withdrawn, hidden or
// removed outlines' exercises are gone on the next request. Never another club's ids, persons or rater keys.
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import { libraryExerciseSearchSchema } from '../../../lib/library-exercises'
import { clubViewer, errorSchema, libraryExerciseListSchema, libraryOf } from '../../library-shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.library.use'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const viewer = ctx ? await clubViewer(ctx) : null
    if (!ctx || !viewer) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = libraryExerciseSearchSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!query.success) return Response.json({ error: 'Invalid query' }, { status: 400 })
    const list = await libraryOf(ctx).searchExercises(query.data, viewer)
    return Response.json(list, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.library.exercises.search')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercise library',
  methods: {
    GET: {
      summary: 'Search the exercises of the shared library',
      description:
        'The exercises of listed outlines shared with clubs on Vereino or the public. `q` matches an exercise’s name, organisation and coaching points; `part`, `ageCategory` (a template value such as `orlik`) and `discipline` filter; `topic`, `equipment` and `players` leave outline exercises out. `source` is `all` (default), `outline`, `shared` (exercises clubs shared) or `starter` (Vereino’s starter base, loaded by `training starter-sync`). `sort` is `ranking` (default, the outline’s), `used` or `newest`.',
      query: libraryExerciseSearchSchema,
      responses: [{ status: 200, description: 'One page of exercises', schema: libraryExerciseListSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: '`library_not_configured`', schema: errorSchema },
      ],
    },
  },
}
