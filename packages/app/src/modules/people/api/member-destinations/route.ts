// `GET /api/people/member-destinations` (#1700, D-067 PC-4): the `/club` menu entries other modules declared that the
// signed-in user may see in the session's club (`services/member-destinations.ts`). Each item is an id, a path under
// `/club/` and a label key of the declaring module's catalogue. It answers for a user linked to no person too: the
// shell shows such a user the frame with these entries instead of the "not linked" notice when there is at least one.
// The scope comes only from the session; nothing in the request names a record.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { memberDestinationsFor } from '../../services/member-destinations'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['people.self'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth?.sub || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const items = await memberDestinationsFor(ctx.container, ctx.auth.sub, scope)
    return Response.json(
      { items, total: items.length, page: 1, pageSize: Math.max(items.length, 1), totalPages: 1 },
      { headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'people.member_destinations.read')
  }
}

const itemSchema = z.object({
  id: z.string().describe('The declaration id'),
  href: z.string().describe('A path under /club/'),
  labelKey: z.string().describe("The menu label's key in the declaring module's catalogue"),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'The /club menu entries of other modules',
  methods: {
    GET: {
      summary: 'List the module menu entries the signed-in user may see',
      description:
        'The `/club` destinations other modules declared (DI `people.memberDestination.<id>`) whose features the signed-in user holds (any one) in the session organization, by order then id. Empty when no module declares one. Answers for a user linked to no person too.',
      responses: [
        {
          status: 200,
          description: 'The entries',
          schema: z.object({
            items: z.array(itemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [{ status: 401, description: 'Unauthorized', schema: errorSchema }],
    },
  },
}
