// `/api/training/plan/weeks/{id}` — one week of a season plan (season plan and inspection pack spec phase 2: *Season
// plan week*; #2027): PUT → `training.plan.weeks.update` (theme, goal, note, outline link) and DELETE →
// `training.plan.weeks.delete`, with the week's lock token in the platform optimistic-lock header, for whom the club
// setting `trainingPlanAuthor` names (or the club administrator). A week of a group out of the caller's reach, a removed
// one or one of another club answers 404; a caller who reaches the group but is not the writer 403
// `plan_forbidden_by_setting`.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { PlanWeekCommandResult } from '../../../../commands/plan'
import { planWeekUpdateSchema } from '../../../../lib/plan'
import { errorSchema } from '../../../shared'
import { planWeekWrittenSchema } from '../../shared'

export const metadata = {
  PUT: { requireAuth: true, requireFeatures: ['training.plan.write'] },
  DELETE: { requireAuth: true, requireFeatures: ['training.plan.write'] },
}

const paramsSchema = z.object({ id: z.uuid() })
type Params = { params: Promise<{ id: string }> }
const notFound = () => Response.json({ error: 'Not found', code: 'group_not_in_scope' }, { status: 404 })

async function write(request: Request, context: Params, commandId: string, input: (id: string) => Promise<unknown>) {
  const params = paramsSchema.safeParse(await context.params)
  if (!params.success) return notFound()
  const ctx = await commandContextForRequest(request)
  if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const { result } = await ctx.container
    .resolve<CommandBus>('commandBus')
    .execute<unknown, PlanWeekCommandResult>(commandId, { input: await input(params.data.id), ctx })
  return Response.json({
    id: result.entity.id,
    weekStart: result.entity.weekStart,
    updatedAt: result.entity.updatedAt.toISOString(),
  })
}

export async function PUT(request: Request, context: Params): Promise<Response> {
  try {
    return await write(request, context, 'training.plan.weeks.update', async (id) => {
      const body: unknown = await request.json().catch(() => null)
      return body && typeof body === 'object' ? { ...body, id } : { id }
    })
  } catch (error: unknown) {
    return errorResponse(error, 'training.plan.weeks.update')
  }
}

export async function DELETE(request: Request, context: Params): Promise<Response> {
  try {
    return await write(request, context, 'training.plan.weeks.delete', (id) => Promise.resolve({ id }))
  } catch (error: unknown) {
    return errorResponse(error, 'training.plan.weeks.delete')
  }
}

const writeErrors = [
  { status: 400, description: '`lock_token_required`, invalid input', schema: errorSchema },
  { status: 401, description: 'Unauthorized', schema: errorSchema },
  { status: 403, description: 'Missing `training.plan.write`, or `plan_forbidden_by_setting`', schema: errorSchema },
  { status: 404, description: 'Unknown week, or `group_not_in_scope`', schema: errorSchema },
  { status: 409, description: '`optimistic_lock_conflict`', schema: errorSchema },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Season plan week',
  methods: {
    PUT: {
      summary: 'Change a week of a season plan',
      description:
        'Changes the theme, goal, note or outline link (null removes it); the group and the week stay. Send the lock token in the platform optimistic-lock header. Undoable.',
      requestBody: { contentType: 'application/json', schema: planWeekUpdateSchema.omit({ id: true }) },
      responses: [{ status: 200, description: 'Changed', schema: planWeekWrittenSchema }],
      errors: [...writeErrors, { status: 422, description: '`outline_not_in_group`', schema: errorSchema }],
    },
    DELETE: {
      summary: 'Remove a week of a season plan',
      description: 'Soft delete; undoable. Send the lock token in the platform optimistic-lock header.',
      responses: [{ status: 200, description: 'Removed', schema: planWeekWrittenSchema }],
      errors: writeErrors,
    },
  },
}
