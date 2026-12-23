// `GET /api/people/invitations/summary` (family invitations after the import spec phase 2: REQ-FI04, DD-FI06; Ask
// First approved by the owner on #1756, 2026-12-21; #1847): per group in the caller's reach — the club administrator's
// whole club, a coach's groups, a coordinator's sections, as the pending list — how many families have joined, are
// invited, were not invited yet or have no e-mail. Counts only: no name, e-mail or phone. `groupId` / `sectionId`
// narrow it; a group or section of another club or outside the reach yields an empty list (D-034).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { shareReach } from '../../../lib/invitation-links'
import { familiesJoinedFor } from '../../../services/families-joined'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['people.invitations.share'] },
}

const querySchema = z.object({
  groupId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const reach = shareReach(await scopeContract.resolve(ctx))
    const rows = await familiesJoinedFor(ctx.container, scope, reach, query)
    const start = (query.page - 1) * query.pageSize
    return Response.json(
      {
        items: rows.slice(start, start + query.pageSize),
        total: rows.length,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.max(1, Math.ceil(rows.length / query.pageSize)),
      },
      { headers: { 'cache-control': 'no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'people.invitations.summary')
  }
}

const rowSchema = z.object({
  groupId: z.uuid(),
  groupName: z.string(),
  sectionId: z.uuid(),
  sectionName: z.string().nullable(),
  families: z.number(),
  joined: z.number(),
  invited: z.number(),
  notInvited: z.number(),
  noEmail: z.number(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'How many families of each group have joined',
  methods: {
    GET: {
      summary: 'Count the families of each group in the caller’s reach by invitation state',
      description:
        "The club administrator's whole club, a coach's coached groups, a coordinator's coordinated sections. A family is one participant of the group: `joined` when an active guardian has an active account, `invited` when none is active but one is invited, `notInvited` when a guardian has an e-mail and no account, `noEmail` otherwise; a participant without an active guardian counts by the own account. Counts only — no name, e-mail or phone. `groupId` or `sectionId` narrow the list; ids outside the reach yield an empty list. Ordered by section, then group.",
      query: querySchema,
      responses: [
        {
          status: 200,
          description: 'The rows, one per group',
          schema: z.object({
            items: z.array(rowSchema),
            total: z.number(),
            page: z.number(),
            pageSize: z.number(),
            totalPages: z.number(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 403, description: 'Missing feature', schema: errorSchema },
      ],
    },
  },
}
