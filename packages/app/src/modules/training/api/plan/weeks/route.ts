// `POST /api/training/plan/weeks` → `training.plan.weeks.create` (season plan and inspection pack spec phase 2: *Season
// plan week*; #2027): one week of a team group's plan, for whom the club setting `trainingPlanAuthor` names (a coach
// of the group or a coordinator of its section; the club administrator always). Any day names the week; the row keeps
// its Monday. 409 `plan_week_exists` for a week the group already planned (change it with PUT instead), 403
// `plan_forbidden_by_setting` for a caller the setting does not name, 404 `group_not_in_scope` for a group out of
// reach or not a team, 422 `outline_not_in_group` for an outline of another group.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { PlanWeekCommandResult } from '../../../commands/plan'
import { planWeekCreateSchema } from '../../../lib/plan'
import { errorSchema } from '../../shared'
import { planWeekWrittenSchema } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['training.plan.write'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const { result } = await ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, PlanWeekCommandResult>('training.plan.weeks.create', { input: body ?? {}, ctx })
    return Response.json(
      { id: result.entity.id, weekStart: result.entity.weekStart, updatedAt: result.entity.updatedAt.toISOString() },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'training.plan.weeks.create')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Season plan weeks',
  methods: {
    POST: {
      summary: 'Add a week to a group’s season plan',
      description:
        'Theme 3–200 characters, goal and note up to 1000, an optional outline of the group. Undoable. The writer is whom the club setting `trainingPlanAuthor` names, or the club administrator.',
      requestBody: { contentType: 'application/json', schema: planWeekCreateSchema },
      responses: [{ status: 201, description: 'Created', schema: planWeekWrittenSchema }],
      errors: [
        { status: 400, description: 'Invalid input', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing `training.plan.write`, or `plan_forbidden_by_setting`',
          schema: errorSchema,
        },
        { status: 404, description: '`group_not_in_scope`', schema: errorSchema },
        { status: 409, description: '`plan_week_exists`', schema: errorSchema },
        { status: 422, description: '`outline_not_in_group`', schema: errorSchema },
      ],
    },
  },
}
