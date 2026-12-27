// `GET /api/training/plan` — the season plan of a team group (season plan and inspection pack spec phase 2: *Season
// plan week*, *Plan coverage*; #2027): one entry per week (Monday to Sunday, club calendar) of the window with the
// group's plan row, if any, and the outline coverage of its non-cancelled sessions (own copy, else the series outline).
// The window is `from`/`to` when given, else the group's season, else the current week and the next 11 (at most 60
// weeks; 400 otherwise). For callers with `training.plan.view` (403 without it) whose grants reach the group: a coach of
// it, a coordinator of its section, the club administrator; any other group, or one that is not a `team`, answers 404
// `group_not_in_scope`. Without `groupId` the plan is the first team the caller reaches. `author` and `canWrite` say who
// writes the plan under the club setting `trainingPlanAuthor` and whether the caller may.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { isCalendarDate } from '../../lib/plan'
import { readSeasonPlan } from '../../services/plan'
import { errorSchema } from '../shared'
import { countsSchema, planWeekViewSchema } from './shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.plan.view'] },
}

const date = z.string().refine(isCalendarDate, { message: 'Expected a calendar date YYYY-MM-DD' })

const querySchema = z.object({
  groupId: z.uuid().optional(),
  from: date.optional().describe('The first day of the window (widened to its Monday)'),
  to: date.optional().describe('The last day of the window (widened to its Sunday); at most 60 weeks after `from`'),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url)
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams))
    if (!parsed.success) return Response.json({ error: 'Invalid query' }, { status: 400 })
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const plan = await readSeasonPlan(ctx.container, scope, await scopeContract.resolve(ctx), parsed.data)
    if (!plan) return Response.json({ error: 'Invalid query' }, { status: 400 })
    return Response.json(plan, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.plan.read')
  }
}

const planSchema = z.object({
  groups: z.array(z.object({ id: z.uuid(), name: z.string() })).describe('The team groups the caller reaches, by name'),
  group: z
    .object({
      id: z.uuid(),
      name: z.string(),
      sectionId: z.uuid(),
      ageCategory: z.string().nullable().describe('The label of the group’s age category'),
      season: z.object({ startsOn: z.string(), endsOn: z.string() }).nullable(),
    })
    .nullable(),
  author: z.enum(['coach', 'coordinator']).describe('Who writes the plan under the club setting'),
  canWrite: z.boolean(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  currentWeekStart: z
    .string()
    .nullable()
    .describe('The Monday of the current week in the club’s time zone; null when the caller reaches no team'),
  weeks: z.array(
    z.object({
      weekStart: z.string().describe('The Monday of the week'),
      weekEnd: z.string().describe('The Sunday of the week'),
      plan: planWeekViewSchema.nullable(),
      counts: countsSchema,
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Season plan',
  methods: {
    GET: {
      summary: 'Read the season plan of a team group',
      description:
        'One entry per week of the window with the group’s plan row and the outline coverage of its sessions; for a coach of the group, a coordinator of its section and the club administrator.',
      query: querySchema,
      responses: [{ status: 200, description: 'The plan', schema: planSchema }],
      errors: [
        {
          status: 400,
          description: 'Invalid query, or a window that runs backwards or exceeds 60 weeks',
          schema: errorSchema,
        },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `training.plan.view`', schema: errorSchema },
        { status: 404, description: '`group_not_in_scope`', schema: errorSchema },
      ],
    },
  },
}
