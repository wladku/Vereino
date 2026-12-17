// `/api/training/exercises/{id}` — one own or club exercise (exercise library spec *API*; DD-EX01, DD-EX09; #1690): GET
// for whoever may read it; PUT → `training.exercises.update` and DELETE → `training.exercises.delete` for its author, a
// coordinator of its section (a club exercise) or the club administrator, with the exercise's lock token in the platform
// optimistic-lock header. Another coach's own exercise, a removed one or one of another club answers 404; one the
// caller reads but may not change 403 `exercise_not_editable`.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { ExerciseCommandResult } from '../../../commands/exercises'
import { exerciseUpdateSchema } from '../../../lib/exercises'
import { readExercise } from '../../../services/exercise-view'
import { errorSchema } from '../../shared'
import { exerciseViewSchema, exerciseWrittenSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  PUT: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
  DELETE: { requireAuth: true, requireFeatures: ['training.outlines.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })
type Params = { params: Promise<{ id: string }> }
const notFound = () => Response.json({ error: 'Not found', code: 'exercise_not_found' }, { status: 404 })

export async function GET(request: Request, context: Params): Promise<Response> {
  try {
    const params = paramsSchema.safeParse(await context.params)
    if (!params.success) return notFound()
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const found = await readExercise(ctx.container, scope, await scopeContract.resolve(ctx), params.data.id)
    if (!found) return notFound()
    return Response.json(found.view, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.read')
  }
}

async function write(request: Request, context: Params, commandId: string, input: (id: string) => Promise<unknown>) {
  const params = paramsSchema.safeParse(await context.params)
  if (!params.success) return notFound()
  const ctx = await commandContextForRequest(request)
  if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const { result } = await ctx.container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, ExerciseCommandResult>(commandId, { input: await input(params.data.id), ctx })
  return Response.json({ id: result.entity.id, updatedAt: result.entity.updatedAt.toISOString() })
}

export async function PUT(request: Request, context: Params): Promise<Response> {
  try {
    return await write(request, context, 'training.exercises.update', async (id) => {
      const body: unknown = await request.json().catch(() => null)
      return body && typeof body === 'object' ? { ...body, id } : { id }
    })
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.update')
  }
}

export async function DELETE(request: Request, context: Params): Promise<Response> {
  try {
    return await write(request, context, 'training.exercises.delete', (id) => Promise.resolve({ id }))
  } catch (error: unknown) {
    return errorResponse(error, 'training.exercises.delete')
  }
}

const writeErrors = [
  { status: 400, description: '`lock_token_required`, invalid input', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: '`exercise_not_editable`', schema: errorSchema },
  { status: 404, description: 'Unknown exercise', schema: errorSchema },
  { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Training exercise',
  methods: {
    GET: {
      summary: 'Read one exercise',
      description: 'An own exercise for its author and the administrator, a club exercise for every coach of the club.',
      responses: [{ status: 200, description: 'The exercise', schema: exerciseViewSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: 'Unknown exercise', schema: errorSchema },
      ],
    },
    PUT: {
      summary: 'Change an exercise',
      description:
        'Changes the fields, tags or visibility (only the author makes a club exercise their own again). Send the lock token in the platform optimistic-lock header. Errors: 422 `exercise_tag_unknown` too.',
      requestBody: { contentType: 'application/json', schema: exerciseUpdateSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Changed', schema: exerciseWrittenSchema }],
      errors: [...writeErrors, { status: 422, description: '`exercise_tag_unknown`', schema: errorSchema }],
    },
    DELETE: {
      summary: 'Delete an exercise',
      description:
        'Soft delete; undoable. Outlines that loaded it keep their copies. Send the lock token in the header.',
      responses: [{ status: 200, description: 'Deleted', schema: exerciseWrittenSchema }],
      errors: writeErrors,
    },
  },
}
