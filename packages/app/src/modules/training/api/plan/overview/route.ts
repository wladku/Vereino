// `GET /api/training/plan/overview` — the coordinator overview of the season plans (season plan and inspection pack
// spec phase 2: *Coordinator overview*; #2027): the team groups of the sections the caller coordinates (every team for
// the club administrator; one section with `sectionId`), each with the current week and the next four, "planned" or
// not and the outline coverage of its sessions. For callers with `training.plan.view` (403 without it); a section the
// caller does not coordinate answers 404 `group_not_in_scope`, a caller who coordinates nothing gets no groups.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { readPlanOverview } from '../../../services/plan'
import { errorSchema } from '../../shared'
import { countsSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['training.plan.view'] },
}

const querySchema = z.object({ sectionId: z.uuid().optional() })

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url)
    const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams))
    if (!parsed.success) return Response.json({ error: 'Invalid query' }, { status: 400 })
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const overview = await readPlanOverview(ctx.container, scope, await scopeContract.resolve(ctx), parsed.data)
    return Response.json(overview, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'training.plan.overview')
  }
}

const overviewSchema = z.object({
  weeks: z.array(z.string()).describe('The Mondays of the current week and the next four'),
  groups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      sectionId: z.uuid(),
      weeks: z.array(z.object({ weekStart: z.string(), planned: z.boolean(), counts: countsSchema })),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Training',
  summary: 'Season plan overview',
  methods: {
    GET: {
      summary: 'Read the coordinator overview of the season plans',
      description:
        'The team groups of the coordinated sections, each with five weeks: planned or not and the outline coverage.',
      query: querySchema,
      responses: [{ status: 200, description: 'The overview', schema: overviewSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `training.plan.view`', schema: errorSchema },
        { status: 404, description: '`group_not_in_scope`', schema: errorSchema },
      ],
    },
  },
}
