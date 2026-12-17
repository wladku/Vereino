// `/api/training/exercises` — the club's own and club exercises (exercise library spec *API* → `/api/training/exercises`,
// DD-EX01; REQ-EX01, REQ-EX03; #1690). GET lists the exercises the caller may read (`scope` `mine`, `club` or `all`),
// filtered by name text and tags, newest first or by name. POST → `training.exercises.create` saves an exercise, typed
// or from an exercise of an outline the caller may read (`fromOutline`: its image is copied, its credit kept), as the
// caller's own or for the club. 422 `exercise_tag_unknown`, `outline_exercise_not_found`.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { createPagedListResponseSchema } from '@open-mercato/shared/lib/openapi/crud'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { ExerciseCommandResult } from '../../commands/exercises'
import { exerciseCreateSchema, exerciseListQuerySchema } from '../../lib/exercises'
import { listExercises } from '../../services/exercise-view'
import { errorSchema } from '../shared'
import { exerciseViewSchema, exerciseWrittenSchema } from './shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  POST: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const parsed = exerciseListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) return Response.json({ error: 'Invalid query' }, { status: 400 })
    const page = await listExercises(ctx.container, scope, await scopeContract.resolve(ctx), parsed.data)
    return Response.json(page, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ExerciseCommandResult>('training.exercises.create', { input: body, ctx })
    return Response.json({ id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() }, { status: 201 })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.create')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercises',
  methods: {
    GET: {
      summary: 'List the exercises the caller may read',
      description:
        'The club’s exercises: the caller’s own (`scope=mine`), the club exercises (`club`) or both (`all`, every exercise for the club administrator). `q` matches the name; `part`, `ageCategory`, `topic`, `equipment`, `discipline` and `players` (a number within the exercise’s from–to) filter by tags. `sort` `newest` or `name`.',
      query: exerciseListQuerySchema,
      responses: [{ status: 200, description: 'One page', schema: createPagedListResponseSchema(exerciseViewSchema) }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Save an exercise',
      description:
        'Saves an exercise as the caller’s own (`visibility=own`) or for the club (`club`), typed or from an exercise of an outline the caller may read (`fromOutline`), whose image is copied, whose section’s discipline it takes and whose credit it keeps. Tags come from the discipline’s lists. Errors: 403 `scope_unlinked`, 422 `exercise_tag_unknown`, 422 `outline_exercise_not_found`.',
      requestBody: { contentType: 'application/json', schema: exerciseCreateSchema },
      responses: [{ status: 201, description: 'Saved', schema: exerciseWrittenSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_unlinked`', schema: errorSchema },
        { status: 422, description: '`exercise_tag_unknown`, `outline_exercise_not_found`', schema: errorSchema },
      ],
    },
  },
}
